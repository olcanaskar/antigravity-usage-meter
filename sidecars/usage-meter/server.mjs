import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { estimateCost } from './pricing.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.PLUGIN_DATA || path.join(__dirname, 'data');
const CACHE_FILE = path.join(DATA_DIR, 'cache.json');

const PORT = Number(process.env.PORT || 3847);
const HOST = '127.0.0.1';
const SERVICE_PREFIX = '/exa.language_server_pb.LanguageServerService/';
const REQUEST_TIMEOUT_MS = 10000;
const MAX_RESPONSE_BYTES = 32 * 1024 * 1024;
const SYNC_COOLDOWN_MS = 4000;
const QUOTA_CACHE_TTL_MS = 30000;

const STATIC_ASSETS = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'application/javascript; charset=utf-8'],
};

let runtimeConfig = {
  lsAddress: String(process.env.ANTIGRAVITY_LS_ADDRESS || '').trim(),
  csrfToken: String(process.env.ANTIGRAVITY_CSRF_TOKEN || '').trim(),
};
let resolvedProtocol = null;

let diskCache = loadDiskCache();
let lastSyncAt = 0;
let lastSyncError = null;
let syncInFlight = null;
let quotaCache = { at: 0, data: null, error: null };

function loadDiskCache() {
  try {
    if (existsSync(CACHE_FILE)) {
      const parsed = JSON.parse(readFileSync(CACHE_FILE, 'utf8'));
      if (parsed && typeof parsed === 'object' && parsed.conversations) {
        return parsed;
      }
    }
  } catch (err) {
    console.warn('[usage-meter] Could not read cache, starting fresh:', err.message);
  }
  return { version: 1, updatedAt: null, conversations: {} };
}

function saveDiskCache() {
  try {
    if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
    diskCache.updatedAt = new Date().toISOString();
    writeFileSync(CACHE_FILE, JSON.stringify(diskCache, null, 2), 'utf8');
  } catch (err) {
    console.warn('[usage-meter] Could not write cache:', err.message);
  }
}

function parseAddress(rawAddress) {
  const raw = String(rawAddress || '').trim();
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) {
    const url = new URL(raw);
    return {
      host: url.hostname,
      port: Number(url.port || (url.protocol === 'https:' ? 443 : 80)),
      explicitProtocol: url.protocol.replace(':', ''),
    };
  }
  const lastColon = raw.lastIndexOf(':');
  if (lastColon > 0) {
    return {
      host: raw.slice(0, lastColon).replace(/^\[|\]$/g, ''),
      port: Number(raw.slice(lastColon + 1)),
      explicitProtocol: null,
    };
  }
  return { host: raw, port: 5387, explicitProtocol: null };
}

function isProtocolMismatch(error) {
  const code = String(error?.code || '');
  const message = String(error?.message || '');
  return (
    code === 'EPROTO' ||
    code === 'ERR_SSL_WRONG_VERSION_NUMBER' ||
    code === 'ERR_SSL_PACKET_LENGTH_MISMATCH' ||
    /wrong version number|ssl|tls|socket hang up|client sent an http request to an https server/i.test(message)
  );
}

function requestOnce(address, protocol, method, body) {
  const payload = Buffer.from(JSON.stringify(body ?? {}), 'utf8');
  const transport = protocol === 'https' ? https : http;

  return new Promise((resolve, reject) => {
    const req = transport.request(
      {
        host: address.host,
        port: address.port,
        path: SERVICE_PREFIX + method,
        method: 'POST',
        rejectUnauthorized: false,
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': payload.length,
          'x-codeium-csrf-token': runtimeConfig.csrfToken || '',
        },
      },
      (res) => {
        const chunks = [];
        let total = 0;
        res.on('data', (chunk) => {
          total += chunk.length;
          if (total > MAX_RESPONSE_BYTES) {
            req.destroy(new Error(`Response too large (${method})`));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          if (res.statusCode < 200 || res.statusCode >= 300) {
            reject(new Error(`HTTP ${res.statusCode}: ${text.slice(0, 240)}`));
            return;
          }
          try {
            resolve(JSON.parse(text || '{}'));
          } catch {
            reject(new Error(`Invalid JSON response (${method})`));
          }
        });
      }
    );

    req.setTimeout(REQUEST_TIMEOUT_MS, () => {
      req.destroy(Object.assign(new Error('Language server timed out'), { code: 'ETIMEDOUT' }));
    });
    req.on('error', reject);
    req.end(payload);
  });
}

async function lsRpc(method, body = {}) {
  const address = parseAddress(runtimeConfig.lsAddress);
  if (!address || !address.port) {
    throw new Error('ANTIGRAVITY_LS_ADDRESS is not set');
  }

  const candidates = address.explicitProtocol
    ? [address.explicitProtocol]
    : resolvedProtocol
      ? [resolvedProtocol]
      : ['http', 'https'];

  let lastError;
  for (const protocol of candidates) {
    try {
      const result = await requestOnce(address, protocol, method, body);
      resolvedProtocol = protocol;
      return result;
    } catch (err) {
      lastError = err;
      if (address.explicitProtocol || !isProtocolMismatch(err)) break;
    }
  }
  throw lastError;
}

function toNumber(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function parseDurationSeconds(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const m = /^([\d.]+)s$/.exec(String(v || '').trim());
  return m ? Number(m[1]) : null;
}

function normalizeModelName(rawName) {
  const name = String(rawName || '').trim().replace(/\s+/g, ' ');
  if (!name) return 'Unknown Model';
  // Merge legacy "Gemini 4 <Element>" names into "Gemini <Element>" (e.g. "Gemini 4 Neon" -> "Gemini Neon")
  const geminiElementMatch = name.match(/^gemini(?:\s+4(?:\.\d+)?)?\s+(neon|carbon|hydrogen|helium|argon)(.*)$/i);
  if (geminiElementMatch) {
    const element = geminiElementMatch[1][0].toUpperCase() + geminiElementMatch[1].slice(1).toLowerCase();
    return `Gemini ${element}${geminiElementMatch[2]}`;
  }
  return name;
}

function extractGenerations(rawEntries, createdMs, modifiedMs) {
  const list = Array.isArray(rawEntries) ? rawEntries : [];
  const valid = [];

  for (const entry of list) {
    const cm = entry?.chatModel;
    if (!cm) continue;
    const u = cm.usage || {};
    const inputTokens = toNumber(u.inputTokens);
    const cacheReadTokens = toNumber(u.cacheReadTokens);
    const outputTokens = toNumber(u.outputTokens);
    const thinkingTokens = toNumber(u.thinkingOutputTokens);
    const responseTokensRaw = toNumber(u.responseOutputTokens);
    const responseTokens = responseTokensRaw > 0 ? responseTokensRaw : Math.max(0, outputTokens - thinkingTokens);
    const totalTokens = inputTokens + cacheReadTokens + outputTokens;

    if (totalTokens === 0 && !cm.modelDisplayName && !cm.responseModel) continue;

    const modelDisplayName = normalizeModelName(cm.modelDisplayName || cm.responseModel || u.model || 'Unknown Model');
    const responseModel = cm.responseModel || u.model || '';
    const apiProvider = u.apiProvider || '';
    const ttftSec = parseDurationSeconds(cm.timeToFirstToken);
    const streamingSec = parseDurationSeconds(cm.streamingDuration);
    const ctxMeta = cm.chatStartMetadata?.contextWindowMetadata;

    valid.push({
      model: modelDisplayName,
      responseModel,
      apiProvider,
      inputTokens,
      cacheReadTokens,
      outputTokens,
      thinkingTokens,
      responseTokens,
      totalTokens,
      ttftSec,
      streamingSec,
      contextUsed: ctxMeta ? toNumber(ctxMeta.estimatedTokensUsed) : null,
      contextMax: ctxMeta ? toNumber(ctxMeta.maxContextTokens) : null,
    });
  }

  const start = Number.isFinite(createdMs) && createdMs > 0 ? createdMs : modifiedMs;
  const end = Number.isFinite(modifiedMs) && modifiedMs >= start ? modifiedMs : start;
  const count = valid.length;

  return valid.map((g, idx) => {
    const ratio = count <= 1 ? 1 : idx / (count - 1);
    const ts = Math.round(start + (end - start) * ratio);
    return { ...g, timestamp: new Date(ts).toISOString() };
  });
}

async function syncFromLanguageServer(force = false) {
  const now = Date.now();
  if (!force && lastSyncAt && now - lastSyncAt < SYNC_COOLDOWN_MS) {
    return { live: !lastSyncError, error: lastSyncError };
  }
  if (syncInFlight) return syncInFlight;

  syncInFlight = (async () => {
    try {
      const response = await lsRpc('GetAllCascadeTrajectories', {});
      const map = response?.trajectorySummaries || {};
      const entries = Object.entries(map);
      let dirty = false;

      const queue = [...entries];
      const WORKERS = 4;

      async function worker() {
        while (queue.length > 0) {
          const [id, summary] = queue.shift();
          const annotations = summary?.annotations || {};
          const title = annotations.title || summary?.title || summary?.summary || 'Untitled Conversation';
          const createdTime = summary?.createdTime || summary?.lastModifiedTime || new Date().toISOString();
          const lastModifiedTime = summary?.lastModifiedTime || createdTime;
          const stepCount = toNumber(summary?.stepCount);
          const isSubagent = Boolean(summary?.parentConversationId || toNumber(summary?.nestingDepth) > 0);
          const projectId = summary?.trajectoryMetadata?.projectId || summary?.projectId || '';

          const existing = diskCache.conversations[id];
          const needsFetch =
            force ||
            !existing ||
            existing.stepCount !== stepCount ||
            existing.lastModifiedTime !== lastModifiedTime;

          if (!needsFetch) {
            if (existing.title !== title) {
              existing.title = title;
              dirty = true;
            }
            continue;
          }

          try {
            const metaRes = await lsRpc('GetCascadeTrajectoryGeneratorMetadata', {
              cascade_id: id,
              generator_metadata_offset: 0,
            });
            const createdMs = Date.parse(createdTime) || Date.now();
            const modifiedMs = Date.parse(lastModifiedTime) || createdMs;
            const generations = extractGenerations(metaRes?.generatorMetadata, createdMs, modifiedMs);

            diskCache.conversations[id] = {
              id,
              title,
              createdTime,
              lastModifiedTime,
              stepCount,
              isSubagent,
              parentConversationId: summary?.parentConversationId || '',
              projectId,
              generations,
              syncedAt: new Date().toISOString(),
            };
            dirty = true;
          } catch (err) {
            console.warn(`[usage-meter] Could not load metadata for ${id}:`, err.message);
          }
        }
      }

      await Promise.all(Array.from({ length: Math.min(WORKERS, Math.max(1, entries.length)) }, () => worker()));

      if (dirty) saveDiskCache();
      lastSyncAt = Date.now();
      lastSyncError = null;
      return { live: true, error: null };
    } catch (err) {
      lastSyncError = err.message || 'Could not connect to Antigravity language server';
      return { live: false, error: lastSyncError };
    } finally {
      syncInFlight = null;
    }
  })();

  return syncInFlight;
}

function normalizeQuota(payload) {
  const raw = payload?.response || payload || {};
  const groups = Array.isArray(raw.groups) ? raw.groups : [];
  return {
    description: raw.description || '',
    groups: groups.map((g) => ({
      name: g.displayName || 'Usage Group',
      description: g.description || '',
      buckets: (Array.isArray(g.buckets) ? g.buckets : []).map((b) => {
        const fraction = Math.max(0, Math.min(1, toNumber(b.remainingFraction)));
        return {
          id: b.bucketId || '',
          name: b.displayName || 'Limit',
          window: b.window || '',
          remainingFraction: fraction,
          remainingPercent: Math.round(fraction * 1000) / 10,
          usedPercent: Math.round((1 - fraction) * 1000) / 10,
          resetTime: b.resetTime || null,
          description: b.description || '',
        };
      }),
    })),
    fetchedAt: new Date().toISOString(),
  };
}

async function fetchQuota(force = false) {
  const now = Date.now();
  if (!force && quotaCache.at && now - quotaCache.at < QUOTA_CACHE_TTL_MS && quotaCache.data) {
    return quotaCache;
  }
  try {
    const res = await lsRpc('RetrieveUserQuotaSummary', {});
    if (res?.code && res?.message && !res.response) {
      throw new Error(res.message);
    }
    quotaCache = { at: Date.now(), data: normalizeQuota(res), error: null };
  } catch (err) {
    quotaCache = { at: Date.now(), data: quotaCache.data, error: err.message || 'Could not load quota limits' };
  }
  return quotaCache;
}

function getRangeCutoff(range) {
  const now = Date.now();
  const HOUR = 3600_000;
  const DAY = 24 * HOUR;
  switch (range) {
    case '24h':
      return { cutoff: now - 24 * HOUR, granularity: 'hour', days: 1 };
    case '7d':
      return { cutoff: now - 7 * DAY, granularity: 'day', days: 7 };
    case '30d':
      return { cutoff: now - 30 * DAY, granularity: 'day', days: 30 };
    case '90d':
      return { cutoff: now - 90 * DAY, granularity: 'day', days: 90 };
    case 'all':
    default:
      return { cutoff: 0, granularity: 'day', days: null };
  }
}

function formatDayKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatHourKey(date) {
  return `${formatDayKey(date)}T${String(date.getHours()).padStart(2, '0')}:00`;
}

function buildBuckets(range, minTimestamp) {
  const now = new Date();
  const { granularity, days } = getRangeCutoff(range);
  const buckets = new Map();

  if (granularity === 'hour') {
    const start = new Date(now);
    start.setMinutes(0, 0, 0);
    start.setHours(start.getHours() - 23);
    for (let i = 0; i < 24; i++) {
      const d = new Date(start.getTime() + i * 3600_000);
      const key = formatHourKey(d);
      buckets.set(key, {
        key,
        label: `${String(d.getHours()).padStart(2, '0')}:00`,
        inputTokens: 0,
        cacheReadTokens: 0,
        thinkingTokens: 0,
        responseTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        cost: 0,
        requests: 0,
      });
    }
    return { buckets, granularity };
  }

  let spanDays = days;
  if (!spanDays) {
    const earliest = minTimestamp && Number.isFinite(minTimestamp) ? minTimestamp : now.getTime() - 6 * 86400_000;
    spanDays = Math.max(7, Math.min(365, Math.ceil((now.getTime() - earliest) / 86400_000) + 1));
  }

  const startDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  startDay.setDate(startDay.getDate() - (spanDays - 1));

  for (let i = 0; i < spanDays; i++) {
    const d = new Date(startDay.getTime() + i * 86400_000);
    const key = formatDayKey(d);
    const label = d.toLocaleDateString('en-US', { month: 'short', day: '2-digit' });
    buckets.set(key, {
      key,
      label,
      inputTokens: 0,
      cacheReadTokens: 0,
      thinkingTokens: 0,
      responseTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      cost: 0,
      requests: 0,
    });
  }

  return { buckets, granularity };
}

function aggregateUsage({ range = '30d', includeSubagents = true }) {
  const { cutoff, granularity } = getRangeCutoff(range);
  const allConvs = Object.values(diskCache.conversations || {});

  let minTs = Infinity;
  for (const c of allConvs) {
    if (!includeSubagents && c.isSubagent) continue;
    for (const g of c.generations || []) {
      const ts = Date.parse(g.timestamp);
      if (Number.isFinite(ts) && ts < minTs) minTs = ts;
    }
  }

  const { buckets } = buildBuckets(range, minTs === Infinity ? null : minTs);

  const totals = {
    inputTokens: 0,
    cacheReadTokens: 0,
    outputTokens: 0,
    thinkingTokens: 0,
    responseTokens: 0,
    totalTokens: 0,
    totalPromptTokens: 0,
    cacheHitRate: 0,
    estimatedCost: 0,
    inputCost: 0,
    cacheCost: 0,
    outputCost: 0,
    requests: 0,
    conversations: 0,
    avgTtftSec: null,
  };

  let ttftSum = 0;
  let ttftCount = 0;

  const modelMap = new Map();
  const conversations = [];

  for (const conv of allConvs) {
    if (!includeSubagents && conv.isSubagent) continue;

    let convInput = 0;
    let convCache = 0;
    let convOutput = 0;
    let convThinking = 0;
    let convResponse = 0;
    let convTotal = 0;
    let convCost = 0;
    let convReqs = 0;
    let convMaxContext = 0;
    let convContextLimit = 0;
    const convModels = new Set();
    const convGenDetails = [];

    for (const g of conv.generations || []) {
      const ts = Date.parse(g.timestamp);
      if (cutoff > 0 && (!Number.isFinite(ts) || ts < cutoff)) continue;

      const cost = estimateCost(g, g.model, g.responseModel);

      totals.inputTokens += g.inputTokens;
      totals.cacheReadTokens += g.cacheReadTokens;
      totals.outputTokens += g.outputTokens;
      totals.thinkingTokens += g.thinkingTokens;
      totals.responseTokens += g.responseTokens;
      totals.totalTokens += g.totalTokens;
      totals.estimatedCost += cost.totalCost;
      totals.inputCost += cost.inputCost;
      totals.cacheCost += cost.cacheCost;
      totals.outputCost += cost.outputCost;
      totals.requests += 1;

      if (typeof g.ttftSec === 'number' && g.ttftSec > 0) {
        ttftSum += g.ttftSec;
        ttftCount += 1;
      }

      if (Number.isFinite(ts)) {
        const d = new Date(ts);
        const key = granularity === 'hour' ? formatHourKey(d) : formatDayKey(d);
        const bucket = buckets.get(key);
        if (bucket) {
          bucket.inputTokens += g.inputTokens;
          bucket.cacheReadTokens += g.cacheReadTokens;
          bucket.thinkingTokens += g.thinkingTokens;
          bucket.responseTokens += g.responseTokens;
          bucket.outputTokens += g.outputTokens;
          bucket.totalTokens += g.totalTokens;
          bucket.cost += cost.totalCost;
          bucket.requests += 1;
        }
      }

      const mKey = normalizeModelName(g.model);
      let m = modelMap.get(mKey);
      if (!m) {
        m = {
          model: mKey,
          responseModel: g.responseModel || '',
          pricingTier: cost.pricingTier,
          inputTokens: 0,
          cacheReadTokens: 0,
          outputTokens: 0,
          thinkingTokens: 0,
          responseTokens: 0,
          totalTokens: 0,
          estimatedCost: 0,
          requests: 0,
          ttftSum: 0,
          ttftCount: 0,
        };
        modelMap.set(mKey, m);
      }
      m.inputTokens += g.inputTokens;
      m.cacheReadTokens += g.cacheReadTokens;
      m.outputTokens += g.outputTokens;
      m.thinkingTokens += g.thinkingTokens;
      m.responseTokens += g.responseTokens;
      m.totalTokens += g.totalTokens;
      m.estimatedCost += cost.totalCost;
      m.requests += 1;
      if (typeof g.ttftSec === 'number' && g.ttftSec > 0) {
        m.ttftSum += g.ttftSec;
        m.ttftCount += 1;
      }

      convInput += g.inputTokens;
      convCache += g.cacheReadTokens;
      convOutput += g.outputTokens;
      convThinking += g.thinkingTokens;
      convResponse += g.responseTokens;
      convTotal += g.totalTokens;
      convCost += cost.totalCost;
      convReqs += 1;
      convModels.add(mKey);
      if (g.contextUsed && g.contextUsed > convMaxContext) convMaxContext = g.contextUsed;
      if (g.contextMax && g.contextMax > convContextLimit) convContextLimit = g.contextMax;

      convGenDetails.push({
        timestamp: g.timestamp,
        model: mKey,
        inputTokens: g.inputTokens,
        cacheReadTokens: g.cacheReadTokens,
        outputTokens: g.outputTokens,
        thinkingTokens: g.thinkingTokens,
        responseTokens: g.responseTokens,
        totalTokens: g.totalTokens,
        cost: cost.totalCost,
        ttftSec: g.ttftSec,
      });
    }

    if (convReqs > 0) {
      totals.conversations += 1;
      const convPrompt = convInput + convCache;
      conversations.push({
        id: conv.id,
        title: conv.title,
        createdTime: conv.createdTime,
        lastModifiedTime: conv.lastModifiedTime,
        stepCount: conv.stepCount,
        isSubagent: conv.isSubagent,
        models: Array.from(convModels),
        requests: convReqs,
        inputTokens: convInput,
        cacheReadTokens: convCache,
        cacheHitRate: convPrompt > 0 ? Math.round((convCache / convPrompt) * 1000) / 10 : 0,
        outputTokens: convOutput,
        thinkingTokens: convThinking,
        responseTokens: convResponse,
        totalTokens: convTotal,
        estimatedCost: convCost,
        maxContextUsed: convMaxContext,
        contextLimit: convContextLimit,
        generations: convGenDetails,
      });
    }
  }

  totals.totalPromptTokens = totals.inputTokens + totals.cacheReadTokens;
  totals.cacheHitRate =
    totals.totalPromptTokens > 0
      ? Math.round((totals.cacheReadTokens / totals.totalPromptTokens) * 1000) / 10
      : 0;
  totals.avgTtftSec = ttftCount > 0 ? Math.round((ttftSum / ttftCount) * 100) / 100 : null;

  const models = Array.from(modelMap.values())
    .map((m) => {
      const prompt = m.inputTokens + m.cacheReadTokens;
      return {
        model: m.model,
        responseModel: m.responseModel,
        pricingTier: m.pricingTier,
        inputTokens: m.inputTokens,
        cacheReadTokens: m.cacheReadTokens,
        cacheHitRate: prompt > 0 ? Math.round((m.cacheReadTokens / prompt) * 1000) / 10 : 0,
        outputTokens: m.outputTokens,
        thinkingTokens: m.thinkingTokens,
        responseTokens: m.responseTokens,
        totalTokens: m.totalTokens,
        sharePercent: totals.totalTokens > 0 ? Math.round((m.totalTokens / totals.totalTokens) * 1000) / 10 : 0,
        estimatedCost: m.estimatedCost,
        requests: m.requests,
        avgTtftSec: m.ttftCount > 0 ? Math.round((m.ttftSum / m.ttftCount) * 100) / 100 : null,
      };
    })
    .sort((a, b) => b.totalTokens - a.totalTokens);

  conversations.sort((a, b) => Date.parse(b.lastModifiedTime || 0) - Date.parse(a.lastModifiedTime || 0));

  return {
    range,
    granularity,
    totals,
    series: Array.from(buckets.values()),
    models,
    conversations,
  };
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let len = 0;
    req.on('data', (c) => {
      len += c.length;
      if (len > 1024 * 64) {
        reject(new Error('Body too large'));
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function toCsv(conversations) {
  const header = [
    'id',
    'title',
    'lastModifiedTime',
    'models',
    'requests',
    'inputTokens',
    'cacheReadTokens',
    'outputTokens',
    'thinkingTokens',
    'responseTokens',
    'totalTokens',
    'estimatedCostUSD',
  ];
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = conversations.map((c) =>
    [
      c.id,
      c.title,
      c.lastModifiedTime,
      c.models.join(' | '),
      c.requests,
      c.inputTokens,
      c.cacheReadTokens,
      c.outputTokens,
      c.thinkingTokens,
      c.responseTokens,
      c.totalTokens,
      c.estimatedCost.toFixed(6),
    ]
      .map(esc)
      .join(',')
  );
  return [header.join(','), ...rows].join('\n');
}

export async function getUsagePayload({ range = '30d', refresh = false, includeSubagents = true } = {}) {
  const sync = await syncFromLanguageServer(Boolean(refresh));
  const data = aggregateUsage({ range, includeSubagents });
  return {
    ok: true,
    connection: {
      live: sync.live,
      error: sync.error,
      hasConfig: Boolean(runtimeConfig.lsAddress),
      lastSyncedAt: diskCache.updatedAt,
    },
    ...data,
  };
}

export async function getQuotaPayload({ refresh = false } = {}) {
  const q = await fetchQuota(Boolean(refresh));
  return {
    ok: !q.error || Boolean(q.data),
    quota: q.data,
    error: q.error,
  };
}

export function getHealthPayload() {
  return {
    ok: true,
    cachedConversations: Object.keys(diskCache.conversations || {}).length,
    hasConfig: Boolean(runtimeConfig.lsAddress),
    lsAddress: runtimeConfig.lsAddress,
  };
}

export function startStandaloneServer(port = PORT, host = HOST) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://${host}:${port}`);
    const pathname = url.pathname;

    try {
      if (pathname === '/api/usage' && (req.method === 'GET' || req.method === 'POST')) {
        const body = req.method === 'POST' ? await readJsonBody(req) : {};
        const range = body.range || url.searchParams.get('range') || '30d';
        const refresh = body.refresh === true || url.searchParams.get('refresh') === '1';
        const includeSubagents =
          typeof body.includeSubagents === 'boolean'
            ? body.includeSubagents
            : url.searchParams.get('subagents') !== '0';

        return sendJson(res, 200, await getUsagePayload({ range, refresh, includeSubagents }));
      }

      if (pathname === '/api/quota' && (req.method === 'GET' || req.method === 'POST')) {
        const body = req.method === 'POST' ? await readJsonBody(req) : {};
        const refresh = body.refresh === true || url.searchParams.get('refresh') === '1';
        return sendJson(res, 200, await getQuotaPayload({ refresh }));
      }

      if (pathname === '/api/config' && req.method === 'POST') {
        const body = await readJsonBody(req);
        if (typeof body.lsAddress === 'string') runtimeConfig.lsAddress = body.lsAddress.trim();
        if (typeof body.csrfToken === 'string') runtimeConfig.csrfToken = body.csrfToken.trim();
        resolvedProtocol = null;
        const sync = await syncFromLanguageServer(true);
        return sendJson(res, 200, { ok: sync.live, error: sync.error });
      }

      if (pathname === '/api/export' && req.method === 'GET') {
        const range = url.searchParams.get('range') || '30d';
        const format = url.searchParams.get('format') || 'json';
        const includeSubagents = url.searchParams.get('subagents') !== '0';
        const data = aggregateUsage({ range, includeSubagents });

        if (format === 'csv') {
          res.writeHead(200, {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': `attachment; filename="antigravity-usage-${range}.csv"`,
          });
          return res.end('\uFEFF' + toCsv(data.conversations));
        }

        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Disposition': `attachment; filename="antigravity-usage-${range}.json"`,
        });
        return res.end(JSON.stringify(data, null, 2));
      }

      if (pathname === '/healthz') {
        return sendJson(res, 200, getHealthPayload());
      }

      if (pathname === '/preload.js') {
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
        return res.end('// Standalone mode\n');
      }

      const asset = STATIC_ASSETS[pathname];
      if (!asset) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('Not Found');
      }

      const [fileName, contentType] = asset;
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(readFileSync(path.join(__dirname, fileName)));
    } catch (err) {
      console.error('[usage-meter] Server error:', err);
      sendJson(res, 500, { ok: false, error: err.message || 'Server error' });
    }
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.log(`[usage-meter] Port ${port} already in use, keeping existing listener.`);
    } else {
      console.error('[usage-meter] Server error:', err);
    }
  });

  server.listen(port, host, () => {
    console.log(`[usage-meter] http://${host}:${port}`);
    if (runtimeConfig.lsAddress) {
      syncFromLanguageServer(true).catch(() => {});
    }
  });

  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startStandaloneServer();
}

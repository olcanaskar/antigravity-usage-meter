import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SidecarApp, Response } from 'sidecar_sdk';
import {
  getUsagePayload,
  getQuotaPayload,
  getHealthPayload,
  startStandaloneServer,
} from './server.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const readAsset = (name) => readFileSync(path.join(__dirname, name), 'utf8');

const app = new SidecarApp();

app.page('/', () => readAsset('index.html'));
app.page('/styles.css', () => new Response(readAsset('styles.css'), { contentType: 'text/css; charset=utf-8' }));
app.page('/app.js', () => new Response(readAsset('app.js'), { contentType: 'application/javascript; charset=utf-8' }));

app.api('/api/usage', async (input = {}) => getUsagePayload(input));
app.api('/api/quota', async (input = {}) => getQuotaPayload(input));
app.api('/healthz', () => getHealthPayload(), 'GET');

// Also serve localhost:3847 alongside the native Antigravity side panel
startStandaloneServer();

app.run().catch((err) => {
  console.error('[usage-meter] Sidecar failed to start:', err);
  process.exit(1);
});

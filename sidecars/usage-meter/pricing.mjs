/**
 * Official API reference pricing table ($ per 1M tokens).
 *
 * Includes standard input, cached input (cache read), and output (response + thinking).
 * Note: Estimated costs reflect API-equivalent reference pricing, not actual subscription bills.
 */

export const MODEL_PRICING = [
  // Google Gemini 4
  {
    match: /gemini.*(carbon|argon)/i,
    label: 'Gemini 4 Carbon/Argon ($4/$20)',
    inputPer1M: 4.0,
    cacheReadPer1M: 0.2,
    outputPer1M: 20.0,
  },
  {
    match: /gemini.*neon/i,
    label: 'Gemini 4 Neon ($3/$15)',
    inputPer1M: 3.0,
    cacheReadPer1M: 0.15,
    outputPer1M: 15.0,
  },
  {
    match: /gemini.*hydrogen/i,
    label: 'Gemini 4 Hydrogen ($1.50/$7.50)',
    inputPer1M: 1.5,
    cacheReadPer1M: 0.075,
    outputPer1M: 7.5,
  },

  // Google Gemini 3.x
  {
    match: /gemini.*3(\.\d+)?.*pro/i,
    label: 'Gemini 3 Pro ($2/$12)',
    inputPer1M: 2.0,
    cacheReadPer1M: 0.2,
    outputPer1M: 12.0,
  },
  {
    match: /gemini.*3(\.\d+)?.*flash.*lite/i,
    label: 'Gemini 3.5 Flash-Lite ($0.30/$2.50)',
    inputPer1M: 0.3,
    cacheReadPer1M: 0.03,
    outputPer1M: 2.5,
  },
  {
    match: /gemini.*3(\.\d+)?.*flash/i,
    label: 'Gemini 3 Flash ($0.75/$3.75)',
    inputPer1M: 0.75,
    cacheReadPer1M: 0.075,
    outputPer1M: 3.75,
  },

  // Google Gemini 2.5 (legacy)
  {
    match: /gemini.*2\.5.*pro/i,
    label: 'Gemini 2.5 Pro ($1.25/$10)',
    inputPer1M: 1.25,
    cacheReadPer1M: 0.125,
    outputPer1M: 10.0,
  },
  {
    match: /gemini.*2\.5.*flash.*lite/i,
    label: 'Gemini 2.5 Flash-Lite ($0.10/$0.40)',
    inputPer1M: 0.1,
    cacheReadPer1M: 0.01,
    outputPer1M: 0.4,
  },
  {
    match: /gemini.*2\.5.*flash/i,
    label: 'Gemini 2.5 Flash ($0.30/$2.50)',
    inputPer1M: 0.3,
    cacheReadPer1M: 0.03,
    outputPer1M: 2.5,
  },

  // Anthropic Claude 5.x & 4.x
  {
    match: /claude.*opus.*5\.5|opus[- ]5\.5/i,
    label: 'Claude Opus 5.5 ($4/$20)',
    inputPer1M: 4.0,
    cacheReadPer1M: 0.2,
    outputPer1M: 20.0,
  },
  {
    match: /claude.*opus.*(5|4\.[5-9])|opus[- ](5|4\.[5-9])/i,
    label: 'Claude Opus 4.5–5 ($5/$25)',
    inputPer1M: 5.0,
    cacheReadPer1M: 0.5,
    outputPer1M: 25.0,
  },
  {
    match: /claude.*opus/i,
    label: 'Claude Opus ($15/$75)',
    inputPer1M: 15.0,
    cacheReadPer1M: 1.5,
    outputPer1M: 75.0,
  },
  {
    match: /claude.*sonnet.*5\.5|sonnet[- ]5\.5/i,
    label: 'Claude Sonnet 5.5 ($2/$10)',
    inputPer1M: 2.0,
    cacheReadPer1M: 0.1,
    outputPer1M: 10.0,
  },
  {
    match: /claude.*sonnet.*5|sonnet[- ]5/i,
    label: 'Claude Sonnet 5 ($2/$10)',
    inputPer1M: 2.0,
    cacheReadPer1M: 0.2,
    outputPer1M: 10.0,
  },
  {
    match: /claude.*sonnet/i,
    label: 'Claude Sonnet 4.x ($3/$15)',
    inputPer1M: 3.0,
    cacheReadPer1M: 0.3,
    outputPer1M: 15.0,
  },
  {
    match: /claude.*haiku.*5\.5|haiku[- ]5\.5/i,
    label: 'Claude Haiku 5.5 ($0.10/$0.50)',
    inputPer1M: 0.1,
    cacheReadPer1M: 0.01,
    outputPer1M: 0.5,
  },
  {
    match: /claude.*haiku.*4\.5|haiku[- ]4\.5/i,
    label: 'Claude Haiku 4.5 ($1/$5)',
    inputPer1M: 1.0,
    cacheReadPer1M: 0.1,
    outputPer1M: 5.0,
  },
  {
    match: /claude.*haiku/i,
    label: 'Claude Haiku ($0.80/$4)',
    inputPer1M: 0.8,
    cacheReadPer1M: 0.08,
    outputPer1M: 4.0,
  },

  // OpenAI GPT & Reasoning
  {
    match: /gpt-5.*nano/i,
    label: 'GPT-5 Nano ($0.05/$0.40)',
    inputPer1M: 0.05,
    cacheReadPer1M: 0.01,
    outputPer1M: 0.4,
  },
  {
    match: /gpt-5.*mini/i,
    label: 'GPT-5 Mini ($0.25/$2)',
    inputPer1M: 0.25,
    cacheReadPer1M: 0.025,
    outputPer1M: 2.0,
  },
  {
    match: /gpt-5/i,
    label: 'GPT-5 ($1.25/$10)',
    inputPer1M: 1.25,
    cacheReadPer1M: 0.13,
    outputPer1M: 10.0,
  },
  {
    match: /gpt-4\.1.*nano/i,
    label: 'GPT-4.1 Nano ($0.10/$0.40)',
    inputPer1M: 0.1,
    cacheReadPer1M: 0.025,
    outputPer1M: 0.4,
  },
  {
    match: /gpt-4\.1.*mini/i,
    label: 'GPT-4.1 Mini ($0.40/$1.60)',
    inputPer1M: 0.4,
    cacheReadPer1M: 0.1,
    outputPer1M: 1.6,
  },
  {
    match: /gpt-4\.1/i,
    label: 'GPT-4.1 ($2/$8)',
    inputPer1M: 2.0,
    cacheReadPer1M: 0.5,
    outputPer1M: 8.0,
  },
  {
    match: /\bo4-mini\b/i,
    label: 'o4-mini ($1.10/$4.40)',
    inputPer1M: 1.1,
    cacheReadPer1M: 0.275,
    outputPer1M: 4.4,
  },
  {
    match: /\bo3\b/i,
    label: 'o3 ($2/$8)',
    inputPer1M: 2.0,
    cacheReadPer1M: 0.5,
    outputPer1M: 8.0,
  },

  // Generic fallbacks by family
  {
    match: /gemini.*flash.*lite/i,
    label: 'Gemini Flash-Lite ($0.30/$2.50)',
    inputPer1M: 0.3,
    cacheReadPer1M: 0.03,
    outputPer1M: 2.5,
  },
  {
    match: /gemini.*flash/i,
    label: 'Gemini Flash ($0.75/$3.75)',
    inputPer1M: 0.75,
    cacheReadPer1M: 0.075,
    outputPer1M: 3.75,
  },
  {
    match: /gemini.*pro/i,
    label: 'Gemini Pro ($2/$12)',
    inputPer1M: 2.0,
    cacheReadPer1M: 0.2,
    outputPer1M: 12.0,
  },
];

const DEFAULT_PRICING = {
  label: 'Default estimate ($2/$10)',
  inputPer1M: 2.0,
  cacheReadPer1M: 0.2,
  outputPer1M: 10.0,
};

export function getPricingForModel(modelName = '', responseModel = '') {
  const combined = `${modelName} ${responseModel}`.trim();
  for (const entry of MODEL_PRICING) {
    if (entry.match.test(combined)) {
      return entry;
    }
  }
  return DEFAULT_PRICING;
}

export function estimateCost({ inputTokens = 0, cacheReadTokens = 0, outputTokens = 0 }, modelName = '', responseModel = '') {
  const p = getPricingForModel(modelName, responseModel);
  const inputCost = (inputTokens / 1_000_000) * p.inputPer1M;
  const cacheCost = (cacheReadTokens / 1_000_000) * p.cacheReadPer1M;
  const outputCost = (outputTokens / 1_000_000) * p.outputPer1M;
  return {
    inputCost,
    cacheCost,
    outputCost,
    totalCost: inputCost + cacheCost + outputCost,
    pricingTier: p.label,
  };
}

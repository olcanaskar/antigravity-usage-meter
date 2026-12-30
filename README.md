# Antigravity Usage

A **T3 Code-inspired** Antigravity UI plugin and local web dashboard for monitoring **total token usage**, **cache efficiency**, **model breakdown**, **official API-equivalent cost**, and **live quota limits** across all your Antigravity conversations.

![Antigravity Usage — Tokens View](assets/screenshot-tokens.png)

## Features

- **Side Panel + Localhost:** Automatically starts with Antigravity (`restart_policy: "always"`), renders natively inside the Antigravity side panel, and also serves `http://localhost:3847`.
- **Views & Keyboard Shortcuts:**
  - `T` — **Tokens:** Uncached Input, Cached Read (+ hit rate %), Thinking Output, and Response Output
  - `C` — **Cost:** Estimated API-equivalent cost using official Google Gemini, Anthropic Claude, and OpenAI pricing tables (plus estimated cache savings)
  - `L` — **Limits:** Live Antigravity quota groups, remaining percentages, and reset countdowns
  - `1`–`5` — **Timeframes:** `24h`, `7d`, `30d`, `90d`, `All`
  - `R` — **Refresh**
- **Interactive Stacked Bar Charts:** Hourly (`24h`) or daily stacked token & cost breakdown with hover tooltips.
- **Model Breakdown:** Per-model request count, input/cached/output/thinking tokens, cache hit rate, average TTFT, share bar, and estimated cost.
- **Conversation History & Detail Drawer:** Searchable and sortable list of all conversations with a slide-over per-request breakdown drawer and CSV export.
- **Zero Dependencies:** Pure Node.js (`>= 18`), HTML, CSS, and SVG — no build step or `npm install` required.

## More Views

### Estimated API Cost (`C`)
![Antigravity Usage — Cost View](assets/screenshot-cost.png)

### Live Quota Limits (`L`)
![Antigravity Usage — Limits View](assets/screenshot-limits.png)

## Install as an Antigravity Plugin

Clone directly into your Antigravity plugins directory:

```bash
git clone https://github.com/olcanaskar/antigravity-usage-meter.git ~/.gemini/config/plugins/usage-meter
```

Antigravity automatically discovers and starts the sidecar. Open it from the side panel's **Extensions** list or ask the agent to open **Antigravity Usage**.

## Run Standalone

```bash
npm start
```

Opens on `http://localhost:3847`.

## License

MIT

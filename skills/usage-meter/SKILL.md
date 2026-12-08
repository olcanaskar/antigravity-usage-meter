---
name: usage-meter
description: >-
  Open the Antigravity Usage dashboard showing total token usage (input,
  cached, output, thinking), model breakdown, official API-equivalent cost
  estimates, conversation history, and live quota limits. Use when the user
  asks for total token usage, API cost estimates, model breakdown, quota
  limits, or asks to open the Usage dashboard.
---

# Antigravity Usage

This plugin ships a sidecar-backed UI panel (also mirrored at `http://localhost:3847`) that aggregates token usage across all local Antigravity conversations.

## Open the panel

When the user asks to view total token usage, cost, or quota limits, emit this pill on its own line:

[Antigravity Usage](sidecar://usage-meter/usage-meter/)

## What it shows

- **Tokens (`T`):** Total tokens, uncached input, cached read (+ cache hit %), and output (thinking vs. response) across `24h`, `7d`, `30d`, `90d`, or `All`.
- **Cost (`C`):** API-equivalent cost estimates using official Google Gemini, Anthropic Claude, and OpenAI pricing tables, plus estimated cache savings.
- **Limits (`L`):** Live Antigravity quota groups, remaining percentages, and reset countdowns.
- **Model Breakdown & Conversations:** Per-model token/cost/TTFT breakdown, searchable conversation history, per-request detail drawer, and CSV export.

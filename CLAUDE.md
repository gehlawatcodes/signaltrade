# Signal Trade - Claude Code Integration

This project is designed to work as a skill within Claude Code, Codex, or any LLM CLI tool.

## Quick Start

```bash
cd ~/signal-trade
bun install
```

## Available Commands

| Command | Description |
|---------|-------------|
| `bun run trade "<input>"` | Process URL or text, extract theses, route to instruments |
| `bun run trade update` | Update P&L for all open trades |
| `bun run serve` | Start API server on port 3461 |
| `bun run status` | Show all open trades |
| `bun run status <id>` | Show single trade details |

## As a Claude Code Skill

When running within Claude Code, this tool leverages the LLM context for intelligent thesis extraction. The flow:

1. **User provides**: URL (tweet, YouTube, article) or raw text
2. **Extract**: Content is extracted via `scripts/extract.ts`
3. **Analyze**: LLM (you) analyzes the content for trading signals
4. **Route**: Theses are routed to instruments via `scripts/route.ts`
5. **Track**: Trades are saved to SQLite for P&L tracking

## Thesis Extraction Guidelines

When analyzing content for trading theses, identify:

1. **Direction**: bullish, bearish, or neutral
2. **Assets**: Which specific assets (BTC, ETH, SOL, etc.)
3. **Confidence**: How certain is the author (0-1 scale)
4. **Time Horizon**: intraday, short (days), medium (weeks), long (months+)
5. **Supporting Quotes**: Direct quotes that support the thesis

### Example Analysis

**Input**: "ETH looking strong here. The merge was successful, institutional adoption is accelerating. I'm accumulating below $2500. PT $5000 by end of year."

**Thesis**:
```json
{
  "direction": "bullish",
  "assets": ["ETH"],
  "confidence": 0.8,
  "time_horizon": "long",
  "supporting_quotes": ["accumulating below $2500", "PT $5000 by end of year"],
  "thesis_text": "Bullish on ETH with $5000 price target"
}
```

## Supported Venues

| Platform | Instrument Type | Use Case |
|----------|-----------------|----------|
| **Hyperliquid** | Perpetual futures | Crypto price exposure (long/short) |
| **Polymarket** | Prediction markets | Event-driven binary outcomes |
| **OKX OnchainOS** | Spot via DEX | Multi-chain token swaps |

## Routing Logic

1. **Crypto price thesis** → Prefer Hyperliquid perps (direct exposure)
2. **Event/catalyst thesis** → Prefer Polymarket (binary outcome)
3. **Token-specific thesis** → Consider OKX spot if no perp available

## Environment Variables

```bash
# OKX DEX Aggregator (optional - for spot pricing)
OKX_API_KEY=
OKX_SECRET_KEY=
OKX_API_PASSPHRASE=

# For enhanced extraction (optional)
X_BEARER_TOKEN=  # Twitter/X API for better tweet extraction
```

## API Server

Dashboard: http://localhost:3461

### Endpoints

| Method | Path | Description |
|--------|------|-------------|
| POST | `/process` | Process URL/text, returns run_id |
| GET | `/stream/:run_id` | SSE stream of processing events |
| GET | `/trades` | List all trades |
| GET | `/trades/:id` | Get trade with live P&L |
| POST | `/trades/:id/close` | Close a trade |
| GET | `/stats` | Trade statistics |

## Database

SQLite database at `signal-trade.db`:
- `trades` table: All tracked trades with P&L history

## File Structure

```
signal-trade/
├── api/server.ts          # HTTP + SSE server
├── scripts/
│   ├── trade.ts           # Main CLI entry point
│   ├── extract.ts         # Content extraction (YT, Twitter, articles)
│   ├── discover.ts        # Instrument discovery
│   ├── route.ts           # Thesis → instrument routing
│   ├── status.ts          # Trade status viewer
│   └── post.ts            # Save trade to DB
├── adapters/
│   ├── hyperliquid/       # Hyperliquid perps
│   ├── polymarket/        # Prediction markets
│   └── okx/               # OKX DEX aggregator
├── shared/
│   ├── thesis.ts          # Thesis extraction (keyword fallback)
│   ├── storage.ts         # SQLite persistence
│   ├── pricing.ts         # Price utilities
│   ├── pnl.ts             # P&L calculations
│   └── coingecko.ts       # Historical pricing
└── frontend/index.html    # Dashboard UI
```

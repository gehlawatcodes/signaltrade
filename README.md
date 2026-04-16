# Signal Trade Skill

An LLM-powered skill for Claude Code, Codex, and other AI coding assistants that extracts trading signals from unstructured content and routes them to executable instruments.

## Installation

```bash
claude skill install signal-trade https://github.com/sandeepgehlawat/signal-trade && claude /signal-trade onboarding
```

Or manual setup:

```bash
git clone https://github.com/sandeepgehlawat/signal-trade.git ~/signal-trade
cd ~/signal-trade
./setup.sh
```

## Usage

### With Claude Code

```
/signal-trade https://x.com/saylor/status/123
/signal-trade https://youtube.com/watch?v=abc123
/signal-trade "Bullish on ETH, expecting $5000 by Q2"
/signal-trade status
/signal-trade update
```

### CLI

```bash
# Extract signals from a tweet
bun run trade "https://x.com/someuser/status/123456"

# Extract from YouTube video
bun run trade "https://youtube.com/watch?v=abc123"

# Direct text input
bun run trade "Bullish on ETH, expecting $5000 by Q2"

# Check trade status
bun run status
bun run status <trade_id>

# Update P&L for all trades
bun run trade update
```

## What It Does

1. **Extract** - Pull content from URL (tweet, YouTube, article) or accept direct text
2. **Analyze** - LLM identifies trading theses with direction, assets, confidence
3. **Route** - Select best instrument from Hyperliquid, Polymarket, or OKX
4. **Execute** - Place orders (paper or live mode)
5. **Track** - Monitor P&L from author and posted prices

## Supported Sources

| Source | Method |
|--------|--------|
| Twitter/X | fxtwitter API |
| YouTube | yt-dlp transcripts |
| Articles | markdown.new |
| Text | Direct input |

## Supported Venues

| Venue | Instruments | Use Case |
|-------|-------------|----------|
| [Hyperliquid](https://hyperliquid.xyz) | Perpetual futures | Crypto price exposure |
| [Polymarket](https://polymarket.com) | Prediction markets | Event-driven outcomes |
| [OKX OnchainOS](https://web3.okx.com/onchainos) | Spot via DEX | Multi-chain swaps |

## Configuration

Copy `env.example` to `.env`:

```bash
# Trading Mode
PAPER_MODE=true          # Set to "false" for live trading

# Hyperliquid (perpetual futures)
HL_PRIVATE_KEY=          # API wallet private key

# Polymarket (prediction markets)
PM_PRIVATE_KEY=          # Polygon wallet private key
PM_FUNDER_ADDRESS=       # Your Polymarket profile address

# OKX DEX (spot swaps)
OKX_API_KEY=
OKX_SECRET_KEY=
OKX_API_PASSPHRASE=

# Optional
X_BEARER_TOKEN=          # Better Twitter extraction
```

## Example Output

```
=== Signal Trade ===

Step 1: Extracting content...
  Source type: twitter
  Title: Tweet by @cryptoanalyst

Step 2: Identifying trading theses...
  Found 1 thesis(es):
    - Bullish on ETH (bullish, 75% confidence)

Step 3: Routing to instruments...
  Routed to: ETH on hyperliquid
  Direction: long
  Current price: $3,245.50

=== Trade Saved ===
Trade ID: trade_abc123
```

## Project Structure

```
signal-trade/
├── scripts/
│   ├── trade.ts       # Main CLI entry point
│   ├── extract.ts     # Content extraction
│   ├── route.ts       # Thesis → instrument routing
│   └── status.ts      # Trade status viewer
├── adapters/
│   ├── hyperliquid/   # Perpetual futures
│   ├── polymarket/    # Prediction markets
│   └── okx/           # DEX aggregator
├── shared/
│   ├── thesis.ts      # Thesis extraction
│   ├── storage.ts     # SQLite persistence
│   ├── execute.ts     # Unified execution
│   └── pnl.ts         # P&L calculations
├── skills/
│   └── SKILL.md       # Claude Code skill definition
├── CLAUDE.md          # LLM instructions
└── setup.sh           # Installation script
```

## Prerequisites

- [Bun](https://bun.sh) runtime
- [yt-dlp](https://github.com/yt-dlp/yt-dlp) for YouTube (optional)

```bash
brew install yt-dlp  # macOS
```

## Related

- [Signal Trade Platform](https://github.com/sandeepgehlawat/signal-trade-platform) - Company website, feeds & pricing

## License

MIT

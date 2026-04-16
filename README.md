
<div align="center">

<h1>📈 Signal Trade</h1>

<p><b>Ideas → PNLs. Turn unstructured content into accountable trading positions.</b></p>

</div>

An LLM-powered skill for Claude Code, Codex, and other AI coding assistants. Paste a source, and the AI finds the trade, locks the price, and tracks it live. From "I had a feeling" to a verified track record.

---

## 🧠 Why We Built It

Every time viral news drops, your brain goes: _"there's a trade here."_ Then you open 4 tabs, check prices, and think about which asset is affected. By the time you figure it out, the edge is already gone. Even if you use AI to analyze a news link, once you close the tab, the insight is lost. No tracking. No P&L. No accountability. Just vibes.

**Signal Trade** changes this. It turns your AI agent into a trading co-pilot with memory and accountability. Working while you think, it spots the insight, captures the exact entry price, and monitors the thesis.

## ✨ Core Features

- **One Paste, Multiple Angles:** Automatically surfaces the right trade for any event across perps, spot, predictions, and DeFi.
    
- **Live Tracking & P&L:** Locks the entry price at the exact moment the author shared the insight. Tracks if your thesis was right.
    
- **Automated Execution:** Opt-in to automatically execute trades via connected exchanges.
    
- **Dual Modes:** Paper mode for practice and backtesting; Live mode when you are ready to deploy capital.
    

## 🏦 Agentic Wallet

Signal Trade relies on an autonomous execution layer to seamlessly route and execute trades across different chains and platforms.

- **Agentic Wallet Address:** `0x28d944f3058561b59ed409259b056b8d867b23b4`
    

## 🔌 Supported Integrations

### Content Sources

| **Source**      | **Method**           |
| --------------- | -------------------- |
| **Twitter / X** | `fxtwitter` API      |
| **YouTube**     | `yt-dlp` transcripts |
| **Articles**    | `markdown`           |
| **Raw Text**    | Direct input parsing |

### Trading Venues

| **Venue**                                   | **Instruments**    | **Use Case**          |
| ------------------------------------------- | ------------------ | --------------------- |
| **[Hyperliquid](https://hyperliquid.xyz/)** | Perpetual futures  | Crypto price exposure |
| **[Polymarket](https://polymarket.com/)**   | Prediction markets | Event-driven outcomes |
| **[OKX](https://web3.okx.com/onchainos)**   | Spot via DEX       | Swaps                 |

---

## 🛠️ How It Works

1. **Extract:** Pull content from a URL (Tweet, video, article) or accept plain text.
    
2. **Analyze:** The LLM identifies the trading theses, including direction (long/short), target assets, and confidence level.
    
3. **Route:** Selects the optimal instrument from Hyperliquid, Polymarket, or OKX.
    
4. **Execute:** Places orders automatically (via Paper or Live mode).
    
5. **Track:** Monitors P&L continuously from author and posted prices.
    

---

## 🚀 Installation & Setup

**Prerequisites:** * [Bun](https://bun.sh/) runtime installed.

- `yt-dlp` installed (optional, for YouTube parsing: `brew install yt-dlp`).
    

### Option 1: Claude Code Quick Install

Bash

```
claude skill install signal-trade https://github.com/gehlawatcodes/signaltrade && claude /signal-trade onboarding
```

### Option 2: Manual Setup

Bash

```
git clone https://github.com/gehlawatcodes/signaltrade.git ~/signaltrade
cd ~/signaltrade
./setup.sh
```

---

## ⚙️ Configuration

Copy `env.example` to `.env` and configure your keys:

Code snippet

```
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

# Optional Extraction Improvements
X_BEARER_TOKEN=          # Better Twitter extraction
```

---

## 💻 Usage

Signal Trade can be used directly through your AI agent or via the CLI.

### Agentic Commands (Claude Code)

Plaintext

```
/signal-trade https://x.com/saylor/status/123
/signal-trade https://youtube.com/watch?v=abc123
/signal-trade "Bullish on ETH, expecting $5000 by Q2"
/signal-trade status
/signal-trade update
```

### CLI Commands

Bash

```
# Extract signals from a URL
bun run trade "https://x.com/someuser/status/123456"

# Direct text input
bun run trade "Bullish on ETH, expecting $5000 by Q2"

# Check trade status
bun run status
bun run status <trade_id>

# Update P&L for all active trades
bun run trade update
```

### Example Output

Plaintext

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

## 📂 Project Architecture

Plaintext

```
signaltrade/
├── scripts/
│   ├── trade.ts       # Main CLI entry point
│   ├── extract.ts     # Content extraction logic
│   ├── route.ts       # Thesis → instrument routing
│   └── status.ts      # Trade status viewer
├── adapters/
│   ├── hyperliquid/   # Perpetual futures integration
│   ├── polymarket/    # Prediction markets integration
│   └── okx/           # DEX aggregator integration
├── shared/
│   ├── thesis.ts      # LLM Thesis extraction
│   ├── storage.ts     # SQLite persistence
│   ├── execute.ts     # Unified execution layer
│   └── pnl.ts         # P&L calculation engines
├── skills/
│   └── SKILL.md       # Claude Code skill definition
├── CLAUDE.md          # Core LLM instructions
└── setup.sh           # Installation script
```

<div align="center"> <h3>Stop missing entries. Turn your AI into a trading co-pilot with memory.</h3> <p>If you've ever said <i>"I knew that was a trade"</i> — now you can prove it.</p> <p><b><a href="[https://github.com/gehlawatcodes/signaltrade](https://github.com/gehlawatcodes/signaltrade)">Start Using Signal Trade Today</a></b></p> </div>

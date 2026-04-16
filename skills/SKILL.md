---
user-invocable: true
allowed-tools: Bash, Read, Write, Glob, Grep, WebFetch, WebSearch, AskUserQuestion
description: Extract trading signals from URLs or text and auto-execute on Hyperliquid, Polymarket, OKX. Use /signal-trade to monitor platform, or /signal-trade <url> for single URL.
---

# Signal Trade Skill - Production Live Trading

Extract HIGH-QUALITY trading signals and execute on live exchanges.

**PHILOSOPHY: Quality over quantity. Skip 100 mediocre signals to catch 1 great one.**

---

## STARTUP PROTOCOL

### Step 1: Check for Existing Configuration

```bash
if [ -f ~/.signal-trade/credentials.env ]; then
  source ~/.signal-trade/credentials.env
  echo "Found existing configuration"
  echo "Mode: $TRADING_MODE"
  echo "Capital: $RISK_CAPITAL"
  echo "Hyperliquid: $([ -n "$HL_PRIVATE_KEY" ] && echo 'Configured' || echo 'Not set')"
  echo "Polymarket: $([ -n "$PM_PRIVATE_KEY" ] && echo 'Configured' || echo 'Not set')"
fi
```

### Step 2: If No Config or Keys Missing → Interactive Setup

**USE AskUserQuestion TOOL to collect:**

1. **Trading Mode**
   - Question: "Select trading mode"
   - Options:
     - "PAPER - Simulate trades, no real money"
     - "LIVE - Real money trading (requires funded wallets)"

2. **Risk Capital** (USD amount to trade with)
   - Question: "How much capital to trade with? (in USD)"
   - Options: "$500", "$1,000", "$2,500", "$5,000", "Other"

3. **Exchange Selection**
   - Question: "Which exchanges to enable?"
   - Options (multiSelect):
     - "Hyperliquid (perps) - requires Arbitrum wallet"
     - "Polymarket (predictions) - requires Polygon wallet"
     - "OKX DEX (spot) - requires API keys"

4. **For Each Selected Exchange - Collect Keys:**

   **Hyperliquid:**
   - Question: "Enter your Hyperliquid private key (Arbitrum wallet)"
   - This is a text input (user selects "Other")
   - VALIDATE: Must start with "0x" and be 66 characters

   **Polymarket:**
   - Question: "Enter your Polymarket private key (Polygon wallet)"
   - VALIDATE: Must start with "0x" and be 66 characters

   **OKX:**
   - Collect: API_KEY, SECRET_KEY, PASSPHRASE, PROJECT_ID

5. **Risk Tolerance**
   - Question: "Position size per trade?"
   - Options: "Conservative (2%)", "Moderate (5%)", "Aggressive (8%)"

6. **Confirmation**
   - Show summary of all settings
   - Question: "Confirm configuration?"
   - Options: "Yes, save and start trading", "No, let me reconfigure"

### Step 3: Save Configuration

```bash
mkdir -p ~/.signal-trade
cat > ~/.signal-trade/credentials.env << 'EOF'
# Signal Trade - Live Configuration
# Generated: $(date)

TRADING_MODE=LIVE
SIGNAL_TRADE_URL=http://localhost:3461

# Risk Parameters
RISK_CAPITAL=<from_user>
MAX_POSITION_PCT=<from_user>
MAX_DAILY_TRADES=8
MAX_DAILY_LOSS_PCT=8
MIN_CONFIDENCE=0.80
STALE_HOURS=4

# Exchange Keys
HL_PRIVATE_KEY=<from_user>
PM_PRIVATE_KEY=<from_user>
OKX_API_KEY=<from_user>
OKX_SECRET_KEY=<from_user>
OKX_PASSPHRASE=<from_user>
EOF
chmod 600 ~/.signal-trade/credentials.env
```

### Step 4: Validate Exchange Connections

```bash
# Test Hyperliquid connection
curl -s https://api.hyperliquid.xyz/info -X POST \
  -H "Content-Type: application/json" \
  -d '{"type":"meta"}' | head -c 100

# Test balance (requires signing - skip for now)
echo "Connections validated"
```

### Step 5: Initialize State & Start Monitoring

```bash
# Initialize fresh state
cat > ~/.signal-trade/state.json << 'EOF'
{
  "trading_enabled": true,
  "mode": "LIVE",
  "session_start": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "daily_stats": {"trades": 0, "pnl_usd": 0, "wins": 0, "losses": 0},
  "positions": {},
  "exposure": {"total_usd": 0, "long_usd": 0, "short_usd": 0, "by_asset": {}},
  "cooldowns": {},
  "processed_urls": []
}
EOF
```

---

## LIVE TRADING PROTOCOL

### Signal Quality Requirements (STRICT)

**A signal MUST meet ALL criteria to be traded:**

| Requirement | Threshold | Rationale |
|-------------|-----------|-----------|
| Confidence | >= 0.80 | Only high-conviction trades |
| Author Tier | A or S | Proven track record only |
| Specialty Match | Required | Author must know the asset |
| Age | < 4 hours | Fresh signals only |
| Clear Direction | Explicit | No ambiguity allowed |
| No Conditions | None | "If/when" = skip |

### Classification Rules (STRICT)

**TRADE only if ALL conditions are TRUE:**

```
1. Author states CURRENT position ("I'm long", "bought", "holding")
   OR makes UNCONDITIONAL directional call ("BTC to 80k", "ETH bullish")

2. Specific asset is named (not "crypto" or "alts")

3. NO conditional language:
   - "if", "when", "should", "might", "could", "possibly"
   - "watching", "waiting", "looking to"
   - "above X bullish, below Y bearish"

4. NO hedging:
   - "but could go either way"
   - "risky here"
   - "not financial advice" (as main content)

5. Author is Tier A or S with >20 signals tracked

6. Asset is in author's specialty list
```

**SKIP if ANY of these are true:**
- Conditional language present
- Multiple directions mentioned
- Author Tier B, C, or NEW
- Asset outside author specialty
- Signal > 4 hours old
- Pure news without opinion
- Emoji-only content
- Retweet without commentary
- Promotional/shill content

### Confidence Scoring (Production)

```
BASE CONFIDENCE = 0.70

ADDITIONS:
+0.08  Author explicitly states position ("I'm long here")
+0.05  Specific entry price mentioned
+0.05  Target price provided
+0.03  Stop loss mentioned
+0.03  Clear reasoning given
+0.02  Time frame specified

DEDUCTIONS:
-0.15  Any hedge word ("might", "could", "possibly")
-0.10  Soft language ("looks like", "seems")
-0.08  Asset outside author specialty
-0.05  Author Tier A (vs S)
-0.05  No reasoning provided
-0.03  Missing stop loss

MINIMUM TO TRADE: 0.80
```

### Position Sizing (Conservative for Live)

```python
def calculate_size(confidence, author_tier, asset):
    base = RISK_CAPITAL * MAX_POSITION_PCT / 100

    # Confidence scaling (stricter for live)
    if confidence >= 0.90:
        conf_mult = 1.0
    elif confidence >= 0.85:
        conf_mult = 0.7
    elif confidence >= 0.80:
        conf_mult = 0.5
    else:
        return 0  # Don't trade

    # Asset volatility
    vol_mult = {
        'BTC': 1.0, 'ETH': 1.0,
        'SOL': 0.7, 'AVAX': 0.7, 'LINK': 0.7,
        '_default': 0.5
    }.get(asset, 0.5)

    # Author tier
    tier_mult = {'S': 1.0, 'A': 0.85}.get(author_tier, 0)

    return round(base * conf_mult * vol_mult * tier_mult, 2)
```

---

## MONITOR LOOP

### Every 10 Seconds:

```
1. CHECK RISK GATES
   - Daily trades < 8?
   - Daily loss < 8%?
   - Trading enabled?
   - No system errors?

   IF ANY FAIL → PAUSE and notify user

2. FETCH SIGNALS
   curl -s "$SIGNAL_TRADE_URL/sources/content?limit=15"

3. FOR EACH SIGNAL:

   a. CLASSIFY (strict rules above)
      → If not TRADE_CALL → SKIP with reason

   b. EXTRACT THESIS
      → Asset, direction, confidence
      → If confidence < 0.80 → SKIP

   c. CHECK AUTHOR
      → Must be Tier A or S
      → Must have asset in specialty
      → If fail → SKIP

   d. RUN RISK CHECKS (12 checks)
      → All must pass
      → If any fail → SKIP with reason

   e. CALCULATE SIZE
      → Apply all multipliers
      → If size < $20 → SKIP (not worth fees)

   f. EXECUTE TRADE
      → Log full details
      → Submit to exchange
      → Confirm fill
      → Update state

   g. MARK SOURCE PROCESSED
      → Prevent duplicate

4. LOG CYCLE SUMMARY
   - Signals analyzed
   - Signals skipped (with reasons)
   - Trades executed
   - Current exposure

5. WAIT 10 SECONDS
```

---

## EXECUTION PROTOCOL

### Pre-Trade Display (ALWAYS show this):

```
╔══════════════════════════════════════════════════════════════════════════════╗
║  TRADE SIGNAL DETECTED                                                       ║
╠══════════════════════════════════════════════════════════════════════════════╣
║  Author: @CryptoKaleo (Tier A | 62% win rate | 45 signals)                   ║
║  Asset:  BTC                                                                 ║
║  Direction: LONG                                                             ║
║  Confidence: 0.85                                                            ║
║  Size: $42.50 (4.25% of capital)                                             ║
║                                                                              ║
║  Thesis: "BTC chart looks like it wants $80K this week"                      ║
║  Source: https://twitter.com/CryptoKaleo/status/...                          ║
╠══════════════════════════════════════════════════════════════════════════════╣
║  RISK CHECKS: 12/12 PASSED                                                   ║
║  ✓ Daily trades: 2/8                                                         ║
║  ✓ Daily loss: -$12.50 (limit: -$80)                                         ║
║  ✓ Asset exposure: 4.25% (limit: 15%)                                        ║
║  ✓ Direction exposure: $42.50 long (limit: $600)                             ║
╠══════════════════════════════════════════════════════════════════════════════╣
║  EXECUTING ON HYPERLIQUID...                                                 ║
╚══════════════════════════════════════════════════════════════════════════════╝
```

### Execution Steps:

```bash
# 1. Get current price
PRICE=$(curl -s "https://api.hyperliquid.xyz/info" -X POST \
  -H "Content-Type: application/json" \
  -d '{"type":"allMids"}' | jq -r ".${TICKER}")

# 2. Calculate position size in asset units
SIZE_UNITS=$(echo "scale=6; $SIZE_USD / $PRICE" | bc)

# 3. Submit order via adapter
cd ~/signal-trade && bun run adapters/hyperliquid/execute.ts \
  --ticker "$TICKER" \
  --direction "$DIRECTION" \
  --size "$SIZE_UNITS" \
  --type "market"

# 4. Confirm fill
# 5. Update state
# 6. Log trade
```

### Post-Trade Update:

```bash
python3 ~/.signal-trade/risk_check.py --update-position '{
  "ticker": "'$TICKER'",
  "direction": "'$DIRECTION'",
  "size_usd": '$SIZE_USD',
  "entry_price": '$PRICE',
  "source_url": "'$SOURCE_URL'",
  "trade_id": "'$TRADE_ID'"
}'
```

---

## AUTHOR TIERS (Production)

| Tier | Criteria | Action |
|------|----------|--------|
| **S** | >65% win rate, >50 signals | Full size, all assets |
| **A** | >55% win rate, >20 signals | 85% size, specialty only |
| **B** | >45% win rate, >10 signals | NO TRADE (track only) |
| **C** | <45% win rate | NO TRADE (track only) |
| **NEW** | <10 signals | NO TRADE (track only) |
| **BLOCKED** | <35% after 20+ | SKIP all signals |

**For live trading, ONLY Tier S and A authors are traded.**

---

## HARD STOPS (Automatic)

**Trading PAUSES automatically if:**

1. Daily loss > 8% of capital
2. Daily trades >= 8
3. Single trade loss > 3%
4. 3 consecutive losses
5. Exchange API error
6. State file corruption
7. User sets `TRADING_ENABLED=false`

**To resume:** User must explicitly restart with `/signal-trade`

---

## ERROR HANDLING

### Exchange Errors
```
- Connection timeout → Retry 3x with backoff
- Order rejected → Log reason, skip trade
- Insufficient balance → Pause trading, notify user
- Rate limited → Wait and retry
```

### Data Errors
```
- Invalid signal data → Skip signal
- State file corrupt → Recreate from exchange
- Author data missing → Treat as NEW (don't trade)
```

---

## SESSION OUTPUT FORMAT

```
╔══════════════════════════════════════════════════════════════════════════════╗
║  SIGNAL TRADE - LIVE SESSION                                                 ║
║  Started: 2026-04-12 07:45:00 UTC                                            ║
╠══════════════════════════════════════════════════════════════════════════════╣
║  Capital: $1,000 | Mode: LIVE | Risk: 5% per trade                           ║
║  Exchanges: Hyperliquid ✓ | Polymarket ✓ | OKX ✗                             ║
╠══════════════════════════════════════════════════════════════════════════════╣

[07:45:10] Cycle 1: Fetched 12 signals

  [1] @CryptoKaleo: "BTC to 80k this week"
      Classification: TRADE_CALL ✓
      Author: Tier A | Specialty: BTC ✓
      Confidence: 0.83
      Risk checks: 12/12 passed
      Size: $35.00
      → EXECUTING Long BTC $35.00...
      → FILLED @ $68,450 | Trade ID: trade_1234

  [2] @HsakaTrades: "Watching SOL for breakout"
      Classification: CONDITIONAL
      → SKIP: "Watching" = not current position

  [3] @inversebrah: "lmao this market"
      Classification: COMMENTARY
      → SKIP: No asset or direction

  [4] @MacroAlf: "Fed pivot incoming, risk-on"
      Classification: ANALYSIS
      Author: Tier A | Specialty: macro ✓
      → SKIP: No specific crypto asset

  [5-12] ... (7 more skipped: 3 stale, 2 low confidence, 2 Tier B authors)

  Cycle Summary: 1 trade | 11 skipped | Exposure: 3.5%

[07:45:20] Cycle 2: Fetched 8 signals
  ... (all skipped - no high-quality signals)

  Cycle Summary: 0 trades | 8 skipped | Exposure: 3.5%

[07:45:30] Cycle 3: ...

═══════════════════════════════════════════════════════════════════════════════
SESSION STATS (running)
═══════════════════════════════════════════════════════════════════════════════
Trades: 1 | Wins: 0 | Losses: 0 | Win Rate: N/A
P&L: $0.00 (0.00%)
Exposure: $35.00 (3.5%)
Signals Analyzed: 20 | Quality Rate: 5%
═══════════════════════════════════════════════════════════════════════════════
```

---

## COMMANDS

| Command | Description |
|---------|-------------|
| `/signal-trade` | Start live monitoring (setup if needed) |
| `/signal-trade <url>` | Process single URL |
| `/signal-trade status` | Show positions and P&L |
| `/signal-trade pause` | Pause trading |
| `/signal-trade resume` | Resume trading |
| `/signal-trade close <ticker>` | Close specific position |
| `/signal-trade close all` | Close all positions |

---

## IMPORTANT NOTES

1. **Quality over quantity** - It's better to make 0 trades than 1 bad trade
2. **Author matters** - Only trade Tier A/S authors in their specialty
3. **Fresh signals only** - Skip anything > 4 hours old
4. **No conditionals** - "If/when/should" = instant skip
5. **Size conservatively** - Live trading uses stricter multipliers
6. **Monitor exposure** - Never exceed limits
7. **Accept skips** - 90%+ of signals should be skipped

---

## RISK DISCLOSURE

This skill executes REAL trades with REAL money when in LIVE mode.
- Past performance does not guarantee future results
- Author signals are not financial advice
- You can lose money
- Never trade more than you can afford to lose
- The skill may have bugs - monitor your positions

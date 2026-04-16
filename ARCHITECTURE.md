# Signal Trade Architecture

## Overview

Signal Trade is an AI-powered trading signal extraction platform that transforms unstructured content (tweets, videos, articles) into actionable trade ideas with instrument routing and P&L tracking.

## Core Workflow

```
┌─────────────┐    ┌─────────────┐    ┌─────────────┐    ┌─────────────┐    ┌─────────────┐
│   EXTRACT   │ -> │   ANALYZE   │ -> │   DISCOVER  │ -> │    ROUTE    │ -> │    POST     │
│   Content   │    │   Theses    │    │ Instruments │    │  Best Match │    │   Trades    │
└─────────────┘    └─────────────┘    └─────────────┘    └─────────────┘    └─────────────┘
```

### Step 1: Extract
- Classify input as URL or text
- Extract content from supported sources:
  - **YouTube**: yt-dlp for transcripts + metadata
  - **Twitter/X**: fxtwitter → vxtwitter fallback chain
  - **Articles**: markdown.new → raw HTML fallback
  - **Text**: Direct passthrough

### Step 2: Analyze
- Identify 1-5 tradeable theses per source
- Extract supporting quotes with attribution
- Determine direction (bullish/bearish/neutral)
- Assign confidence scores

### Step 3: Discover
- Search trading venues for matching instruments
- Query multiple platforms in parallel:
  - **Hyperliquid**: Perpetual futures
  - **Polymarket**: Prediction markets
  - **OKX OnchainOS**: Spot via DEX aggregation
- Rank matches by relevance (direct > proxy > lateral)

### Step 4: Route
- Select best instrument for each thesis
- Lock author price (at publication time)
- Lock posted price (at Signal Trade time)
- Build derivation chain explaining the connection

### Step 5: Post
- Create structured trade posts
- Track P&L from both price points
- Generate shareable trade cards

## Data Models

### Source
```typescript
interface ExtractedSource {
  url: string;
  source_type: "youtube" | "twitter" | "article" | "pdf" | "screenshot" | "text";
  title?: string;
  author?: string;
  author_handle?: string;
  publish_date?: string;
  text: string;
  word_count?: number;
}
```

### Thesis
```typescript
interface Thesis {
  id: string;
  thesis_text: string;
  direction: "bullish" | "bearish" | "neutral";
  horizon?: string;
  confidence: number; // 0-1
  supporting_quotes: Quote[];
  keywords?: string[];
  status: "saved" | "routing" | "routed" | "dropped" | "posted";
}
```

### Route Evidence
```typescript
interface RouteEvidence {
  thesis_id: string;
  routed_ticker: string;
  platform: "hyperliquid" | "polymarket" | "okx";
  direction: "long" | "short" | "yes" | "no";
  trade_type: "direct" | "derived" | "proxy";
  author_price?: number;
  posted_price?: number;
  derivation: Derivation;
}
```

### Derivation
```typescript
interface Derivation {
  headline_quote: string;      // Max 120 chars
  explanation: string;
  steps: DerivationStep[];     // Each step max 70 chars
  candidate_comparison?: CandidateComparison[];
}
```

## P&L Tracking

Two measurement lenses:

1. **Author P&L**: Performance since the source was published
   - Measures thesis quality/timing of original author

2. **Posted P&L**: Performance since posted to Signal Trade
   - Measures platform execution timing

### Calculation

```typescript
// For prediction markets (Polymarket)
pnl = ((currentPrice - basePrice) / basePrice) * 100

// For futures/spots (Hyperliquid, OKX)
// Long: profit when price rises
// Short: profit when price falls
pnl = direction === "long"
  ? ((currentPrice - basePrice) / basePrice) * 100
  : ((basePrice - currentPrice) / basePrice) * 100
```

## Venue Adapters

Each venue implements the `VenueAdapter` interface:

```typescript
interface VenueAdapter {
  platform: Platform;
  searchInstruments(query: string): Promise<InstrumentMatch[]>;
  validateTicker(ticker: string): Promise<boolean>;
  getCurrentPrice(ticker: string): Promise<number | null>;
  getHistoricalPrice(ticker: string, timestamp: string): Promise<number | null>;
  getInstrumentDetails(ticker: string): Promise<InstrumentDetails | null>;
}
```

### Hyperliquid
- API: `https://api.hyperliquid.xyz/info`
- Features: Perpetual futures, up to 50x leverage
- Pricing: Real-time via allMids endpoint

### Polymarket
- API: `https://gamma-api.polymarket.com`
- Features: Binary prediction markets
- Pricing: Outcome probabilities (0-1)

### OKX OnchainOS
- API: `https://www.okx.com/api/v5/dex/aggregator`
- Features: Multi-chain DEX aggregation
- Pricing: Quote via DEX aggregator

## Directory Structure

```
signal-trade/
├── adapters/
│   ├── hyperliquid/    # HL perpetual futures adapter
│   ├── polymarket/     # Prediction market adapter
│   └── okx/            # OKX OnchainOS adapter
├── scripts/
│   ├── trade.ts        # Main CLI entry point
│   ├── extract.ts      # Content extraction
│   ├── discover.ts     # Instrument discovery
│   └── route.ts        # Thesis routing
├── shared/
│   ├── pnl.ts          # P&L calculations
│   └── pricing.ts      # Price utilities
├── types/
│   └── index.ts        # TypeScript definitions
├── package.json
├── env.example
└── ARCHITECTURE.md
```

## Extension Points

### Adding a New Venue
1. Create adapter in `adapters/<venue>/index.ts`
2. Implement `VenueAdapter` interface
3. Add to discovery search in `scripts/discover.ts`
4. Update types in `types/index.ts`

### Adding a New Source Type
1. Add classifier pattern in `scripts/extract.ts`
2. Implement extraction function
3. Update source type union in types

### LLM Integration
The `extractThesesFromText` function in `scripts/trade.ts` is designed for LLM integration. Replace the placeholder keyword-based extraction with:

```typescript
async function extractThesesFromText(source: ExtractedSource): Promise<Thesis[]> {
  const response = await anthropic.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 4096,
    messages: [{
      role: "user",
      content: `Analyze this content and extract 1-5 tradeable theses...`
    }]
  });
  // Parse response into Thesis[]
}
```

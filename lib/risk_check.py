#!/usr/bin/env python3
"""
Signal Trade - Institutional Risk Check

Usage:
  python3 risk_check.py --check-trade '{"ticker":"BTC","direction":"long","confidence":0.75}'
  python3 risk_check.py --get-state
  python3 risk_check.py --update-position '{"ticker":"BTC","direction":"long","size_usd":50}'
  python3 risk_check.py --check-author "CryptoKaleo"
  python3 risk_check.py --check-duplicate "https://twitter.com/..."
"""

import json
import os
import sys
from datetime import datetime, timedelta
from pathlib import Path

# =============================================================================
# CONFIGURATION
# =============================================================================

CONFIG_DIR = Path.home() / ".signal-trade"
STATE_FILE = CONFIG_DIR / "state.json"
AUTHORS_FILE = CONFIG_DIR / "authors.json"
CREDENTIALS_FILE = CONFIG_DIR / "credentials.env"

# Default risk parameters (overridden by credentials.env)
# LIVE TRADING DEFAULTS - Conservative
DEFAULTS = {
    "RISK_CAPITAL": 1000,
    "MAX_POSITION_PCT": 5,
    "MAX_DAILY_TRADES": 8,          # Strict: max 8 trades/day
    "MAX_DAILY_LOSS_PCT": 8,        # Strict: stop at 8% daily loss
    "MAX_SINGLE_ASSET_PCT": 15,
    "MAX_DIRECTION_PCT": 60,
    "MAX_CORRELATED_PCT": 30,
    "MIN_CONFIDENCE": 0.80,         # LIVE: Require 80%+ confidence
    "STALE_HOURS": 4,               # LIVE: Only trade fresh signals
    "COOLDOWN_MINUTES": 30,
    "MIN_AUTHOR_TIER": "A",         # LIVE: Only Tier A or S
    "REQUIRE_SPECIALTY": True,      # LIVE: Author must know the asset
    "MAX_CONSECUTIVE_LOSSES": 3,    # Stop after 3 losses in a row
}

# Correlation groups - assets that move together
CORRELATION_GROUPS = {
    "btc_ecosystem": ["BTC", "WBTC"],
    "eth_ecosystem": ["ETH", "STETH", "WETH"],
    "l1_alts": ["SOL", "AVAX", "ADA", "DOT"],
    "l2s": ["ARB", "OP", "MATIC", "BASE"],
    "defi_blue": ["LINK", "AAVE", "UNI", "MKR"],
    "memes": ["DOGE", "SHIB", "PEPE", "WIF"],
}

# Volatility multipliers for position sizing
VOLATILITY_MULT = {
    "BTC": 1.0,
    "ETH": 1.0,
    "SOL": 0.8,
    "AVAX": 0.8,
    "LINK": 0.8,
    "ARB": 0.7,
    "OP": 0.7,
    # Default for unknown assets
    "_default_large": 0.6,
    "_default_mid": 0.5,
    "_default_small": 0.4,
}


# =============================================================================
# HELPERS
# =============================================================================

def load_credentials():
    """Load risk parameters from credentials.env"""
    config = DEFAULTS.copy()

    if CREDENTIALS_FILE.exists():
        with open(CREDENTIALS_FILE) as f:
            for line in f:
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    key, value = line.split("=", 1)
                    key = key.strip()
                    value = value.strip()
                    if key in config:
                        try:
                            config[key] = float(value) if "." in value else int(value)
                        except ValueError:
                            pass

    return config


def load_state():
    """Load current trading state"""
    if STATE_FILE.exists():
        with open(STATE_FILE) as f:
            return json.load(f)
    return {
        "trading_enabled": True,
        "last_reset": datetime.utcnow().isoformat() + "Z",
        "daily_stats": {"trades": 0, "pnl_usd": 0, "wins": 0, "losses": 0},
        "positions": {},
        "exposure": {"total_usd": 0, "long_usd": 0, "short_usd": 0, "by_asset": {}},
        "cooldowns": {},
        "processed_urls": [],
        "blocked_authors": [],
    }


def save_state(state):
    """Save trading state"""
    with open(STATE_FILE, "w") as f:
        json.dump(state, f, indent=2)


def load_authors():
    """Load author tracking data"""
    if AUTHORS_FILE.exists():
        with open(AUTHORS_FILE) as f:
            return json.load(f)
    return {}


def save_authors(authors):
    """Save author tracking data"""
    with open(AUTHORS_FILE, "w") as f:
        json.dump(authors, f, indent=2)


def get_correlation_group(ticker):
    """Get the correlation group for an asset"""
    for group, assets in CORRELATION_GROUPS.items():
        if ticker.upper() in assets:
            return group
    return None


def get_volatility_mult(ticker):
    """Get volatility multiplier for position sizing"""
    return VOLATILITY_MULT.get(ticker.upper(), VOLATILITY_MULT["_default_mid"])


# =============================================================================
# RISK CHECKS
# =============================================================================

def check_trade(trade_data):
    """
    Full risk validation for a proposed trade.
    Returns: {"approved": bool, "checks": [...], "size_usd": float, "reason": str}
    """
    config = load_credentials()
    state = load_state()
    authors = load_authors()

    ticker = trade_data.get("ticker", "").upper()
    direction = trade_data.get("direction", "").lower()
    confidence = float(trade_data.get("confidence", 0))
    author = trade_data.get("author", "")
    source_url = trade_data.get("source_url", "")

    checks = []
    approved = True
    reason = None

    # ==========================================================================
    # CHECK 1: Trading enabled
    # ==========================================================================
    if not state.get("trading_enabled", True):
        checks.append({"name": "trading_enabled", "passed": False, "detail": "Trading is disabled"})
        return {"approved": False, "checks": checks, "size_usd": 0, "reason": "Trading disabled (kill switch)"}
    checks.append({"name": "trading_enabled", "passed": True, "detail": "Trading enabled"})

    # ==========================================================================
    # CHECK 2: Daily trade limit
    # ==========================================================================
    daily_trades = state.get("daily_stats", {}).get("trades", 0)
    max_trades = config["MAX_DAILY_TRADES"]
    if daily_trades >= max_trades:
        checks.append({"name": "daily_trades", "passed": False, "detail": f"{daily_trades}/{max_trades}"})
        return {"approved": False, "checks": checks, "size_usd": 0, "reason": f"Daily trade limit reached ({daily_trades}/{max_trades})"}
    checks.append({"name": "daily_trades", "passed": True, "detail": f"{daily_trades}/{max_trades}"})

    # ==========================================================================
    # CHECK 3: Daily loss limit
    # ==========================================================================
    daily_pnl = state.get("daily_stats", {}).get("pnl_usd", 0)
    max_loss = config["RISK_CAPITAL"] * config["MAX_DAILY_LOSS_PCT"] / 100
    if daily_pnl < -max_loss:
        checks.append({"name": "daily_loss", "passed": False, "detail": f"${daily_pnl:.2f} (limit: -${max_loss:.2f})"})
        return {"approved": False, "checks": checks, "size_usd": 0, "reason": f"Daily loss limit exceeded (${daily_pnl:.2f})"}
    checks.append({"name": "daily_loss", "passed": True, "detail": f"${daily_pnl:.2f} (limit: -${max_loss:.2f})"})

    # ==========================================================================
    # CHECK 3b: Consecutive losses limit
    # ==========================================================================
    consecutive_losses = state.get("daily_stats", {}).get("consecutive_losses", 0)
    max_consecutive = config.get("MAX_CONSECUTIVE_LOSSES", 3)
    if consecutive_losses >= max_consecutive:
        checks.append({"name": "consecutive_losses", "passed": False, "detail": f"{consecutive_losses} losses in a row (limit: {max_consecutive})"})
        return {"approved": False, "checks": checks, "size_usd": 0, "reason": f"Consecutive loss limit reached ({consecutive_losses} in a row)"}
    checks.append({"name": "consecutive_losses", "passed": True, "detail": f"{consecutive_losses}/{max_consecutive} consecutive losses"})

    # ==========================================================================
    # CHECK 4: Minimum confidence
    # ==========================================================================
    min_conf = config["MIN_CONFIDENCE"]
    if confidence < min_conf:
        checks.append({"name": "confidence", "passed": False, "detail": f"{confidence:.2f} < {min_conf}"})
        return {"approved": False, "checks": checks, "size_usd": 0, "reason": f"Confidence too low ({confidence:.2f} < {min_conf})"}
    checks.append({"name": "confidence", "passed": True, "detail": f"{confidence:.2f} >= {min_conf}"})

    # ==========================================================================
    # CHECK 5: Author not blocked
    # ==========================================================================
    blocked = state.get("blocked_authors", [])
    if author.lower() in [a.lower() for a in blocked]:
        checks.append({"name": "author_blocked", "passed": False, "detail": f"{author} is blocked"})
        return {"approved": False, "checks": checks, "size_usd": 0, "reason": f"Author {author} is blocked"}

    # Check author tier - LIVE MODE requires Tier A or S
    author_data = authors.get(author, {})
    author_tier = author_data.get("tier", "NEW")
    author_specialties = author_data.get("specialties", [])
    min_tier = config.get("MIN_AUTHOR_TIER", "A")

    tier_order = {"S": 0, "A": 1, "B": 2, "C": 3, "NEW": 4, "BLOCKED": 5}

    if author_tier == "BLOCKED":
        checks.append({"name": "author_tier", "passed": False, "detail": f"{author} tier=BLOCKED"})
        return {"approved": False, "checks": checks, "size_usd": 0, "reason": f"Author {author} has BLOCKED tier"}

    if tier_order.get(author_tier, 5) > tier_order.get(min_tier, 1):
        checks.append({"name": "author_tier", "passed": False, "detail": f"{author} tier={author_tier} (need {min_tier}+)"})
        return {"approved": False, "checks": checks, "size_usd": 0, "reason": f"Author {author} is Tier {author_tier} (require {min_tier} or better for live trading)"}

    checks.append({"name": "author_tier", "passed": True, "detail": f"{author} tier={author_tier}"})

    # ==========================================================================
    # CHECK 5b: Author specialty match (LIVE requirement)
    # ==========================================================================
    require_specialty = config.get("REQUIRE_SPECIALTY", True)
    if require_specialty and author_specialties:
        # Check if ticker is in author's specialties
        ticker_matches = ticker.upper() in [s.upper() for s in author_specialties]
        # Also check for category matches (e.g., "majors" includes BTC, ETH)
        category_matches = any(
            (cat.lower() == "majors" and ticker in ["BTC", "ETH"]) or
            (cat.lower() == "alts" and ticker not in ["BTC", "ETH"]) or
            (cat.lower() == "macro")  # macro analysts can comment on anything
            for cat in author_specialties
        )

        if not (ticker_matches or category_matches):
            checks.append({"name": "specialty", "passed": False, "detail": f"{ticker} not in {author}'s specialties: {author_specialties}"})
            return {"approved": False, "checks": checks, "size_usd": 0, "reason": f"Asset {ticker} not in {author}'s specialty ({author_specialties})"}

        checks.append({"name": "specialty", "passed": True, "detail": f"{ticker} in {author}'s specialty"})

    # ==========================================================================
    # CHECK 6: Cooldown
    # ==========================================================================
    cooldowns = state.get("cooldowns", {})
    if ticker in cooldowns:
        cooldown_until = datetime.fromisoformat(cooldowns[ticker].replace("Z", "+00:00"))
        now = datetime.now(cooldown_until.tzinfo)
        if now < cooldown_until:
            mins_left = (cooldown_until - now).seconds // 60
            checks.append({"name": "cooldown", "passed": False, "detail": f"{ticker} cooldown: {mins_left}min left"})
            return {"approved": False, "checks": checks, "size_usd": 0, "reason": f"Cooldown active for {ticker} ({mins_left}min left)"}
    checks.append({"name": "cooldown", "passed": True, "detail": f"No cooldown for {ticker}"})

    # ==========================================================================
    # CHECK 7: Duplicate URL
    # ==========================================================================
    if source_url:
        processed = state.get("processed_urls", [])
        recent_urls = [p["url"] for p in processed if p.get("url")]
        if source_url in recent_urls:
            checks.append({"name": "duplicate", "passed": False, "detail": "URL already processed"})
            return {"approved": False, "checks": checks, "size_usd": 0, "reason": "Duplicate URL (already processed)"}
    checks.append({"name": "duplicate", "passed": True, "detail": "Not a duplicate"})

    # ==========================================================================
    # CHECK 8: Conflicting position
    # ==========================================================================
    positions = state.get("positions", {})
    if ticker in positions:
        existing = positions[ticker]
        if existing.get("direction") != direction:
            checks.append({"name": "conflict", "passed": False, "detail": f"Already {existing['direction']} {ticker}"})
            # This is a warning, not a hard stop - could close existing first
            approved = False
            reason = f"Conflicting position: already {existing['direction']} {ticker}"
    checks.append({"name": "conflict", "passed": True, "detail": "No conflicting position"})

    # ==========================================================================
    # CHECK 9: Asset exposure limit
    # ==========================================================================
    exposure = state.get("exposure", {})
    current_asset_exposure = exposure.get("by_asset", {}).get(ticker, 0)
    base_size = config["RISK_CAPITAL"] * config["MAX_POSITION_PCT"] / 100
    max_asset_exposure = config["RISK_CAPITAL"] * config["MAX_SINGLE_ASSET_PCT"] / 100

    if current_asset_exposure + base_size > max_asset_exposure:
        remaining = max_asset_exposure - current_asset_exposure
        if remaining <= 0:
            checks.append({"name": "asset_exposure", "passed": False, "detail": f"{ticker}: ${current_asset_exposure:.0f} (max: ${max_asset_exposure:.0f})"})
            return {"approved": False, "checks": checks, "size_usd": 0, "reason": f"Asset exposure limit reached for {ticker}"}
        base_size = remaining  # Reduce size to fit
    checks.append({"name": "asset_exposure", "passed": True, "detail": f"{ticker}: ${current_asset_exposure:.0f} + ${base_size:.0f} <= ${max_asset_exposure:.0f}"})

    # ==========================================================================
    # CHECK 10: Direction exposure limit
    # Direction limit is % of TOTAL CAPITAL, not % of current exposure
    # This allows first trades while preventing over-concentration
    # ==========================================================================
    long_exp = exposure.get("long_usd", 0)
    short_exp = exposure.get("short_usd", 0)
    capital = config["RISK_CAPITAL"]

    if direction == "long":
        new_long = long_exp + base_size
        new_short = short_exp
    else:
        new_long = long_exp
        new_short = short_exp + base_size

    # Net direction as % of capital (not current exposure)
    net_direction_usd = new_long - new_short
    max_dir_pct = config["MAX_DIRECTION_PCT"]
    max_dir_usd = capital * max_dir_pct / 100

    if abs(net_direction_usd) > max_dir_usd:
        checks.append({"name": "direction_exposure", "passed": False, "detail": f"Net: ${net_direction_usd:.0f} (max: ${max_dir_usd:.0f})"})
        # Soft fail - could reduce size
    else:
        checks.append({"name": "direction_exposure", "passed": True, "detail": f"Net: ${net_direction_usd:.0f} (max: ${max_dir_usd:.0f})"})

    # ==========================================================================
    # CHECK 11: Correlation exposure
    # ==========================================================================
    group = get_correlation_group(ticker)
    if group:
        group_assets = CORRELATION_GROUPS[group]
        group_exposure = sum(exposure.get("by_asset", {}).get(a, 0) for a in group_assets)
        max_corr = config["RISK_CAPITAL"] * config["MAX_CORRELATED_PCT"] / 100
        if group_exposure + base_size > max_corr:
            checks.append({"name": "correlation", "passed": False, "detail": f"{group}: ${group_exposure:.0f} + ${base_size:.0f} > ${max_corr:.0f}"})
            # Soft fail
        else:
            checks.append({"name": "correlation", "passed": True, "detail": f"{group}: ${group_exposure:.0f} + ${base_size:.0f} <= ${max_corr:.0f}"})
    else:
        checks.append({"name": "correlation", "passed": True, "detail": "No correlation group"})

    # ==========================================================================
    # CALCULATE FINAL SIZE (CONSERVATIVE FOR LIVE)
    # ==========================================================================

    # Confidence multiplier - STRICTER for live trading
    if confidence >= 0.90:
        conf_mult = 1.0      # Full size only for very high confidence
    elif confidence >= 0.85:
        conf_mult = 0.70     # 70% for high confidence
    elif confidence >= 0.80:
        conf_mult = 0.50     # 50% for minimum threshold
    else:
        conf_mult = 0        # Don't trade below 0.80 in live mode
        checks.append({"name": "confidence_live", "passed": False, "detail": f"{confidence:.2f} < 0.80 minimum for live"})
        return {"approved": False, "checks": checks, "size_usd": 0, "reason": f"Confidence {confidence:.2f} below live threshold (0.80)"}

    # Volatility multiplier - more conservative
    vol_mult = get_volatility_mult(ticker)

    # Author tier - ONLY S and A allowed for live
    tier_mult = 1.0
    if author_tier == "S":
        tier_mult = 1.0      # S tier gets full size
    elif author_tier == "A":
        tier_mult = 0.85     # A tier gets 85%
    else:
        # B, C, NEW should have been rejected earlier
        tier_mult = 0

    final_size = base_size * conf_mult * vol_mult * tier_mult
    final_size = round(final_size, 2)

    # Minimum size check - $20 minimum for live (fees)
    min_size = 20 if state.get("mode") == "LIVE" else 10
    if final_size < min_size:
        checks.append({"name": "min_size", "passed": False, "detail": f"${final_size:.2f} < ${min_size} minimum"})
        return {"approved": False, "checks": checks, "size_usd": 0, "reason": f"Position size too small (${final_size:.2f} < ${min_size})"}

    checks.append({"name": "size_calc", "passed": True, "detail": f"${base_size:.0f} * {conf_mult} * {vol_mult} * {tier_mult} = ${final_size:.2f}"})

    # ==========================================================================
    # FINAL RESULT
    # ==========================================================================

    all_passed = all(c["passed"] for c in checks)

    return {
        "approved": all_passed and approved,
        "checks": checks,
        "size_usd": final_size if all_passed else 0,
        "reason": reason if not all_passed else "All checks passed",
        "author_tier": author_tier,
        "confidence_mult": conf_mult,
        "volatility_mult": vol_mult,
    }


def check_author(handle):
    """Get author stats and tier"""
    authors = load_authors()

    if handle in authors:
        data = authors[handle]
        return {
            "found": True,
            "handle": handle,
            "tier": data.get("tier", "NEW"),
            "win_rate": data.get("win_rate", 0),
            "total_signals": data.get("total_signals", 0),
            "specialties": data.get("specialties", []),
            "notes": data.get("notes", ""),
        }

    return {
        "found": False,
        "handle": handle,
        "tier": "NEW",
        "win_rate": 0,
        "total_signals": 0,
        "notes": "Unknown author - use reduced position size",
    }


def check_duplicate(url):
    """Check if URL was already processed"""
    state = load_state()
    processed = state.get("processed_urls", [])

    for p in processed:
        if p.get("url") == url:
            return {
                "duplicate": True,
                "processed_at": p.get("processed_at"),
                "trade_id": p.get("trade_id"),
            }

    return {"duplicate": False}


def update_position(position_data):
    """Update state after a trade is executed"""
    state = load_state()
    config = load_credentials()

    ticker = position_data.get("ticker", "").upper()
    direction = position_data.get("direction", "").lower()
    size_usd = float(position_data.get("size_usd", 0))
    source_url = position_data.get("source_url", "")
    trade_id = position_data.get("trade_id", "")

    # Update positions
    state["positions"][ticker] = {
        "direction": direction,
        "size_usd": size_usd,
        "entry_time": datetime.utcnow().isoformat() + "Z",
    }

    # Update exposure
    if "exposure" not in state:
        state["exposure"] = {"total_usd": 0, "long_usd": 0, "short_usd": 0, "by_asset": {}}

    state["exposure"]["by_asset"][ticker] = state["exposure"]["by_asset"].get(ticker, 0) + size_usd
    state["exposure"]["total_usd"] = sum(state["exposure"]["by_asset"].values())

    if direction == "long":
        state["exposure"]["long_usd"] += size_usd
    else:
        state["exposure"]["short_usd"] += size_usd

    # Update daily stats
    state["daily_stats"]["trades"] += 1

    # Set cooldown
    cooldown_mins = config["COOLDOWN_MINUTES"]
    cooldown_until = datetime.utcnow() + timedelta(minutes=cooldown_mins)
    state["cooldowns"][ticker] = cooldown_until.isoformat() + "Z"

    # Track processed URL
    if source_url:
        state["processed_urls"].append({
            "url": source_url,
            "processed_at": datetime.utcnow().isoformat() + "Z",
            "trade_id": trade_id,
        })
        # Keep only last 100
        state["processed_urls"] = state["processed_urls"][-100:]

    save_state(state)

    return {"success": True, "state": state}


def get_state():
    """Get current trading state summary"""
    state = load_state()
    config = load_credentials()

    # Calculate derived metrics
    exposure = state.get("exposure", {})
    total = exposure.get("total_usd", 0)
    long_exp = exposure.get("long_usd", 0)
    short_exp = exposure.get("short_usd", 0)

    capital = config["RISK_CAPITAL"]

    net_direction_usd = long_exp - short_exp
    max_direction_usd = capital * config["MAX_DIRECTION_PCT"] / 100

    return {
        "trading_enabled": state.get("trading_enabled", True),
        "daily_stats": state.get("daily_stats", {}),
        "positions": state.get("positions", {}),
        "exposure": {
            "total_usd": total,
            "total_pct": total / capital * 100 if capital > 0 else 0,
            "long_usd": long_exp,
            "short_usd": short_exp,
            "net_direction_usd": net_direction_usd,
            "max_direction_usd": max_direction_usd,
            "by_asset": exposure.get("by_asset", {}),
        },
        "limits": {
            "max_position_usd": capital * config["MAX_POSITION_PCT"] / 100,
            "max_asset_usd": capital * config["MAX_SINGLE_ASSET_PCT"] / 100,
            "max_daily_trades": config["MAX_DAILY_TRADES"],
            "remaining_trades": config["MAX_DAILY_TRADES"] - state.get("daily_stats", {}).get("trades", 0),
        },
        "cooldowns": state.get("cooldowns", {}),
    }


# =============================================================================
# CLI
# =============================================================================

def main():
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(1)

    cmd = sys.argv[1]

    if cmd == "--check-trade":
        data = json.loads(sys.argv[2])
        result = check_trade(data)
        print(json.dumps(result, indent=2))

    elif cmd == "--check-author":
        handle = sys.argv[2]
        result = check_author(handle)
        print(json.dumps(result, indent=2))

    elif cmd == "--check-duplicate":
        url = sys.argv[2]
        result = check_duplicate(url)
        print(json.dumps(result, indent=2))

    elif cmd == "--update-position":
        data = json.loads(sys.argv[2])
        result = update_position(data)
        print(json.dumps(result, indent=2))

    elif cmd == "--get-state":
        result = get_state()
        print(json.dumps(result, indent=2))

    elif cmd == "--reset-daily":
        state = load_state()
        state["daily_stats"] = {"trades": 0, "pnl_usd": 0, "wins": 0, "losses": 0}
        state["last_reset"] = datetime.utcnow().isoformat() + "Z"
        save_state(state)
        print(json.dumps({"success": True, "message": "Daily stats reset"}))

    else:
        print(f"Unknown command: {cmd}")
        print(__doc__)
        sys.exit(1)


if __name__ == "__main__":
    main()

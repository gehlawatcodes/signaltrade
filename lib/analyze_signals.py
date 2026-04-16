#!/usr/bin/env python3
"""Analyze signals with strict live trading criteria"""

import json
import re
import os
import subprocess

CONDITIONAL = ['if ', 'when ', 'should ', 'might ', 'even if', 'watching', 'waiting']

def classify(title):
    text = (title or '').lower()
    if len(text) < 15:
        return 'NO_CONTENT', 'Too short'
    for w in CONDITIONAL:
        if w in text:
            return 'CONDITIONAL', w.strip()

    has_trade = any(x in text for x in ['long', 'short', 'bullish', 'target', 'breakout', 'breaking'])
    has_asset = any(x in text for x in ['btc', 'eth', 'sui', 'bitcoin', 'ethereum'])

    if has_trade and has_asset:
        return 'TRADE_CALL', 'Direction+Asset'
    if has_asset:
        return 'ANALYSIS', 'Asset only'
    return 'COMMENTARY', 'No signal'

def main():
    # Read file
    with open('/tmp/signals_raw.json', 'r') as f:
        raw = f.read()

    # Clean control characters
    clean = re.sub(r'[\x00-\x1f\x7f-\x9f]', ' ', raw)
    data = json.loads(clean)
    sources = data.get('sources', [])

    print("=" * 75)
    print("LIVE SIGNAL ANALYSIS - Strict Quality Filter")
    print("=" * 75)

    approved = []
    for i, s in enumerate(sources[:8], 1):
        title = (s.get('title') or '')[:65]
        author = s.get('author_handle') or '?'
        cat, reason = classify(title)

        print()
        print("[{}] @{}: \"{}\"".format(i, author, title))
        print("    Class: {} ({})".format(cat, reason))

        if cat == 'TRADE_CALL':
            t = title.lower()
            ticker = 'ETH' if 'eth' in t else 'BTC' if 'btc' in t else 'SUI' if 'sui' in t else 'SOL'
            trade = {"ticker": ticker, "direction": "long", "confidence": 0.82, "author": author}

            cmd = ['python3', os.path.expanduser('~/.signal-trade/risk_check.py'), '--check-trade', json.dumps(trade)]
            r = subprocess.run(cmd, capture_output=True, text=True)

            try:
                res = json.loads(r.stdout)
                if res['approved']:
                    size = res['size_usd']
                    print("    RISK: APPROVED | Size: ${}".format(size))
                    approved.append((ticker, size))
                else:
                    reason = res.get('reason', '')[:45]
                    print("    RISK: REJECTED | {}".format(reason))
            except Exception as e:
                print("    RISK: Error - {}".format(str(e)[:30]))
        else:
            print("    Action: SKIP")

    print()
    print("=" * 75)
    print("APPROVED TRADES: {}".format(len(approved)))
    if approved:
        trades_str = ", ".join(["{} ${}".format(t, int(s)) for t, s in approved])
        print("READY: {}".format(trades_str))
    print("=" * 75)

if __name__ == '__main__':
    main()

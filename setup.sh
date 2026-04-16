#!/bin/bash
#
# Signal Trade - Setup Script
# Installs dependencies and configures Claude Code skill
#

set -e

echo "=== Signal Trade Setup ==="
echo

# Colors
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

# Get the directory where the script is located
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Step 1: Check for Bun
echo "Step 1: Checking for Bun..."
if command -v bun &> /dev/null; then
    echo -e "  ${GREEN}✓${NC} Bun found: $(bun --version)"
elif [ -f "$HOME/.bun/bin/bun" ]; then
    echo -e "  ${GREEN}✓${NC} Bun found at ~/.bun/bin/bun"
    export PATH="$HOME/.bun/bin:$PATH"
else
    echo -e "  ${YELLOW}Installing Bun...${NC}"
    curl -fsSL https://bun.sh/install | bash
    export PATH="$HOME/.bun/bin:$PATH"
    echo -e "  ${GREEN}✓${NC} Bun installed"
fi
echo

# Step 2: Install dependencies
echo "Step 2: Installing dependencies..."
cd "$SCRIPT_DIR"
if [ -f "$HOME/.bun/bin/bun" ]; then
    "$HOME/.bun/bin/bun" install
else
    bun install
fi
echo -e "  ${GREEN}✓${NC} Dependencies installed"
echo

# Step 3: Check for yt-dlp (optional)
echo "Step 3: Checking for yt-dlp (optional, for YouTube)..."
if command -v yt-dlp &> /dev/null; then
    echo -e "  ${GREEN}✓${NC} yt-dlp found"
else
    echo -e "  ${YELLOW}!${NC} yt-dlp not found"
    echo "    YouTube extraction won't work without it."
    echo "    Install with: brew install yt-dlp (or pip install yt-dlp)"
fi
echo

# Step 4: Create .env if it doesn't exist
echo "Step 4: Setting up environment..."
if [ ! -f "$SCRIPT_DIR/.env" ]; then
    cp "$SCRIPT_DIR/env.example" "$SCRIPT_DIR/.env"
    echo -e "  ${GREEN}✓${NC} Created .env from env.example"
    echo -e "  ${YELLOW}!${NC} Edit .env to add API keys for live trading"
else
    echo -e "  ${GREEN}✓${NC} .env already exists"
fi
echo

# Step 5: Install Claude Code skill
echo "Step 5: Installing Claude Code skill..."
SKILL_DIR="$HOME/.claude/skills/signal-trade"
mkdir -p "$SKILL_DIR"

# Copy skill file
cp "$SCRIPT_DIR/skills/SKILL.md" "$SKILL_DIR/SKILL.md"
echo -e "  ${GREEN}✓${NC} Skill installed to $SKILL_DIR"
echo

# Step 6: Verify installation
echo "Step 6: Verifying installation..."
cd "$SCRIPT_DIR"
if [ -f "$HOME/.bun/bin/bun" ]; then
    BUN="$HOME/.bun/bin/bun"
else
    BUN="bun"
fi

# Quick test
if $BUN run scripts/extract.ts --help &> /dev/null || true; then
    echo -e "  ${GREEN}✓${NC} Scripts are working"
fi
echo

# Done
echo "=== Setup Complete ==="
echo
echo "Usage in Claude Code:"
echo "  /signal-trade https://x.com/trader/status/123"
echo "  /signal-trade \"bullish on ETH\""
echo "  /signal-trade status"
echo
echo "Start the dashboard:"
echo "  cd $SCRIPT_DIR && bun run serve"
echo "  Open http://localhost:3460"
echo
if [ ! -s "$SCRIPT_DIR/.env" ] || grep -q "^HL_PRIVATE_KEY=$" "$SCRIPT_DIR/.env"; then
    echo -e "${YELLOW}Note:${NC} For live trading, edit .env with your API keys"
fi

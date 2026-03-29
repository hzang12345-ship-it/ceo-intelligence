#!/bin/bash
# CEO Intelligence Platform — Quick Start Script
# Run this after cloning: ./start.sh

echo "🔧 CEO Intelligence Platform Setup"
echo "===================================="

# Check Node.js
if ! command -v node &> /dev/null; then
    echo "❌ Node.js not found. Download from https://nodejs.org/"
    exit 1
fi
echo "✅ Node.js $(node --version)"

# Check Python
if ! command -v python3 &> /dev/null; then
    echo "❌ Python 3 not found. Install with: brew install python3"
    exit 1
fi
echo "✅ Python $(python3 --version 2>&1 | awk '{print $2}')"

# Install ReportLab for PDF export
echo "📦 Installing ReportLab for PDF export..."
pip3 install reportlab --quiet 2>/dev/null || pip install reportlab --quiet 2>/dev/null
echo "✅ ReportLab installed"

# Install Node dependencies
echo "📦 Installing Node.js dependencies..."
npm install --silent
echo "✅ Dependencies installed"

# Check for .env
if [ ! -f .env ]; then
    echo ""
    echo "⚠️  No .env file found."
    echo "   Copy the template: cp .env.example .env"
    echo "   Then add your LLM API key (MiniMax, OpenAI, or Gemini)"
    echo ""
    read -p "Enter your MiniMax API key (or press Enter to skip): " api_key
    if [ -n "$api_key" ]; then
        echo "MINIMAX_API_KEY=$api_key" > .env
        echo "✅ API key saved to .env"
    else
        cp .env.example .env
        echo "📝 Created .env from template — edit it to add your API key"
    fi
fi

# Build
echo "🔨 Building the application..."
npm run build 2>&1 | tail -1

# Push database schema
echo "🗄️  Setting up database..."
npx drizzle-kit push 2>&1 | tail -1

echo ""
echo "===================================="
echo "✅ Setup complete!"
echo ""
echo "Starting server..."
echo "Open http://localhost:5000 in your browser"
echo ""

# Source .env and start
set -a
source .env 2>/dev/null
set +a

NODE_ENV=production node dist/index.cjs

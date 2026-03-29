# CEO Intelligence Platform

M&A deal intelligence, SEC filing monitoring, social sentiment analysis, and AI-powered term sheet evaluation — built for Independent Financial Partners.

## What It Does

| Feature | Description |
|---------|-------------|
| **Intelligence Brief** | Aggregated M&A news and SEC filings for your watch list |
| **M&A News Feed** | Real-time news search via Google News RSS |
| **SEC EDGAR Filings** | Live SEC filing search (8-K, 10-K, 10-Q, S-1) |
| **Social Sentiment** | Reddit post & comment analysis via PullPush API |
| **Chatter Analysis** | AI-generated competitive intelligence from social mentions |
| **Deal Framework Analyzer** | Upload term sheets/loan docs for traffic-light evaluation |
| **Cross-Deal Comparison** | Compares new deals against your past acquisition history |
| **PDF Export** | Professional reports with company profiles and ratings |

## Quick Start (Run Locally on Your Mac)

### Prerequisites
- **Node.js 18+** — Download from [nodejs.org](https://nodejs.org/) (LTS version)
- **Python 3** — Usually pre-installed on Mac. Check with `python3 --version`
- **pip** — Install ReportLab for PDF export: `pip3 install reportlab`

### Steps

```bash
# 1. Clone the repo
git clone https://github.com/hzang12345-ship-it/ceo-intelligence.git
cd ceo-intelligence

# 2. Install dependencies
npm install

# 3. Set up your API key
cp .env.example .env
# Edit .env and add your MiniMax (or OpenAI/Gemini) API key

# 4. Build the app
npm run build

# 5. Push database schema
npx drizzle-kit push

# 6. Start the server
node dist/index.cjs
```

Open **http://localhost:5000** in your browser. That's it.

### Loading the Sample Data (Optional)

Upload the sample documents from the `samples/` folder via the Deal Analyzer tab:
- `sample_term_sheet.txt` — Fictional Compass Wealth acquisition term sheet
- `sample_loan_proposal.txt` — Fictional Atlantic National Bank loan proposal
- `past_deal_01_horizon_wealth.txt` — Past deal: Horizon Wealth (Charlotte)
- `past_deal_02_atlantic_advisory.txt` — Past deal: Atlantic Advisory (Jacksonville)
- `past_deal_03_pinnacle_financial.txt` — Past deal: Pinnacle Financial (Nashville)

## Deploy to the Cloud (Railway — Recommended)

Railway gives you a permanent URL for ~$5/month.

### Steps

1. Push this repo to your GitHub account
2. Go to [railway.app](https://railway.app/) and sign in with GitHub
3. Click **"New Project"** → **"Deploy from GitHub Repo"**
4. Select this repository
5. Railway will auto-detect Node.js. Set these **environment variables** in Railway's dashboard:
   - `MINIMAX_API_KEY` = your MiniMax API key
   - `NODE_ENV` = `production`
   - `PORT` = `5000`
6. Add a **start command** in Railway settings:
   ```
   npm run build && npx drizzle-kit push && node dist/index.cjs
   ```
7. Railway gives you a URL like `https://ceo-intelligence-production.up.railway.app`

### Alternative: Render.com (Free Tier Available)

1. Push to GitHub
2. Go to [render.com](https://render.com/) → New Web Service
3. Connect your GitHub repo
4. Set:
   - **Build Command**: `npm install && pip install reportlab && npm run build && npx drizzle-kit push`
   - **Start Command**: `node dist/index.cjs`
   - **Environment Variables**: same as above
5. Free tier sleeps after 15 min of inactivity (wakes on next request)

## Tech Stack

| Component | Technology |
|-----------|------------|
| Frontend | React + Tailwind CSS + shadcn/ui |
| Backend | Express.js (Node.js) |
| Database | SQLite (via Drizzle ORM) |
| LLM | MiniMax M2.7 (OpenAI-compatible API) |
| News | Google News RSS (free) |
| SEC Filings | SEC EDGAR API (free) |
| Reddit | PullPush Archive API (free, no key needed) |
| PDF Export | ReportLab (Python) |

## API Keys

| Service | Required? | Get It At | Cost |
|---------|-----------|-----------|------|
| MiniMax | Yes (or any OpenAI-compatible LLM) | [platform.minimax.io](https://platform.minimax.io) | Pay per token |
| SEC EDGAR | No (free, no key) | — | Free |
| Google News | No (free, no key) | — | Free |
| PullPush (Reddit) | No (free, no key) | — | Free |

## Project Structure

```
ceo-intelligence/
├── client/src/           # React frontend
│   ├── pages/dashboard.tsx   # Main dashboard (all tabs)
│   ├── components/           # UI components
│   └── index.css             # Theme (dark finance palette)
├── server/
│   ├── routes.ts             # API endpoints (SEC, news, Reddit, analyze, export)
│   └── storage.ts            # SQLite database layer
├── shared/
│   └── schema.ts             # Database schema (watchlist, documents)
├── scripts/
│   └── generate_report.py    # PDF report generator
├── samples/                  # Sample deal documents
├── .env.example              # Environment variable template
└── README.md                 # This file
```

## Security Notes

- API keys are stored in `.env` (never committed to git)
- Documents stay in local SQLite database (not sent to third parties)
- LLM API sends document content for analysis — review your provider's data policy
- The app has no authentication — anyone with the URL can access it. For production, add auth.

## Built With

Built by [Perplexity Computer](https://perplexity.ai) for Independent Financial Partners.

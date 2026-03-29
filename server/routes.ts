import type { Express, Request, Response } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import multer from "multer";
import pdfParse from "pdf-parse";
import { z } from "zod";
import { execSync } from "child_process";
import * as fs from "fs";
import * as path from "path";

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });

// ── SEC EDGAR ──────────────────────────────────────────────
async function fetchSECFilings(company: string): Promise<any[]> {
  try {
    const url = `https://efts.sec.gov/LATEST/search-index?q=%22${encodeURIComponent(company)}%22&dateRange=custom&startdt=${getDateDaysAgo(90)}&enddt=${todayStr()}&forms=8-K,10-K,10-Q,S-1,DEF%2014A`;
    const res = await fetch(url, {
      headers: { "User-Agent": "IFP-Intelligence/1.0 contact@ifp.com" },
    });
    if (!res.ok) {
      // fallback to full-text search
      const fallbackUrl = `https://efts.sec.gov/LATEST/search-index?q=${encodeURIComponent(company)}&dateRange=custom&startdt=${getDateDaysAgo(90)}&enddt=${todayStr()}`;
      const fallbackRes = await fetch(fallbackUrl, {
        headers: { "User-Agent": "IFP-Intelligence/1.0 contact@ifp.com" },
      });
      if (!fallbackRes.ok) return [];
      const data = await fallbackRes.json();
      return (data.hits?.hits || []).slice(0, 10).map(formatSECHit);
    }
    const data = await res.json();
    return (data.hits?.hits || []).slice(0, 10).map(formatSECHit);
  } catch {
    // Try EDGAR full-text search API as fallback
    try {
      const url = `https://efts.sec.gov/LATEST/search-index?q=${encodeURIComponent(company)}&forms=8-K,10-K,10-Q,S-1`;
      const res = await fetch(url, {
        headers: { "User-Agent": "IFP-Intelligence/1.0 contact@ifp.com" },
      });
      if (!res.ok) return [];
      const data = await res.json();
      return (data.hits?.hits || []).slice(0, 10).map(formatSECHit);
    } catch {
      return [];
    }
  }
}

function formatSECHit(hit: any) {
  const src = hit._source || hit;
  return {
    company: src.display_names?.[0] || src.entity_name || "Unknown",
    form: src.form_type || src.file_type || "N/A",
    filed: src.file_date || src.period_of_report || "N/A",
    description: src.display_description || src.file_description || "",
    url: src.file_num ? `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&filenum=${src.file_num}&type=&dateb=&owner=include&count=10` : `https://www.sec.gov/cgi-bin/browse-edgar?company=${encodeURIComponent(src.entity_name || "")}&CIK=&type=&dateb=&owner=include&count=10&search_text=&action=getcompany`,
  };
}

// ── SEC EDGAR FULL TEXT SEARCH (more reliable) ─────────────
async function fetchSECFullText(company: string): Promise<any[]> {
  try {
    const url = `https://efts.sec.gov/LATEST/search-index?q=%22${encodeURIComponent(company)}%22&dateRange=custom&startdt=${getDateDaysAgo(180)}&enddt=${todayStr()}`;
    const res = await fetch(url, {
      headers: { "User-Agent": "IFP-Intelligence/1.0 contact@ifp.com" },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return (data.hits?.hits || []).slice(0, 10).map(formatSECHit);
  } catch {
    return [];
  }
}

// ── NEWS (via Google News RSS as free alternative) ─────────
async function fetchNews(query: string): Promise<any[]> {
  try {
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query + " merger OR acquisition OR M&A")}&hl=en-US&gl=US&ceid=US:en`;
    const res = await fetch(url, {
      headers: { "User-Agent": "IFP-Intelligence/1.0" },
    });
    if (!res.ok) return [];
    const text = await res.text();
    // Parse RSS XML
    const items: any[] = [];
    const itemRegex = /<item>([\s\S]*?)<\/item>/g;
    let match;
    while ((match = itemRegex.exec(text)) !== null && items.length < 15) {
      const itemXml = match[1];
      const title = extractXmlTag(itemXml, "title");
      const link = extractXmlTag(itemXml, "link");
      const pubDate = extractXmlTag(itemXml, "pubDate");
      const source = extractXmlTag(itemXml, "source");
      items.push({
        title: decodeHtmlEntities(title),
        url: link,
        publishedAt: pubDate,
        source: decodeHtmlEntities(source),
      });
    }
    return items;
  } catch {
    return [];
  }
}

function extractXmlTag(xml: string, tag: string): string {
  const regex = new RegExp(`<${tag}[^>]*>(?:<!\\[CDATA\\[)?(.*?)(?:\\]\\]>)?</${tag}>`, "s");
  const m = xml.match(regex);
  return m ? m[1].trim() : "";
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'");
}

// ── REDDIT (via PullPush archive API — no API key needed) ─────
async function fetchPullPushPosts(query: string, subreddit?: string, size = 5): Promise<any[]> {
  try {
    let url = `https://api.pullpush.io/reddit/search/submission/?q=${encodeURIComponent(query)}&size=${size}&sort=desc&sort_type=score`;
    if (subreddit) url += `&subreddit=${subreddit}`;
    const res = await fetch(url, { headers: { "User-Agent": "IFP-Intelligence/1.0" } });
    if (!res.ok) return [];
    const data = await res.json();
    return (data?.data || []).map((post: any) => {
      const selftext = (post.selftext || "").replace(/\[removed\]/g, "").trim();
      return {
        title: post.title,
        score: post.score || 0,
        subreddit: post.subreddit,
        url: `https://reddit.com${post.permalink}`,
        created: new Date((post.created_utc || 0) * 1000).toISOString(),
        numComments: post.num_comments || 0,
        selftext: selftext.slice(0, 300),
        type: "post",
      };
    });
  } catch { return []; }
}

async function fetchPullPushComments(query: string, subreddit?: string, size = 10): Promise<any[]> {
  try {
    let url = `https://api.pullpush.io/reddit/search/comment/?q=${encodeURIComponent(query)}&size=${size}&sort=desc&sort_type=score`;
    if (subreddit) url += `&subreddit=${subreddit}`;
    const res = await fetch(url, { headers: { "User-Agent": "IFP-Intelligence/1.0" } });
    if (!res.ok) return [];
    const data = await res.json();
    return (data?.data || []).filter((c: any) => {
      const body = (c.body || "").trim();
      return body && body !== "[removed]" && body !== "[deleted]" && body.length > 20;
    }).map((comment: any) => ({
      title: `Comment in r/${comment.subreddit}: "${comment.body.slice(0, 120)}${comment.body.length > 120 ? "..." : ""}"`,
      score: comment.score || 0,
      subreddit: comment.subreddit,
      url: `https://reddit.com${comment.permalink || "/r/" + comment.subreddit + "/comments/" + comment.link_id?.replace("t3_", "")}`,
      created: new Date((comment.created_utc || 0) * 1000).toISOString(),
      numComments: 0,
      selftext: comment.body.slice(0, 300),
      type: "comment",
    }));
  } catch { return []; }
}

async function fetchRedditMentions(company: string): Promise<any[]> {
  try {
    const subreddits = ["CFP", "FinancialCareers", "mergers", "financialplanning", "FinancialAdvisors"];
    const allResults: any[] = [];
    const seenIds = new Set<string>();

    const addResults = (posts: any[]) => {
      for (const post of posts) {
        const id = post.url || post.title;
        if (seenIds.has(id)) continue;
        seenIds.add(id);
        if (post.title && !post.title.includes("[removed]")) {
          allResults.push(post);
        }
      }
    };

    // Build search terms: exact name + abbreviation
    const searchTerms: string[] = [];
    const exactTerm = company.includes(" ") ? `"${company}"` : company;
    searchTerms.push(exactTerm);
    // Add abbreviation for multi-word names
    const words = company.split(/\s+/);
    if (words.length >= 2) {
      const abbrev = words.map(w => w[0]).join("").toUpperCase();
      if (abbrev.length >= 2 && abbrev.length <= 5) {
        searchTerms.push(abbrev);
      }
    }

    // Search POSTS per subreddit for each search term
    for (const term of searchTerms) {
      const postFetches = subreddits.map((sub) => fetchPullPushPosts(term, sub, 5));
      const postResults = await Promise.all(postFetches);
      postResults.forEach(addResults);
      // Also global post search
      const globalPosts = await fetchPullPushPosts(term, undefined, 10);
      addResults(globalPosts);
    }

    // Search COMMENTS in key financial subreddits (this is where most BD discussion happens)
    const commentSubs = ["CFP", "FinancialCareers", "financialplanning", "FinancialAdvisors"];
    for (const term of searchTerms) {
      for (const sub of commentSubs) {
        const commentResults = await fetchPullPushComments(term, sub, 10);
        addResults(commentResults);
      }
      if (allResults.length >= 20) break;
    }

    // Filter: for abbreviation-matched posts, verify the term actually appears in title or selftext
    const abbrev = words.length >= 2 ? words.map(w => w[0]).join("").toUpperCase() : null;
    const filtered = allResults.filter((r) => {
      // Comments are already relevant (PullPush comment search is precise)
      if (r.type === "comment") return true;
      // Check if company name or abbreviation actually appears in the post
      const text = (r.title + " " + (r.selftext || "")).toLowerCase();
      if (text.includes(company.toLowerCase())) return true;
      if (abbrev && new RegExp(`\\b${abbrev}\\b`, "i").test(r.title + " " + (r.selftext || ""))) return true;
      return false;
    });

    filtered.sort((a, b) => b.score - a.score);
    return filtered.slice(0, 25);
  } catch {
    return [];
  }
}

// ── DEAL FRAMEWORK PROMPT ──────────────────────────────────
const DEAL_FRAMEWORK = `You are a senior M&A analyst at a financial firm with ~300 advisors and $12-15B AUM. 
Analyze the uploaded document using this framework:

1. **Valuation Multiple**
   - EV/EBITDA: 8-12x typical for mid-market
   - EV/Revenue: 2-5x typical
   - Compare to comparable transactions

2. **Leverage**
   - Target: 4.0-5.0x EBITDA
   - Above 6x = aggressive / risky
   - Below 4x = conservative

3. **Financing Terms**
   - SOFR + 300-400bps = competitive
   - SOFR + 500bps+ = expensive
   - PIK toggle provision = watch out

4. **Covenant Package**
   - Financial covenants (quarterly testing) = restrictive
   - Incurrence covenants = founder-friendly
   - EBITDA add-backs = scrutinize carefully

5. **Equity**
   - Management rollover: 10-20% typical
   - Earnout structure: align incentives
   - Vesting schedule: 4-year with 1-year cliff

6. **Exit Provisions**
   - Tag-along rights: standard
   - Drag-along: 51% threshold typical
   - ROFR: 30-day window typical

7. **Representations & Warranties**
   - Materiality scrape = dangerous
   - Knowledge qualifier = negotiate up

Rate each section: 🟢 GREEN (favorable) / 🟡 YELLOW (watch) / 🔴 RED (concern)
Give an overall recommendation with specific negotiation points.
Format your response with clear sections and the traffic light ratings.`;

// ── HELPERS ────────────────────────────────────────────────
function todayStr() {
  return new Date().toISOString().split("T")[0];
}

function getDateDaysAgo(days: number) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().split("T")[0];
}

// ── ROUTES ─────────────────────────────────────────────────
export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {

  // ── Watch List ──
  app.get("/api/watchlist", (_req: Request, res: Response) => {
    const list = storage.getWatchList();
    res.json(list);
  });

  app.post("/api/watchlist", (req: Request, res: Response) => {
    const { name, ticker, cik } = req.body;
    if (!name) return res.status(400).json({ error: "Company name required" });
    const company = storage.addToWatchList({
      name,
      ticker: ticker || null,
      cik: cik || null,
      addedAt: new Date().toISOString(),
    });
    res.json(company);
  });

  app.delete("/api/watchlist/:id", (req: Request, res: Response) => {
    storage.removeFromWatchList(Number(req.params.id));
    res.json({ success: true });
  });

  // ── SEC Filings ──
  app.get("/api/sec/:company", async (req: Request, res: Response) => {
    const filings = await fetchSECFilings(req.params.company);
    res.json(filings);
  });

  // ── News ──
  app.get("/api/news/:query", async (req: Request, res: Response) => {
    const news = await fetchNews(req.params.query);
    res.json(news);
  });

  // ── Reddit ──
  app.get("/api/reddit/:company", async (req: Request, res: Response) => {
    const mentions = await fetchRedditMentions(req.params.company);
    res.json(mentions);
  });

  // ── Document Upload ──
  app.post("/api/documents/upload", upload.single("file"), async (req: Request, res: Response) => {
    try {
      const file = (req as any).file;
      if (!file) return res.status(400).json({ error: "No file provided" });

      let textContent = "";
      if (file.mimetype === "application/pdf") {
        const parsed = await pdfParse(file.buffer);
        textContent = parsed.text;
      } else if (
        file.mimetype === "text/plain" ||
        file.mimetype === "text/csv" ||
        file.originalname.endsWith(".txt") ||
        file.originalname.endsWith(".csv")
      ) {
        textContent = file.buffer.toString("utf-8");
      } else {
        // Try to read as text
        textContent = file.buffer.toString("utf-8");
      }

      if (!textContent.trim()) {
        return res.status(400).json({ error: "Could not extract text from file" });
      }

      const doc = storage.addDocument({
        filename: file.originalname,
        content: textContent.slice(0, 100000), // Cap at ~100k chars
        uploadedAt: new Date().toISOString(),
        summary: null,
      });

      res.json({
        id: doc.id,
        filename: doc.filename,
        charCount: textContent.length,
        uploadedAt: doc.uploadedAt,
      });
    } catch (error: any) {
      res.status(500).json({ error: error.message || "Failed to process document" });
    }
  });

  app.get("/api/documents", (_req: Request, res: Response) => {
    const docs = storage.getDocuments();
    res.json(docs.map((d) => ({
      id: d.id,
      filename: d.filename,
      uploadedAt: d.uploadedAt,
      summary: d.summary,
      contentLength: d.content.length,
    })));
  });

  app.delete("/api/documents/:id", (req: Request, res: Response) => {
    storage.removeDocument(Number(req.params.id));
    res.json({ success: true });
  });

  // ── Chatter / Sentiment Analysis (standalone, no document context) ──
  app.post("/api/chatter-analysis", async (req: Request, res: Response) => {
    const { company, posts } = req.body;
    if (!company || !posts || !Array.isArray(posts)) {
      return res.status(400).json({ error: "Company name and posts array required" });
    }

    const apiKey = process.env.OPENAI_API_KEY || process.env.LLM_API_KEY || process.env.GEMINI_API_KEY || process.env.MINIMAX_API_KEY || "";
    const apiBase = process.env.OPENAI_API_BASE || "https://api.minimax.io/v1";
    const model = process.env.LLM_MODEL || "MiniMax-M2.7";

    if (!apiKey) {
      return res.json({ response: "Configure an LLM API key to enable chatter analysis." });
    }

    const postsText = posts.map((p: any, i: number) =>
      `[${i + 1}] Source: ${p.subreddit || "web"} | Title: ${p.title}${p.selftext ? "\nExcerpt: " + p.selftext : ""}`
    ).join("\n\n");

    const systemPrompt = `You are a competitive intelligence analyst at Independent Financial Partners (IFP), a broker-dealer with ~300 advisors and $12-15B AUM. Your job is to analyze social media mentions, Reddit posts, forum discussions, and news articles about companies in the independent financial advisory space.

You must produce actionable intelligence from headlines, titles, and any available excerpts. Even when you only have headlines, you can infer sentiment, themes, and competitive dynamics from the language used, the sources, and the topics covered. Do NOT refuse to analyze or say you need more data — work with what you have and be direct.`;

    const userMessage = `Analyze the following ${posts.length} social media posts, Reddit discussions, and news articles about "${company}". Produce a structured intelligence report using EXACTLY these sections and formatting rules:

IMPORTANT FORMATTING RULES:
- Use ## for section headers
- Use bold (**text**) for emphasis
- Use bullet points (- ) for lists
- Keep paragraphs short (2-3 sentences max)
- Use | tables | where comparisons are needed
- Do NOT use ### subheadings within sections — keep it flat

## COMPANY PROFILE
Provide a brief company profile based on your knowledge. Format as a table:
| Field | Detail |
|-------|--------|
| Company | Full legal name |
| Type | (e.g., Independent Broker-Dealer, RIA, Wirehouse) |
| Headquarters | City, State |
| CEO / President | Name if known, otherwise "Not publicly available" |
| Advisor Count | Approximate number |
| AUM | Approximate assets under management |
| Custodians | Primary custodial relationships if known |
| Parent Company | If applicable |

## SENTIMENT OVERVIEW
Is the overall tone positive, negative, or mixed? Summarize in 2-3 sentences. State the ratio of positive vs negative signals clearly.

## STRENGTHS
- Bullet points of positives inferred from headlines. Be specific — cite which headline or source each point comes from.

## WEAKNESSES
- Bullet points of negatives inferred from headlines. Be specific — cite which headline or source.

## COMPETITIVE POSITIONING
How is ${company} positioned relative to peers (LPL, Raymond James, Ameriprise, Cetera, Commonwealth, Kestra, Cambridge, Osaic, Stifel)? Use a comparison table if possible:
| Dimension | ${company} | Key Competitors |

## AREAS FOR IMPROVEMENT
- Bullet points of actionable recommendations based on the chatter.

## KEY THEMES
- List the 3-5 most recurring topics as bullet points with brief descriptions.

Here are the collected mentions:

${postsText}`;

    try {
      const llmRes = await fetch(`${apiBase}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userMessage },
          ],
          max_tokens: 4000,
          temperature: 0.4,
        }),
      });

      if (!llmRes.ok) {
        const err = await llmRes.text();
        return res.status(500).json({ error: `LLM error: ${err}` });
      }

      const data = await llmRes.json();
      let content = data.choices?.[0]?.message?.content || "No analysis generated.";
      content = content.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
      res.json({ response: content, model: data.model });
    } catch (error: any) {
      res.status(500).json({ error: error.message || "Analysis failed" });
    }
  });

  // ── Export Analysis as PDF ──
  app.post("/api/export-report", (req: Request, res: Response) => {
    try {
      const { analysis, documentName, mode } = req.body;
      if (!analysis) return res.status(400).json({ error: "No analysis content to export" });

      const timestamp = Date.now();
      const outputPath = `/tmp/deal_report_${timestamp}.pdf`;
      const inputPath = `/tmp/deal_input_${timestamp}.json`;
      const scriptPath = path.resolve(__dirname, "../scripts/generate_report.py");

      // Write input to a temp file to avoid shell escaping issues
      fs.writeFileSync(inputPath, JSON.stringify({
        analysis,
        documentName: documentName || "",
        mode: mode || "terms",
        output: outputPath,
      }));

      execSync(`python3 ${scriptPath} < ${inputPath}`, {
        timeout: 30000,
        cwd: path.resolve(__dirname, ".."),
      });

      // Cleanup input file
      if (fs.existsSync(inputPath)) fs.unlinkSync(inputPath);

      if (!fs.existsSync(outputPath)) {
        return res.status(500).json({ error: "PDF generation failed" });
      }

      const pdfBuffer = fs.readFileSync(outputPath);
      fs.unlinkSync(outputPath); // cleanup

      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="deal-analysis-report.pdf"`);
      res.send(pdfBuffer);
    } catch (error: any) {
      console.error("PDF export error:", error.message);
      res.status(500).json({ error: error.message || "PDF generation failed" });
    }
  });

  // ── Analyze Document (via OpenAI-compatible API) ──
  app.post("/api/analyze", async (req: Request, res: Response) => {
    const { documentId, question, mode } = req.body;
    // mode: "ask" | "terms" | "general"

    // Build context from selected document
    let primaryContext = "";
    let selectedFilename = "";
    if (documentId) {
      const doc = storage.getDocument(documentId);
      if (!doc) return res.status(404).json({ error: "Document not found" });
      primaryContext = doc.content.slice(0, 40000);
      selectedFilename = doc.filename;
    }

    // Include ALL other documents as reference context for cross-deal comparison
    const allDocs = storage.getDocuments();
    let referenceContext = "";
    for (const doc of allDocs) {
      if (doc.id !== documentId) {
        // Include other docs as reference, capped to keep total context manageable
        const excerpt = doc.content.slice(0, 12000);
        referenceContext += `\n\n=== REFERENCE DOCUMENT: ${doc.filename} ===\n${excerpt}\n`;
      }
    }
    // Cap total reference context
    referenceContext = referenceContext.slice(0, 60000);

    const systemPrompt = mode === "terms"
      ? DEAL_FRAMEWORK + `\n\nIMPORTANT: You also have access to the firm's past deal summaries as reference documents below the primary document. Compare the current deal against these past transactions and highlight how terms differ. Reference specific past deals by name when making comparisons.`
      : `You are a senior M&A analyst and financial advisor at Independent Financial Partners (IFP), a firm with ~300 advisors and $12-15B AUM. 
Answer questions based on the provided documents. Be specific, cite sections and document names when possible, and flag any concerns.
You have access to both the selected document AND the firm's past deal history. When relevant, compare against past deals and reference them by name.
If the documents don't contain the answer, say so clearly.`;

    const fullContext = primaryContext
      ? `=== PRIMARY DOCUMENT: ${selectedFilename} ===\n${primaryContext}${referenceContext ? "\n\n--- PAST DEAL HISTORY & REFERENCE DOCUMENTS ---" + referenceContext : ""}`
      : (referenceContext || "");

    const userMessage = fullContext
      ? `${fullContext}\n\n---\n\nQuestion: ${question || "Analyze this document and provide a comprehensive summary with key findings, risks, and recommendations. Compare against our past deals where relevant."}`
      : question || "Provide a general market briefing on recent M&A activity.";

    // Use OpenAI-compatible API (MiniMax, Gemini, OpenAI, Claude, etc.)
    const apiKey = process.env.OPENAI_API_KEY || process.env.LLM_API_KEY || process.env.GEMINI_API_KEY || process.env.MINIMAX_API_KEY || "";
    const apiBase = process.env.OPENAI_API_BASE || "https://api.minimax.io/v1";
    const model = process.env.LLM_MODEL || "MiniMax-M2.7";

    if (!apiKey) {
      // Return a demo response when no API key is configured
      return res.json({
        response: generateDemoAnalysis(mode, question, context),
        model: "demo",
        note: "Running in demo mode. Configure OPENAI_API_KEY in .env for live analysis.",
      });
    }

    try {
      const llmRes = await fetch(`${apiBase}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userMessage },
          ],
          max_tokens: 4000,
          temperature: 0.3,
        }),
      });

      if (!llmRes.ok) {
        const err = await llmRes.text();
        return res.status(500).json({ error: `LLM API error: ${err}` });
      }

      const data = await llmRes.json();
      // Strip <think>...</think> tags from reasoning models (MiniMax, DeepSeek, etc.)
      let content = data.choices?.[0]?.message?.content || "No response generated.";
      content = content.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
      res.json({
        response: content,
        model: data.model,
      });
    } catch (error: any) {
      res.status(500).json({ error: error.message || "LLM request failed" });
    }
  });

  // ── Morning Brief (aggregated intelligence) ──
  // Always includes IFP-specific searches alongside watchlist companies
  app.get("/api/brief", async (_req: Request, res: Response) => {
    const watchlist = storage.getWatchList();
    const watchlistNames = watchlist.map((w) => w.name);

    // Always monitor IFP + general BD/RIA M&A, plus watchlist
    const IFP_TERMS = ["Independent Financial Partners", "IFP financial"];
    const INDUSTRY_TERMS = ["broker dealer acquisition", "financial advisor M&A", "RIA acquisition"];

    // Combine: watchlist companies + IFP terms + fallback industry terms if watchlist is empty
    const newsSearchTerms = [
      ...IFP_TERMS,
      ...watchlistNames,
      ...(watchlistNames.length === 0 ? INDUSTRY_TERMS : []),
    ].slice(0, 8);

    const secSearchTerms = [
      "Independent Financial Partners",
      ...watchlistNames,
    ].slice(0, 6);

    const [newsResults, secResults] = await Promise.all([
      Promise.all(newsSearchTerms.map((c) => fetchNews(c))),
      Promise.all(secSearchTerms.map((c) => fetchSECFilings(c))),
    ]);

    // Deduplicate news by title
    const seenTitles = new Set<string>();
    const allNews = newsResults.flat().filter((n) => {
      const key = n.title?.toLowerCase().trim();
      if (!key || seenTitles.has(key)) return false;
      seenTitles.add(key);
      return true;
    }).slice(0, 25);

    // Deduplicate filings by company + form + date
    const seenFilings = new Set<string>();
    const allFilings = secResults.flat().filter((f) => {
      const key = `${f.company}|${f.form}|${f.filed}`.toLowerCase();
      if (seenFilings.has(key)) return false;
      seenFilings.add(key);
      return true;
    }).slice(0, 15);

    res.json({
      date: todayStr(),
      watchlistCount: watchlist.length,
      news: allNews,
      filings: allFilings,
      companies: [...new Set([...IFP_TERMS.slice(0, 1), ...watchlistNames])].slice(0, 6),
    });
  });

  return httpServer;
}

// Demo analysis when no API key is present
function generateDemoAnalysis(mode: string | undefined, question: string | undefined, context: string): string {
  if (mode === "terms") {
    return `## Term Sheet Analysis (Demo Mode)

📊 **Deal Framework Evaluation**

### 1. Valuation Multiple
🟡 **YELLOW** — Unable to extract specific multiples from this document in demo mode. When connected to an LLM, the system will identify EV/EBITDA and EV/Revenue multiples and benchmark against market comparables (8-12x EBITDA for mid-market).

### 2. Leverage
🟡 **YELLOW** — Leverage analysis requires LLM processing. The system will flag anything above 5x EBITDA as elevated risk.

### 3. Financing Terms
🟢 **GREEN** — SOFR + spread analysis will be performed against the 300-450bps market benchmark.

### 4. Covenant Package
🟡 **YELLOW** — Covenant review pending LLM connection. The system will distinguish between financial (restrictive) and incurrence-based (founder-friendly) covenants.

### 5. Equity Structure
🟢 **GREEN** — Management rollover, earnout, and vesting terms will be evaluated against market standards.

### 6. Exit Provisions
🟢 **GREEN** — Tag-along, drag-along, and ROFR terms will be benchmarked.

### 7. Representations & Warranties
🟡 **YELLOW** — Materiality scrapes and knowledge qualifiers will be flagged.

---

**Overall: 🟡 AMBER — Configure your LLM API key to get full analysis.**

*To enable live analysis, add your OpenAI API key (or any OpenAI-compatible API) to the environment settings.*`;
  }

  if (context) {
    return `## Document Summary (Demo Mode)

I've received your document (${context.length.toLocaleString()} characters). Here's what the full analysis will cover when an LLM API key is configured:

- **Key Terms & Conditions** — Extracted and benchmarked against market standards
- **Risk Flags** — Unusual clauses, aggressive terms, or missing protections
- **Negotiation Points** — Specific areas where terms can be improved
- **Comparable Analysis** — How terms compare to recent market transactions

*Configure OPENAI_API_KEY in your environment to activate full AI analysis.*`;
  }

  return `## Intelligence Brief (Demo Mode)

This is the CEO Intelligence Platform running in demo mode. When configured with an LLM API key, you'll get:

- **Real-time M&A analysis** based on your uploaded documents
- **Term sheet evaluation** with traffic-light ratings
- **Deal framework assessment** benchmarked against market standards
- **Question answering** across all your uploaded documents

*Add your API key to enable full AI-powered analysis.*`;
}

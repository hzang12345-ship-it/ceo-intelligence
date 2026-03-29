import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useTheme } from "@/components/theme-provider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import {
  Building2, FileText, MessageSquare, Upload, Plus, X,
  TrendingUp, Shield, Search, Sun, Moon, RefreshCw,
  ExternalLink, ArrowUpRight, ArrowDownRight, Minus,
  Briefcase, Newspaper, Globe, AlertTriangle, Clock,
  ChevronRight, Loader2
} from "lucide-react";

type WatchListCompany = {
  id: number;
  name: string;
  ticker: string | null;
  cik: string | null;
  addedAt: string;
};

export default function Dashboard() {
  const { theme, toggleTheme } = useTheme();
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState("brief");
  const [searchCompany, setSearchCompany] = useState("");
  const [newCompany, setNewCompany] = useState("");
  const [selectedDoc, setSelectedDoc] = useState<number | null>(null);
  const [question, setQuestion] = useState("");
  const [analysisMode, setAnalysisMode] = useState<"ask" | "terms">("ask");

  // ── Watch List ──
  const { data: watchlist = [] } = useQuery<WatchListCompany[]>({
    queryKey: ["/api/watchlist"],
  });

  const addCompanyMutation = useMutation({
    mutationFn: async (name: string) => {
      const res = await apiRequest("POST", "/api/watchlist", { name });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/watchlist"] });
      setNewCompany("");
      toast({ title: "Company added to watch list" });
    },
  });

  const removeCompanyMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/watchlist/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/watchlist"] });
    },
  });

  // ── Morning Brief ──
  const { data: brief, isLoading: briefLoading, refetch: refetchBrief } = useQuery<any>({
    queryKey: ["/api/brief"],
    staleTime: 5 * 60 * 1000,
  });

  // ── SEC Filings ──
  const [secQuery, setSecQuery] = useState("");
  const { data: secFilings, isLoading: secLoading, refetch: refetchSec } = useQuery<any[]>({
    queryKey: ["/api/sec", secQuery],
    enabled: false,
  });

  // ── News ──
  const [newsQuery, setNewsQuery] = useState("");
  const { data: newsItems, isLoading: newsLoading, refetch: refetchNews } = useQuery<any[]>({
    queryKey: ["/api/news", newsQuery],
    enabled: false,
  });

  // ── Reddit / Sentiment ──
  const [redditQuery, setRedditQuery] = useState("");
  const [redditPosts, setRedditPosts] = useState<any[] | null>(null);
  const [redditLoading, setRedditLoading] = useState(false);
  const [chatterAnalysis, setChatterAnalysis] = useState<string | null>(null);
  const [chatterLoading, setChatterLoading] = useState(false);

  // ── Documents ──
  const { data: documents = [] } = useQuery<any[]>({
    queryKey: ["/api/documents"],
  });

  const [uploading, setUploading] = useState(false);

  const removeDocMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/documents/${id}`);
    },
    onSuccess: (_data, id) => {
      queryClient.invalidateQueries({ queryKey: ["/api/documents"] });
      if (selectedDoc === id) setSelectedDoc(null);
      toast({ title: "Document removed" });
    },
  });

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("./api/documents/upload", { method: "POST", body: form });
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      queryClient.invalidateQueries({ queryKey: ["/api/documents"] });
      setSelectedDoc(data.id);
      toast({ title: "Document uploaded", description: `${data.filename} — ${data.charCount.toLocaleString()} characters extracted` });
    } catch (err: any) {
      toast({ title: "Upload failed", description: err.message, variant: "destructive" });
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  // ── Analysis ──
  const [analysisResult, setAnalysisResult] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [exporting, setExporting] = useState(false);

  async function runAnalysis() {
    setAnalyzing(true);
    setAnalysisResult(null);
    try {
      const res = await apiRequest("POST", "/api/analyze", {
        documentId: selectedDoc,
        question,
        mode: analysisMode,
      });
      const data = await res.json();
      setAnalysisResult(data.response);
      if (data.note) {
        toast({ title: "Demo Mode", description: data.note });
      }
    } catch (err: any) {
      toast({ title: "Analysis failed", description: err.message, variant: "destructive" });
    } finally {
      setAnalyzing(false);
    }
  }

  async function exportReport() {
    if (!analysisResult) return;
    setExporting(true);
    try {
      const selectedDocName = documents.find((d: any) => d.id === selectedDoc)?.filename || "";
      const res = await fetch("./api/export-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          analysis: analysisResult,
          documentName: selectedDocName,
          mode: analysisMode,
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `deal-analysis-${selectedDocName.replace(/\.[^.]+$/, "") || "report"}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast({ title: "Report exported", description: "PDF downloaded successfully" });
    } catch (err: any) {
      toast({ title: "Export failed", description: err.message, variant: "destructive" });
    } finally {
      setExporting(false);
    }
  }

  async function exportChatterReport() {
    if (!chatterAnalysis) return;
    setExporting(true);
    try {
      const res = await fetch("./api/export-report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          analysis: chatterAnalysis,
          documentName: `Chatter Analysis — ${redditQuery}`,
          mode: "chatter",
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `chatter-analysis-${redditQuery.replace(/\s+/g, "-").toLowerCase()}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast({ title: "Report exported", description: "PDF downloaded successfully" });
    } catch (err: any) {
      toast({ title: "Export failed", description: err.message, variant: "destructive" });
    } finally {
      setExporting(false);
    }
  }

  // Search functions
  function searchSec() {
    if (!secQuery.trim()) return;
    refetchSec();
  }

  function searchNews() {
    if (!newsQuery.trim()) return;
    refetchNews();
  }

  async function searchReddit() {
    if (!redditQuery.trim()) return;
    setRedditLoading(true);
    setRedditPosts(null);
    setChatterAnalysis(null);
    try {
      // Fetch via our backend proxy (Reddit blocks direct server & iframe requests)
      const res = await fetch(`./api/reddit/${encodeURIComponent(redditQuery)}`);
      if (!res.ok) throw new Error("Failed to fetch");
      const data = await res.json();
      setRedditPosts(data.length > 0 ? data : []);
    } catch {
      setRedditPosts([]);
      toast({ title: "Reddit search failed", variant: "destructive" });
    } finally {
      setRedditLoading(false);
    }
  }

  async function generateChatterAnalysis() {
    if (!redditPosts || redditPosts.length === 0 || !redditQuery.trim()) return;
    setChatterLoading(true);
    setChatterAnalysis(null);
    try {
      const res = await apiRequest("POST", "/api/chatter-analysis", {
        company: redditQuery,
        posts: redditPosts.map((p) => ({
          title: p.title,
          subreddit: p.subreddit,
          selftext: p.selftext || "",
          score: p.score,
          numComments: p.numComments,
        })),
      });
      const data = await res.json();
      setChatterAnalysis(data.response || "No analysis generated.");
    } catch (err: any) {
      toast({ title: "Analysis failed", description: err.message, variant: "destructive" });
    } finally {
      setChatterLoading(false);
    }
  }

  return (
    <div className="h-screen flex flex-col overflow-hidden bg-background">
      {/* Header */}
      <header className="flex items-center justify-between px-5 py-3 border-b border-border bg-card/50 backdrop-blur-sm shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center">
            <Shield className="w-4 h-4 text-primary-foreground" />
          </div>
          <div>
            <h1 className="text-sm font-semibold tracking-tight" data-testid="text-app-title">CEO Intelligence</h1>
            <p className="text-xs text-muted-foreground">M&A Deal Intelligence Platform</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="text-xs tabular-nums" data-testid="text-watchlist-count">
            {watchlist.length} Watched
          </Badge>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={toggleTheme}
            data-testid="button-toggle-theme"
          >
            {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </Button>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar — Watch List */}
        <aside className="w-60 border-r border-border bg-sidebar text-sidebar-foreground flex flex-col shrink-0 overflow-hidden">
          <div className="p-3 border-b border-sidebar-border">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Watch List</h2>
            <div className="flex gap-1">
              <Input
                placeholder="Add company..."
                value={newCompany}
                onChange={(e) => setNewCompany(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && newCompany.trim()) {
                    addCompanyMutation.mutate(newCompany.trim());
                  }
                }}
                className="h-7 text-xs bg-sidebar-accent border-sidebar-border"
                data-testid="input-add-company"
              />
              <Button
                size="icon"
                className="h-7 w-7 shrink-0"
                onClick={() => newCompany.trim() && addCompanyMutation.mutate(newCompany.trim())}
                disabled={addCompanyMutation.isPending}
                data-testid="button-add-company"
              >
                <Plus className="h-3 w-3" />
              </Button>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto overscroll-contain p-2 space-y-0.5">
            {watchlist.length === 0 && (
              <p className="text-xs text-muted-foreground px-2 py-4 text-center">
                Add companies to monitor SEC filings, news, and sentiment.
              </p>
            )}
            {watchlist.map((c) => (
              <div
                key={c.id}
                className="flex items-center justify-between px-2 py-1.5 rounded-md hover:bg-sidebar-accent/50 group text-xs"
                data-testid={`card-company-${c.id}`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Building2 className="h-3 w-3 shrink-0 text-muted-foreground" />
                  <span className="truncate">{c.name}</span>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-5 w-5 opacity-0 group-hover:opacity-100 shrink-0"
                  onClick={() => removeCompanyMutation.mutate(c.id)}
                  data-testid={`button-remove-${c.id}`}
                >
                  <X className="h-3 w-3" />
                </Button>
              </div>
            ))}
          </div>
        </aside>

        {/* Dashboard Tabs */}
        <main className="flex-1 overflow-y-auto overscroll-contain">
          <Tabs value={activeTab} onValueChange={setActiveTab} className="h-full flex flex-col">
            <div className="px-4 pt-3 pb-0 shrink-0">
              <TabsList className="h-8" data-testid="tabs-navigation">
                <TabsTrigger value="brief" className="text-xs gap-1.5" data-testid="tab-brief">
                  <Briefcase className="h-3 w-3" /> Brief
                </TabsTrigger>
                <TabsTrigger value="news" className="text-xs gap-1.5" data-testid="tab-news">
                  <Newspaper className="h-3 w-3" /> M&A News
                </TabsTrigger>
                <TabsTrigger value="sec" className="text-xs gap-1.5" data-testid="tab-sec">
                  <FileText className="h-3 w-3" /> SEC Filings
                </TabsTrigger>
                <TabsTrigger value="reddit" className="text-xs gap-1.5" data-testid="tab-reddit">
                  <MessageSquare className="h-3 w-3" /> Sentiment
                </TabsTrigger>
                <TabsTrigger value="analyzer" className="text-xs gap-1.5" data-testid="tab-analyzer">
                  <TrendingUp className="h-3 w-3" /> Deal Analyzer
                </TabsTrigger>
              </TabsList>
            </div>

            {/* ── Morning Brief ── */}
            <TabsContent value="brief" className="flex-1 p-4 overflow-y-auto overscroll-contain mt-0">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-base font-semibold">Intelligence Brief</h2>
                  <p className="text-xs text-muted-foreground">
                    {new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}
                  </p>
                </div>
                <Button variant="outline" size="sm" className="h-7 text-xs gap-1" onClick={() => refetchBrief()} data-testid="button-refresh-brief">
                  <RefreshCw className="h-3 w-3" /> Refresh
                </Button>
              </div>

              {briefLoading ? (
                <div className="flex items-center gap-2 text-sm text-muted-foreground py-8 justify-center">
                  <Loader2 className="h-4 w-4 animate-spin" /> Loading intelligence...
                </div>
              ) : brief ? (
                <div className="space-y-4">
                  {/* KPI Row */}
                  <div className="grid grid-cols-3 gap-3">
                    <Card className="border-card-border">
                      <CardContent className="p-3">
                        <div className="text-xs text-muted-foreground mb-1">News Stories</div>
                        <div className="text-lg font-semibold tabular-nums" data-testid="text-news-count">{brief.news?.length || 0}</div>
                      </CardContent>
                    </Card>
                    <Card className="border-card-border">
                      <CardContent className="p-3">
                        <div className="text-xs text-muted-foreground mb-1">SEC Filings</div>
                        <div className="text-lg font-semibold tabular-nums" data-testid="text-filings-count">{brief.filings?.length || 0}</div>
                      </CardContent>
                    </Card>
                    <Card className="border-card-border">
                      <CardContent className="p-3">
                        <div className="text-xs text-muted-foreground mb-1">Companies Watched</div>
                        <div className="text-lg font-semibold tabular-nums">{brief.watchlistCount || 0}</div>
                      </CardContent>
                    </Card>
                  </div>

                  {/* News Feed */}
                  {brief.news?.length > 0 && (
                    <Card className="border-card-border">
                      <CardHeader className="py-2.5 px-4">
                        <CardTitle className="text-sm font-semibold flex items-center gap-2">
                          <Newspaper className="h-3.5 w-3.5 text-primary" /> Latest M&A News
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="px-4 pb-3">
                        <div className="space-y-2">
                          {brief.news.slice(0, 10).map((item: any, i: number) => (
                            <div key={i} className="flex items-start gap-2 py-1.5 border-b border-border/50 last:border-0">
                              <div className="w-1.5 h-1.5 rounded-full bg-chart-1 mt-1.5 shrink-0" />
                              <div className="min-w-0 flex-1">
                                <a
                                  href={item.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-xs font-medium hover:text-primary transition-colors leading-snug block"
                                  data-testid={`link-news-${i}`}
                                >
                                  {item.title}
                                </a>
                                <div className="flex items-center gap-2 mt-0.5">
                                  {item.source && (
                                    <span className="text-[10px] text-muted-foreground">{item.source}</span>
                                  )}
                                  {item.publishedAt && (
                                    <span className="text-[10px] text-muted-foreground">
                                      {formatTimeAgo(item.publishedAt)}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <a href={item.url} target="_blank" rel="noopener noreferrer" className="shrink-0">
                                <ExternalLink className="h-3 w-3 text-muted-foreground hover:text-primary" />
                              </a>
                            </div>
                          ))}
                        </div>
                      </CardContent>
                    </Card>
                  )}

                  {/* SEC Filings from Brief */}
                  {brief.filings?.length > 0 && (
                    <Card className="border-card-border">
                      <CardHeader className="py-2.5 px-4">
                        <CardTitle className="text-sm font-semibold flex items-center gap-2">
                          <FileText className="h-3.5 w-3.5 text-primary" /> Recent SEC Filings
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="px-4 pb-3">
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="border-b border-border">
                                <th className="text-left py-1.5 font-medium text-muted-foreground">Company</th>
                                <th className="text-left py-1.5 font-medium text-muted-foreground">Form</th>
                                <th className="text-left py-1.5 font-medium text-muted-foreground">Filed</th>
                                <th className="text-right py-1.5 font-medium text-muted-foreground">Link</th>
                              </tr>
                            </thead>
                            <tbody>
                              {brief.filings.slice(0, 10).map((f: any, i: number) => (
                                <tr key={i} className="border-b border-border/50 last:border-0" data-testid={`row-filing-${i}`}>
                                  <td className="py-1.5">{f.company}</td>
                                  <td className="py-1.5">
                                    <Badge variant="outline" className="text-[10px] px-1.5 py-0">{f.form}</Badge>
                                  </td>
                                  <td className="py-1.5 tabular-nums text-muted-foreground">{f.filed}</td>
                                  <td className="py-1.5 text-right">
                                    <a href={f.url} target="_blank" rel="noopener noreferrer">
                                      <ExternalLink className="h-3 w-3 text-muted-foreground hover:text-primary inline" />
                                    </a>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </CardContent>
                    </Card>
                  )}

                  {brief.news?.length === 0 && brief.filings?.length === 0 && (
                    <Card className="border-card-border">
                      <CardContent className="p-6 text-center text-sm text-muted-foreground">
                        <AlertTriangle className="h-5 w-5 mx-auto mb-2 text-muted-foreground/50" />
                        Add companies to your watch list to see their intelligence brief.
                      </CardContent>
                    </Card>
                  )}
                </div>
              ) : null}
            </TabsContent>

            {/* ── M&A News ── */}
            <TabsContent value="news" className="flex-1 p-4 overflow-y-auto overscroll-contain mt-0">
              <div className="mb-4">
                <h2 className="text-base font-semibold mb-2">M&A News Feed</h2>
                <div className="flex gap-2">
                  <Input
                    placeholder="Search company or topic..."
                    value={newsQuery}
                    onChange={(e) => setNewsQuery(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && searchNews()}
                    className="h-8 text-xs"
                    data-testid="input-news-search"
                  />
                  <Button size="sm" className="h-8 text-xs gap-1" onClick={searchNews} disabled={newsLoading} data-testid="button-search-news">
                    {newsLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Search className="h-3 w-3" />}
                    Search
                  </Button>
                </div>
                {/* Quick buttons for watchlist */}
                {watchlist.length > 0 && (
                  <div className="flex gap-1 mt-2 flex-wrap">
                    {watchlist.slice(0, 6).map((c) => (
                      <Button
                        key={c.id}
                        variant="outline"
                        size="sm"
                        className="h-6 text-[10px] px-2"
                        onClick={() => {
                          setNewsQuery(c.name);
                          setTimeout(() => refetchNews(), 100);
                        }}
                        data-testid={`button-news-quick-${c.id}`}
                      >
                        {c.name}
                      </Button>
                    ))}
                  </div>
                )}
              </div>

              {newsItems && newsItems.length > 0 ? (
                <div className="space-y-2">
                  {newsItems.map((item: any, i: number) => (
                    <Card key={i} className="border-card-border">
                      <CardContent className="p-3">
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-medium hover:text-primary transition-colors leading-snug block"
                          data-testid={`link-news-item-${i}`}
                        >
                          {item.title}
                        </a>
                        <div className="flex items-center gap-3 mt-1">
                          {item.source && (
                            <span className="text-[10px] text-muted-foreground">{item.source}</span>
                          )}
                          {item.publishedAt && (
                            <span className="text-[10px] text-muted-foreground">{formatTimeAgo(item.publishedAt)}</span>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              ) : newsItems && newsItems.length === 0 ? (
                <div className="text-center text-sm text-muted-foreground py-8">
                  No news found. Try a different search term.
                </div>
              ) : (
                <div className="text-center text-sm text-muted-foreground py-8">
                  <Globe className="h-8 w-8 mx-auto mb-3 text-muted-foreground/30" />
                  Search for M&A news by company or topic.
                </div>
              )}
            </TabsContent>

            {/* ── SEC Filings ── */}
            <TabsContent value="sec" className="flex-1 p-4 overflow-y-auto overscroll-contain mt-0">
              <div className="mb-4">
                <h2 className="text-base font-semibold mb-2">SEC EDGAR Filings</h2>
                <div className="flex gap-2">
                  <Input
                    placeholder="Company name..."
                    value={secQuery}
                    onChange={(e) => setSecQuery(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && searchSec()}
                    className="h-8 text-xs"
                    data-testid="input-sec-search"
                  />
                  <Button size="sm" className="h-8 text-xs gap-1" onClick={searchSec} disabled={secLoading} data-testid="button-search-sec">
                    {secLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Search className="h-3 w-3" />}
                    Search
                  </Button>
                </div>
                {watchlist.length > 0 && (
                  <div className="flex gap-1 mt-2 flex-wrap">
                    {watchlist.slice(0, 6).map((c) => (
                      <Button
                        key={c.id}
                        variant="outline"
                        size="sm"
                        className="h-6 text-[10px] px-2"
                        onClick={() => {
                          setSecQuery(c.name);
                          setTimeout(() => refetchSec(), 100);
                        }}
                      >
                        {c.name}
                      </Button>
                    ))}
                  </div>
                )}
              </div>

              {secFilings && secFilings.length > 0 ? (
                <Card className="border-card-border">
                  <CardContent className="p-0">
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-border bg-muted/30">
                            <th className="text-left py-2 px-3 font-medium text-muted-foreground">Company</th>
                            <th className="text-left py-2 px-3 font-medium text-muted-foreground">Form Type</th>
                            <th className="text-left py-2 px-3 font-medium text-muted-foreground">Filed Date</th>
                            <th className="text-left py-2 px-3 font-medium text-muted-foreground">Description</th>
                            <th className="text-right py-2 px-3 font-medium text-muted-foreground">Link</th>
                          </tr>
                        </thead>
                        <tbody>
                          {secFilings.map((f: any, i: number) => (
                            <tr key={i} className="border-b border-border/50 last:border-0 hover:bg-muted/20" data-testid={`row-sec-${i}`}>
                              <td className="py-2 px-3 font-medium">{f.company}</td>
                              <td className="py-2 px-3">
                                <Badge variant={f.form === "8-K" ? "default" : "outline"} className="text-[10px] px-1.5 py-0">
                                  {f.form}
                                </Badge>
                              </td>
                              <td className="py-2 px-3 tabular-nums text-muted-foreground">{f.filed}</td>
                              <td className="py-2 px-3 text-muted-foreground max-w-[300px] truncate">{f.description}</td>
                              <td className="py-2 px-3 text-right">
                                <a href={f.url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline inline-flex items-center gap-1">
                                  View <ExternalLink className="h-3 w-3" />
                                </a>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>
              ) : secFilings && secFilings.length === 0 ? (
                <div className="text-center text-sm text-muted-foreground py-8">
                  No filings found for this company.
                </div>
              ) : (
                <div className="text-center text-sm text-muted-foreground py-8">
                  <FileText className="h-8 w-8 mx-auto mb-3 text-muted-foreground/30" />
                  Search SEC EDGAR for recent filings (8-K, 10-K, 10-Q, S-1).
                </div>
              )}
            </TabsContent>

            {/* ── Reddit Sentiment ── */}
            <TabsContent value="reddit" className="flex-1 p-4 overflow-y-auto overscroll-contain mt-0">
              <div className="mb-4">
                <h2 className="text-base font-semibold mb-2">Social Sentiment</h2>
                <div className="flex gap-2">
                  <Input
                    placeholder="Company or ticker..."
                    value={redditQuery}
                    onChange={(e) => setRedditQuery(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && searchReddit()}
                    className="h-8 text-xs"
                    data-testid="input-reddit-search"
                  />
                  <Button size="sm" className="h-8 text-xs gap-1" onClick={searchReddit} disabled={redditLoading} data-testid="button-search-reddit">
                    {redditLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Search className="h-3 w-3" />}
                    Search
                  </Button>
                </div>
                {watchlist.length > 0 && (
                  <div className="flex gap-1 mt-2 flex-wrap">
                    {watchlist.slice(0, 6).map((c) => (
                      <Button
                        key={c.id}
                        variant="outline"
                        size="sm"
                        className="h-6 text-[10px] px-2"
                        onClick={() => {
                          setRedditQuery(c.name);
                          // Trigger search after state update
                          setTimeout(() => {
                            const btn = document.querySelector('[data-testid="button-search-reddit"]') as HTMLButtonElement;
                            btn?.click();
                          }, 150);
                        }}
                      >
                        {c.name}
                      </Button>
                    ))}
                  </div>
                )}
              </div>

              {redditPosts && redditPosts.length > 0 ? (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* Left — Posts */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-medium text-muted-foreground">{redditPosts.length} mentions found</span>
                    </div>
                    <div className="space-y-1.5 max-h-[calc(100vh-280px)] overflow-y-auto overscroll-contain pr-1">
                      {redditPosts.map((post: any, i: number) => (
                        <Card key={i} className="border-card-border">
                          <CardContent className="p-2.5">
                            <a
                              href={post.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs font-medium hover:text-primary transition-colors leading-snug block"
                              data-testid={`link-reddit-${i}`}
                            >
                              {post.title}
                            </a>
                            <div className="flex items-center gap-2 mt-1">
                              <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                                {post.subreddit.startsWith("r/") ? post.subreddit : `r/${post.subreddit}`}
                              </Badge>
                              <span className="text-[10px] text-muted-foreground">
                                {formatTimeAgo(post.created)}
                              </span>
                            </div>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  </div>

                  {/* Right — Chatter Analysis */}
                  <div>
                    <Card className="border-card-border h-full">
                      <CardHeader className="py-2.5 px-4 border-b border-card-border flex flex-row items-center justify-between">
                        <CardTitle className="text-sm font-semibold">Chatter Analysis</CardTitle>
                        <div className="flex items-center gap-1.5">
                          {chatterAnalysis && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-7 text-xs gap-1"
                              onClick={() => exportChatterReport()}
                              disabled={exporting}
                              data-testid="button-export-chatter"
                            >
                              {exporting ? (
                                <><Loader2 className="h-3 w-3 animate-spin" /> Exporting...</>
                              ) : (
                                <><FileText className="h-3 w-3" /> Export PDF</>
                              )}
                            </Button>
                          )}
                          <Button
                            variant={chatterAnalysis ? "outline" : "default"}
                            size="sm"
                            className="h-7 text-xs gap-1"
                            onClick={generateChatterAnalysis}
                            disabled={chatterLoading}
                            data-testid="button-chatter-analysis"
                          >
                            {chatterLoading ? (
                              <><Loader2 className="h-3 w-3 animate-spin" /> Analyzing...</>
                            ) : chatterAnalysis ? (
                              <><RefreshCw className="h-3 w-3" /> Refresh</>
                            ) : (
                              <><TrendingUp className="h-3 w-3" /> Generate Analysis</>
                            )}
                          </Button>
                        </div>
                      </CardHeader>
                      <CardContent className="p-4 overflow-y-auto max-h-[calc(100vh-280px)]">
                        {chatterAnalysis ? (
                          <div className="prose text-foreground whitespace-pre-wrap text-xs leading-relaxed" data-testid="text-chatter-analysis">
                            {renderMarkdown(chatterAnalysis)}
                          </div>
                        ) : (
                          <div className="text-center text-sm text-muted-foreground py-8">
                            <TrendingUp className="h-6 w-6 mx-auto mb-2 text-muted-foreground/30" />
                            <p className="text-xs">Click Generate Analysis to produce an AI-powered</p>
                            <p className="text-xs">sentiment report from the collected mentions.</p>
                            <p className="text-[10px] mt-2 text-muted-foreground/70">
                              Includes: strengths, weaknesses, competitive positioning, and improvement areas.
                            </p>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  </div>
                </div>
              ) : redditPosts && redditPosts.length === 0 ? (
                <div className="text-center text-sm text-muted-foreground py-8">
                  No mentions found. Try a different company or ticker.
                </div>
              ) : (
                <div className="text-center text-sm text-muted-foreground py-8">
                  <MessageSquare className="h-8 w-8 mx-auto mb-3 text-muted-foreground/30" />
                  Search for company mentions to see social sentiment and AI-powered chatter analysis.
                </div>
              )}
            </TabsContent>

            {/* ── Deal Analyzer ── */}
            <TabsContent value="analyzer" className="flex-1 p-4 overflow-y-auto overscroll-contain mt-0">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 h-full">
                {/* Left — Upload & Question */}
                <div className="space-y-3">
                  <h2 className="text-base font-semibold">Deal Framework Analyzer</h2>

                  {/* Upload */}
                  <Card className="border-card-border">
                    <CardContent className="p-3">
                      <div className="flex items-center gap-2 mb-2">
                        <Upload className="h-3.5 w-3.5 text-primary" />
                        <span className="text-xs font-medium">Upload Document</span>
                      </div>
                      <label className="block">
                        <div className="border-2 border-dashed border-border rounded-lg p-4 text-center cursor-pointer hover:border-primary/50 transition-colors">
                          <input
                            type="file"
                            className="hidden"
                            accept=".pdf,.txt,.csv,.doc,.docx"
                            onChange={handleUpload}
                            disabled={uploading}
                            data-testid="input-file-upload"
                          />
                          {uploading ? (
                            <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
                              <Loader2 className="h-4 w-4 animate-spin" /> Processing document...
                            </div>
                          ) : (
                            <>
                              <Upload className="h-5 w-5 mx-auto text-muted-foreground/50 mb-1" />
                              <p className="text-xs text-muted-foreground">
                                Drop PDF, TXT, or CSV files here
                              </p>
                            </>
                          )}
                        </div>
                      </label>
                    </CardContent>
                  </Card>

                  {/* Document List */}
                  {documents.length > 0 && (
                    <Card className="border-card-border">
                      <CardContent className="p-3">
                        <span className="text-xs font-medium mb-2 block">Uploaded Documents</span>
                        <div className="space-y-1">
                          {documents.map((d: any) => (
                            <div
                              key={d.id}
                              className={`flex items-center justify-between px-2 py-1.5 rounded-md cursor-pointer text-xs transition-colors group ${
                                selectedDoc === d.id ? "bg-primary/10 text-primary" : "hover:bg-muted/50"
                              }`}
                              onClick={() => setSelectedDoc(d.id)}
                              data-testid={`card-doc-${d.id}`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <FileText className="h-3 w-3 shrink-0" />
                                <span className="truncate">{d.filename}</span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0 ml-2">
                                <span className="text-[10px] text-muted-foreground">
                                  {(d.contentLength / 1000).toFixed(0)}k
                                </span>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-5 w-5 opacity-0 group-hover:opacity-100"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    removeDocMutation.mutate(d.id);
                                  }}
                                  data-testid={`button-remove-doc-${d.id}`}
                                >
                                  <X className="h-3 w-3" />
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </CardContent>
                    </Card>
                  )}

                  {/* Analysis Mode */}
                  <Card className="border-card-border">
                    <CardContent className="p-3">
                      <span className="text-xs font-medium mb-2 block">Analysis Mode</span>
                      <div className="flex gap-2 mb-3">
                        <Button
                          variant={analysisMode === "ask" ? "default" : "outline"}
                          size="sm"
                          className="h-7 text-xs flex-1"
                          onClick={() => setAnalysisMode("ask")}
                          data-testid="button-mode-ask"
                        >
                          Ask Question
                        </Button>
                        <Button
                          variant={analysisMode === "terms" ? "default" : "outline"}
                          size="sm"
                          className="h-7 text-xs flex-1"
                          onClick={() => setAnalysisMode("terms")}
                          data-testid="button-mode-terms"
                        >
                          Term Sheet Analysis
                        </Button>
                      </div>

                      <Textarea
                        placeholder={
                          analysisMode === "terms"
                            ? "Upload a term sheet and click Run Deal Framework for a full evaluation..."
                            : "Ask a question about your uploaded documents..."
                        }
                        value={question}
                        onChange={(e) => setQuestion(e.target.value)}
                        className="text-xs min-h-[80px] resize-none"
                        data-testid="input-question"
                      />

                      <Button
                        className="w-full mt-2 h-8 text-xs gap-1"
                        onClick={runAnalysis}
                        disabled={analyzing || (!selectedDoc && !question.trim())}
                        data-testid="button-analyze"
                      >
                        {analyzing ? (
                          <>
                            <Loader2 className="h-3 w-3 animate-spin" /> Analyzing...
                          </>
                        ) : (
                          <>
                            <TrendingUp className="h-3 w-3" />
                            {analysisMode === "terms" ? "Run Deal Framework" : "Analyze"}
                          </>
                        )}
                      </Button>
                    </CardContent>
                  </Card>
                </div>

                {/* Right — Results */}
                <div className="min-h-0">
                  <Card className="border-card-border h-full">
                    <CardHeader className="py-2.5 px-4 border-b border-card-border flex flex-row items-center justify-between">
                      <CardTitle className="text-sm font-semibold">Analysis Results</CardTitle>
                      {analysisResult && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 text-xs gap-1"
                          onClick={exportReport}
                          disabled={exporting}
                          data-testid="button-export-report"
                        >
                          {exporting ? (
                            <><Loader2 className="h-3 w-3 animate-spin" /> Exporting...</>
                          ) : (
                            <><FileText className="h-3 w-3" /> Export PDF</>
                          )}
                        </Button>
                      )}
                    </CardHeader>
                    <CardContent className="p-4 overflow-y-auto max-h-[calc(100vh-220px)]">
                      {analysisResult ? (
                        <div className="prose text-foreground whitespace-pre-wrap text-xs leading-relaxed" data-testid="text-analysis-result">
                          {renderMarkdown(analysisResult)}
                        </div>
                      ) : (
                        <div className="text-center text-sm text-muted-foreground py-12">
                          <TrendingUp className="h-8 w-8 mx-auto mb-3 text-muted-foreground/30" />
                          <p className="text-xs">Upload a document and run analysis to see results here.</p>
                          <p className="text-[10px] mt-2 text-muted-foreground/70">
                            Supports term sheet evaluation, loan analysis, and general document Q&A.
                          </p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>
              </div>
            </TabsContent>
          </Tabs>
        </main>
      </div>
    </div>
  );
}

// ── Helpers ──

function formatTimeAgo(dateStr: string): string {
  try {
    const date = new Date(dateStr);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const mins = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);

    if (mins < 60) return `${mins}m ago`;
    if (hours < 24) return `${hours}h ago`;
    if (days < 30) return `${days}d ago`;
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  } catch {
    return dateStr;
  }
}

function renderMarkdown(text: string): React.ReactNode {
  // Simple markdown renderer for analysis results
  const lines = text.split("\n");
  const elements: React.ReactNode[] = [];

  lines.forEach((line, i) => {
    if (line.startsWith("## ")) {
      elements.push(<h2 key={i} className="text-sm font-semibold mt-4 mb-1.5">{line.replace("## ", "")}</h2>);
    } else if (line.startsWith("### ")) {
      elements.push(<h3 key={i} className="text-xs font-semibold mt-3 mb-1">{line.replace("### ", "")}</h3>);
    } else if (line.startsWith("---")) {
      elements.push(<hr key={i} className="my-3 border-border" />);
    } else if (line.startsWith("- ") || line.startsWith("* ")) {
      elements.push(
        <div key={i} className="flex gap-1.5 ml-2 mb-0.5">
          <span className="text-muted-foreground mt-0.5">•</span>
          <span>{renderInline(line.slice(2))}</span>
        </div>
      );
    } else if (line.trim() === "") {
      elements.push(<div key={i} className="h-1.5" />);
    } else {
      elements.push(<p key={i} className="mb-1">{renderInline(line)}</p>);
    }
  });

  return elements;
}

function renderInline(text: string): React.ReactNode {
  // Bold and emoji rendering
  const parts = text.split(/(\*\*.*?\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={i} className="font-semibold">{part.slice(2, -2)}</strong>;
    }
    return part;
  });
}

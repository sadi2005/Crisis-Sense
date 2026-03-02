import { useEffect, useState, useCallback, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import {
  AlertTriangle, Eye, FileText, Loader2, LogOut, RefreshCw,
  Download, Bot, Clock, Brain, Shield, ChevronDown, ChevronUp,
  X, BarChart3, Layers, Filter as FilterIcon,
} from "lucide-react";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
  DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";

// ── Types ──────────────────────────────────────────────────────────────────────

type Incident = {
  id: string; category: string; area: string;
  status: "active" | "monitoring" | "resolved";
  severity: number; report_count: number;
  ai_summary: string | null;
  created_at: string; updated_at: string;
};

type IncidentReport = {
  id: string; title: string | null; content: string | null;
  category: string | null; area: string | null;
  status: string; created_at: string;
};

type IntelligenceSuggestion = {
  id: string;
  type: "cross_category_link" | "temporal_cluster" | "weak_signal" | "escalation_risk";
  title: string; description: string; area: string;
  categories_involved: string[];
  confidence: number;
  confidence_level: "عالية" | "متوسطة" | "منخفضة";
  reasoning: string; suggested_action: string;
  report_ids: string[];
};

type IntelScanResult = {
  suggestions: IntelligenceSuggestion[];
  reports_scanned: number;
  scan_duration_ms: number;
};

// ── Helpers ────────────────────────────────────────────────────────────────────

const CAT_ICONS: Record<string, string> = {
  "صحة": "🏥", "مياه وصرف صحي": "💧", "غذاء وتغذية": "🍞",
  "مأوى وخيم": "⛺", "الشتاء والتدفئة": "🔥",
  "الوصول للخدمات الطبية": "🚑", "لا أعرف / أخرى": "❓",
};

function catIcon(c: string) { return CAT_ICONS[c] ?? "❓"; }

function timeAgo(iso: string): string {
  const m = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "الآن";
  if (m < 60) return `منذ ${m} د`;
  const h = Math.floor(m / 60);
  if (h < 24) return `منذ ${h} س`;
  return `منذ ${Math.floor(h / 24)} يوم`;
}

function sevColor(s: number) {
  if (s >= 5) return "bg-red-600"; if (s >= 4) return "bg-orange-500";
  if (s >= 3) return "bg-amber-500"; if (s >= 2) return "bg-blue-500";
  return "bg-slate-400";
}

async function authedFetch(url: string, init?: RequestInit): Promise<Response> {
  const { data: { session } } = await supabase.auth.getSession();
  const headers: HeadersInit = { ...(init?.headers ?? {}) };
  if (session?.access_token) {
    (headers as Record<string, string>)["Authorization"] = `Bearer ${session.access_token}`;
  }
  return fetch(url, { ...init, headers, credentials: "include" });
}

// ── SeverityBar ────────────────────────────────────────────────────────────────

function SeverityBar({ level }: { level: number }) {
  return (
    <div className="flex items-center gap-0.5" title={`الخطورة: ${level}/5`}>
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className={`h-1.5 w-3 rounded-sm ${i < level ? (level >= 4 ? "bg-red-500" : level >= 3 ? "bg-amber-500" : "bg-blue-500") : "bg-muted"
          }`} />
      ))}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
//  CRISIS DETAIL PANEL — Full deep-dive with institutional action density
// ═══════════════════════════════════════════════════════════════════════════════

function CrisisDetailPanel({
  incident, onClose, onAnalyze, onExport, canAnalyze, isAnalyzing,
}: {
  incident: Incident; onClose: () => void;
  onAnalyze: (id: string) => void; onExport: (id: string) => void;
  canAnalyze: boolean; isAnalyzing: boolean;
}) {
  const reportsQ = useQuery<IncidentReport[]>({
    queryKey: ["incident-reports", incident.id],
    queryFn: async () => {
      const r = await authedFetch(`/api/incidents/${incident.id}/reports?limit=100`);
      if (!r.ok) throw new Error("Failed");
      return r.json();
    },
    staleTime: 15_000,
  });
  const reports = reportsQ.data ?? [];

  return (
    <div className="h-full flex flex-col bg-background">
      {/* Header */}
      <div className="p-5 border-b bg-gradient-to-r from-slate-50 to-transparent dark:from-slate-900/50">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <span className="text-4xl">{catIcon(incident.category)}</span>
            <div>
              <h2 className="text-xl font-bold">{incident.category}</h2>
              <p className="text-sm text-muted-foreground">{incident.area} • {incident.report_count} بلاغ • {timeAgo(incident.updated_at)}</p>
            </div>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="w-4 h-4" /></Button>
        </div>

        <div className="flex items-center gap-2 mt-3">
          <Badge className={`${incident.status === "active" ? "bg-red-600" : "bg-amber-500"} text-white text-xs`}>
            {incident.status === "active" ? "أزمة نشطة" : "تحت المراقبة"}
          </Badge>
          <SeverityBar level={incident.severity} />
          <span className="text-xs text-muted-foreground">خطورة {incident.severity}/5</span>
        </div>

        {/* ── ACTION BAR — Institutional Grade ── */}
        <div className="flex flex-wrap items-center gap-2 mt-4 pt-3 border-t" onClick={e => e.stopPropagation()}>
          <Button size="sm" className="gap-1.5 bg-green-700 hover:bg-green-800 text-white text-xs font-semibold"
            onClick={() => onExport(incident.id)}>
            <Download className="w-3.5 h-3.5" /> تصدير ملف مؤسسي
          </Button>
          {canAnalyze && (
            <Button size="sm" variant="outline" className="gap-1.5 text-xs border-blue-300 text-blue-700 hover:bg-blue-50 dark:border-blue-700 dark:text-blue-300"
              onClick={() => onAnalyze(incident.id)} disabled={isAnalyzing}>
              {isAnalyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Brain className="w-3.5 h-3.5" />}
              {incident.ai_summary ? "إعادة التقييم" : "تحليل ذكي"}
            </Button>
          )}
        </div>
      </div>

      {/* Body tabs */}
      <Tabs defaultValue="justification" className="flex-1 flex flex-col min-h-0">
        <TabsList className="mx-5 mt-3 bg-muted/50 w-fit justify-start">
          <TabsTrigger value="justification" className="text-xs gap-1"><Brain className="w-3 h-3" /> التبرير والتحليل</TabsTrigger>
          <TabsTrigger value="reports" className="text-xs gap-1"><FileText className="w-3 h-3" /> البلاغات ({reports.length})</TabsTrigger>
        </TabsList>

        {/* AI JUSTIFICATION TAB */}
        <TabsContent value="justification" className="flex-1 overflow-auto">
          <ScrollArea className="h-full">
            <div className="p-5 space-y-4">
              {incident.ai_summary ? (
                <>
                  <div className="rounded-xl p-5 bg-gradient-to-br from-blue-50/80 to-purple-50/40 dark:from-blue-950/30 dark:to-purple-950/15 border border-blue-200/60 dark:border-blue-800/30">
                    <div className="flex items-center gap-2 mb-4">
                      <Brain className="w-5 h-5 text-blue-600" />
                      <span className="font-bold text-blue-800 dark:text-blue-300">لماذا هذه أزمة حقيقية؟</span>
                    </div>
                    <div className="text-sm leading-[1.8] whitespace-pre-line text-foreground">
                      {incident.ai_summary}
                    </div>
                  </div>

                  {/* Evidence summary */}
                  <Card className="p-4 border-amber-200/60 dark:border-amber-800/30 bg-amber-50/30 dark:bg-amber-950/10">
                    <div className="flex items-center gap-2 mb-2">
                      <Shield className="w-4 h-4 text-amber-600" />
                      <span className="font-semibold text-sm text-amber-800 dark:text-amber-300">ملخص الأدلة</span>
                    </div>
                    <ul className="text-xs text-muted-foreground space-y-1.5 list-disc list-inside">
                      <li>{incident.report_count} بلاغ ميداني مرتبط</li>
                      <li>المنطقة: {incident.area}</li>
                      <li>الفئة الأساسية: {incident.category}</li>
                      <li>درجة الخطورة: {incident.severity}/5</li>
                      <li>آخر تحديث: {timeAgo(incident.updated_at)}</li>
                    </ul>
                  </Card>

                  <p className="text-[10px] text-muted-foreground italic mt-3">
                    ⚠️ هذا التحليل استشاري آلي — القرار النهائي يعود للمشغل البشري
                  </p>
                </>
              ) : (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <Bot className="w-14 h-14 text-muted-foreground/20 mb-4" />
                  <p className="text-sm text-muted-foreground mb-1">لم يتم إجراء التحليل الذكي لهذه الحادثة بعد</p>
                  <p className="text-xs text-muted-foreground mb-4">قم بتشغيل التحليل لتوليد التبرير والتقييم</p>
                  {canAnalyze && (
                    <Button className="gap-1.5 bg-blue-600 hover:bg-blue-700 text-white" size="sm"
                      onClick={() => onAnalyze(incident.id)} disabled={isAnalyzing}>
                      <Brain className="w-3.5 h-3.5" /> تشغيل التحليل الآن
                    </Button>
                  )}
                </div>
              )}
            </div>
          </ScrollArea>
        </TabsContent>

        {/* LINKED REPORTS TAB */}
        <TabsContent value="reports" className="flex-1 overflow-auto">
          <ScrollArea className="h-full">
            <div className="p-5 space-y-2">
              {reportsQ.isLoading ? (
                Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-16 rounded-lg" />)
              ) : reports.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-8">لا توجد بلاغات مرتبطة</p>
              ) : (
                reports.map(r => (
                  <Card key={r.id} className="p-3 space-y-1 hover:bg-muted/20 transition-colors">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs">
                        <span>{catIcon(r.category ?? "")}</span>
                        <span className="font-medium">{r.category ?? "—"}</span>
                        <span className="text-muted-foreground">• {r.area ?? "—"}</span>
                      </div>
                      <span className="text-[10px] text-muted-foreground">{timeAgo(r.created_at)}</span>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2">{r.content?.slice(0, 200) ?? r.title ?? "—"}</p>
                  </Card>
                ))
              )}
            </div>
          </ScrollArea>
        </TabsContent>
      </Tabs>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════════
//  MAIN DASHBOARD
// ═══════════════════════════════════════════════════════════════════════════════

export default function Dashboard() {
  const { user, org, logout, isAuthenticated, isLoading: authLoading } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [, navigate] = useLocation();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showTimeoutWarn, setShowTimeoutWarn] = useState(false);
  const [analyzingIds, setAnalyzingIds] = useState<Set<string>>(new Set());
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  // Reports filters
  const [rptCategoryFilter, setRptCategoryFilter] = useState<string>("all");
  const [rptAreaFilter, setRptAreaFilter] = useState<string>("all");

  // Intelligence
  const [intelData, setIntelData] = useState<IntelScanResult | null>(null);
  const [isScanning, setIsScanning] = useState(false);

  // ── Session timeout ──────────────────────────────────────────────────────
  const IDLE_WARN = 28 * 60_000;
  const IDLE_OUT = 30 * 60_000;
  const wRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const oRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const resetIdle = useCallback(() => {
    if (wRef.current) clearTimeout(wRef.current);
    if (oRef.current) clearTimeout(oRef.current);
    setShowTimeoutWarn(false);
    wRef.current = setTimeout(() => setShowTimeoutWarn(true), IDLE_WARN);
    oRef.current = setTimeout(async () => {
      setShowTimeoutWarn(false);
      try { await logout(); } catch { }
      navigate("/login");
    }, IDLE_OUT);
  }, [logout, navigate]);

  useEffect(() => {
    if (!isAuthenticated) return;
    const events = ["mousemove", "keydown", "mousedown", "touchstart", "scroll"];
    const h = () => resetIdle();
    events.forEach(e => window.addEventListener(e, h, { passive: true }));
    resetIdle();
    return () => {
      events.forEach(e => window.removeEventListener(e, h));
      if (wRef.current) clearTimeout(wRef.current);
      if (oRef.current) clearTimeout(oRef.current);
    };
  }, [isAuthenticated, resetIdle]);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) navigate("/login");
  }, [authLoading, isAuthenticated, navigate]);

  // ── Data queries ─────────────────────────────────────────────────────────

  const activeQ = useQuery<Incident[]>({
    queryKey: ["incidents", "active"],
    queryFn: async () => {
      const { data, error } = await supabase.from("incidents").select("*").eq("status", "active").order("updated_at", { ascending: false });
      if (error) throw error; return (data ?? []) as Incident[];
    },
    enabled: isAuthenticated, staleTime: 30_000,
  });

  const monitorQ = useQuery<Incident[]>({
    queryKey: ["incidents", "monitoring"],
    queryFn: async () => {
      const { data, error } = await supabase.from("incidents").select("*").eq("status", "monitoring").order("updated_at", { ascending: false });
      if (error) throw error; return (data ?? []) as Incident[];
    },
    enabled: isAuthenticated, staleTime: 30_000,
  });

  // Global reports query — the raw evidence table
  const reportsQ = useQuery<IncidentReport[]>({
    queryKey: ["all-reports"],
    queryFn: async () => {
      const { data, error } = await supabase.from("reports").select("id, title, content, category, area, status, created_at").order("created_at", { ascending: false }).limit(200);
      if (error) throw error; return (data ?? []) as IncidentReport[];
    },
    enabled: isAuthenticated, staleTime: 30_000,
  });

  const active = activeQ.data ?? [];
  const monitoring = monitorQ.data ?? [];
  const allIncidents = [...active, ...monitoring];
  const selectedIncident = allIncidents.find(i => i.id === selectedId) ?? null;
  const allReports = reportsQ.data ?? [];

  // Filtered reports
  const filteredReports = allReports.filter(r => {
    if (rptCategoryFilter !== "all" && r.category !== rptCategoryFilter) return false;
    if (rptAreaFilter !== "all" && r.area !== rptAreaFilter) return false;
    return true;
  });

  const reportCategories = Array.from(new Set(allReports.map(r => r.category).filter(Boolean)));
  const reportAreas = Array.from(new Set(allReports.map(r => r.area).filter(Boolean)));

  // Auto-refresh
  const invalidateAll = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ["incidents"] });
    await queryClient.invalidateQueries({ queryKey: ["all-reports"] });
  }, [queryClient]);

  useEffect(() => {
    const iv = setInterval(invalidateAll, 60_000);
    return () => clearInterval(iv);
  }, [invalidateAll]);

  // ── Actions ──────────────────────────────────────────────────────────────

  const handleRefresh = async () => {
    if (isRefreshing) return; setIsRefreshing(true);
    try { await invalidateAll(); toast({ title: "تم تحديث البيانات" }); }
    catch { toast({ title: "فشل التحديث", variant: "destructive" }); }
    finally { setIsRefreshing(false); }
  };

  const handleLogout = async () => {
    if (isLoggingOut) return; setIsLoggingOut(true);
    try { await logout(); navigate("/login"); }
    catch { toast({ title: "فشل تسجيل الخروج", variant: "destructive" }); }
    finally { setIsLoggingOut(false); }
  };

  const handleAnalyze = async (id: string) => {
    if (analyzingIds.has(id)) return;
    setAnalyzingIds(prev => new Set(Array.from(prev).concat(id)));
    try {
      const res = await authedFetch(`/api/incidents/${id}/analyze`, { method: "POST" });
      const body = await res.json().catch(() => ({} as any));
      if (!res.ok || !body.success) {
        toast({ title: "فشل التحليل", description: body.error ?? body.message ?? "خطأ", variant: "destructive" });
      } else {
        toast({ title: "✅ تم التحليل بنجاح" });
        setTimeout(invalidateAll, 1500);
      }
    } catch (e: any) { toast({ title: "فشل التحليل", description: e.message, variant: "destructive" }); }
    finally { setAnalyzingIds(prev => { const n = new Set(prev); n.delete(id); return n; }); }
  };

  const handleExport = async (id: string) => {
    try {
      const res = await authedFetch(`/api/incidents/${id}/export`);
      if (res.status === 401) { toast({ title: "يجب تسجيل الدخول", variant: "destructive" }); return; }
      if (res.status === 403) { toast({ title: "ليس لديك صلاحية التصدير", variant: "destructive" }); return; }
      if (!res.ok) throw new Error(await res.text());
      const blob = await res.blob();
      const disp = res.headers.get("Content-Disposition") ?? "";
      const m = disp.match(/filename="([^"]+)"/);
      const fn = m?.[1] ?? `incident-${id.slice(0, 8)}.xlsx`;
      const u = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href = u; a.download = fn;
      document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(u);
      toast({ title: "✅ تم تصدير الملف المؤسسي", description: fn });
    } catch (e: any) { toast({ title: "فشل التصدير", description: e.message, variant: "destructive" }); }
  };

  const handleExportReports = () => {
    // Export filtered reports as CSV
    const csvRows = [["ID", "التاريخ", "الفئة", "المنطقة", "الحالة", "المحتوى"].join(",")];
    for (const r of filteredReports) {
      csvRows.push([
        r.id, r.created_at, r.category ?? "", r.area ?? "", r.status,
        `"${(r.content ?? r.title ?? "").replace(/"/g, '""').slice(0, 300)}"`,
      ].join(","));
    }
    const blob = new Blob(["\uFEFF" + csvRows.join("\n")], { type: "text/csv;charset=utf-8" });
    const u = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = u;
    a.download = `reports-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(u);
    toast({ title: "✅ تم تصدير البلاغات" });
  };

  const handleScanIntel = async () => {
    if (isScanning) return; setIsScanning(true);
    try {
      const res = await authedFetch("/api/intelligence/scan");
      if (!res.ok) throw new Error(await res.text());
      const data: IntelScanResult = await res.json();
      setIntelData(data);
      toast({ title: `اكتمل الفحص`, description: `${data.suggestions.length} إشارة من ${data.reports_scanned} بلاغ` });
    } catch (e: any) { toast({ title: "فشل الفحص", description: e.message, variant: "destructive" }); }
    finally { setIsScanning(false); }
  };

  // ── Guard ────────────────────────────────────────────────────────────────

  if (authLoading) return <div className="min-h-screen flex items-center justify-center bg-background"><Loader2 className="w-8 h-8 animate-spin text-muted-foreground" /></div>;
  if (!isAuthenticated) return null;

  const canAnalyze = user?.role === "admin" || user?.role === "analyst";
  const canExport = user?.role === "admin" || user?.role === "analyst";
  const roleLabels: Record<string, string> = { admin: "مدير النظام", analyst: "محلل", viewer: "مراقب" };
  const roleBadge: Record<string, string> = { admin: "bg-red-600", analyst: "bg-blue-600", viewer: "bg-slate-500" };

  const suggestions = intelData?.suggestions ?? [];

  // ═══════════════════════════════════════════════════════════════════════════
  // RENDER
  // ═══════════════════════════════════════════════════════════════════════════

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col" dir="rtl">
      {/* Session Timeout */}
      <Dialog open={showTimeoutWarn} onOpenChange={setShowTimeoutWarn}>
        <DialogContent className="sm:max-w-[420px]" dir="rtl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-amber-600"><Clock className="w-5 h-5" /> تحذير: انتهاء الجلسة</DialogTitle>
            <DialogDescription>ستنتهي جلستك خلال دقيقتين بسبب عدم النشاط.</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 flex-row-reverse">
            <Button onClick={() => resetIdle()} className="bg-blue-600 hover:bg-blue-700 text-white">استمرار</Button>
            <Button variant="outline" onClick={handleLogout}>خروج</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── HEADER ─────────────────────────────────────────────────────────── */}
      <header className="sticky top-0 z-50 border-b bg-slate-900 text-white shadow-lg">
        <div className="max-w-[1920px] mx-auto px-5 py-3 flex justify-between items-center">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-600/20 flex items-center justify-center">
              <Shield className="w-5 h-5 text-blue-400" />
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-tight">منصة استخبارات الأزمات</h1>
              <p className="text-[10px] text-slate-400">{org?.name ? `${org.name} — ` : ""}{user?.displayName ?? user?.email}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {user?.role && (
              <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full text-white ${roleBadge[user.role] ?? "bg-slate-500"}`}>
                {roleLabels[user.role] ?? user.role}
              </span>
            )}
            <Button variant="ghost" size="sm" onClick={handleRefresh} disabled={isRefreshing} className="text-slate-300 hover:text-white hover:bg-white/10 h-8 text-xs gap-1">
              {isRefreshing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />} تحديث
            </Button>
            <Button variant="ghost" size="sm" onClick={handleLogout} disabled={isLoggingOut} className="text-slate-300 hover:text-white hover:bg-white/10 h-8 text-xs gap-1">
              {isLoggingOut ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LogOut className="w-3.5 h-3.5" />} خروج
            </Button>
          </div>
        </div>
      </header>

      {/* ── BODY ───────────────────────────────────────────────────────────── */}
      <div className="flex-1 flex overflow-hidden">

        {/* ═══ LEFT: Main content ═══ */}
        <div className={`${selectedIncident ? "w-[420px] xl:w-[480px] shrink-0" : "flex-1"} flex flex-col border-l overflow-hidden transition-all duration-300`}>

          {/* Stats strip */}
          <div className="px-5 pt-4 pb-3 grid grid-cols-3 gap-3">
            <div className="flex items-center gap-2.5 p-3 rounded-xl bg-white dark:bg-slate-900 shadow-sm border">
              <div className="p-2 rounded-lg bg-red-100 dark:bg-red-950/50"><AlertTriangle className="w-4 h-4 text-red-600" /></div>
              <div><p className="text-xl font-bold leading-none">{active.length}</p><p className="text-[10px] text-muted-foreground mt-0.5">أزمات نشطة</p></div>
            </div>
            <div className="flex items-center gap-2.5 p-3 rounded-xl bg-white dark:bg-slate-900 shadow-sm border">
              <div className="p-2 rounded-lg bg-amber-100 dark:bg-amber-950/50"><Eye className="w-4 h-4 text-amber-600" /></div>
              <div><p className="text-xl font-bold leading-none">{monitoring.length}</p><p className="text-[10px] text-muted-foreground mt-0.5">تحت المراقبة</p></div>
            </div>
            <div className="flex items-center gap-2.5 p-3 rounded-xl bg-white dark:bg-slate-900 shadow-sm border">
              <div className="p-2 rounded-lg bg-blue-100 dark:bg-blue-950/50"><BarChart3 className="w-4 h-4 text-blue-600" /></div>
              <div><p className="text-xl font-bold leading-none">{allReports.length}</p><p className="text-[10px] text-muted-foreground mt-0.5">إجمالي البلاغات</p></div>
            </div>
          </div>

          {/* Main tabs */}
          <Tabs defaultValue="crises" className="flex-1 flex flex-col min-h-0">
            <TabsList className="mx-5 bg-white dark:bg-slate-900 shadow-sm border w-fit justify-start">
              <TabsTrigger value="crises" className="text-xs gap-1.5 font-semibold"><Layers className="w-3.5 h-3.5" /> الأزمات ({allIncidents.length})</TabsTrigger>
              <TabsTrigger value="reports" className="text-xs gap-1.5 font-semibold"><FileText className="w-3.5 h-3.5" /> سجل البلاغات ({allReports.length})</TabsTrigger>
              {canAnalyze && (
                <TabsTrigger value="signals" className="text-xs gap-1.5 font-semibold"><Brain className="w-3.5 h-3.5" /> إشارات استخباراتية</TabsTrigger>
              )}
            </TabsList>

            {/* ── CRISES TAB ── */}
            <TabsContent value="crises" className="flex-1 overflow-auto">
              <ScrollArea className="h-full">
                <div className="p-5 space-y-5">
                  {activeQ.isLoading ? (
                    <div className="space-y-3">{[1, 2].map(i => <Skeleton key={i} className="h-32 rounded-xl" />)}</div>
                  ) : active.length > 0 ? (
                    <section>
                      <div className="flex items-center gap-2 mb-3">
                        <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                        <span className="text-xs font-bold text-red-600 dark:text-red-400 uppercase tracking-wider">أزمات نشطة — تتطلب اتخاذ إجراء</span>
                      </div>
                      <div className={selectedIncident ? "space-y-2" : "grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"}>
                        {active.map(inc => (
                          <Card key={inc.id}
                            onClick={() => setSelectedId(inc.id)}
                            className={`relative cursor-pointer transition-all hover:shadow-md ${inc.id === selectedId ? "ring-2 ring-blue-500 shadow-lg" : "hover:ring-1 hover:ring-slate-300 dark:hover:ring-slate-600"
                              }`}>
                            <div className={`absolute top-0 left-0 right-0 h-1 rounded-t-lg ${sevColor(inc.severity)}`} />
                            <CardContent className="p-4 pt-5 space-y-3">
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <span className="text-2xl">{catIcon(inc.category)}</span>
                                  <div>
                                    <p className="font-bold text-sm">{inc.category}</p>
                                    <p className="text-[11px] text-muted-foreground">{inc.area}</p>
                                  </div>
                                </div>
                                <div className="text-left">
                                  <Badge className="bg-red-600 text-white text-[10px]">نشط</Badge>
                                  <p className="text-[9px] text-muted-foreground mt-0.5">{timeAgo(inc.updated_at)}</p>
                                </div>
                              </div>
                              <div className="flex items-center gap-3">
                                <span className="text-xs font-semibold">{inc.report_count} بلاغ</span>
                                <SeverityBar level={inc.severity} />
                              </div>
                              {inc.ai_summary && (
                                <div className="p-2.5 rounded-md bg-blue-50/60 dark:bg-blue-950/20 border-r-2 border-blue-400 text-[11px] text-muted-foreground leading-relaxed line-clamp-2">
                                  {inc.ai_summary}
                                </div>
                              )}
                              {/* Inline actions */}
                              <div className="flex items-center gap-1.5 pt-1" onClick={e => e.stopPropagation()}>
                                {canExport && (
                                  <Button size="sm" variant="outline" className="h-6 text-[10px] gap-1" onClick={() => handleExport(inc.id)}>
                                    <Download className="w-3 h-3" /> تصدير
                                  </Button>
                                )}
                                {canAnalyze && !inc.ai_summary && (
                                  <Button size="sm" variant="outline" className="h-6 text-[10px] gap-1 text-blue-600" onClick={() => handleAnalyze(inc.id)} disabled={analyzingIds.has(inc.id)}>
                                    {analyzingIds.has(inc.id) ? <Loader2 className="w-3 h-3 animate-spin" /> : <Brain className="w-3 h-3" />} تحليل
                                  </Button>
                                )}
                              </div>
                            </CardContent>
                          </Card>
                        ))}
                      </div>
                    </section>
                  ) : (
                    <Card className="p-8 text-center border-dashed">
                      <Shield className="w-10 h-10 text-green-500/30 mx-auto mb-2" />
                      <p className="text-sm text-muted-foreground">لا توجد أزمات نشطة — الوضع مستقر</p>
                    </Card>
                  )}

                  {monitoring.length > 0 && (
                    <section>
                      <div className="flex items-center gap-2 mb-3 mt-2">
                        <span className="w-2 h-2 rounded-full bg-amber-500" />
                        <span className="text-xs font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider">تحت المراقبة</span>
                      </div>
                      <div className={selectedIncident ? "space-y-2" : "grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"}>
                        {monitoring.map(inc => (
                          <Card key={inc.id} onClick={() => setSelectedId(inc.id)}
                            className={`cursor-pointer transition-all hover:shadow-sm ${inc.id === selectedId ? "ring-2 ring-blue-500" : ""}`}>
                            <CardContent className="p-3 flex items-center gap-3">
                              <span className="text-lg">{catIcon(inc.category)}</span>
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-semibold truncate">{inc.category} — {inc.area}</p>
                                <p className="text-[10px] text-muted-foreground">{inc.report_count} بلاغ • {timeAgo(inc.updated_at)}</p>
                              </div>
                              <SeverityBar level={inc.severity} />
                            </CardContent>
                          </Card>
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              </ScrollArea>
            </TabsContent>

            {/* ── REPORTS TAB — Raw evidence ── */}
            <TabsContent value="reports" className="flex-1 overflow-auto">
              <div className="p-5 space-y-3">
                {/* Filters bar */}
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="flex items-center gap-1 text-xs font-semibold text-muted-foreground">
                    <FilterIcon className="w-3.5 h-3.5" /> تصفية:
                  </div>
                  <Select value={rptCategoryFilter} onValueChange={setRptCategoryFilter}>
                    <SelectTrigger className="h-8 w-[160px] text-xs"><SelectValue placeholder="الفئة" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">جميع الفئات</SelectItem>
                      {reportCategories.map(c => <SelectItem key={c as string} value={c as string}>{c}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Select value={rptAreaFilter} onValueChange={setRptAreaFilter}>
                    <SelectTrigger className="h-8 w-[160px] text-xs"><SelectValue placeholder="المنطقة" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">جميع المناطق</SelectItem>
                      {reportAreas.map(a => <SelectItem key={a as string} value={a as string}>{a}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  {(rptCategoryFilter !== "all" || rptAreaFilter !== "all") && (
                    <Button variant="ghost" size="sm" className="h-8 text-xs gap-1 text-muted-foreground" onClick={() => { setRptCategoryFilter("all"); setRptAreaFilter("all"); }}>
                      <X className="w-3 h-3" /> مسح الفلاتر
                    </Button>
                  )}
                  <div className="flex-1" />
                  <span className="text-xs text-muted-foreground">{filteredReports.length} بلاغ</span>
                  {canExport && (
                    <Button variant="outline" size="sm" className="h-8 text-xs gap-1" onClick={handleExportReports}>
                      <Download className="w-3.5 h-3.5" /> تصدير CSV
                    </Button>
                  )}
                </div>

                <Separator />

                {/* Reports table */}
                <ScrollArea className="h-[calc(100vh-300px)]">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-slate-100 dark:bg-slate-900 z-10">
                      <tr className="border-b">
                        <th className="text-right py-2 px-3 font-semibold text-muted-foreground">التاريخ</th>
                        <th className="text-right py-2 px-3 font-semibold text-muted-foreground">الفئة</th>
                        <th className="text-right py-2 px-3 font-semibold text-muted-foreground">المنطقة</th>
                        <th className="text-right py-2 px-3 font-semibold text-muted-foreground">الحالة</th>
                        <th className="text-right py-2 px-3 font-semibold text-muted-foreground">المحتوى</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reportsQ.isLoading ? (
                        <tr><td colSpan={5} className="py-8 text-center text-muted-foreground"><Loader2 className="w-5 h-5 animate-spin mx-auto" /></td></tr>
                      ) : filteredReports.length === 0 ? (
                        <tr><td colSpan={5} className="py-8 text-center text-muted-foreground">لا توجد بلاغات</td></tr>
                      ) : filteredReports.map(r => (
                        <tr key={r.id} className="border-b hover:bg-muted/20 transition-colors">
                          <td className="py-2 px-3 text-muted-foreground whitespace-nowrap">{timeAgo(r.created_at)}</td>
                          <td className="py-2 px-3"><span className="flex items-center gap-1">{catIcon(r.category ?? "")} {r.category ?? "—"}</span></td>
                          <td className="py-2 px-3">{r.area ?? "—"}</td>
                          <td className="py-2 px-3"><Badge variant="secondary" className="text-[10px]">{r.status}</Badge></td>
                          <td className="py-2 px-3 max-w-[300px] truncate text-muted-foreground">{r.content?.slice(0, 120) ?? r.title ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ScrollArea>
              </div>
            </TabsContent>

            {/* ── SIGNALS TAB — Read-only advisory indicators ── */}
            {canAnalyze && (
              <TabsContent value="signals" className="flex-1 overflow-auto">
                <ScrollArea className="h-full">
                  <div className="p-5 space-y-3">
                    <div className="flex items-center justify-between mb-2">
                      <div>
                        <p className="text-xs font-bold text-muted-foreground">إشارات استخباراتية — للإطلاع فقط</p>
                        <p className="text-[10px] text-muted-foreground mt-0.5">تحليل آلي للأنماط المخفية بين البلاغات الأخيرة. هذه ليست أزمات — إنها مؤشرات استشارية.</p>
                      </div>
                      <Button variant="outline" size="sm" className="h-7 text-xs gap-1" onClick={handleScanIntel} disabled={isScanning}>
                        {isScanning ? <Loader2 className="w-3 h-3 animate-spin" /> : <Brain className="w-3 h-3" />}
                        تحديث الإشارات
                      </Button>
                    </div>

                    <Separator />

                    {!intelData ? (
                      <div className="py-12 text-center">
                        <Brain className="w-10 h-10 text-muted-foreground/20 mx-auto mb-3" />
                        <p className="text-xs text-muted-foreground">اضغط "تحديث الإشارات" لفحص الأنماط الحالية</p>
                      </div>
                    ) : suggestions.length === 0 ? (
                      <Card className="p-6 text-center border-dashed">
                        <p className="text-xs text-muted-foreground">لم يتم اكتشاف أنماط جديدة — تم فحص {intelData.reports_scanned} بلاغ</p>
                      </Card>
                    ) : (
                      suggestions.map(s => {
                        const typeLabel = s.type === "cross_category_link" ? "رابط سببي" : s.type === "temporal_cluster" ? "تجمع زمني" : "إشارة ضعيفة";
                        const typeColor = s.type === "cross_category_link" ? "bg-purple-600" : s.type === "temporal_cluster" ? "bg-orange-600" : "bg-slate-500";
                        const confIcon = s.confidence_level === "عالية" ? "🟢" : s.confidence_level === "متوسطة" ? "🟡" : "🔴";

                        return (
                          <Card key={s.id} className="p-4 space-y-2 border-l-4 border-l-slate-300 dark:border-l-slate-600">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="text-xs font-semibold">{s.title}</p>
                                <div className="flex items-center gap-2 mt-1">
                                  <Badge className={`${typeColor} text-white text-[10px] px-1.5`}>{typeLabel}</Badge>
                                  <span className="text-[10px] text-muted-foreground">{s.area}</span>
                                </div>
                              </div>
                              <span className="text-xs shrink-0">{confIcon} {s.confidence}%</span>
                            </div>
                            <p className="text-[11px] text-muted-foreground leading-relaxed">{s.description}</p>
                            <details className="text-[11px]">
                              <summary className="cursor-pointer text-blue-600 dark:text-blue-400 hover:underline">عرض الاستدلال</summary>
                              <div className="mt-2 p-2.5 rounded bg-muted/40 space-y-2">
                                <p className="text-muted-foreground"><strong>الاستدلال:</strong> {s.reasoning}</p>
                                <p className="text-muted-foreground"><strong>ملاحظة:</strong> {s.suggested_action}</p>
                                <p className="text-muted-foreground">{s.report_ids.length} بلاغ مرتبط • الفئات: {s.categories_involved.join("، ")}</p>
                              </div>
                            </details>
                          </Card>
                        );
                      })
                    )}
                  </div>
                </ScrollArea>
              </TabsContent>
            )}
          </Tabs>
        </div>

        {/* ═══ RIGHT: Crisis detail panel ═══ */}
        {selectedIncident && (
          <div className="flex-1 border-l overflow-auto bg-white dark:bg-slate-900">
            <CrisisDetailPanel
              incident={selectedIncident}
              onClose={() => setSelectedId(null)}
              onAnalyze={handleAnalyze}
              onExport={handleExport}
              canAnalyze={canAnalyze}
              isAnalyzing={analyzingIds.has(selectedIncident.id)}
            />
          </div>
        )}
      </div>
    </div>
  );
}

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { motion } from "motion/react";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileText,
  History,
  ImageOff,
  LayoutGrid,
  PackageCheck,
  PackageSearch,
  Plus,
  Search,
  ShieldAlert,
  Sparkles,
  Table2,
  Trash2,
} from "lucide-react";
import { api, qs } from "../lib/api";
import { dateLabel, dateTimeLabel } from "../lib/format";
import { useFetch } from "../lib/useFetch";
import { useSession } from "../lib/session";
import type { CollectionPoint, Item, Kind, Match, Page, ReviewClaim } from "../lib/types";
import { Modal } from "../components/Modal";
import { ReportModal } from "../components/ReportModal";
import { useToast } from "../components/Toast";
import { BarList, LineChart } from "../components/charts";
import {
  Badge,
  Button,
  Card,
  CLAIM_LABELS,
  Empty,
  ErrorNote,
  Field,
  ITEM_LABELS,
  LOST_LABELS,
  Pagination,
  Select,
  Skeleton,
  Textarea,
  inputCls,
} from "../components/ui";

type Counts = { Available: number; Pending: number; Claimed: number; lost: number };
const STATUS_OPTIONS = [
  ["", "All active"],
  ["available", "Available"],
  ["pending", "Claim under review"],
  ["claimed", "Awaiting pickup"],
  ["returned", "Returned"],
  ["removed", "Removed"],
];

type Review = { item: Item; action: "approve" | "reject" | "remove" } | null;

const VERDICT: Record<string, string> = {
  likely: "AI: likely the same item",
  unlikely: "AI: probably not the same item",
  unsure: "AI: can't tell",
};

interface QuickAnalytics {
  totals: {
    found_reported: number;
    recovered: number;
    recovery_rate: number | null;
    median_days_to_return: number | null;
  };
  monthly: { month: string; found: number; lost: number; returned: number }[];
  by_category: { category: string; found: number; recovered: number }[];
}

interface AuditEntry {
  id: number;
  action: string;
  actor: string | null;
  target_type: string | null;
  target_id: number | null;
  created_at: string;
}

function MatchesPanel({ item }: { item: Item }) {
  const { session, can } = useSession();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [checking, setChecking] = useState<number | null>(null);
  const { data, error, loading, setData } = useFetch<{ items: Match[] }>(
    open ? `/api/v1/admin/items/${item.id}/matches` : null,
  );
  if (!can("claims.review") || item.status === "Removed") return null;

  async function aiCheck(m: Match) {
    setChecking(m.id);
    try {
      const r = await api.post<{ match: Match }>(`/api/v1/matches/${m.id}/ai-check`);
      setData((d) => d && { items: d.items.map((x) => (x.id === m.id ? { ...x, ...r.match, item: x.item } : x)) });
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setChecking(null);
    }
  }

  return (
    <div className="mt-3">
      <button
        type="button"
        className="text-sm font-semibold text-[var(--accent-primary)] hover:underline"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        {open ? "Hide possible matches" : item.kind === "found" ? "Possible matching lost reports" : "Possible matching found items"}
      </button>
      {open && (
        <div className="mt-2 space-y-2">
          {error ? (
            <ErrorNote message={error} />
          ) : loading ? (
            <Skeleton className="h-12" />
          ) : !data?.items.length ? (
            <p className="text-sm text-[var(--text-secondary)]">
              No similar {item.kind === "found" ? "lost reports" : "found items"} yet.
            </p>
          ) : (
            data.items.map((m) => (
              <div key={m.id} className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-primary)] p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <strong>{m.item.name}</strong>
                  <span className="text-[var(--text-secondary)]">
                    · {m.item.location} · {dateLabel(m.item.reported_at)}
                  </span>
                  <span className="rounded-full bg-[var(--surface-soft)] px-2 py-0.5 text-xs font-mono">
                    {Math.round(m.score * 100)}% match
                  </span>
                  {m.status !== "suggested" && <Badge status={m.status === "confirmed" ? "approved" : "Returned"} label={m.status} />}
                  {session.config.ai_enabled && (
                    <Button variant="ghost" className="ml-auto !py-1.5" busy={checking === m.id} onClick={() => aiCheck(m)}>
                      <Sparkles className="size-4" aria-hidden />
                      {m.ai_verdict ? "Ask AI again" : "Ask AI"}
                    </Button>
                  )}
                </div>
                {m.item.description && <p className="mt-1 text-[var(--text-secondary)]">{m.item.description}</p>}
                {m.ai_verdict && (
                  <p className="mt-2 rounded-lg bg-[var(--accent-tint)] px-3 py-2 text-xs text-[var(--text-primary)]">
                    <strong>{VERDICT[m.ai_verdict] ?? m.ai_verdict}.</strong> {m.ai_reason}{" "}
                    <span className="opacity-70">Only a suggestion: staff decide.</span>
                  </p>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

const HISTORY_LABELS: Record<string, string> = {
  approved: "approved",
  collected: "collected",
  rejected: "rejected",
  withdrawn: "withdrawn",
  pending: "pending",
  closed: "closed",
};

function ClaimsQueue({ onDecide, refreshKey }: { onDecide: (item: Item, action: "approve" | "reject") => void; refreshKey: number }) {
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useFetch<Page<ReviewClaim>>(`/api/v1/admin/claims${qs({ page, per_page: 5 })}`);
  useEffect(() => {
    if (refreshKey) reload();
  }, [refreshKey, reload]);

  return (
    <section id="claims-queue" className="mt-8 scroll-mt-24">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold">
            Claims verification queue
            {data && (
              <span className="rounded-full bg-[var(--status-warning-bg)] px-2.5 py-0.5 font-mono text-xs font-semibold text-[var(--status-warning-fg)]">
                {data.total} pending
              </span>
            )}
          </h2>
          <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
            Oldest first. Compare the claimant's proof side-by-side with staff-only private details.
          </p>
        </div>
      </div>

      <div className="mt-3 space-y-3">
        {error ? (
          <ErrorNote message={error} onRetry={reload} />
        ) : loading && !data ? (
          <Skeleton className="h-48" />
        ) : !data?.items.length ? (
          <div className="flex items-center gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-secondary)] px-4 py-4 text-sm text-[var(--text-secondary)]">
            <CheckCircle2 className="size-5 text-[var(--accent-primary)]" aria-hidden />
            No claims waiting for review. You're all caught up.
          </div>
        ) : (
          data.items.map((c) => {
            const item = c.item;
            const others = (item.claims ?? []).filter((x) => x.id !== c.id);
            const hist = Object.entries(c.claimant_history).filter(([, n]) => n);
            return (
              <Card key={c.id} className="overflow-hidden">
                <div className="grid md:grid-cols-2">
                  <div className="border-b border-[var(--border-color)] p-4 sm:p-5 md:border-b-0 md:border-r">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">Reported Item &amp; Private Detail</p>
                    <div className="mt-2.5 flex gap-3">
                      {item.photos[0] ? (
                        <img src={item.photos[0]} alt="" className="size-20 shrink-0 rounded-xl object-cover" />
                      ) : (
                        <div className="grid size-20 shrink-0 place-items-center rounded-xl bg-[var(--surface-soft)] text-[var(--text-secondary)]">
                          <ImageOff className="size-6" aria-label="No photo" />
                        </div>
                      )}
                      <div className="min-w-0 text-sm">
                        <p className="font-semibold">{item.name}</p>
                        <p className="text-xs text-[var(--text-secondary)]">
                          <span className="font-mono">{item.ref}</span> · {item.category} · {item.location} · found{" "}
                          {dateLabel(item.occurred_on ?? item.reported_at)}
                        </p>
                        {item.collection_point && (
                          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">Held at {item.collection_point.name}</p>
                        )}
                      </div>
                    </div>
                    {item.description && (
                      <p className="mt-2.5 text-sm text-[var(--text-secondary)]">Public note: {item.description}</p>
                    )}
                    <div className="mt-3 rounded-xl border border-amber-500/30 bg-[var(--status-warning-bg)] px-3 py-2.5 text-sm text-[var(--status-warning-fg)]">
                      <strong>Private detail:</strong>{" "}
                      {item.secret_detail || <span className="italic opacity-75">none recorded by finder</span>}
                    </div>
                  </div>

                  <div className="p-4 sm:p-5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">Claimant Submission</p>
                    <p className="mt-2.5 text-sm">
                      <strong>{c.student_email}</strong>
                      {c.student_id ? <span className="font-mono text-xs"> · ID {c.student_id}</span> : ""}
                      {c.phone ? ` · ${c.phone}` : ""}
                    </p>
                    {c.claimant_college && (
                      <p className="mt-0.5 text-xs font-medium text-[var(--accent-primary)]">
                        Student at {c.claimant_college} (Inter-college network)
                      </p>
                    )}
                    <p className="text-xs text-[var(--text-secondary)]">Submitted {dateTimeLabel(c.timestamp)}</p>
                    <blockquote className="mt-2.5 rounded-xl border-l-4 border-[var(--accent-primary)] bg-[var(--surface-soft)] px-3.5 py-2.5 text-sm text-[var(--text-primary)]">
                      {c.proof_description}
                    </blockquote>
                    {!!c.flags?.length && (
                      <ul className="mt-2.5 space-y-1">
                        {c.flags.map((f) => (
                          <li key={f.code} className="flex items-start gap-1.5 text-xs font-medium text-[var(--status-warning-fg)]">
                            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                            {f.message}
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className="mt-2.5 text-xs text-[var(--text-secondary)]">
                      History: {hist.length ? hist.map(([k, n]) => `${n} ${HISTORY_LABELS[k] ?? k}`).join(", ") : "no prior claims"}
                      {others.length > 0 &&
                        ` · ${others.length} earlier claim${others.length === 1 ? "" : "s"} on this item (${others
                          .map((o) => CLAIM_LABELS[o.status].toLowerCase())
                          .join(", ")})`}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 border-t border-[var(--border-color)] bg-[var(--surface-soft)]/70 px-4 py-3 sm:px-5">
                  <Button onClick={() => onDecide(item, "approve")}>
                    <CheckCircle2 className="size-4" aria-hidden />
                    Approve &amp; Issue Pickup Code
                  </Button>
                  <Button variant="secondary" onClick={() => onDecide(item, "reject")}>
                    Reject / Request Info
                  </Button>
                </div>
              </Card>
            );
          })
        )}
        {data && <Pagination page={data.page} pages={data.pages} total={data.total} onPage={setPage} />}
      </div>
    </section>
  );
}

function escapeCsvCell(v: unknown) {
  const s = v == null ? "" : String(v);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function Admin() {
  const { session, can, has } = useSession();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const plan = session.college?.plan;
  const kind: Kind = params.get("kind") === "lost" ? "lost" : "found";
  const status = params.get("status") ?? "";
  const q = params.get("q") ?? "";
  const category = params.get("category") ?? "";
  const campus = params.get("campus") ?? "";
  const page = Number(params.get("page") ?? 1) || 1;
  const filters = { kind, status, q, category, campus };
  const campuses = session.college?.campuses ?? [];
  const [queueKey, setQueueKey] = useState(0);
  const [viewMode, setViewMode] = useState<"table" | "cards">("table");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [inspectItem, setInspectItem] = useState<Item | null>(null);
  const [intakeOpen, setIntakeOpen] = useState(false);

  const { data, error, loading, reload } = useFetch<Page<Item> & { counts: Counts }>(`/api/v1/admin/items${qs({ ...filters, page })}`);
  const showAnalytics = can("analytics.view") && has("analytics");
  const analytics = useFetch<QuickAnalytics>(showAnalytics ? "/api/v1/admin/analytics" : null).data;
  const recentAudit = useFetch<Page<AuditEntry>>(can("audit.view") ? "/api/v1/admin/audit?per_page=5" : null).data;

  const [points, setPoints] = useState<CollectionPoint[]>([]);
  const [review, setReview] = useState<Review>(null);
  const [remarkDraft, setRemarkDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [bulkPointId, setBulkPointId] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);

  useEffect(() => {
    if (can("items.manage")) api.get<{ items: CollectionPoint[] }>("/api/v1/collection-points").then((d) => setPoints(d.items)).catch(() => {});
  }, [can]);

  useEffect(() => {
    setSelectedIds([]);
  }, [kind, status, q, category, campus, page]);

  useEffect(() => {
    setRemarkDraft("");
  }, [review]);

  const series = useMemo(
    () => [
      { key: "found", label: "Found", color: "var(--series-1)" },
      { key: "lost", label: "Lost", color: "var(--series-2)" },
      { key: "returned", label: "Returned", color: "var(--series-3)" },
    ],
    [],
  );

  function update(next: Record<string, string | null>) {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) v ? p.set(k, v) : p.delete(k);
    if (!("page" in next)) p.delete("page");
    setParams(p);
  }

  async function act(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!review) return;
    const remarks = remarkDraft.trim();
    const url = review.action === "remove" ? `/api/item/delete/${review.item.id}` : `/api/admin/${review.action}/${review.item.id}`;
    setBusy(true);
    try {
      await api.post(url, { remarks });
      toast(
        {
          approve: "Claim approved. The student was emailed a pickup code.",
          reject: "Claim rejected with remarks. The item is available again.",
          remove: "Listing removed. Its history is kept.",
        }[review.action],
      );
      setReview(null);
      setInspectItem(null);
      reload();
      setQueueKey((k) => k + 1);
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  async function movePoint(item: Item, value: string) {
    try {
      await api.post(`/api/item/${item.id}/collection-point`, { collection_point_id: value ? Number(value) : null });
      toast("Collection point updated.");
      reload();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  }

  async function applyBulkPoint() {
    if (!selectedIds.length) return;
    const eligible = (data?.items ?? []).filter(
      (i) => selectedIds.includes(i.id) && i.kind === "found" && ["Available", "Pending", "Claimed"].includes(i.status),
    );
    if (!eligible.length) {
      toast("Select active found items to assign a collection point.", "error");
      return;
    }
    setBulkBusy(true);
    try {
      await Promise.all(
        eligible.map((item) =>
          api.post(`/api/item/${item.id}/collection-point`, { collection_point_id: bulkPointId ? Number(bulkPointId) : null }),
        ),
      );
      toast(`Updated collection point on ${eligible.length} item(s).`);
      setSelectedIds([]);
      reload();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBulkBusy(false);
    }
  }

  function exportSelectedCsv() {
    const picked = (data?.items ?? []).filter((i) => selectedIds.includes(i.id));
    if (!picked.length) return;
    const header = ["Ref", "Type", "Name", "Category", "Location", "Campus", "Status", "Reported At", "Collection Point"];
    const lines = [
      header.map(escapeCsvCell).join(","),
      ...picked.map((i) =>
        [
          i.ref,
          i.kind,
          i.name,
          i.category,
          i.location,
          i.campus ?? "",
          i.status,
          i.reported_at,
          i.collection_point?.name ?? "",
        ]
          .map(escapeCsvCell)
          .join(","),
      ),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `selected-items-${picked.length}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const counts = data?.counts;
  const stats = [
    { label: "Available Found", value: counts?.Available, icon: PackageSearch, filter: { kind: null, status: "available" } },
    { label: "Claims To Review", value: counts?.Pending, icon: Clock, filter: null },
    { label: "Awaiting Pickup", value: counts?.Claimed, icon: PackageCheck, filter: { kind: null, status: "claimed" } },
    { label: "Open Lost Reports", value: counts?.lost, icon: ShieldAlert, filter: { kind: "lost", status: null } },
  ];
  const canExport = (can("items.manage") || can("claims.review")) && has("exports");
  const allVisibleIds = (data?.items ?? []).map((i) => i.id);
  const allSelected = allVisibleIds.length > 0 && allVisibleIds.every((id) => selectedIds.includes(id));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-primary)]">Operations Dashboard</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">
            {session.college?.name ?? "Campus Operations"}
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            {session.user.role_label}
            {session.user.campus ? ` · ${session.user.campus} campus` : " · All campuses"}
            {plan && plan.key !== "pilot" ? ` · Plan: ${plan.label}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {can("items.report") && (
            <Button onClick={() => setIntakeOpen(true)}>
              <Plus className="size-4" aria-hidden />
              Record Item
            </Button>
          )}
          {canExport && (
            <>
              <a
                href={`/api/v1/admin/items.csv${qs(filters)}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-soft)]"
              >
                <Download className="size-3.5" aria-hidden />
                CSV
              </a>
              {showAnalytics && (
                <>
                  <a
                    href="/api/v1/admin/analytics.xlsx"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-soft)]"
                  >
                    <Download className="size-3.5" aria-hidden />
                    Excel
                  </a>
                  <a
                    href="/api/v1/admin/analytics.pdf"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-soft)]"
                  >
                    <FileText className="size-3.5" aria-hidden />
                    PDF
                  </a>
                </>
              )}
            </>
          )}
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <button
            key={s.label}
            type="button"
            onClick={() => (s.filter ? update(s.filter) : document.getElementById("claims-queue")?.scrollIntoView({ behavior: "smooth" }))}
            className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-secondary)] p-4 text-left transition hover:border-[var(--accent-primary)] hover:shadow-sm"
          >
            <div className="flex items-center justify-between">
              <span className="inline-grid size-9 place-items-center rounded-xl bg-[var(--accent-tint)] text-[var(--accent-primary)]">
                <s.icon className="size-5" aria-hidden />
              </span>
              <span className="font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">{s.value ?? "–"}</span>
            </div>
            <span className="mt-3 block text-xs font-semibold text-[var(--text-secondary)]">{s.label}</span>
          </button>
        ))}
      </div>

      {/* Theme-Aware Recovery & Recent Activity Snapshot */}
      {(showAnalytics || can("audit.view")) && (
        <div className="grid gap-5 lg:grid-cols-12">
          {showAnalytics && analytics && (
            <Card className="p-4 sm:p-5 lg:col-span-7">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-bold">
                  <BarChart3 className="size-4 text-[var(--accent-primary)]" aria-hidden />
                  Recovery Trend
                </h2>
                <div className="flex items-center gap-3 text-xs text-[var(--text-secondary)]">
                  <span>
                    Rate:{" "}
                    <strong className="font-mono text-[var(--text-primary)]">
                      {analytics.totals.recovery_rate === null ? "–" : `${Math.round(analytics.totals.recovery_rate * 100)}%`}
                    </strong>
                  </span>
                  <Link to="/admin/analytics" className="font-semibold text-[var(--accent-primary)] hover:underline">
                    Full analytics
                  </Link>
                </div>
              </div>
              <LineChart title="Monthly found, lost & returned" rows={analytics.monthly.slice(-6)} xKey="month" series={series} />
            </Card>
          )}

          <div className={`space-y-5 ${showAnalytics && analytics ? "lg:col-span-5" : "lg:col-span-12"}`}>
            {showAnalytics && analytics && analytics.by_category.length > 0 && (
              <Card className="p-4 sm:p-5">
                <BarList
                  title="Top Categories"
                  rows={analytics.by_category.slice(0, 4).map((c) => ({
                    label: c.category,
                    value: c.found,
                    note: `${c.recovered} recovered`,
                  }))}
                />
              </Card>
            )}

            {can("audit.view") && recentAudit && (
              <Card className="p-4 sm:p-5">
                <div className="mb-2.5 flex items-center justify-between">
                  <h2 className="flex items-center gap-2 text-sm font-bold">
                    <History className="size-4 text-[var(--accent-primary)]" aria-hidden />
                    Recent Activity
                  </h2>
                  <Link to="/admin/activity" className="text-xs font-semibold text-[var(--accent-primary)] hover:underline">
                    View all
                  </Link>
                </div>
                {recentAudit.items.length === 0 ? (
                  <p className="text-xs text-[var(--text-secondary)]">No recent activity.</p>
                ) : (
                  <ul className="divide-y divide-[var(--border-color)] text-xs">
                    {recentAudit.items.slice(0, 4).map((e) => (
                      <li key={e.id} className="flex items-center justify-between gap-2 py-2">
                        <span className="truncate text-[var(--text-primary)]">
                          <strong>{e.actor ?? "System"}</strong>{" "}
                          <span className="text-[var(--text-secondary)]">{e.action}</span>
                        </span>
                        <span className="shrink-0 font-mono text-[11px] text-[var(--text-secondary)]">
                          {dateTimeLabel(e.created_at)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            )}
          </div>
        </div>
      )}

      {can("claims.review") && <ClaimsQueue refreshKey={queueKey} onDecide={(item, action) => setReview({ item, action })} />}

      {/* Manage Items Header & Controls */}
      <section className="pt-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">Manage Items</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Search, filter, assign collection points, and inspect proof &amp; AI match suggestions.
            </p>
          </div>
          <div className="inline-flex rounded-xl border border-[var(--border-color)] bg-[var(--surface-soft)] p-1">
            <button
              type="button"
              onClick={() => setViewMode("table")}
              aria-pressed={viewMode === "table"}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === "table"
                  ? "bg-[var(--bg-secondary)] text-[var(--text-primary)] shadow-xs"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              <Table2 className="size-3.5" aria-hidden />
              Table
            </button>
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              aria-pressed={viewMode === "cards"}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                viewMode === "cards"
                  ? "bg-[var(--bg-secondary)] text-[var(--text-primary)] shadow-xs"
                  : "text-[var(--text-secondary)]"
              }`}
            >
              <LayoutGrid className="size-3.5" aria-hidden />
              Cards
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-col gap-3 lg:flex-row lg:items-center">
          <div role="tablist" className="flex rounded-xl border border-[var(--border-color)] bg-[var(--surface-soft)] p-1">
            {(["found", "lost"] as Kind[]).map((k) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={kind === k}
                onClick={() => update({ kind: k === "lost" ? "lost" : null, status: null })}
                className={`flex-1 whitespace-nowrap rounded-lg px-4 py-1.5 text-sm font-semibold transition ${
                  kind === k
                    ? "bg-[var(--bg-secondary)] text-[var(--text-primary)] shadow-xs"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                {k === "found" ? "Found items" : "Lost reports"}
              </button>
            ))}
          </div>
          <form
            className="relative flex-1"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              update({ q: String(new FormData(e.currentTarget).get("q") ?? "").trim() || null });
            }}
          >
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[var(--text-secondary)]" aria-hidden />
            <input
              key={q}
              name="q"
              defaultValue={q}
              type="search"
              placeholder="Search ref, item name, place or category"
              aria-label="Search items"
              className={`${inputCls} pl-10`}
            />
          </form>
          <div className="flex flex-wrap gap-2">
            <Select aria-label="Status" value={status} onChange={(e) => update({ status: e.target.value || null })} className="lg:!w-44">
              {STATUS_OPTIONS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
            <Select aria-label="Category" value={category} onChange={(e) => update({ category: e.target.value || null })} className="lg:!w-40">
              <option value="">All categories</option>
              {session.config.categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
            {campuses.length > 1 && (
              <Select aria-label="Campus" value={campus} onChange={(e) => update({ campus: e.target.value || null })} className="lg:!w-40">
                <option value="">All campuses</option>
                {campuses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            )}
          </div>
        </div>

        {/* Bulk-safe toolbar when rows are checked */}
        {selectedIds.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-[var(--accent-primary)]/40 bg-[var(--accent-tint)] px-4 py-2.5 text-sm">
            <span className="font-semibold text-[var(--text-primary)]">{selectedIds.length} selected</span>
            {kind === "found" && can("items.manage") && points.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  aria-label="Assign collection point for selected items"
                  value={bulkPointId}
                  onChange={(e) => setBulkPointId(e.target.value)}
                  className="!w-auto !py-1.5 text-xs"
                >
                  <option value="">No collection point</option>
                  {points.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
                <Button variant="primary" className="!py-1.5 !text-xs" busy={bulkBusy} onClick={applyBulkPoint}>
                  Apply point
                </Button>
              </div>
            )}
            <Button variant="secondary" className="!py-1.5 !text-xs" onClick={exportSelectedCsv}>
              <Download className="size-3.5" aria-hidden />
              Export selected CSV
            </Button>
            <Button variant="ghost" className="ml-auto !py-1.5 !text-xs" onClick={() => setSelectedIds([])}>
              Clear
            </Button>
          </div>
        )}

        <div className="mt-4">
          {error ? (
            <ErrorNote message={error} onRetry={reload} />
          ) : loading && !data ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-20" />
              ))}
            </div>
          ) : data && data.items.length === 0 ? (
            <Empty
              icon={<PackageSearch className="size-6" aria-hidden />}
              title={q || status || category || campus ? "Nothing matches these filters" : "No items reported yet"}
            >
              {q || status || category || campus
                ? "Try another search or status."
                : `Items reported at ${session.college?.display_name} appear here.`}
            </Empty>
          ) : viewMode === "table" && data ? (
            <div className="overflow-x-auto rounded-2xl border border-[var(--border-color)] bg-[var(--bg-secondary)] shadow-xs">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[var(--border-color)] bg-[var(--surface-soft)] text-xs uppercase tracking-wider text-[var(--text-secondary)]">
                  <tr>
                    <th className="w-10 px-3 py-3">
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={(e) => setSelectedIds(e.target.checked ? allVisibleIds : [])}
                        aria-label="Select all visible items"
                        className="size-4 accent-[var(--accent-primary)]"
                      />
                    </th>
                    <th className="px-3 py-3 font-semibold">Item</th>
                    <th className="px-3 py-3 font-semibold">Category</th>
                    <th className="px-3 py-3 font-semibold">Location &amp; Point</th>
                    <th className="px-3 py-3 font-semibold">Status</th>
                    <th className="px-3 py-3 font-semibold">Reported</th>
                    <th className="px-3 py-3 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-color)]">
                  {data.items.map((item) => {
                    const checked = selectedIds.includes(item.id);
                    return (
                      <tr key={item.id} className={`transition-colors hover:bg-[var(--surface-soft)]/50 ${loading ? "opacity-60" : ""}`}>
                        <td className="px-3 py-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setSelectedIds((prev) =>
                                e.target.checked ? [...prev, item.id] : prev.filter((id) => id !== item.id),
                              )
                            }
                            aria-label={`Select ${item.name}`}
                            className="size-4 accent-[var(--accent-primary)]"
                          />
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-3">
                            {item.photos[0] ? (
                              <img src={item.photos[0]} alt="" className="size-10 shrink-0 rounded-lg object-cover" />
                            ) : (
                              <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-[var(--surface-soft)] text-[var(--text-secondary)]">
                                <ImageOff className="size-4" aria-hidden />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-[var(--text-primary)]">{item.name}</p>
                              <p className="font-mono text-xs text-[var(--text-secondary)]">{item.ref}</p>
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-xs text-[var(--text-secondary)]">{item.category}</td>
                        <td className="px-3 py-3 text-xs">
                          <p className="font-medium text-[var(--text-primary)]">{item.location}</p>
                          {item.collection_point && (
                            <p className="text-[var(--text-secondary)]">At {item.collection_point.name}</p>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3">
                          <Badge status={item.status} label={(item.kind === "lost" ? LOST_LABELS : ITEM_LABELS)[item.status]} />
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 font-mono text-xs text-[var(--text-secondary)]">
                          {dateLabel(item.reported_at)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <Button variant="secondary" className="!px-2.5 !py-1.5 !text-xs" onClick={() => setInspectItem(item)}>
                              <Eye className="size-3.5" aria-hidden />
                              Inspect
                            </Button>
                            {item.status === "Pending" && can("claims.review") && (
                              <Button className="!px-2.5 !py-1.5 !text-xs" onClick={() => setReview({ item, action: "approve" })}>
                                Approve
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="space-y-3">
              {data?.items.map((item) => (
                <motion.div key={item.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                  <Card className={`p-4 sm:p-5 ${loading ? "opacity-60" : ""}`}>
                    <div className="flex flex-col gap-4 md:flex-row">
                      <div className="flex min-w-0 flex-1 gap-4">
                        {item.photos[0] ? (
                          <img src={item.photos[0]} alt="" className="size-20 shrink-0 rounded-xl object-cover" />
                        ) : (
                          <div className="grid size-20 shrink-0 place-items-center rounded-xl bg-[var(--surface-soft)] text-[var(--text-secondary)]">
                            <ImageOff className="size-6" aria-label="No photo" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-semibold">{item.name}</h3>
                            <Badge status={item.status} label={(item.kind === "lost" ? LOST_LABELS : ITEM_LABELS)[item.status]} />
                          </div>
                          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                            <span className="font-mono">{item.ref}</span> · {item.category} · {item.location}
                            {item.campus ? ` · ${item.campus}` : ""} · {dateLabel(item.reported_at)}
                            {item.reported_by ? ` · by ${item.reported_by}` : ""}
                          </p>
                          {item.description && <p className="mt-1 text-sm text-[var(--text-secondary)]">{item.description}</p>}
                          {item.secret_detail && (
                            <p className="mt-2 rounded-lg bg-[var(--status-warning-bg)] px-3 py-2 text-sm text-[var(--status-warning-fg)]">
                              <strong>Private detail:</strong> {item.secret_detail}
                            </p>
                          )}
                          {kind === "found" && can("items.manage") && points.length > 0 && ["Available", "Pending", "Claimed"].includes(item.status) ? (
                            <label className="mt-2 flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                              Held at
                              <Select
                                value={item.collection_point?.id ?? ""}
                                onChange={(e) => movePoint(item, e.target.value)}
                                className="!w-auto !py-1.5 text-xs"
                              >
                                <option value="">No collection point</option>
                                {points.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name}
                                  </option>
                                ))}
                              </Select>
                            </label>
                          ) : (
                            item.collection_point && (
                              <p className="mt-1 text-xs text-[var(--text-secondary)]">Held at {item.collection_point.name}</p>
                            )
                          )}
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-wrap items-start gap-2 md:flex-col md:items-stretch">
                        {item.status === "Pending" && can("claims.review") && (
                          <>
                            <Button onClick={() => setReview({ item, action: "approve" })}>
                              <CheckCircle2 className="size-4" aria-hidden />
                              Approve
                            </Button>
                            <Button variant="secondary" onClick={() => setReview({ item, action: "reject" })}>
                              Reject
                            </Button>
                          </>
                        )}
                        {can("items.manage") && !["Pending", "Removed"].includes(item.status) && (
                          <Button variant="ghost" onClick={() => setReview({ item, action: "remove" })} aria-label={`Remove ${item.name}`}>
                            <Trash2 className="size-4" aria-hidden />
                            Remove
                          </Button>
                        )}
                      </div>
                    </div>
                    <MatchesPanel item={item} />
                    {!!item.claims?.length && (
                      <details className="group mt-4" open={item.status === "Pending"}>
                        <summary className="cursor-pointer text-sm font-semibold text-[var(--text-secondary)]">
                          Claims ({item.claims.length})
                        </summary>
                        <div className="mt-3 space-y-2">
                          {item.claims.map((c) => (
                            <div
                              key={c.id}
                              className={`rounded-xl border p-3 text-sm ${
                                ["pending", "approved"].includes(c.status)
                                  ? "border-amber-500/30 bg-[var(--status-warning-bg)]"
                                  : "border-[var(--border-color)]"
                              }`}
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge status={c.status} label={CLAIM_LABELS[c.status]} />
                                {c.student_email && <span className="font-medium">{c.student_email}</span>}
                                {c.student_id && <span className="font-mono text-xs text-[var(--text-secondary)]">ID {c.student_id}</span>}
                                {c.phone && <span className="text-[var(--text-secondary)]">{c.phone}</span>}
                                <span className="ml-auto font-mono text-xs text-[var(--text-secondary)]">{dateTimeLabel(c.timestamp)}</span>
                              </div>
                              {c.proof_description && <p className="mt-2 text-[var(--text-primary)]">“{c.proof_description}”</p>}
                              {c.reviewed_by && (
                                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                                  Reviewed by {c.reviewed_by} {dateTimeLabel(c.reviewed_at)}
                                  {c.review_remarks ? `: ${c.review_remarks}` : ""}
                                </p>
                              )}
                              {c.collected_at && (
                                <p className="mt-1 text-xs font-medium text-[var(--status-success-fg)]">
                                  Collected {dateTimeLabel(c.collected_at)}
                                  {c.collected_by ? ` · handed over by ${c.collected_by}` : ""}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      </details>
                    )}
                  </Card>
                </motion.div>
              ))}
            </div>
          )}
          {data && <Pagination page={data.page} pages={data.pages} total={data.total} onPage={(p) => update({ page: String(p) })} />}
        </div>
      </section>

      {/* Item Inspection Drawer / Modal from Table View */}
      <Modal open={!!inspectItem} onClose={() => setInspectItem(null)} title={inspectItem ? `${inspectItem.name} (${inspectItem.ref})` : ""}>
        {inspectItem && (
          <div className="space-y-4 text-sm">
            {inspectItem.photos.length > 0 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {inspectItem.photos.map((src) => (
                  <img key={src} src={src} alt="" className="size-24 shrink-0 rounded-xl object-cover" />
                ))}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                status={inspectItem.status}
                label={(inspectItem.kind === "lost" ? LOST_LABELS : ITEM_LABELS)[inspectItem.status]}
              />
              <span className="text-xs text-[var(--text-secondary)]">
                {inspectItem.category} · {inspectItem.location} · {dateLabel(inspectItem.reported_at)}
              </span>
            </div>
            {inspectItem.description && <p className="text-[var(--text-secondary)]">{inspectItem.description}</p>}
            {inspectItem.secret_detail && (
              <div className="rounded-xl border border-amber-500/30 bg-[var(--status-warning-bg)] px-3 py-2 text-[var(--status-warning-fg)]">
                <strong>Private staff detail:</strong> {inspectItem.secret_detail}
              </div>
            )}
            {inspectItem.kind === "found" &&
              can("items.manage") &&
              points.length > 0 &&
              ["Available", "Pending", "Claimed"].includes(inspectItem.status) && (
                <Field label="Collection point">
                  <Select
                    value={inspectItem.collection_point?.id ?? ""}
                    onChange={(e) => {
                      movePoint(inspectItem, e.target.value);
                      setInspectItem(null);
                    }}
                  >
                    <option value="">No collection point</option>
                    {points.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
            <MatchesPanel item={inspectItem} />
            <div className="flex flex-wrap gap-2 border-t border-[var(--border-color)] pt-3">
              {inspectItem.status === "Pending" && can("claims.review") && (
                <>
                  <Button onClick={() => setReview({ item: inspectItem, action: "approve" })}>Approve claim</Button>
                  <Button variant="secondary" onClick={() => setReview({ item: inspectItem, action: "reject" })}>
                    Reject
                  </Button>
                </>
              )}
              {can("items.manage") && !["Pending", "Removed"].includes(inspectItem.status) && (
                <Button variant="danger" onClick={() => setReview({ item: inspectItem, action: "remove" })}>
                  Remove listing
                </Button>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Approve / Reject / Remove Modal */}
      <Modal
        open={!!review}
        onClose={() => setReview(null)}
        title={
          review
            ? {
                approve: `Approve claim for ${review.item.name}?`,
                reject: `Reject claim for ${review.item.name}?`,
                remove: `Remove ${review.item.name}?`,
              }[review.action]
            : ""
        }
      >
        {review && (
          <form onSubmit={act} className="space-y-4">
            <p className="text-sm text-[var(--text-secondary)]">
              {
                {
                  approve: "The student gets an email with pickup instructions and a 6-digit pickup code.",
                  reject: "The student receives your remarks and the listing returns to Available.",
                  remove: "The listing is hidden from students while preserving its audit history.",
                }[review.action]
              }
            </p>
            {review.action === "reject" && (
              <div className="flex flex-wrap gap-1.5">
                {[
                  "Proof did not match our private identifying detail.",
                  "Please re-submit with specific serial number, sticker, or contents proof.",
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setRemarkDraft(preset)}
                    className="rounded-lg border border-[var(--border-color)] bg-[var(--surface-soft)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    + {preset}
                  </button>
                ))}
              </div>
            )}
            {review.action !== "remove" && (
              <Field label={review.action === "reject" ? "Reason / clarification request (sent to student)" : "Audit note to student (optional)"}>
                <Textarea
                  name="remarks"
                  value={remarkDraft}
                  onChange={(e) => setRemarkDraft(e.target.value)}
                  maxLength={1000}
                  required={review.action === "reject"}
                  rows={3}
                />
              </Field>
            )}
            <div className="flex gap-3">
              <Button type="button" variant="secondary" className="flex-1" onClick={() => setReview(null)}>
                Cancel
              </Button>
              <Button type="submit" className="flex-1" busy={busy} variant={review.action === "approve" ? "primary" : "danger"}>
                {{ approve: "Approve & Send Code", reject: "Reject & Notify", remove: "Remove Listing" }[review.action]}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <ReportModal open={intakeOpen} onClose={() => setIntakeOpen(false)} onDone={reload} initialKind="found" />
    </div>
  );
}

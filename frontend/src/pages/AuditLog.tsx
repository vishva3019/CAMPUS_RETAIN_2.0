import { useSearchParams } from "react-router";
import { Download, History } from "lucide-react";
import { qs } from "../lib/api";
import { dateTimeLabel } from "../lib/format";
import { useFetch } from "../lib/useFetch";
import type { Page } from "../lib/types";
import { Button, Card, Empty, ErrorNote, Pagination, Select, Skeleton, inputCls } from "../components/ui";

interface Entry {
  id: number;
  action: string;
  actor: string | null;
  target_type: string | null;
  target_id: number | null;
  details: Record<string, unknown>;
  ip_address: string | null;
  created_at: string;
  college_id?: number;
}

const ACTION_LABELS: Record<string, string> = {
  "item.reported": "Reported an item",
  "item.removed": "Removed a listing",
  "claim.submitted": "Submitted a claim",
  "claim.approved": "Approved a claim",
  "claim.rejected": "Rejected a claim",
  "claim.withdrawn": "Withdrew a claim",
  "pickup.collected": "Handed an item over",
  "pickup.code_failed": "Wrong pickup code entered",
  "pickup.code_resent": "Sent a new pickup code",
  "items.exported": "Exported items (CSV)",
  "analytics.exported": "Exported analytics",
  "auth.login": "Signed in",
  "auth.login_failed": "Failed sign-in",
  "collection_point.created": "Added a collection point",
  "collection_point.updated": "Changed a collection point",
  "lost.closed": "Closed a lost report",
  "maintenance.updated": "Updated maintenance mode",
  "maintenance.notified": "Sent maintenance broadcast",
  "college.status": "Updated college status",
  "college.signup_listing": "Changed sign-up directory listing",
};

function details(d: Record<string, unknown>) {
  return Object.entries(d)
    .filter(([, v]) => v !== null && v !== undefined && typeof v !== "object")
    .map(([k, v]) => `${k.replace(/_/g, " ")}: ${v}`)
    .join(" · ");
}

export function AuditLog({ platform = false }: { platform?: boolean }) {
  const [params, setParams] = useSearchParams();
  const action = params.get("action") ?? "";
  const actor = params.get("actor") ?? "";
  const collegeId = platform ? params.get("college_id") ?? "" : "";
  const page = Number(params.get("page") ?? 1) || 1;
  const { data, error, loading, reload } = useFetch<Page<Entry> & { actions?: string[] }>(
    `/api/v1/${platform ? "platform" : "admin"}/audit${qs({ action, actor, college_id: collegeId, page })}`,
  );

  const set = (next: Record<string, string>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) v ? p.set(k, v) : p.delete(k);
    if (!("page" in next)) p.delete("page");
    setParams(p);
  };

  function exportPageCsv() {
    if (!data?.items.length) return;
    const esc = (v: unknown) => {
      const s = v == null ? "" : String(v);
      const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const header = ["Timestamp", "Actor", "Action", "Target", "College ID", "Details", "IP Address"];
    const rows = data.items.map((e) =>
      [
        e.created_at,
        e.actor ?? "System",
        e.action,
        e.target_type ? `${e.target_type} #${e.target_id}` : "",
        e.college_id ?? "",
        details(e.details),
        e.ip_address ?? "",
      ]
        .map(esc)
        .join(","),
    );
    const blob = new Blob(["\uFEFF" + [header.map(esc).join(","), ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `audit-log-page-${data.page}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[var(--accent-primary)]">Immutable Audit Trail</p>
          <h1 className="mt-1 flex items-center gap-2 text-2xl font-bold">
            <History className="size-6 text-[var(--accent-primary)]" aria-hidden />
            Activity &amp; Security Log
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Append-only log of sign-ins, reports, claim decisions, handovers, and exports
            {platform ? " across all participating colleges" : ""}.
            {collegeId ? ` · Filtered to college #${collegeId}` : ""}
          </p>
        </div>
        {!!data?.items.length && (
          <Button variant="secondary" className="!py-2 !text-xs" onClick={exportPageCsv}>
            <Download className="size-3.5" aria-hidden />
            Export visible CSV
          </Button>
        )}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        {data?.actions ? (
          <Select aria-label="Action" value={action} onChange={(e) => set({ action: e.target.value })} className="sm:!w-64">
            <option value="">All actions</option>
            {data.actions.map((a) => (
              <option key={a} value={a}>
                {ACTION_LABELS[a] ?? a}
              </option>
            ))}
          </Select>
        ) : (
          <input
            defaultValue={action}
            placeholder="Action prefix… (e.g. claim.)"
            aria-label="Action"
            className={`${inputCls} sm:!w-64`}
            onKeyDown={(e) => e.key === "Enter" && set({ action: (e.target as HTMLInputElement).value.trim() })}
          />
        )}
        <form
          className="flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            set({ actor: String(new FormData(e.currentTarget).get("actor") ?? "").trim() });
          }}
        >
          <input
            key={actor}
            name="actor"
            type="email"
            defaultValue={actor}
            placeholder="Filter by actor email (exact match)"
            aria-label="Person"
            className={inputCls}
          />
        </form>
        {platform && collegeId && (
          <Button variant="secondary" onClick={() => set({ college_id: "" })}>
            Clear college #{collegeId}
          </Button>
        )}
      </div>

      <div>
        {error ? (
          <ErrorNote message={error} onRetry={reload} />
        ) : loading && !data ? (
          <Skeleton className="h-64" />
        ) : !data?.items.length ? (
          <Empty icon={<History className="size-6" aria-hidden />} title="No activity matches" />
        ) : (
          <Card className="divide-y divide-[var(--border-color)]">
            {data.items.map((e) => (
              <div key={e.id} className="flex flex-col gap-1 px-4 py-3 text-sm sm:flex-row sm:items-start sm:gap-4 sm:px-5">
                <span className="w-40 shrink-0 font-mono text-xs tabular-nums text-[var(--text-secondary)]">
                  {dateTimeLabel(e.created_at)}
                </span>
                <div className="min-w-0 flex-1">
                  <div>
                    <strong className="text-[var(--text-primary)]">{e.actor ?? "System"}</strong>{" "}
                    <span className="text-[var(--text-secondary)]">{ACTION_LABELS[e.action] ?? e.action}</span>
                    {e.target_type && (
                      <span className="font-mono text-xs text-[var(--text-secondary)]">
                        {" "}
                        · {e.target_type} #{e.target_id}
                      </span>
                    )}
                    {platform && e.college_id && (
                      <span className="font-mono text-xs text-[var(--accent-primary)]"> · college #{e.college_id}</span>
                    )}
                  </div>
                  {details(e.details) && <div className="mt-0.5 break-words text-xs text-[var(--text-secondary)]">{details(e.details)}</div>}
                </div>
                {e.ip_address && <span className="shrink-0 font-mono text-[11px] text-[var(--text-secondary)]">{e.ip_address}</span>}
              </div>
            ))}
          </Card>
        )}
        {data && <Pagination page={data.page} pages={data.pages} total={data.total} onPage={(p) => set({ page: String(p) })} />}
      </div>
    </div>
  );
}

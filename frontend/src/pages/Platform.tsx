import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router";
import {
  Activity,
  BarChart3,
  Building2,
  ExternalLink,
  History,
  Mail,
  Plus,
  Search,
  Server,
  ShieldCheck,
  Users,
  Wrench,
} from "lucide-react";
import { api } from "../lib/api";
import { dateLabel, plural } from "../lib/format";
import { useFetch } from "../lib/useFetch";
import type { College } from "../lib/types";
import { useToast } from "../components/Toast";
import { BarList, LineChart } from "../components/charts";
import { Badge, Button, Card, Empty, ErrorNote, Field, Input, Select, Skeleton, Textarea, inputCls } from "../components/ui";

type Data = {
  items: College[];
  statuses: string[];
  totals: { colleges: number; active: number; pending: number; accounts: number };
};

interface Stats {
  signups_by_month?: { month: string; accounts: number }[];
  colleges: { college_id: number; name: string; found: number; recovered: number; recovery_rate: number | null }[];
  totals: { found: number; recovered: number; recovery_rate: number | null; accounts: number };
}

interface MaintenanceCfg {
  enabled: boolean;
  title: string;
  message: string;
  start_at: string;
  end_at: string;
  timezone_label: string;
  window_label?: string;
  last_notified_at?: string | null;
  last_notified_count?: number;
}

const tone: Record<string, string> = { active: "Available", pending: "Pending", suspended: "Removed" };

function CollegeRow({ c, statuses, reload }: { c: College; statuses: string[]; reload: () => void }) {
  const toast = useToast();
  const [status, setStatus] = useState(c.status);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    setStatus(c.status);
  }, [c.status]);

  async function call(key: string, url: string, body: object, ok: string) {
    setBusy(key);
    try {
      await api.post(url, body);
      toast(ok);
      reload();
      return true;
    } catch (err) {
      toast((err as Error).message, "error");
      return false;
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-start">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-semibold text-[var(--text-primary)]">{c.name}</h3>
          <Badge status={tone[c.status] ?? c.status} label={c.status} />
          <Link
            to={`/platform/activity?college_id=${c.id}`}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
          >
            <History className="size-3" aria-hidden />
            Audit
          </Link>
        </div>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          <span className="font-mono">/c/{c.slug}</span> · {c.domains.join(", ") || "no domain"}
          {c.city ? ` · ${c.city}` : ""} · added {dateLabel(c.created_at)}
        </p>
        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
          <strong className="font-mono text-[var(--text-primary)]">{plural(c.accounts, "account")}</strong> ·{" "}
          <strong className="font-mono text-[var(--text-primary)]">{plural(c.items, "item")}</strong> ·{" "}
          <span className="font-mono">{c.approved_or_returned}</span> approved/returned
        </p>
        <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
          Admins: {c.admins.length ? c.admins.map((a) => a.email + (a.invited ? " (invited)" : "")).join(", ") : "none yet"}
        </p>
        <label className="mt-2.5 inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
          <input
            type="checkbox"
            checked={c.listed_on_signup}
            disabled={busy === "l"}
            className="size-4 accent-[var(--accent-primary)]"
            onChange={(e) =>
              call(
                "l",
                `/api/v1/platform/colleges/${c.id}/signup-listing`,
                { listed: e.target.checked },
                e.target.checked ? `${c.name} now appears on the sign-up screen.` : `${c.name} is hidden from the sign-up screen.`,
              )
            }
          />
          Show on public sign-up &amp; sign-in screens{c.status !== "active" && c.listed_on_signup ? " (once active)" : ""}
        </label>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="flex gap-2">
          <Select
            aria-label={`Status for ${c.name}`}
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="!w-32"
          >
            {statuses.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
          <Button
            variant="secondary"
            disabled={status === c.status}
            busy={busy === "s"}
            onClick={() => call("s", `/api/v1/platform/colleges/${c.id}/status`, { status }, `${c.name} is now ${status}.`)}
          >
            Save
          </Button>
        </div>
        <form
          className="flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const email = String(new FormData(form).get("email") ?? "");
            if (
              await call(
                "i",
                `/api/v1/platform/colleges/${c.id}/admins`,
                { email },
                `Invited ${email}. They set a password with “Forgot password?”.`,
              )
            ) {
              form.reset();
            }
          }}
        >
          <input
            name="email"
            type="email"
            required
            placeholder="Invite admin email"
            aria-label={`New admin email for ${c.name}`}
            className={`${inputCls} !w-48`}
          />
          <Button type="submit" busy={busy === "i"}>
            Invite
          </Button>
        </form>
      </div>
    </div>
  );
}

function MaintenancePanel({
  maintenanceData,
  reload,
}: {
  maintenanceData: { maintenance: MaintenanceCfg; active_users: number } | null;
  reload: () => void;
}) {
  const toast = useToast();
  const [enabled, setEnabled] = useState(false);
  const [title, setTitle] = useState("Scheduled Server Maintenance");
  const [message, setMessage] = useState("");
  const [startAt, setStartAt] = useState("");
  const [endAt, setEndAt] = useState("");
  const [tz, setTz] = useState("IST");
  const [notifyUsers, setNotifyUsers] = useState(true);
  const [busy, setBusy] = useState<"save" | "notify" | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!maintenanceData?.maintenance) return;
    const m = maintenanceData.maintenance;
    setEnabled(!!m.enabled);
    setTitle(m.title || "Scheduled Server Maintenance");
    setMessage(m.message || "");
    setStartAt(m.start_at || "");
    setEndAt(m.end_at || "");
    setTz(m.timezone_label || "IST");
  }, [maintenanceData]);

  async function save(nextEnabled: boolean, sendMail: boolean) {
    setBusy("save");
    setErr(null);
    try {
      const res = await api.post<{ maintenance: MaintenanceCfg; notified: number; total_users: number }>(
        "/api/v1/platform/maintenance",
        { enabled: nextEnabled, title, message, start_at: startAt, end_at: endAt, timezone_label: tz, notify_users: sendMail },
      );
      setEnabled(res.maintenance.enabled);
      const base = res.maintenance.enabled ? "Maintenance page enabled." : "Maintenance mode disabled — site is live.";
      toast(sendMail ? `${base} Sent notice email to ${res.notified}/${res.total_users} user(s).` : base);
      reload();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function notifyOnly() {
    setBusy("notify");
    setErr(null);
    try {
      const res = await api.post<{ notified: number; total_users: number }>(
        "/api/v1/platform/maintenance/notify",
        { enabled, title, message, start_at: startAt, end_at: endAt, timezone_label: tz },
      );
      toast(`Sent maintenance email to ${res.notified}/${res.total_users} active user(s).`);
      reload();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Wrench className="size-4 text-[var(--accent-primary)]" aria-hidden />
            <h2 className="text-base font-bold">Maintenance Page &amp; User Broadcast</h2>
            <Badge status={enabled ? "Pending" : "Available"} label={enabled ? "Maintenance Active" : "Site Live"} />
          </div>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Display the interactive maintenance status page to visitors during releases and email all{" "}
            {maintenanceData?.active_users ?? "active"} active users with the exact window.
          </p>
        </div>
        <a
          href="/platform/maintenance/preview"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-soft)]"
        >
          Preview page <ExternalLink className="size-3.5" aria-hidden />
        </a>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <Field label="From (start time)">
          <Input type="datetime-local" value={startAt} onChange={(e) => setStartAt(e.target.value)} />
        </Field>
        <Field label="To (expected end time)">
          <Input type="datetime-local" value={endAt} onChange={(e) => setEndAt(e.target.value)} />
        </Field>
        <Field label="Timezone">
          <Select value={tz} onChange={(e) => setTz(e.target.value)}>
            {["IST", "UTC", "GMT", "EST", "PST"].map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </Select>
        </Field>
        <div className="md:col-span-3">
          <Field label="Headline">
            <Input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="Scheduled Server Maintenance" />
          </Field>
        </div>
        <div className="md:col-span-3">
          <Field label="Maintenance details (shown on page &amp; user emails)">
            <Textarea rows={2} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} />
          </Field>
        </div>
      </div>

      <label className="mt-4 inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
        <input
          type="checkbox"
          checked={notifyUsers}
          onChange={(e) => setNotifyUsers(e.target.checked)}
          className="size-4 accent-[var(--accent-primary)]"
        />
        Email all active users about this maintenance window when enabling / saving
      </label>

      {maintenanceData?.maintenance?.last_notified_at && (
        <p className="mt-1.5 text-[11px] text-[var(--text-secondary)]">
          Last broadcast: {dateLabel(maintenanceData.maintenance.last_notified_at)} (
          {plural(maintenanceData.maintenance.last_notified_count ?? 0, "user")})
        </p>
      )}
      {err && (
        <div className="mt-3">
          <ErrorNote message={err} />
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <Button busy={busy === "save"} variant={enabled ? "secondary" : "primary"} onClick={() => save(!enabled, !enabled && notifyUsers)}>
          {enabled ? "Disable maintenance (Go Live)" : "Enable maintenance page"}
        </Button>
        <Button busy={busy === "save"} variant="secondary" onClick={() => save(enabled, notifyUsers)}>
          Save schedule
        </Button>
        <Button busy={busy === "notify"} variant="secondary" onClick={notifyOnly}>
          <Mail className="size-3.5" aria-hidden />
          Send notice email now
        </Button>
      </div>
    </Card>
  );
}

export function Platform() {
  const toast = useToast();
  const { data, error, loading, reload } = useFetch<Data>("/api/v1/platform/colleges");
  const stats = useFetch<Stats>("/api/v1/platform/stats").data;
  const maint = useFetch<{ maintenance: MaintenanceCfg; active_users: number }>("/api/v1/platform/maintenance");

  const [tab, setTab] = useState<"colleges" | "admins" | "maintenance">("colleges");
  const [rangeMonths, setRangeMonths] = useState<3 | 6 | 12>(12);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [health, setHealth] = useState<{ status: string; database: string } | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/healthz")
      .then((r) => r.json())
      .then((d) => {
        if (active && d && typeof d.status === "string") setHealth(d);
      })
      .catch(() => {
        if (active) setHealth({ status: "degraded", database: "unreachable" });
      });
    return () => {
      active = false;
    };
  }, []);

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    setBusy(true);
    setFormError(null);
    try {
      await api.post("/api/v1/platform/colleges", body);
      toast(`${body.name} added as pending. Activate it when verified.`);
      form.reset();
      setShowAddForm(false);
      reload();
    } catch (err) {
      setFormError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const filteredColleges = useMemo(() => {
    const items = data?.items ?? [];
    const term = query.trim().toLowerCase();
    return items.filter((c) => {
      if (statusFilter && c.status !== statusFilter) return false;
      if (!term) return true;
      return (
        c.name.toLowerCase().includes(term) ||
        c.slug.toLowerCase().includes(term) ||
        c.domains.some((d) => d.toLowerCase().includes(term)) ||
        (c.city ?? "").toLowerCase().includes(term)
      );
    });
  }, [data, query, statusFilter]);

  const globalAdmins = useMemo(() => {
    const term = query.trim().toLowerCase();
    const rows: { collegeId: number; collegeName: string; collegeStatus: string; email: string; invited: boolean; items: number; accounts: number }[] = [];
    for (const c of data?.items ?? []) {
      for (const a of c.admins) {
        if (term && !a.email.toLowerCase().includes(term) && !c.name.toLowerCase().includes(term)) continue;
        rows.push({
          collegeId: c.id,
          collegeName: c.name,
          collegeStatus: c.status,
          email: a.email,
          invited: a.invited,
          items: c.items,
          accounts: c.accounts,
        });
      }
    }
    return rows;
  }, [data, query]);

  const signupSeries = useMemo(() => [{ key: "accounts", label: "New accounts", color: "var(--series-1)" }], []);
  const signupRows = useMemo(() => (stats?.signups_by_month ?? []).slice(-rangeMonths), [stats, rangeMonths]);

  const t = data?.totals;
  const st = stats?.totals;
  const healthOk = health?.status === "ok" && health?.database === "ok";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[var(--accent-primary)]">Executive Overview</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">Platform Command Centre</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Cross-campus onboarding, recovery telemetry, global admin oversight, and scheduled maintenance control.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] px-3 py-2 text-xs font-semibold">
            <Server className="size-3.5 text-[var(--accent-primary)]" aria-hidden />
            <span>API / DB:</span>
            <span className={healthOk ? "text-emerald-600 dark:text-emerald-400" : "text-[var(--text-secondary)]"}>
              {health === null ? "Checking…" : healthOk ? "Operational" : "Degraded"}
            </span>
          </div>
          <Link
            to="/platform/activity"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-soft)]"
          >
            <History className="size-3.5" aria-hidden />
            Global Audit Log
          </Link>
        </div>
      </div>

      {maint.data?.maintenance?.enabled && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-[var(--status-warning-bg)] px-4 py-3 text-sm text-[var(--status-warning-fg)]">
          <span className="flex items-center gap-2 font-semibold">
            <Wrench className="size-4" aria-hidden />
            Maintenance mode is currently active — public &amp; student routes show the maintenance status page.
          </span>
          <Button variant="secondary" className="!py-1.5 !text-xs" onClick={() => setTab("maintenance")}>
            Manage maintenance
          </Button>
        </div>
      )}

      {/* Executive KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: "Colleges", value: t?.colleges, icon: Building2 },
          { label: "Active", value: t?.active, icon: ShieldCheck },
          { label: "Pending", value: t?.pending, icon: Activity },
          { label: "Total Accounts", value: st?.accounts ?? t?.accounts, icon: Users },
          { label: "Found Logged", value: st?.found, icon: BarChart3 },
          {
            label: "Recovery Rate",
            value: st ? (st.recovery_rate === null ? "–" : `${Math.round(st.recovery_rate * 100)}%`) : undefined,
            icon: ShieldCheck,
          },
        ].map((k) => (
          <Card key={k.label} className="p-4">
            <div className="flex items-center justify-between text-[var(--text-secondary)]">
              <span className="text-[11px] font-semibold uppercase tracking-wider">{k.label}</span>
              <k.icon className="size-3.5 text-[var(--accent-primary)]" aria-hidden />
            </div>
            <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">{k.value ?? "–"}</div>
          </Card>
        ))}
      </div>

      {/* Global Telemetry Charts */}
      {stats && (
        <div className="grid gap-5 lg:grid-cols-12">
          <Card className="p-5 lg:col-span-7">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold">Platform Account Growth</h2>
              <div className="inline-flex rounded-lg border border-[var(--border-color)] bg-[var(--surface-soft)] p-0.5 text-xs">
                {([3, 6, 12] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setRangeMonths(m)}
                    aria-pressed={rangeMonths === m}
                    className={`rounded-md px-2.5 py-1 font-semibold transition ${
                      rangeMonths === m
                        ? "bg-[var(--bg-secondary)] text-[var(--text-primary)] shadow-xs"
                        : "text-[var(--text-secondary)]"
                    }`}
                  >
                    {m}M
                  </button>
                ))}
              </div>
            </div>
            {signupRows.length > 0 ? (
              <LineChart title="Monthly account sign-ups across all campuses" rows={signupRows} xKey="month" series={signupSeries} />
            ) : (
              <p className="py-10 text-center text-sm text-[var(--text-secondary)]">No signup telemetry in this window.</p>
            )}
          </Card>

          <Card className="p-5 lg:col-span-5">
            <BarList
              title={`Found & Recovery by College (${st?.recovery_rate === null || st?.recovery_rate === undefined ? "–" : Math.round(st.recovery_rate * 100) + "% overall"})`}
              rows={stats.colleges
                .filter((c) => c.found > 0)
                .map((c) => ({
                  label: c.name,
                  value: c.found,
                  note: `${c.recovered} recovered${c.recovery_rate !== null ? ` (${Math.round(c.recovery_rate * 100)}%)` : ""}`,
                }))}
            />
          </Card>
        </div>
      )}

      {/* Command Workspace Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-color)] pb-3">
        <div role="tablist" className="inline-flex rounded-xl border border-[var(--border-color)] bg-[var(--surface-soft)] p-1">
          {[
            { key: "colleges", label: `Colleges (${data?.items.length ?? 0})` },
            { key: "admins", label: `Admin Directory (${globalAdmins.length})` },
            { key: "maintenance", label: "Maintenance & Broadcast" },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={tab === item.key}
              onClick={() => setTab(item.key as typeof tab)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition sm:text-sm ${
                tab === item.key
                  ? "bg-[var(--bg-secondary)] text-[var(--text-primary)] shadow-xs"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {tab === "colleges" && (
          <Button onClick={() => setShowAddForm((v) => !v)}>
            <Plus className="size-4" aria-hidden />
            {showAddForm ? "Hide onboarding form" : "Onboard college"}
          </Button>
        )}
      </div>

      {tab === "colleges" && (
        <div className="space-y-5">
          {showAddForm && (
            <Card className="border-[var(--accent-primary)]/40 p-5">
              <h2 className="text-base font-bold">Onboard a Participating College</h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                New institutions start as <strong>pending</strong>; set status to <strong>active</strong> once domains and desk details are verified.
              </p>
              <form onSubmit={add} className="mt-4 grid gap-4 md:grid-cols-2">
                <Field label="College Name">
                  <Input name="name" required maxLength={160} />
                </Field>
                <Field label="Slug (URL key)">
                  <Input name="slug" required maxLength={60} pattern="[a-z0-9-]+" placeholder="e.g. alliance" />
                </Field>
                <Field label="Short Name">
                  <Input name="short_name" maxLength={40} />
                </Field>
                <Field label="City">
                  <Input name="city" maxLength={80} />
                </Field>
                <div className="md:col-span-2">
                  <Field label="Allowed student email domains (comma separated)">
                    <Input name="domains" required placeholder="ced.alliance.edu.in, alliance.edu.in" />
                  </Field>
                </div>
                <Field label="Lost-and-found contact email">
                  <Input name="contact_email" type="email" maxLength={160} />
                </Field>
                <Field label="Lost-and-found office">
                  <Input name="support_office" maxLength={160} placeholder="e.g. Student Services, Block A" />
                </Field>
                <div className="md:col-span-2">
                  <Field label="Pickup instructions (sent on claim approval)">
                    <Textarea name="pickup_instructions" maxLength={2000} rows={2} />
                  </Field>
                </div>
                {formError && (
                  <div className="md:col-span-2">
                    <ErrorNote message={formError} />
                  </div>
                )}
                <div className="md:col-span-2 flex gap-2">
                  <Button type="submit" busy={busy}>
                    Create college
                  </Button>
                  <Button type="button" variant="secondary" onClick={() => setShowAddForm(false)}>
                    Cancel
                  </Button>
                </div>
              </form>
            </Card>
          )}

          {/* Filter Bar */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[var(--text-secondary)]" aria-hidden />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search college name, slug, city, or email domain…"
                aria-label="Search colleges"
                className="pl-10"
              />
            </div>
            <Select aria-label="Filter by status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="sm:!w-44">
              <option value="">All statuses</option>
              {(data?.statuses ?? ["active", "pending", "suspended"]).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
          </div>

          <Card className="divide-y divide-[var(--border-color)]">
            {error ? (
              <div className="p-4">
                <ErrorNote message={error} onRetry={reload} />
              </div>
            ) : loading && !data ? (
              <Skeleton className="m-4 h-24" />
            ) : filteredColleges.length === 0 ? (
              <div className="p-4">
                <Empty icon={<Building2 className="size-6" aria-hidden />} title="No colleges match">
                  {query || statusFilter ? "Try clearing your search or status filter." : "Onboard your first college above."}
                </Empty>
              </div>
            ) : (
              filteredColleges.map((c) => <CollegeRow key={c.id} c={c} statuses={data?.statuses ?? []} reload={reload} />)
            )}
          </Card>
        </div>
      )}

      {tab === "admins" && (
        <div className="space-y-4">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[var(--text-secondary)]" aria-hidden />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter admins by email or college…"
              aria-label="Filter college admins"
              className="pl-10"
            />
          </div>

          <Card className="overflow-hidden">
            {globalAdmins.length === 0 ? (
              <div className="p-6">
                <Empty icon={<Users className="size-6" aria-hidden />} title="No college admins found" />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[var(--border-color)] bg-[var(--surface-soft)] text-xs uppercase text-[var(--text-secondary)]">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Admin Email</th>
                      <th className="px-4 py-3 font-semibold">College</th>
                      <th className="px-4 py-3 font-semibold">Verification</th>
                      <th className="px-4 py-3 text-right font-semibold">Campus Scale</th>
                      <th className="px-4 py-3 text-right font-semibold">Oversight</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-color)]">
                    {globalAdmins.map((a) => (
                      <tr key={`${a.collegeId}-${a.email}`} className="hover:bg-[var(--surface-soft)]/50">
                        <td className="px-4 py-3 font-medium text-[var(--text-primary)]">{a.email}</td>
                        <td className="px-4 py-3 text-[var(--text-secondary)]">
                          <span>{a.collegeName}</span>
                        </td>
                        <td className="px-4 py-3">
                          <Badge status={a.invited ? "Pending" : "Available"} label={a.invited ? "Invited" : "Verified"} />
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs text-[var(--text-secondary)]">
                          {a.accounts} accounts · {a.items} items
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Link
                            to={`/platform/activity?college_id=${a.collegeId}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
                          >
                            Audit trail
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {tab === "maintenance" && <MaintenancePanel maintenanceData={maint.data} reload={maint.reload} />}
    </div>
  );
}

import { useState } from "react";
import { Link } from "react-router";
import {
  ArrowRight,
  Bell,
  Bookmark,
  ClipboardCheck,
  FileText,
  PackageSearch,
  Plus,
  QrCode,
  Sparkles,
} from "lucide-react";
import { dateLabel } from "../lib/format";
import { useSavedItems } from "../lib/saved";
import { useSession } from "../lib/session";
import type { Item, ItemTag, MyClaim, Page } from "../lib/types";
import { useFetch } from "../lib/useFetch";
import { ReportModal } from "../components/ReportModal";
import { Badge, Button, Card, EmptyState, ErrorNote, ITEM_LABELS, Skeleton } from "../components/ui";

export function Dashboard() {
  const { session, can } = useSession();
  const { ids: savedIds } = useSavedItems(session.user.id);
  const activity = useFetch<{ claims: MyClaim[]; reports: Item[] }>("/api/v1/me/activity");
  const catalog = useFetch<Page<Item>>("/api/v1/items?kind=found&availability=open&per_page=4");
  const tags = useFetch<{ items: ItemTag[] }>("/api/v1/me/tags");

  const [reportOpen, setReportOpen] = useState(false);
  const [reportKind, setReportKind] = useState<"found" | "lost">("lost");

  const firstName = session.user.full_name?.trim().split(/\s+/)[0] || session.user.email.split("@")[0];
  const claims = activity.data?.claims ?? [];
  const reports = activity.data?.reports ?? [];
  const activeClaims = claims.filter((c) => c.status === "pending" || c.status === "approved").length;
  const activeTags = (tags.data?.items ?? []).filter((t) => t.is_active).length;

  const openReport = (kind: "found" | "lost") => {
    setReportKind(kind);
    setReportOpen(true);
  };

  return (
    <div className="space-y-8">
      {/* Welcome header */}
      <section className="flex flex-col justify-between gap-4 rounded-3xl border border-[var(--border-color)] bg-[var(--bg-secondary)] p-6 sm:flex-row sm:items-center sm:p-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-primary)]">
            {session.college?.name}
          </p>
          <h1 className="mt-1 font-display text-3xl text-[var(--text-primary)] sm:text-4xl">
            Welcome back, {firstName}
          </h1>
          <p className="mt-2 max-w-xl text-sm text-[var(--text-secondary)]">
            Track your active claims, manage lost or found reports, and browse items handed in across campus.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          {can("items.report") && (
            <>
              <Button variant="secondary" onClick={() => openReport("lost")}>
                <FileText className="size-4" aria-hidden /> Report Lost
              </Button>
              <Button onClick={() => openReport("found")}>
                <Plus className="size-4" aria-hidden /> Report Found
              </Button>
            </>
          )}
        </div>
      </section>

      {/* Real metric strip */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Active Claims", value: activeClaims, to: "/claims", icon: ClipboardCheck },
          { label: "My Reports", value: reports.length, to: "/reports", icon: FileText },
          { label: "Saved Items", value: savedIds.length, to: "/saved", icon: Bookmark },
          { label: "Active QR Tags", value: activeTags, to: "/tags", icon: QrCode },
        ].map((stat) => (
          <Link
            key={stat.label}
            to={stat.to}
            className="group rounded-2xl border border-[var(--border-color)] bg-[var(--bg-secondary)] p-4 transition-colors hover:border-[var(--accent-primary)]"
          >
            <div className="flex items-center justify-between text-[var(--text-secondary)]">
              <span className="text-xs font-medium">{stat.label}</span>
              <stat.icon className="size-4 text-[var(--accent-primary)]" aria-hidden />
            </div>
            <div className="mt-2 font-mono text-2xl font-semibold text-[var(--text-primary)]">
              {activity.loading && !activity.data ? "–" : stat.value}
            </div>
          </Link>
        ))}
      </section>

      {/* Main grid: Activity feed + Quick Actions / Recent found */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-2xl text-[var(--text-primary)]">Recent Activity</h2>
            <Link to="/activity" className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-primary)] hover:underline">
              View all <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </div>

          {activity.error ? (
            <ErrorNote message={activity.error} onRetry={activity.reload} />
          ) : activity.loading && !activity.data ? (
            <div className="space-y-3">
              <Skeleton className="h-20" />
              <Skeleton className="h-20" />
            </div>
          ) : claims.length === 0 && reports.length === 0 ? (
            <EmptyState
              icon={<Sparkles className="size-6" aria-hidden />}
              title="No claims or reports yet"
              action={
                <Link
                  to="/"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-[var(--accent-contrast)]"
                >
                  Browse campus items <ArrowRight className="size-4" aria-hidden />
                </Link>
              }
            >
              When you report an item or submit a claim, live progress appears here.
            </EmptyState>
          ) : (
            <Card className="divide-y divide-[var(--border-color)]">
              {claims.slice(0, 4).map((c) => (
                <Link
                  key={`c-${c.id}`}
                  to={`/claims?claim=${c.id}`}
                  className="flex items-center justify-between gap-3 p-4 transition-colors hover:bg-[var(--surface-soft)]/60"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      Claim: {c.item.name}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      {c.item.ref} · {c.stage_label} · {dateLabel(c.timestamp)}
                    </p>
                  </div>
                  <Badge status={c.status} label={c.stage_label} />
                </Link>
              ))}
              {reports.slice(0, 3).map((r) => (
                <Link
                  key={`r-${r.id}`}
                  to="/reports"
                  className="flex items-center justify-between gap-3 p-4 transition-colors hover:bg-[var(--surface-soft)]/60"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      Report ({r.kind}): {r.name}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      {r.ref} · {r.location ?? "Campus"} · {dateLabel(r.reported_at)}
                    </p>
                  </div>
                  <Badge status={r.status} label={ITEM_LABELS[r.status] ?? r.status} />
                </Link>
              ))}
            </Card>
          )}
        </div>

        <div className="space-y-4 lg:col-span-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-2xl text-[var(--text-primary)]">Recently Found</h2>
            <Link to="/" className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-primary)] hover:underline">
              Open catalog <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </div>

          {catalog.error ? (
            <ErrorNote message={catalog.error} onRetry={catalog.reload} />
          ) : catalog.loading && !catalog.data ? (
            <Skeleton className="h-52" />
          ) : (
            <Card className="divide-y divide-[var(--border-color)]">
              {(catalog.data?.items ?? []).length === 0 ? (
                <p className="p-6 text-center text-sm text-[var(--text-secondary)]">
                  No open found items listed right now.
                </p>
              ) : (
                catalog.data?.items.map((item) => (
                  <Link
                    key={item.id}
                    to={`/?item=${item.id}`}
                    className="flex items-center gap-3 p-3.5 transition-colors hover:bg-[var(--surface-soft)]/60"
                  >
                    <div className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-[var(--surface-soft)]">
                      {item.photos[0] ? (
                        <img src={item.photos[0]} alt="" className="size-full object-cover" loading="lazy" />
                      ) : (
                        <PackageSearch className="size-5 text-[var(--text-secondary)]" aria-hidden />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[var(--text-primary)]">{item.name}</p>
                      <p className="truncate text-xs text-[var(--text-secondary)]">
                        {item.location ?? "On campus"} · {dateLabel(item.occurred_on ?? item.reported_at)}
                      </p>
                    </div>
                    <Badge status={item.status} label={ITEM_LABELS[item.status]} />
                  </Link>
                ))
              )}
            </Card>
          )}

          <Card className="p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">Quick Links</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Link
                to="/notifications"
                className="flex items-center gap-2 rounded-xl border border-[var(--border-color)] px-3 py-2.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-soft)]"
              >
                <Bell className="size-4 text-[var(--accent-primary)]" aria-hidden />
                Notifications ({session.unread})
              </Link>
              <Link
                to="/tags"
                className="flex items-center gap-2 rounded-xl border border-[var(--border-color)] px-3 py-2.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-soft)]"
              >
                <QrCode className="size-4 text-[var(--accent-primary)]" aria-hidden />
                Print QR Tags
              </Link>
            </div>
          </Card>
        </div>
      </div>

      <ReportModal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        onDone={activity.reload}
        initialKind={reportKind}
        skipChoose
      />
    </div>
  );
}

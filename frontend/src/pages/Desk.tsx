import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router";
import { CheckCircle2, ImageOff, KeyRound, PackageCheck, Plus, ScanLine, Search, ShieldCheck } from "lucide-react";
import { api, qs } from "../lib/api";
import { dateLabel, dateTimeLabel } from "../lib/format";
import { useFetch } from "../lib/useFetch";
import { useSession } from "../lib/session";
import type { DeskClaim, Page } from "../lib/types";
import { Modal } from "../components/Modal";
import { ReportModal } from "../components/ReportModal";
import { useToast } from "../components/Toast";
import { Button, Card, Empty, ErrorNote, Pagination, Skeleton, inputCls } from "../components/ui";

function VerifyForm({ claim, onDone }: { claim: DeskClaim; onDone: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [idChecked, setIdChecked] = useState(false);

  function ask(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!/^\d{6}$/.test(code)) return setError("Enter the 6-digit pickup code.");
    setError(null);
    setIdChecked(false);
    setConfirming(true);
  }

  async function handOver() {
    setBusy(true);
    try {
      await api.post(`/api/v1/desk/${claim.id}/verify`, { code });
      setConfirming(false);
      toast(`Handed over: ${claim.item.name} to ${claim.student_email}. Marked as returned.`);
      onDone();
    } catch (err) {
      setConfirming(false);
      setError((err as Error).message);
      setCode("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={ask} className="w-full sm:w-auto">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative">
          <KeyRound className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--accent-primary)]" aria-hidden />
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            inputMode="numeric"
            autoComplete="off"
            placeholder="000000"
            aria-label={`Pickup code for ${claim.item.name}`}
            className={`${inputCls} w-44 pl-9 text-center font-mono text-base font-bold tracking-[0.35em]`}
          />
        </div>
        <Button type="submit" variant="success">
          <CheckCircle2 className="size-4" aria-hidden />
          Verify &amp; Hand Over
        </Button>
      </div>
      {error && (
        <p role="alert" className="mt-2 max-w-xs text-xs font-medium text-[var(--status-danger-fg)]">
          {error}
        </p>
      )}
      <Modal open={confirming} onClose={() => setConfirming(false)} title="Confirm Physical Handover">
        <div className="space-y-4 text-sm">
          <div className="flex gap-4 rounded-2xl border border-[var(--border-color)] bg-[var(--surface-soft)] p-3.5">
            <Photo src={claim.item.photo} />
            <div>
              <p className="font-semibold text-[var(--text-primary)]">{claim.item.name}</p>
              <p className="text-[var(--text-secondary)]">
                to {claim.student_email}
                {claim.student_id ? <span className="font-mono"> · ID {claim.student_id}</span> : ""}
              </p>
              <p className="mt-1 font-mono text-xs text-[var(--accent-primary)]">Code entered: {code}</p>
            </div>
          </div>
          <label className="flex cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              checked={idChecked}
              onChange={(e) => setIdChecked(e.target.checked)}
              className="mt-0.5 size-5 accent-[var(--accent-primary)]"
            />
            <span className="text-[var(--text-primary)]">
              I verified their college ID card{claim.student_id ? ` (ID ${claim.student_id})` : ""} and am handing over the physical item now.
            </span>
          </label>
          <p className="text-xs text-[var(--text-secondary)]">
            The 6-digit code is verified server-side on confirmation, marking the item Returned in the immutable audit log under your account.
          </p>
          <div className="flex gap-3">
            <Button variant="secondary" className="flex-1" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
            <Button variant="success" className="flex-1" busy={busy} disabled={!idChecked} onClick={handOver}>
              Confirm Handover
            </Button>
          </div>
        </div>
      </Modal>
    </form>
  );
}

function Photo({ src }: { src: string | null }) {
  return src ? (
    <img src={src} alt="" className="size-16 shrink-0 rounded-xl object-cover" />
  ) : (
    <div className="grid size-16 shrink-0 place-items-center rounded-xl bg-[var(--surface-soft)] text-[var(--text-secondary)]">
      <ImageOff className="size-6" aria-label="No photo" />
    </div>
  );
}

export function Desk() {
  const { session, can } = useSession();
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const page = Number(params.get("page") ?? 1) || 1;
  const { data, error, loading, reload } = useFetch<Page<DeskClaim> & { recent: DeskClaim[] }>(`/api/v1/desk${qs({ q, page })}`);
  const [intakeOpen, setIntakeOpen] = useState(false);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-primary)]">Security Terminal</p>
          <h1 className="mt-1 flex items-center gap-2 text-2xl font-bold">
            <ScanLine className="size-6 text-[var(--accent-primary)]" aria-hidden />
            Pickup &amp; Intake Desk
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--text-secondary)]">
            Inspect the student's college ID card and enter the 6-digit pickup code shown in their approval notice. Up to{" "}
            <strong className="font-mono text-[var(--text-primary)]">{session.config.pickup_code_max_attempts}</strong> invalid attempts allowed before code regeneration.
          </p>
        </div>
        {can("items.report") && (
          <Button onClick={() => setIntakeOpen(true)}>
            <Plus className="size-4" aria-hidden />
            Record Desk Intake
          </Button>
        )}
      </div>

      {/* Live Terminal Metrics */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <span className="text-xs font-medium text-[var(--text-secondary)]">Waiting for Pickup</span>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">{data?.total ?? "–"}</p>
        </Card>
        <Card className="p-4">
          <span className="text-xs font-medium text-[var(--text-secondary)]">Recent Handovers</span>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[var(--accent-primary)]">{data?.recent.length ?? "–"}</p>
        </Card>
        <Card className="col-span-2 p-4 sm:col-span-1">
          <span className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
            <ShieldCheck className="size-3.5 text-[var(--accent-primary)]" aria-hidden />
            Operator Scope
          </span>
          <p className="mt-1 truncate text-sm font-semibold text-[var(--text-primary)]">
            {session.user.campus ?? session.college?.name ?? "Campus Desk"}
          </p>
        </Card>
      </div>

      <form
        role="search"
        className="relative"
        onSubmit={(e) => {
          e.preventDefault();
          const v = String(new FormData(e.currentTarget).get("q") ?? "").trim();
          setParams(v ? { q: v } : {});
        }}
      >
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[var(--text-secondary)]" aria-hidden />
        <input
          key={q}
          name="q"
          defaultValue={q}
          type="search"
          placeholder="Search item name, student email, or ID"
          aria-label="Search waiting pickups"
          className={`${inputCls} pl-10`}
        />
      </form>

      <section>
        <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--text-secondary)]">
          Approved Claims Waiting Collection
        </h2>
        <div className="mt-3 space-y-3">
          {error ? (
            <ErrorNote message={error} onRetry={reload} />
          ) : loading && !data ? (
            <Skeleton className="h-28" />
          ) : data && data.items.length === 0 ? (
            <Empty
              icon={<PackageCheck className="size-6" aria-hidden />}
              title={q ? `Nothing waiting matches “${q}”` : "No approved items are waiting for pickup"}
            />
          ) : (
            data?.items.map((c) => (
              <Card key={c.id} className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:p-5">
                <div className="flex min-w-0 flex-1 gap-4">
                  <Photo src={c.item.photo} />
                  <div className="min-w-0">
                    <h3 className="font-semibold text-[var(--text-primary)]">{c.item.name}</h3>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {c.student_email}
                      {c.student_id ? <span className="font-mono"> · ID {c.student_id}</span> : ""}
                      {c.phone ? ` · ${c.phone}` : ""}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Approved {dateLabel(c.reviewed_at)}
                      {c.item.collection_point ? ` · Point: ${c.item.collection_point}` : ""}
                    </p>
                    {!c.has_code && (
                      <p className="mt-1 text-xs font-medium text-[var(--status-warning-fg)]">
                        No code generated yet — ask the student to send one from My Claims.
                      </p>
                    )}
                    {c.wrong_attempts > 0 && (
                      <p className="mt-1 font-mono text-xs text-[var(--status-danger-fg)]">
                        {c.wrong_attempts} invalid attempt{c.wrong_attempts === 1 ? "" : "s"} recorded
                      </p>
                    )}
                  </div>
                </div>
                <VerifyForm claim={c} onDone={reload} />
              </Card>
            ))
          )}
          {data && <Pagination page={data.page} pages={data.pages} total={data.total} onPage={(p) => setParams({ ...(q ? { q } : {}), page: String(p) })} />}
        </div>
      </section>

      <section>
        <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--text-secondary)]">
          Recently Handed Over
        </h2>
        <Card className="mt-3 overflow-hidden">
          {data?.recent.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[var(--border-color)] bg-[var(--surface-soft)] text-xs uppercase text-[var(--text-secondary)]">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Item</th>
                    <th className="px-4 py-2.5 font-semibold">Claimant</th>
                    <th className="px-4 py-2.5 font-semibold">Verified By</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Handover Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-color)]">
                  {data.recent.map((c) => (
                    <tr key={c.id} className="hover:bg-[var(--surface-soft)]/50">
                      <td className="px-4 py-2.5 font-medium text-[var(--text-primary)]">{c.item.name}</td>
                      <td className="px-4 py-2.5 text-[var(--text-secondary)]">{c.student_email}</td>
                      <td className="px-4 py-2.5 text-xs text-[var(--text-secondary)]">{c.collected_by ?? "Desk staff"}</td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono text-xs text-[var(--text-secondary)]">
                        {dateTimeLabel(c.collected_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="px-5 py-6 text-sm text-[var(--text-secondary)]">No handovers recorded yet.</p>
          )}
        </Card>
      </section>

      <ReportModal open={intakeOpen} onClose={() => setIntakeOpen(false)} onDone={reload} initialKind="found" />
    </div>
  );
}

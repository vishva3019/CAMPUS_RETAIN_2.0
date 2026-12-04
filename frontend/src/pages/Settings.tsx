import { useEffect, useState, type FormEvent } from "react";
import { Building2, MapPin, Settings as SettingsIcon, Users } from "lucide-react";
import { api } from "../lib/api";
import { useFetch } from "../lib/useFetch";
import { useSession } from "../lib/session";
import { useToast } from "../components/Toast";
import { Badge, Button, Card, ErrorNote, Field, Input, Skeleton, Textarea } from "../components/ui";

interface S {
  support_office: string | null;
  pickup_instructions: string | null;
  contact_email: string | null;
  inter_college_matching: boolean;
}

export function Settings() {
  const { session, refresh, has } = useSession();
  const toast = useToast();
  const { data, error, reload } = useFetch<S>("/api/v1/admin/settings");
  const depts = useFetch<{ items: string[] }>(
    session.college ? `/api/v1/auth/colleges/${session.college.id}/departments` : null,
  );
  const [network, setNetwork] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (data) setNetwork(data.inter_college_matching);
  }, [data]);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    try {
      await api.post("/api/v1/admin/settings", { ...f, inter_college_matching: network });
      toast("Settings saved.");
      refresh();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-primary)]">College Scope &amp; Governance</p>
        <h1 className="mt-1 flex items-center gap-2 text-2xl font-bold">
          <SettingsIcon className="size-6 text-[var(--accent-primary)]" aria-hidden />
          College Settings &amp; Scope
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Tenant-isolated settings and active directory scope for <strong>{session.college?.name}</strong>.
        </p>
      </div>

      {/* Campus & Departments Scope Cards */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="p-5">
          <div className="flex items-center gap-2 text-sm font-bold">
            <MapPin className="size-4 text-[var(--accent-primary)]" aria-hidden />
            Scoped Campuses ({session.college?.campuses.length ?? 0})
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {session.college?.campuses.length ? (
              session.college.campuses.map((c) => <Badge key={c.id} status="Available" label={c.name} />)
            ) : (
              <p className="text-xs text-[var(--text-secondary)]">Single main campus configured.</p>
            )}
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center gap-2 text-sm font-bold">
            <Building2 className="size-4 text-[var(--accent-primary)]" aria-hidden />
            Recognized Academic Departments
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {depts.data?.items.length ? (
              depts.data.items.map((d) => (
                <span
                  key={d}
                  className="rounded-lg border border-[var(--border-color)] bg-[var(--surface-soft)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)]"
                >
                  {d}
                </span>
              ))
            ) : (
              <p className="text-xs text-[var(--text-secondary)]">Departments populate as students register.</p>
            )}
          </div>
        </Card>
      </div>

      <Card className="p-5">
        <div className="flex items-center gap-2 text-sm font-bold">
          <Users className="size-4 text-[var(--accent-primary)]" aria-hidden />
          Your Role &amp; Tenant Guardrails
        </div>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Signed in as <strong className="text-[var(--text-primary)]">{session.user.email}</strong> (
          <span className="font-mono text-xs">{session.user.role}</span>). Row-Level Security scopes every query strictly to{" "}
          <strong className="text-[var(--text-primary)]">{session.college?.display_name}</strong>. Staff invitations are managed from the Platform Command Centre.
        </p>
      </Card>

      {error ? (
        <ErrorNote message={error} onRetry={reload} />
      ) : !data ? (
        <Skeleton className="h-64" />
      ) : (
        <form onSubmit={save} className="space-y-5">
          <Card className="space-y-4 p-5">
            <h2 className="text-base font-bold">Lost-and-found office details</h2>
            <Field label="Office name and place">
              <Input name="support_office" maxLength={160} defaultValue={data.support_office ?? ""} placeholder="e.g. Student Services, Block A" />
            </Field>
            <Field label="Contact email" hint="Receives notifications for found items and claims.">
              <Input name="contact_email" type="email" maxLength={160} defaultValue={data.contact_email ?? ""} />
            </Field>
            <Field label="Pickup instructions" hint="Included in every approved claim email and student portal.">
              <Textarea name="pickup_instructions" maxLength={2000} defaultValue={data.pickup_instructions ?? ""} />
            </Field>
          </Card>

          <Card className={`p-5 ${has("network") ? "" : "hidden"}`}>
            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={network}
                onChange={(e) => setNetwork(e.target.checked)}
                className="mt-1 size-4 accent-[var(--accent-primary)]"
              />
              <span>
                <span className="font-semibold text-[var(--text-primary)]">Join the inter-college network</span>
                <span className="mt-1 block text-sm text-[var(--text-secondary)]">
                  Allow students to search redacted found listings across opted-in partner campuses while keeping personal details and photos hidden until claim approval.
                </span>
              </span>
            </label>
          </Card>

          <Button type="submit" busy={busy}>
            Save settings
          </Button>
        </form>
      )}
    </div>
  );
}

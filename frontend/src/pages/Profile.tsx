import { Link } from "react-router";
import { Bell, LogOut, Moon, ShieldCheck, Sun, UserCircle2 } from "lucide-react";
import { useSession } from "../lib/session";
import { useTheme } from "../lib/theme";
import { Card } from "../components/ui";

export function Profile() {
  const { session } = useSession();
  const { colorMode, setColorMode, roleTheme } = useTheme();
  const { user, college } = session;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-3xl text-[var(--text-primary)]">Profile &amp; Preferences</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Manage your appearance settings and review your verified campus identity.
        </p>
      </div>

      <Card className="p-6">
        <div className="flex items-start gap-4">
          <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[var(--accent-tint)] text-[var(--accent-primary)]">
            <UserCircle2 className="size-6" aria-hidden />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="font-sans text-lg font-bold text-[var(--text-primary)]">
              {user.full_name || "Campus Retain Member"}
            </h2>
            <p className="font-mono text-sm text-[var(--text-secondary)]">{user.email}</p>
            <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-soft)] px-3 py-1 text-xs font-semibold text-[var(--text-primary)]">
              <ShieldCheck className="size-3.5 text-[var(--accent-primary)]" aria-hidden />
              {user.role_label}
            </div>
          </div>
        </div>

        <dl className="mt-6 grid gap-4 border-t border-[var(--border-color)] pt-5 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-[var(--text-secondary)]">Institution</dt>
            <dd className="mt-0.5 font-medium text-[var(--text-primary)]">{college?.name ?? "Platform"}</dd>
          </div>
          {user.student_id && (
            <div>
              <dt className="text-xs text-[var(--text-secondary)]">Student ID / USN</dt>
              <dd className="mt-0.5 font-mono font-medium text-[var(--text-primary)]">{user.student_id}</dd>
            </div>
          )}
          {user.campus && (
            <div>
              <dt className="text-xs text-[var(--text-secondary)]">Campus</dt>
              <dd className="mt-0.5 font-medium text-[var(--text-primary)]">{user.campus}</dd>
            </div>
          )}
          <div>
            <dt className="text-xs text-[var(--text-secondary)]">Active Design System</dt>
            <dd className="mt-0.5 font-mono text-xs font-medium capitalize text-[var(--accent-primary)]">
              {roleTheme} (Role-Locked)
            </dd>
          </div>
        </dl>
      </Card>

      <Card className="p-6">
        <h2 className="font-sans text-base font-bold text-[var(--text-primary)]">Color Mode</h2>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Choose Light or Dark appearance. Saved locally for this browser.
        </p>

        <div className="mt-4 grid grid-cols-2 gap-3">
          {(
            [
              { id: "light", label: "Light Mode", desc: "Warm editorial paper", icon: Sun },
              { id: "dark", label: "Dark Mode", desc: "Deep moss & sage", icon: Moon },
            ] as const
          ).map((opt) => {
            const active = colorMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => setColorMode(opt.id)}
                className={`flex items-center gap-3 rounded-2xl border p-4 text-left transition-colors ${
                  active
                    ? "border-[var(--accent-primary)] bg-[var(--accent-tint)]"
                    : "border-[var(--border-color)] bg-[var(--bg-secondary)] hover:bg-[var(--surface-soft)]"
                }`}
              >
                <opt.icon className={`size-5 ${active ? "text-[var(--accent-primary)]" : "text-[var(--text-secondary)]"}`} aria-hidden />
                <div>
                  <p className="text-sm font-semibold text-[var(--text-primary)]">{opt.label}</p>
                  <p className="text-xs text-[var(--text-secondary)]">{opt.desc}</p>
                </div>
              </button>
            );
          })}
        </div>
      </Card>

      <Card className="flex flex-wrap items-center justify-between gap-3 p-5">
        <Link
          to="/notifications"
          className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--accent-primary)] hover:underline"
        >
          <Bell className="size-4" aria-hidden />
          Configure Web Push &amp; Alerts
        </Link>
        <a
          href="/logout"
          className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-color)] px-4 py-2 text-sm font-semibold text-rose-600 hover:bg-[var(--surface-soft)]"
        >
          <LogOut className="size-4" aria-hidden />
          Sign out
        </a>
      </Card>
    </div>
  );
}

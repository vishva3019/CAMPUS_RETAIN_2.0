import { useEffect, useState } from "react";
import { NavLink } from "react-router";
import {
  Activity,
  Building2,
  CreditCard,
  ExternalLink,
  History,
  ShieldCheck,
  X,
  type LucideIcon,
} from "lucide-react";
import { useSession } from "../lib/session";
import { BrandMark } from "./Brand";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

export function SuperAdminNavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const { can } = useSession();

  const items: NavItem[] = [
    { to: "/platform", label: "Command Overview", icon: Building2, end: true },
    { to: "/platform/plans", label: "Plans & Quotas", icon: CreditCard },
    ...(can("audit.view") ? [{ to: "/platform/activity", label: "Global Audit Log", icon: History }] : []),
  ];

  return (
    <div className="space-y-6">
      <div>
        <p className="px-3 text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
          Platform Control
        </p>
        <ul className="mt-1.5 space-y-1">
          {items.map((item) => (
            <li key={item.to}>
              <NavLink
                to={item.to}
                end={item.end}
                onClick={onNavigate}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold transition-colors ${
                    isActive
                      ? "bg-[var(--accent-primary)] text-[var(--accent-contrast)] shadow-sm"
                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)]"
                  }`
                }
              >
                <item.icon className="size-4 shrink-0" aria-hidden />
                <span className="truncate">{item.label}</span>
              </NavLink>
            </li>
          ))}
        </ul>
      </div>

      <div>
        <p className="px-3 text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
          Operations Tools
        </p>
        <ul className="mt-1.5 space-y-1">
          <li>
            <a
              href="/platform/maintenance/preview"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)]"
            >
              <ExternalLink className="size-4 shrink-0" aria-hidden />
              <span className="truncate">Maintenance Preview</span>
            </a>
          </li>
        </ul>
      </div>
    </div>
  );
}

interface SuperAdminSidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function SuperAdminSidebar({ mobileOpen, onCloseMobile }: SuperAdminSidebarProps) {
  const { session } = useSession();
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

  const ok = health?.status === "ok" && health?.database === "ok";

  const inner = (
    <div className="flex h-full flex-col bg-[var(--sidebar-bg)] text-[var(--text-primary)]">
      <div className="flex items-center justify-between border-b border-[var(--border-color)] px-4 py-4">
        <NavLink to="/platform" onClick={onCloseMobile} className="flex min-w-0 items-center gap-2.5">
          <BrandMark className="size-8 shrink-0" />
          <div className="min-w-0">
            <span className="block truncate text-[15px] font-bold tracking-tight">
              Campus <span className="text-[var(--accent-primary)]">Retain</span>
            </span>
            <span className="block truncate text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Command Centre
            </span>
          </div>
        </NavLink>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] lg:hidden"
        >
          <X className="size-5" aria-hidden />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4">
        <SuperAdminNavLinks onNavigate={onCloseMobile} />
      </div>

      <div className="space-y-2.5 border-t border-[var(--border-color)] p-4">
        <div className="flex items-center justify-between rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] px-3 py-2 text-xs">
          <span className="flex items-center gap-2 font-medium text-[var(--text-secondary)]">
            <Activity className="size-3.5 text-[var(--accent-primary)]" aria-hidden />
            System Health
          </span>
          <span
            className={`inline-flex items-center gap-1.5 font-semibold ${
              health === null
                ? "text-[var(--text-secondary)]"
                : ok
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-rose-600 dark:text-rose-400"
            }`}
          >
            <span
              className={`size-2 rounded-full ${
                health === null ? "bg-stone-400" : ok ? "bg-emerald-500" : "bg-rose-500"
              }`}
              aria-hidden
            />
            {health === null ? "Checking" : ok ? "Healthy" : "Degraded"}
          </span>
        </div>

        <div className="flex items-center gap-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] p-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[var(--accent-tint)] text-[var(--accent-primary)]">
            <ShieldCheck className="size-4" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
              {session.user.full_name || session.user.email}
            </p>
            <p className="truncate text-[11px] text-[var(--text-secondary)]">{session.user.role_label}</p>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside
        aria-label="Super admin command sidebar"
        className="hidden w-64 shrink-0 border-r border-[var(--border-color)] lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col"
      >
        {inner}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/50 backdrop-blur-xs" onClick={onCloseMobile} aria-hidden />
          <aside className="relative z-10 w-72 max-w-[82vw] border-r border-[var(--border-color)] shadow-2xl">
            {inner}
          </aside>
        </div>
      )}
    </>
  );
}

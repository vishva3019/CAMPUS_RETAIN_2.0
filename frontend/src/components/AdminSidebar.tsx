import { NavLink } from "react-router";
import {
  BarChart3,
  CalendarRange,
  History,
  LayoutDashboard,
  MapPin,
  PackageSearch,
  ScanLine,
  Settings,
  Shield,
  X,
  type LucideIcon,
} from "lucide-react";
import { STAFF_PERMS, useSession } from "../lib/session";
import { BrandMark } from "./Brand";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

export function AdminNavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const { can, has } = useSession();
  const isStaff = STAFF_PERMS.some(can);

  const groups: { heading: string; items: NavItem[] }[] = [
    {
      heading: "Operations",
      items: [
        ...(isStaff ? [{ to: "/admin", label: "Operations & Claims", icon: LayoutDashboard, end: true }] : []),
        ...(can("collection.verify") ? [{ to: "/desk", label: "Security Desk", icon: ScanLine }] : []),
        ...(can("analytics.view") && has("analytics")
          ? [{ to: "/admin/analytics", label: "Analytics & Reports", icon: BarChart3 }]
          : []),
      ],
    },
    {
      heading: "Campus Setup",
      items: [
        ...(can("college.settings")
          ? [{ to: "/admin/collection-points", label: "Collection Points", icon: MapPin }]
          : []),
        ...(has("events") ? [{ to: "/events", label: "Campus Events", icon: CalendarRange }] : []),
        ...(can("audit.view") ? [{ to: "/admin/activity", label: "Audit Log", icon: History }] : []),
        ...(can("college.settings") ? [{ to: "/admin/settings", label: "Users & Settings", icon: Settings }] : []),
      ],
    },
    {
      heading: "Student View",
      items: [{ to: "/browse", label: "Public Catalog", icon: PackageSearch }],
    },
  ].filter((g) => g.items.length > 0);

  return (
    <div className="space-y-6">
      {groups.map((group) => (
        <div key={group.heading}>
          <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            {group.heading}
          </p>
          <ul className="mt-1.5 space-y-1">
            {group.items.map((item) => (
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
      ))}
    </div>
  );
}

interface AdminSidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function AdminSidebar({ mobileOpen, onCloseMobile }: AdminSidebarProps) {
  const { session } = useSession();

  const inner = (
    <div className="flex h-full flex-col bg-[var(--sidebar-bg)] text-[var(--text-primary)]">
      <div className="flex items-center justify-between border-b border-[var(--border-color)] px-4 py-4">
        <NavLink to="/admin" onClick={onCloseMobile} className="flex min-w-0 items-center gap-2.5">
          <BrandMark className="size-8 shrink-0" />
          <div className="min-w-0">
            <span className="block truncate text-[15px] font-bold tracking-tight">
              Campus <span className="text-[var(--accent-primary)]">Retain</span>
            </span>
            <span className="block truncate text-[11px] font-medium text-[var(--text-secondary)]">
              {session.college?.name ?? "Operations"}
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
        <AdminNavLinks onNavigate={onCloseMobile} />
      </div>

      <div className="border-t border-[var(--border-color)] p-4">
        <div className="flex items-center gap-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] p-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[var(--accent-tint)] text-[var(--accent-primary)]">
            <Shield className="size-4" aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
              {session.user.full_name || session.user.email}
            </p>
            <p className="truncate text-[11px] text-[var(--text-secondary)]">
              {session.user.role_label}
              {session.user.campus ? ` · ${session.user.campus}` : ""}
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside
        aria-label="Staff operations sidebar"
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

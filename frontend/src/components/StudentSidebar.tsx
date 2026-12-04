import { NavLink } from "react-router";
import {
  Bell,
  Bookmark,
  CalendarRange,
  ClipboardCheck,
  FileText,
  Globe2,
  Home,
  PackageSearch,
  QrCode,
  UserCircle2,
  X,
  type LucideIcon,
} from "lucide-react";
import { useSession } from "../lib/session";
import { useSavedItems } from "../lib/saved";
import { BrandMark } from "./Brand";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  badge?: number;
}

interface SidebarContentProps {
  onNavigate?: () => void;
}

export function StudentNavLinks({ onNavigate }: SidebarContentProps) {
  const { session, can } = useSession();
  const { ids: savedIds } = useSavedItems(session.user.id);
  const college = session.college;

  const groups: { heading: string; items: NavItem[] }[] = [
    {
      heading: "Discover",
      items: [
        { to: "/dashboard", label: "Dashboard", icon: Home },
        { to: "/", label: "Browse Items", icon: PackageSearch, end: true },
        { to: "/saved", label: "Saved Items", icon: Bookmark, badge: savedIds.length || undefined },
      ],
    },
    {
      heading: "My Activity",
      items: [
        { to: "/reports", label: "My Reports", icon: FileText },
        { to: "/claims", label: "My Claims", icon: ClipboardCheck },
        { to: "/tags", label: "My QR Tags", icon: QrCode },
        { to: "/notifications", label: "Notifications", icon: Bell, badge: session.unread || undefined },
      ],
    },
    {
      heading: "Community",
      items: [
        { to: "/events", label: "Campus Events", icon: CalendarRange },
        ...(college?.network && can("claims.submit")
          ? [{ to: "/network", label: "Other Colleges", icon: Globe2 }]
          : []),
      ],
    },
    {
      heading: "Account",
      items: [{ to: "/profile", label: "Profile & Theme", icon: UserCircle2 }],
    },
  ];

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
                    `flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                      isActive
                        ? "bg-[var(--accent-primary)] text-[var(--accent-contrast)] shadow-sm"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]/70 hover:text-[var(--text-primary)]"
                    }`
                  }
                >
                  <item.icon className="size-4 shrink-0" aria-hidden />
                  <span className="flex-1 truncate">{item.label}</span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="rounded-full bg-[var(--accent-tint)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--accent-primary)]">
                      {item.badge > 99 ? "99+" : item.badge}
                    </span>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function StudentSidebar({
  mobileOpen,
  onCloseMobile,
}: {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}) {
  const { session } = useSession();

  return (
    <>
      {/* Desktop sidebar */}
      <aside
        aria-label="Student navigation"
        className="hidden w-64 shrink-0 border-r border-[var(--border-color)] bg-[var(--sidebar-bg)] lg:flex lg:flex-col"
      >
        <div className="sticky top-0 flex max-h-screen flex-col overflow-y-auto px-4 py-5">
          <NavLink to="/dashboard" className="mb-6 flex items-center gap-2.5 px-2">
            <BrandMark className="size-8 shrink-0" />
            <span className="min-w-0">
              <span className="block font-display text-base leading-tight text-[var(--text-primary)]">
                Campus <span className="text-[var(--accent-primary)]">Retain</span>
              </span>
              <span className="block truncate text-[11px] text-[var(--text-secondary)]">
                {session.college?.display_name ?? "Student"}
              </span>
            </span>
          </NavLink>

          <StudentNavLinks />
        </div>
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-sm"
            onClick={onCloseMobile}
            aria-hidden
          />
          <aside
            aria-label="Mobile navigation drawer"
            className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col overflow-y-auto border-r border-[var(--border-color)] bg-[var(--sidebar-bg)] p-4 shadow-2xl"
          >
            <div className="mb-5 flex items-center justify-between px-1">
              <div className="flex items-center gap-2.5">
                <BrandMark className="size-8 shrink-0" />
                <span className="font-display text-base text-[var(--text-primary)]">Campus Retain</span>
              </div>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)]"
              >
                <X className="size-5" aria-hidden />
              </button>
            </div>
            <StudentNavLinks onNavigate={onCloseMobile} />
          </aside>
        </div>
      )}
    </>
  );
}

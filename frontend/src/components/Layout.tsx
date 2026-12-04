import { useState } from "react";
import { NavLink, Outlet } from "react-router";
import {
  BarChart3,
  Bell,
  Bookmark,
  Building2,
  ClipboardCheck,
  CreditCard,
  History,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  PackageSearch,
  QrCode,
  ScanLine,
  Settings,
  type LucideIcon,
} from "lucide-react";
import { STAFF_PERMS, useSession } from "../lib/session";
import { useTheme } from "../lib/theme";
import { AdminSidebar } from "./AdminSidebar";
import { Assistant } from "./Assistant";
import { BrandMark } from "./Brand";
import { StudentSidebar } from "./StudentSidebar";
import { SuperAdminSidebar } from "./SuperAdminSidebar";
import { ThemeToggle } from "./ui";

export function Layout() {
  const { session, can } = useSession();
  const { roleTheme } = useTheme();
  const { college, user } = session;
  const isStaff = STAFF_PERMS.some(can);
  const member = !!college;
  const isStudentShell = member && roleTheme === "student";
  const isAdminShell = member && roleTheme === "admin";
  const isSuperAdminShell = roleTheme === "super-admin";
  const hasSidebar = isStudentShell || isAdminShell || isSuperAdminShell;
  const [drawerOpen, setDrawerOpen] = useState(false);

  const studentMobileTabs: { to: string; label: string; icon: LucideIcon; end?: boolean }[] = [
    { to: "/dashboard", label: "Dashboard", icon: Home },
    { to: "/", label: "Browse", icon: PackageSearch, end: true },
    { to: "/claims", label: "Claims", icon: ClipboardCheck },
    { to: "/saved", label: "Saved", icon: Bookmark },
    { to: "/tags", label: "QR Tags", icon: QrCode },
  ];

  const adminMobileTabs = [
    isStaff && { to: "/admin", label: "Operations", icon: LayoutDashboard, end: true },
    can("collection.verify") && { to: "/desk", label: "Desk", icon: ScanLine },
    can("analytics.view") && { to: "/admin/analytics", label: "Analytics", icon: BarChart3 },
    can("audit.view") && { to: "/admin/activity", label: "Audit", icon: History },
    can("college.settings") && { to: "/admin/settings", label: "Settings", icon: Settings },
  ].filter(Boolean) as { to: string; label: string; icon: LucideIcon; end?: boolean }[];

  const superAdminMobileTabs = [
    { to: "/platform", label: "Overview", icon: Building2, end: true },
    { to: "/platform/plans", label: "Plans", icon: CreditCard },
    can("audit.view") && { to: "/platform/activity", label: "Audit", icon: History },
  ].filter(Boolean) as { to: string; label: string; icon: LucideIcon; end?: boolean }[];

  const mobileTabs = isStudentShell
    ? studentMobileTabs
    : isSuperAdminShell
      ? superAdminMobileTabs
      : adminMobileTabs;

  return (
    <div className="flex min-h-screen overflow-x-clip bg-[var(--bg-primary)] text-[var(--text-primary)]">
      {isStudentShell && <StudentSidebar mobileOpen={drawerOpen} onCloseMobile={() => setDrawerOpen(false)} />}
      {isAdminShell && <AdminSidebar mobileOpen={drawerOpen} onCloseMobile={() => setDrawerOpen(false)} />}
      {isSuperAdminShell && <SuperAdminSidebar mobileOpen={drawerOpen} onCloseMobile={() => setDrawerOpen(false)} />}

      <div className="flex min-w-0 flex-1 flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:rounded-lg focus:bg-[var(--bg-secondary)] focus:px-4 focus:py-2 focus:text-[var(--text-primary)]"
        >
          Skip to content
        </a>

        <header className="sticky top-0 z-40 border-b border-[var(--border-color)] bg-[var(--bg-primary)]/90 backdrop-blur-lg">
          <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6">
            {hasSidebar && (
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label="Open navigation menu"
                className="grid size-9 place-items-center rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-primary)] lg:hidden"
              >
                <Menu className="size-4" aria-hidden />
              </button>
            )}

            <NavLink
              to={isSuperAdminShell ? "/platform" : isAdminShell ? "/admin" : college ? "/" : "/platform"}
              className={`flex min-w-0 items-center gap-2.5 ${hasSidebar ? "lg:hidden" : ""}`}
            >
              <BrandMark className="size-9 shrink-0 drop-shadow-sm" />
              <span className="min-w-0">
                <span className="block font-display text-[17px] leading-tight tracking-tight">
                  Campus <span className="text-[var(--accent-primary)]">Retain</span>
                </span>
                <span className="block truncate text-[11px] font-medium text-[var(--text-secondary)]">
                  {college ? college.name : "Command Centre"}
                </span>
              </span>
            </NavLink>

            <div className="hidden items-center gap-2 lg:flex">
              <span className="rounded-full border border-[var(--border-color)] bg-[var(--bg-secondary)] px-3 py-1 text-xs font-semibold text-[var(--text-secondary)]">
                {isSuperAdminShell
                  ? "Platform Super Admin"
                  : isAdminShell
                    ? `${college?.name ?? "Campus"} · ${user.role_label}`
                    : college?.name ?? "Campus Retain"}
              </span>
            </div>

            <div className="ml-auto flex items-center gap-1.5">
              {college && (
                <NavLink
                  to="/notifications"
                  className="relative rounded-full p-2 text-[var(--text-secondary)] hover:bg-[var(--surface-soft)] hover:text-[var(--text-primary)]"
                  aria-label={session.unread ? `Notifications, ${session.unread} unread` : "Notifications"}
                >
                  <Bell className="size-5" aria-hidden />
                  {session.unread > 0 && (
                    <span className="absolute right-0.5 top-0.5 grid min-w-[18px] place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-bold leading-[18px] text-white">
                      {session.unread > 99 ? "99+" : session.unread}
                    </span>
                  )}
                </NavLink>
              )}
              <ThemeToggle />
              <span className="mx-1 hidden max-w-[200px] truncate text-xs text-[var(--text-secondary)] md:inline" title={user.role_label}>
                {user.full_name || user.email}
              </span>
              <a
                href="/logout"
                className="rounded-full p-2 text-[var(--text-secondary)] hover:bg-[var(--surface-soft)] hover:text-rose-600"
                aria-label="Log out"
                title="Log out"
              >
                <LogOut className="size-5" aria-hidden />
              </a>
            </div>
          </div>
        </header>

        <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 pb-28 pt-6 sm:px-6 lg:pb-12">
          <Outlet />
        </main>

        {member && <Assistant />}

        {mobileTabs.length > 1 && (
          <nav
            aria-label="Mobile main"
            className={`fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border-color)] bg-[var(--bg-secondary)]/95 backdrop-blur pb-[env(safe-area-inset-bottom)] ${
              hasSidebar ? "lg:hidden" : "xl:hidden"
            }`}
          >
            <div className="mx-auto flex max-w-lg justify-around">
              {mobileTabs.map((l) => (
                <NavLink
                  key={l.to}
                  to={l.to}
                  end={l.end}
                  className={({ isActive }) =>
                    `flex min-w-0 flex-1 flex-col items-center gap-0.5 px-1 py-2 text-[10px] font-semibold ${
                      isActive ? "text-[var(--accent-primary)]" : "text-[var(--text-secondary)]"
                    }`
                  }
                >
                  <l.icon className="size-5" aria-hidden />
                  <span className="max-w-full truncate">{l.label}</span>
                </NavLink>
              ))}
            </div>
          </nav>
        )}
      </div>
    </div>
  );
}

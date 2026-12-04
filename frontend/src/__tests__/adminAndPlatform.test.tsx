import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";
import { render, screen, waitFor } from "@testing-library/react";
import { ThemeProvider } from "../lib/theme";
import * as sessionMod from "../lib/session";
import { AdminNavLinks } from "../components/AdminSidebar";
import { SuperAdminNavLinks, SuperAdminSidebar } from "../components/SuperAdminSidebar";
import type { Session } from "../lib/types";

const baseCollege = {
  id: 1,
  slug: "alliance",
  name: "Alliance University",
  display_name: "Alliance University",
  primary_color: "#287B78",
  support_office: "Student Desk",
  contact_email: "admin@alliance.edu.in",
  campuses: [{ id: 1, name: "Central Campus" }],
  network: true,
};

const adminSession: Session = {
  user: {
    id: 2,
    full_name: "Dr. Meera Nair",
    email: "admin@alliance.edu.in",
    campus: "Central Campus",
    role: "college_admin",
    role_label: "College Admin",
    permissions: [
      "items.view",
      "items.manage",
      "items.report",
      "claims.review",
      "collection.verify",
      "college.settings",
      "analytics.view",
      "audit.view",
    ],
  },
  college: baseCollege,
  csrf_token: "csrf",
  config: {
    max_photos: 5,
    max_image_mb: 5,
    categories: ["Electronics"],
    pickup_code_max_attempts: 5,
    ai_enabled: true,
  },
  unread: 0,
};

const deskStaffSession: Session = {
  ...adminSession,
  user: {
    ...adminSession.user,
    id: 3,
    role: "security_staff",
    role_label: "Security Desk Staff",
    permissions: ["items.view", "collection.verify"],
  },
};

const superAdminSession: Session = {
  user: {
    id: 1,
    full_name: "Platform Owner",
    email: "owner@campusretain.in",
    campus: null,
    role: "platform_super_admin",
    role_label: "Platform Super Admin",
    permissions: ["platform.manage", "audit.view"],
  },
  college: null,
  csrf_token: "csrf",
  config: {
    max_photos: 5,
    max_image_mb: 5,
    categories: ["Electronics"],
    pickup_code_max_attempts: 5,
    ai_enabled: false,
  },
  unread: 0,
};

describe("Admin & Super-Admin Navigation & Theme Binding", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("shows full operations & setup links for college_admin", () => {
    vi.spyOn(sessionMod, "useSession").mockReturnValue({
      session: adminSession,
      can: (p) => adminSession.user.permissions.includes(p),
      has: () => true,
      refresh: async () => {},
      setUnread: () => {},
    });

    render(
      <MemoryRouter>
        <ThemeProvider initialRoleTheme="admin">
          <AdminNavLinks />
        </ThemeProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: /Operations & Claims/i })).toHaveAttribute("href", "/admin");
    expect(screen.getByRole("link", { name: /Security Desk/i })).toHaveAttribute("href", "/desk");
    expect(screen.getByRole("link", { name: /Analytics & Reports/i })).toHaveAttribute("href", "/admin/analytics");
    expect(screen.getByRole("link", { name: /Collection Points/i })).toHaveAttribute("href", "/admin/collection-points");
    expect(screen.getByRole("link", { name: /Audit Log/i })).toHaveAttribute("href", "/admin/activity");
    expect(screen.getByRole("link", { name: /Users & Settings/i })).toHaveAttribute("href", "/admin/settings");
  });

  it("hides admin-only setup & analytics routes for security_staff", () => {
    vi.spyOn(sessionMod, "useSession").mockReturnValue({
      session: deskStaffSession,
      can: (p) => deskStaffSession.user.permissions.includes(p),
      has: () => true,
      refresh: async () => {},
      setUnread: () => {},
    });

    render(
      <MemoryRouter>
        <ThemeProvider initialRoleTheme="admin">
          <AdminNavLinks />
        </ThemeProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: /Operations & Claims/i })).toHaveAttribute("href", "/admin");
    expect(screen.getByRole("link", { name: /Security Desk/i })).toHaveAttribute("href", "/desk");
    expect(screen.queryByRole("link", { name: /Analytics & Reports/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /Collection Points/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /Audit Log/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /Users & Settings/i })).toBeNull();
  });

  it("renders SuperAdminSidebar navigation and polls /healthz cleanly", async () => {
    vi.spyOn(sessionMod, "useSession").mockReturnValue({
      session: superAdminSession,
      can: (p) => superAdminSession.user.permissions.includes(p),
      has: () => true,
      refresh: async () => {},
      setUnread: () => {},
    });

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        json: async () => ({ status: "ok", database: "ok" }),
      }),
    );

    render(
      <MemoryRouter>
        <ThemeProvider initialRoleTheme="super-admin">
          <SuperAdminSidebar mobileOpen={false} onCloseMobile={() => {}} />
          <SuperAdminNavLinks />
        </ThemeProvider>
      </MemoryRouter>,
    );

    expect(document.documentElement.getAttribute("data-role-theme")).toBe("super-admin");
    expect(screen.getAllByRole("link", { name: /Command Overview/i })[0]).toHaveAttribute("href", "/platform");
    expect(screen.getAllByRole("link", { name: /Plans & Quotas/i })[0]).toHaveAttribute("href", "/platform/plans");
    expect(screen.getAllByRole("link", { name: /Global Audit Log/i })[0]).toHaveAttribute("href", "/platform/activity");

    await waitFor(() => {
      expect(screen.getByText("Healthy")).toBeInTheDocument();
    });
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "../lib/theme";
import { PublicHome } from "../pages/PublicHome";
import { StudentNavLinks } from "../components/StudentSidebar";
import { ItemCard } from "../components/ItemCard";
import * as sessionMod from "../lib/session";
import { readSavedIds, toggleSavedId } from "../lib/saved";
import type { Bootstrap } from "../onboarding/lib";
import type { Item, Session } from "../lib/types";

const mockBoot: Bootstrap = {
  csrf_token: "test-csrf",
  signed_in: false,
  home: "/",
  code: { length: 6, ttl_minutes: 10, resend_seconds: 60, max_attempts: 5 },
  password_min: 8,
  remember_days: 30,
  years: [
    { value: "1", label: "1st Year" },
    { value: "2", label: "2nd Year" },
  ],
  colleges: [
    {
      id: 1,
      slug: "alliance",
      name: "Alliance University",
      short_name: "Alliance",
      city: "Bengaluru",
      logo_url: null,
      primary_color: "#365744",
      domains: ["ced.alliance.edu.in", "alliance.edu.in"],
    },
  ],
};

const mockSession: Session = {
  user: {
    id: 42,
    full_name: "Asha Rao",
    email: "asha@ced.alliance.edu.in",
    student_id: "AU24CS019",
    campus: "Central Campus",
    role: "student",
    role_label: "Student",
    permissions: ["items.view", "claims.submit"],
  },
  college: {
    id: 1,
    slug: "alliance",
    name: "Alliance University",
    display_name: "Alliance University",
    primary_color: "#365744",
    support_office: "Student Desk",
    contact_email: "lostfound@alliance.edu.in",
    campuses: [{ id: 1, name: "Central Campus" }],
    network: true,
  },
  csrf_token: "test-csrf",
  config: {
    max_photos: 5,
    max_image_mb: 5,
    categories: ["Electronics", "Bottles"],
    pickup_code_max_attempts: 5,
    ai_enabled: true,
  },
  unread: 3,
};

const sampleItem: Item = {
  id: 11,
  ref: "F-00011",
  kind: "found",
  name: "Silver Laptop Charger",
  category: "Electronics",
  location: "Block A Hallway",
  description: "USB-C 65W charger",
  occurred_on: "2026-11-12",
  reported_at: "2026-11-12T08:30:00Z",
  status: "Available",
  photos: [],
  is_mine: false,
  campus: "Central Campus",
  collection_point: null,
  can_claim: true,
  can_report_found: false,
};

describe("Public website, onboarding & student experience", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("renders PublicHome with editorial hero, real college stats, FAQ accordion, and theme toggle", async () => {
    const onStart = vi.fn();
    render(
      <MemoryRouter>
        <ThemeProvider initialRoleTheme="student">
          <PublicHome boot={mockBoot} onStart={onStart} />
        </ThemeProvider>
      </MemoryRouter>,
    );

    expect(screen.getByText(/Let's bring it home\./i)).toBeInTheDocument();
    expect(screen.getAllByText("Alliance University").length).toBeGreaterThan(0);
    expect(screen.getByText("1 participating campus active")).toBeInTheDocument();

    const faqBtn = screen.getByRole("button", { name: /How do smart QR item tags work\?/i });
    await userEvent.click(faqBtn);
    expect(screen.getByText(/Generate printable QR stickers/i)).toBeInTheDocument();

    const startButtons = screen.getAllByRole("button", { name: /Get Started/i });
    await userEvent.click(startButtons[0]);
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it("persists saved item bookmarks per user and toggles from ItemCard", async () => {
    expect(readSavedIds(42)).toEqual([]);
    toggleSavedId(99, 42);
    expect(readSavedIds(42)).toEqual([99]);

    vi.spyOn(sessionMod, "useOptionalSession").mockReturnValue({
      session: mockSession,
      can: (perm) => mockSession.user.permissions.includes(perm),
      has: () => true,
      refresh: async () => {},
      setUnread: () => {},
    });

    const onOpen = vi.fn();
    render(<ItemCard item={sampleItem} onOpen={onOpen} />);

    const saveBtn = screen.getByRole("button", { name: "Save Silver Laptop Charger" });
    await userEvent.click(saveBtn);
    expect(readSavedIds(42)).toEqual([11, 99]);
    expect(screen.getByRole("button", { name: "Remove Silver Laptop Charger from saved items" })).toBeInTheDocument();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("renders StudentNavLinks with all core student navigation items and badges", () => {
    vi.spyOn(sessionMod, "useSession").mockReturnValue({
      session: mockSession,
      can: (perm) => mockSession.user.permissions.includes(perm),
      has: () => true,
      refresh: async () => {},
      setUnread: () => {},
    });

    render(
      <MemoryRouter>
        <ThemeProvider initialRoleTheme="student">
          <StudentNavLinks />
        </ThemeProvider>
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: /Dashboard/i })).toHaveAttribute("href", "/dashboard");
    expect(screen.getByRole("link", { name: /Browse Items/i })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: /Saved Items/i })).toHaveAttribute("href", "/saved");
    expect(screen.getByRole("link", { name: /My Reports/i })).toHaveAttribute("href", "/reports");
    expect(screen.getByRole("link", { name: /My Claims/i })).toHaveAttribute("href", "/claims");
    expect(screen.getByRole("link", { name: /My QR Tags/i })).toHaveAttribute("href", "/tags");
    expect(screen.getByRole("link", { name: /Notifications/i })).toHaveAttribute("href", "/notifications");
    expect(screen.getByRole("link", { name: /Other Colleges/i })).toHaveAttribute("href", "/network");
    expect(screen.getByRole("link", { name: /Profile & Theme/i })).toHaveAttribute("href", "/profile");
    expect(screen.getByText("3")).toBeInTheDocument();
  });
});

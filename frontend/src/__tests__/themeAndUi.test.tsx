import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider, resolveRoleTheme } from "../lib/theme";
import { ConfirmDialog, DataTable, Dropdown, EmptyState, ThemeToggle } from "../components/ui";

describe("Role-locked ThemeProvider and ThemeToggle", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("data-color-mode");
    document.documentElement.removeAttribute("data-role-theme");
    document.documentElement.classList.remove("dark");
  });

  it("maps backend roles strictly to student, admin, or super-admin themes", () => {
    expect(resolveRoleTheme(null)).toBe("student");
    expect(resolveRoleTheme({ role: "student", permissions: ["items.view"] })).toBe("student");
    expect(resolveRoleTheme({ role: "college_admin", permissions: ["claims.review"] })).toBe("admin");
    expect(resolveRoleTheme({ role: "campus_moderator", permissions: ["items.manage"] })).toBe("admin");
    expect(resolveRoleTheme({ role: "security_staff", permissions: ["collection.verify"] })).toBe("admin");
    expect(resolveRoleTheme({ role: "platform_super_admin", permissions: ["platform.manage"] })).toBe("super-admin");
  });

  it("toggles light/dark mode and persists cr_color_mode while locking roleTheme", async () => {
    render(
      <ThemeProvider initialRoleTheme="admin">
        <ThemeToggle />
      </ThemeProvider>,
    );

    expect(document.documentElement.getAttribute("data-role-theme")).toBe("admin");
    expect(document.documentElement.getAttribute("data-color-mode")).toBe("light");

    const toggle = screen.getByRole("button", { name: "Switch to dark mode" });
    await userEvent.click(toggle);

    expect(document.documentElement.getAttribute("data-color-mode")).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(localStorage.getItem("cr_color_mode")).toBe("dark");
    expect(document.documentElement.getAttribute("data-role-theme")).toBe("admin");
  });
});

describe("Shared UI primitives", () => {
  it("renders Dropdown, ConfirmDialog, and DataTable cleanly", async () => {
    const onAction = vi.fn();
    const onConfirm = vi.fn();

    render(
      <div>
        <Dropdown
          label="Actions"
          items={[
            { id: "edit", label: "Edit row", onSelect: onAction },
            { id: "delete", label: "Delete row", danger: true, onSelect: onConfirm },
          ]}
        />
        <ConfirmDialog
          open
          title="Delete item"
          description="Are you sure?"
          confirmLabel="Delete"
          onConfirm={onConfirm}
          onClose={() => {}}
        />
        <DataTable
          columns={[{ key: "name", header: "Item", render: (r: { id: number; name: string }) => r.name }]}
          rows={[]}
          rowKey={(r) => r.id}
          empty={<EmptyState icon={<span>*</span>} title="No rows yet" />}
        />
      </div>,
    );

    expect(screen.getByText("No rows yet")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Actions/i }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Edit row" }));
    expect(onAction).toHaveBeenCalledTimes(1);

    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});

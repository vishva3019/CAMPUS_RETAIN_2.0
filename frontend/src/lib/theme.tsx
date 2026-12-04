import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Session } from "./types";

export type ColorMode = "light" | "dark";
export type RoleTheme = "student" | "admin" | "super-admin";

const COLOR_MODE_KEY = "cr_color_mode";

const ROLE_THEME_META_COLORS: Record<RoleTheme, Record<ColorMode, string>> = {
  student: { light: "#F6F5F0", dark: "#171A18" },
  admin: { light: "#F1F4F6", dark: "#161E25" },
  "super-admin": { light: "#F3F4F8", dark: "#10131F" },
};

export function readStoredColorMode(): ColorMode {
  try {
    const saved = localStorage.getItem(COLOR_MODE_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    /* ignore blocked storage */
  }
  if (typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches) {
    return "dark";
  }
  return "light";
}

export function applyDomTheme(colorMode: ColorMode, roleTheme: RoleTheme) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.setAttribute("data-color-mode", colorMode);
  root.setAttribute("data-role-theme", roleTheme);
  root.classList.toggle("dark", colorMode === "dark");
  root.style.colorScheme = colorMode;

  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) {
    meta.content = ROLE_THEME_META_COLORS[roleTheme][colorMode];
  }
}

export function resolveRoleTheme(user?: Pick<Session["user"], "role" | "permissions"> | null): RoleTheme {
  if (!user) return "student";
  const perms = user.permissions ?? [];
  if (user.role === "platform_super_admin" || perms.includes("platform.manage")) {
    return "super-admin";
  }
  if (
    user.role === "college_admin" ||
    user.role === "campus_moderator" ||
    user.role === "security_staff" ||
    perms.includes("claims.review") ||
    perms.includes("items.manage") ||
    perms.includes("collection.verify")
  ) {
    return "admin";
  }
  return "student";
}

interface ThemeContextValue {
  colorMode: ColorMode;
  roleTheme: RoleTheme;
  toggleColorMode: () => void;
  setColorMode: (mode: ColorMode) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  colorMode: "light",
  roleTheme: "student",
  toggleColorMode: () => {},
  setColorMode: () => {},
});

/** Internal setter registry so SessionProvider binds roleTheme from backend /api/v1/session only. */
type RoleBinder = (next: RoleTheme) => void;
const roleBinders = new Set<RoleBinder>();

export function useBindSessionRoleTheme(user?: Pick<Session["user"], "role" | "permissions"> | null) {
  const target = resolveRoleTheme(user);
  useEffect(() => {
    roleBinders.forEach((fn) => fn(target));
  }, [target]);
}

export function ThemeProvider({
  children,
  initialRoleTheme = "student",
}: {
  children: ReactNode;
  initialRoleTheme?: RoleTheme;
}) {
  const [colorMode, setColorModeState] = useState<ColorMode>(() => readStoredColorMode());
  const [roleTheme, setRoleTheme] = useState<RoleTheme>(initialRoleTheme);

  useEffect(() => {
    setRoleTheme(initialRoleTheme);
  }, [initialRoleTheme]);

  useEffect(() => {
    const bind: RoleBinder = (next) => setRoleTheme(next);
    roleBinders.add(bind);
    return () => {
      roleBinders.delete(bind);
    };
  }, []);

  useEffect(() => {
    applyDomTheme(colorMode, roleTheme);
  }, [colorMode, roleTheme]);

  const setColorMode = useCallback((mode: ColorMode) => {
    setColorModeState(mode);
    try {
      localStorage.setItem(COLOR_MODE_KEY, mode);
    } catch {
      /* ignore blocked storage */
    }
  }, []);

  const toggleColorMode = useCallback(() => {
    setColorModeState((prev) => {
      const next: ColorMode = prev === "dark" ? "light" : "dark";
      try {
        localStorage.setItem(COLOR_MODE_KEY, next);
      } catch {
        /* ignore blocked storage */
      }
      return next;
    });
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({ colorMode, roleTheme, toggleColorMode, setColorMode }),
    [colorMode, roleTheme, toggleColorMode, setColorMode],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}

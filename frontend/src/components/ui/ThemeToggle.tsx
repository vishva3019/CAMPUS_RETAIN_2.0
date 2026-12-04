import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "../../lib/theme";

export function ThemeToggle({ className = "" }: { className?: string }) {
  const { colorMode, toggleColorMode } = useTheme();
  const isDark = colorMode === "dark";
  const reduce = useReducedMotion();
  const nextLabel = isDark ? "Switch to light mode" : "Switch to dark mode";

  return (
    <button
      type="button"
      onClick={toggleColorMode}
      title={nextLabel}
      aria-label={nextLabel}
      aria-pressed={isDark}
      className={`inline-flex size-9 items-center justify-center rounded-full border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-soft)] hover:text-[var(--text-primary)] ${className}`}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={colorMode}
          initial={reduce ? false : { rotate: -30, opacity: 0, scale: 0.85 }}
          animate={{ rotate: 0, opacity: 1, scale: 1 }}
          exit={reduce ? undefined : { rotate: 30, opacity: 0, scale: 0.85 }}
          transition={reduce ? { duration: 0 } : { duration: 0.16 }}
          className="grid place-items-center"
        >
          {isDark ? <Moon className="size-4" aria-hidden /> : <Sun className="size-4" aria-hidden />}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}

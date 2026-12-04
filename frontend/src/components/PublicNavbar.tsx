import { useState } from "react";
import { Menu, X } from "lucide-react";
import { BrandMark } from "./Brand";
import { Button, ThemeToggle } from "./ui";

interface PublicNavbarProps {
  onGetStarted: () => void;
}

const NAV_LINKS = [
  { href: "#home", label: "Home" },
  { href: "#colleges", label: "Browse Items" },
  { href: "#how-it-works", label: "How It Works" },
  { href: "#about", label: "About" },
];

export function PublicNavbar({ onGetStarted }: PublicNavbarProps) {
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border-color)] bg-[var(--bg-primary)]/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <a href="/" className="flex items-center gap-2.5 text-[var(--text-primary)]">
          <BrandMark className="size-9 shrink-0" />
          <span className="font-display text-lg tracking-tight">
            Campus <span className="text-[var(--accent-primary)]">Retain</span>
          </span>
        </a>

        <nav className="hidden items-center gap-6 md:flex" aria-label="Public navigation">
          {NAV_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="text-sm font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-2.5 md:flex">
          <ThemeToggle />
          <a
            href="/app/signin"
            className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] px-4 py-2 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-soft)]"
          >
            Log in
          </a>
          <Button size="sm" className="!px-4 !py-2" onClick={onGetStarted}>
            Get Started
          </Button>
        </div>

        <div className="flex items-center gap-2 md:hidden">
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            className="grid size-9 place-items-center rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] text-[var(--text-primary)]"
          >
            {open ? <X className="size-4" aria-hidden /> : <Menu className="size-4" aria-hidden />}
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-[var(--border-color)] bg-[var(--bg-secondary)] px-4 py-4 md:hidden">
          <nav className="flex flex-col gap-1" aria-label="Mobile navigation">
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className="rounded-xl px-3 py-2.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--surface-soft)]"
              >
                {item.label}
              </a>
            ))}
          </nav>
          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[var(--border-color)] pt-3">
            <a
              href="/app/signin"
              className="rounded-xl border border-[var(--border-color)] py-2.5 text-center text-sm font-semibold text-[var(--text-primary)]"
            >
              Log in
            </a>
            <Button
              size="sm"
              className="w-full"
              onClick={() => {
                setOpen(false);
                onGetStarted();
              }}
            >
              Get Started
            </Button>
          </div>
        </div>
      )}
    </header>
  );
}

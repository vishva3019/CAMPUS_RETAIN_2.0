import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowRight, Building2, ChevronDown, KeyRound, Lock, MailCheck, PackageSearch, QrCode, ShieldCheck } from "lucide-react";
import type { Bootstrap, OnboardCollege } from "../onboarding/lib";
import { CollegeLogo } from "../onboarding/parts";
import { PublicNavbar } from "../components/PublicNavbar";
import { Button } from "../components/ui";

interface PublicHomeProps {
  boot: Bootstrap | null;
  onStart: () => void;
}

const STEPS = [
  {
    num: "01",
    icon: PackageSearch,
    title: "Report or scan in seconds",
    text: "Post a found or lost item with photos, location, and private identifying clues—or print a smart QR tag for everyday belongings.",
  },
  {
    num: "02",
    icon: ShieldCheck,
    title: "Staff verify ownership",
    text: "Claimants submit proof without seeing private notes. Campus security or college admins review every match before approval.",
  },
  {
    num: "03",
    icon: KeyRound,
    title: "Collect with a pickup code",
    text: "Approved owners receive a time-limited verification code and exact desk instructions for a secure, audited handover.",
  },
];

const FAQS = [
  {
    q: "Who can browse and claim lost items?",
    a: "Only students and staff verified with an active participating college email domain. PostgreSQL Row-Level Security isolates every campus so outsiders never see internal listings.",
  },
  {
    q: "How do smart QR item tags work?",
    a: "Generate printable QR stickers from your dashboard and stick them on laptops, bottles, or ID holders. Any finder who scans a tag can send you a message without seeing your email address or phone number.",
  },
  {
    q: "How is false claiming prevented?",
    a: "Finders record a private identifying detail visible only to authorized campus staff. Claimants must describe matching proof before staff approve a pickup code.",
  },
  {
    q: "What happens if an item is found at a neighboring campus?",
    a: "Opted-in colleges can search redacted cross-college listings via the Inter-College Network while keeping student contact details private until staff approve the claim.",
  },
];

export function PublicHome({ boot, onStart }: PublicHomeProps) {
  const reduce = useReducedMotion();
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const colleges: OnboardCollege[] = boot?.colleges ?? [];
  const totalDomains = colleges.reduce((sum, c) => sum + c.domains.length, 0);

  return (
    <div id="home" className="min-h-dvh bg-[var(--bg-primary)] text-[var(--text-primary)]">
      <PublicNavbar onGetStarted={onStart} />

      <main>
        {/* Asymmetric Editorial Hero */}
        <section className="mx-auto max-w-6xl px-4 pb-16 pt-12 sm:px-6 sm:pt-20">
          <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
            <motion.div
              className="lg:col-span-7"
              initial={reduce ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={reduce ? { duration: 0 } : { duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border-color)] bg-[var(--bg-secondary)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-secondary)]">
                <span className="size-1.5 rounded-full bg-[var(--accent-primary)]" aria-hidden />
                {colleges.length > 0
                  ? `${colleges.length} participating ${colleges.length === 1 ? "campus" : "campuses"} active`
                  : "Verified Campus Lost & Found"}
              </div>

              <h1 className="mt-6 font-display text-4xl leading-[1.06] tracking-tight text-[var(--text-primary)] sm:text-6xl">
                Lost something?{" "}
                <span className="italic text-[var(--accent-primary)]">Let&apos;s bring it home.</span>
              </h1>

              <p className="mt-5 max-w-xl text-base leading-relaxed text-[var(--text-secondary)] sm:text-lg">
                Campus Retain connects verified students, security desks, and campus communities to recover lost belongings cleanly—with private proof checks, QR tags, and audited pickup handovers.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Button size="lg" onClick={onStart}>
                  Get Started <ArrowRight className="size-4" aria-hidden />
                </Button>
                <a
                  href="/app/signin"
                  className="inline-flex items-center justify-center rounded-xl border border-[var(--border-color)] bg-[var(--bg-secondary)] px-5 py-3 text-base font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-soft)]"
                >
                  Student &amp; Staff Sign In
                </a>
              </div>
            </motion.div>

            <motion.aside
              className="lg:col-span-5"
              initial={reduce ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={reduce ? { duration: 0 } : { delay: 0.08, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            >
              <div className="rounded-3xl border border-[var(--border-color)] bg-[var(--bg-secondary)] p-6 shadow-sm">
                <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                      Live Platform Directory
                    </p>
                    <p className="mt-1 font-display text-xl text-[var(--text-primary)]">
                      Connected Campuses
                    </p>
                  </div>
                  <span className="rounded-full bg-[var(--accent-tint)] px-3 py-1 font-mono text-xs font-medium text-[var(--accent-primary)]">
                    RLS Isolated
                  </span>
                </div>

                <div className="mt-4 space-y-3">
                  {colleges.length === 0 ? (
                    <p className="rounded-2xl bg-[var(--surface-soft)] px-4 py-6 text-center text-sm text-[var(--text-secondary)]">
                      {boot ? "Campuses open for sign-up will appear here." : "Loading connected campuses…"}
                    </p>
                  ) : (
                    colleges.slice(0, 4).map((c) => (
                      <div
                        key={c.id}
                        className="flex items-center gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-primary)]/60 p-3.5"
                      >
                        <CollegeLogo college={c} size="size-10" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-[var(--text-primary)]">{c.name}</p>
                          <p className="truncate font-mono text-xs text-[var(--text-secondary)]">
                            @{c.domains[0]}{c.city ? ` · ${c.city}` : ""}
                          </p>
                        </div>
                        <a
                          href={`/app/signin?college=${encodeURIComponent(c.slug)}`}
                          className="shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[var(--accent-primary)] hover:bg-[var(--accent-tint)]"
                        >
                          Open
                        </a>
                      </div>
                    ))
                  )}
                </div>

                {/* Backend-driven platform figures */}
                <dl className="mt-5 grid grid-cols-3 gap-2 border-t border-[var(--border-color)] pt-4 text-center">
                  <div className="rounded-xl bg-[var(--surface-soft)] px-2 py-2.5">
                    <dt className="text-[11px] text-[var(--text-secondary)]">Campuses</dt>
                    <dd className="mt-0.5 font-mono text-base font-medium text-[var(--text-primary)]">{colleges.length}</dd>
                  </div>
                  <div className="rounded-xl bg-[var(--surface-soft)] px-2 py-2.5">
                    <dt className="text-[11px] text-[var(--text-secondary)]">Domains</dt>
                    <dd className="mt-0.5 font-mono text-base font-medium text-[var(--text-primary)]">{totalDomains}</dd>
                  </div>
                  <div className="rounded-xl bg-[var(--surface-soft)] px-2 py-2.5">
                    <dt className="text-[11px] text-[var(--text-secondary)]">OTP Auth</dt>
                    <dd className="mt-0.5 font-mono text-base font-medium text-[var(--text-primary)]">
                      {boot?.code.length ?? 6}-digit
                    </dd>
                  </div>
                </dl>
              </div>
            </motion.aside>
          </div>
        </section>

        {/* Participating Campuses & Catalog Access */}
        <section id="colleges" className="border-t border-[var(--border-color)] bg-[var(--surface-soft)]/50 py-14">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-primary)]">
                  Campus Catalogs
                </p>
                <h2 className="mt-1 font-display text-3xl text-[var(--text-primary)]">
                  Browse items at your college
                </h2>
                <p className="mt-2 max-w-2xl text-sm text-[var(--text-secondary)]">
                  To protect student privacy and prevent false claims, item catalogs are scoped strictly to verified members of each college. Sign in or verify your college email to view live found &amp; lost listings.
                </p>
              </div>
              <Button variant="secondary" onClick={onStart}>
                Verify college email <ArrowRight className="size-4" aria-hidden />
              </Button>
            </div>

            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {colleges.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-col rounded-2xl border border-[var(--border-color)] bg-[var(--bg-secondary)] p-5"
                >
                  <div className="flex items-start gap-3.5">
                    <CollegeLogo college={c} size="size-12" />
                    <div className="min-w-0 flex-1">
                      <h3 className="font-semibold text-[var(--text-primary)]">{c.name}</h3>
                      {c.city && <p className="text-xs text-[var(--text-secondary)]">{c.city}</p>}
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {c.domains.map((d) => (
                          <span
                            key={d}
                            className="rounded-md bg-[var(--surface-soft)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]"
                          >
                            @{d}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="mt-5 flex gap-2 border-t border-[var(--border-color)] pt-4">
                    <a
                      href={`/app/signin?college=${encodeURIComponent(c.slug)}`}
                      className="flex-1 rounded-xl border border-[var(--border-color)] py-2 text-center text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-soft)]"
                    >
                      Sign in
                    </a>
                    <button
                      type="button"
                      onClick={onStart}
                      className="flex-1 rounded-xl bg-[var(--accent-primary)] py-2 text-center text-xs font-semibold text-[var(--accent-contrast)] transition-colors hover:bg-[var(--accent-hover)]"
                    >
                      Register
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 3-Step How It Works */}
        <section id="how-it-works" className="py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-primary)]">How It Works</p>
              <h2 className="mt-1 font-display text-3xl text-[var(--text-primary)] sm:text-4xl">
                Built for calm, verified recoveries.
              </h2>
            </div>

            <div className="mt-8 grid gap-5 md:grid-cols-3">
              {STEPS.map((s) => (
                <article
                  key={s.num}
                  className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-secondary)] p-6"
                >
                  <div className="flex items-center justify-between">
                    <span className="grid size-10 place-items-center rounded-xl bg-[var(--accent-tint)] text-[var(--accent-primary)]">
                      <s.icon className="size-5" aria-hidden />
                    </span>
                    <span className="font-mono text-xs font-medium text-[var(--text-secondary)]">{s.num}</span>
                  </div>
                  <h3 className="mt-4 text-lg font-semibold text-[var(--text-primary)]">{s.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">{s.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* About & Privacy + FAQ */}
        <section id="about" className="border-t border-[var(--border-color)] bg-[var(--surface-soft)]/50 py-16">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent-primary)]">
                Trust &amp; Architecture
              </p>
              <h2 className="mt-1 font-display text-3xl text-[var(--text-primary)]">
                Every claim checked. Every campus isolated.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                Campus Retain separates each university at the database row level while letting students tag belongings with smart QR codes and track pickup approvals in real time.
              </p>
              <ul className="mt-5 space-y-3 text-sm text-[var(--text-primary)]">
                <li className="flex items-center gap-2.5">
                  <MailCheck className="size-4 text-[var(--accent-primary)]" aria-hidden />
                  Official college domain verification ({boot?.code.length ?? 6}-digit OTP)
                </li>
                <li className="flex items-center gap-2.5">
                  <Lock className="size-4 text-[var(--accent-primary)]" aria-hidden />
                  Private identifying details hidden from public listings
                </li>
                <li className="flex items-center gap-2.5">
                  <QrCode className="size-4 text-[var(--accent-primary)]" aria-hidden />
                  Printable anonymous QR smart tags for personal gear
                </li>
                <li className="flex items-center gap-2.5">
                  <Building2 className="size-4 text-[var(--accent-primary)]" aria-hidden />
                  Dedicated collection points &amp; pickup-code handover desk
                </li>
              </ul>
            </div>

            <div className="space-y-3 lg:col-span-7">
              <h3 className="font-display text-2xl text-[var(--text-primary)]">Frequently asked questions</h3>
              {FAQS.map((item, idx) => {
                const open = openFaq === idx;
                return (
                  <div
                    key={item.q}
                    className="overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--bg-secondary)]"
                  >
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() => setOpenFaq(open ? null : idx)}
                      className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold text-[var(--text-primary)]"
                    >
                      <span>{item.q}</span>
                      <ChevronDown
                        className={`size-4 shrink-0 text-[var(--text-secondary)] transition-transform ${open ? "rotate-180" : ""}`}
                        aria-hidden
                      />
                    </button>
                    {open && (
                      <p className="border-t border-[var(--border-color)] px-5 py-3.5 text-sm leading-relaxed text-[var(--text-secondary)]">
                        {item.a}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--border-color)] bg-[var(--bg-primary)] py-8">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 text-xs text-[var(--text-secondary)] sm:px-6">
          <p className="font-medium text-[var(--text-primary)]">
            Campus Retain · Multi-Tenant Campus Lost &amp; Found
          </p>
          <div className="flex flex-wrap items-center gap-5">
            <a href="/app/signin" className="hover:text-[var(--text-primary)]">Student Sign In</a>
            <a href="/app/join" className="hover:text-[var(--text-primary)]">Create Account</a>
            <a href="/admin_login" className="hover:text-[var(--text-primary)]">Staff &amp; Admin Portal</a>
          </div>
        </div>
      </footer>
    </div>
  );
}

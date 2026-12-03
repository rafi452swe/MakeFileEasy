import Link from "next/link";
import { ArrowUpRight, Lock, Sparkles, Zap } from "lucide-react";
import { CATEGORIES, CategoryId } from "@/lib/tools";
import { CategoryIcon } from "@/components/CategoryIcon";

const CARD_THEMES: Record<
  CategoryId,
  {
    iconGradient: string;
    glow: string;
    badgeBg: string;
    badgeText: string;
    ringHover: string;
    ctaLabel: string;
  }
> = {
  convert: {
    iconGradient: "linear-gradient(135deg, #2563EB 0%, #3985DC 55%, #60A5FA 100%)",
    glow: "radial-gradient(circle at 85% 15%, rgba(57, 133, 220, 0.16), transparent 62%)",
    badgeBg: "rgba(57, 133, 220, 0.12)",
    badgeText: "#3985DC",
    ringHover: "hover:border-[#3985DC]/45",
    ctaLabel: "Open converters",
  },
  merge: {
    iconGradient: "linear-gradient(135deg, #EA580C 0%, #F97316 55%, #FFB52E 100%)",
    glow: "radial-gradient(circle at 85% 15%, rgba(249, 115, 22, 0.18), transparent 62%)",
    badgeBg: "rgba(249, 115, 22, 0.13)",
    badgeText: "#F97316",
    ringHover: "hover:border-[#F97316]/50",
    ctaLabel: "Open merge tools",
  },
  compress: {
    iconGradient: "linear-gradient(135deg, #15803D 0%, #16A34A 55%, #4ADE80 100%)",
    glow: "radial-gradient(circle at 85% 15%, rgba(22, 163, 74, 0.16), transparent 62%)",
    badgeBg: "rgba(22, 163, 74, 0.12)",
    badgeText: "#16A34A",
    ringHover: "hover:border-[#16A34A]/45",
    ctaLabel: "Open compressors",
  },
  "image-to-pdf": {
    iconGradient: "linear-gradient(135deg, #7E22CE 0%, #A855F7 55%, #C084FC 100%)",
    glow: "radial-gradient(circle at 85% 15%, rgba(168, 85, 247, 0.17), transparent 62%)",
    badgeBg: "rgba(168, 85, 247, 0.13)",
    badgeText: "#A855F7",
    ringHover: "hover:border-[#A855F7]/45",
    ctaLabel: "Start scanning",
  },
};

export default function HomePage() {
  return (
    <section className="hero-glow relative overflow-hidden">
      <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8">
        {/* Hero Header */}
        <div className="mx-auto max-w-2xl text-center">
          <h1 className="text-4xl font-bold tracking-tight text-[var(--text)] sm:text-5xl lg:text-6xl">
            <span className="brand-gradient-text">MakeFileEasy</span>
          </h1>

          <p className="mt-4 text-xl font-semibold tracking-tight text-[var(--text)] sm:text-2xl">
            Make Your Files Easy. Make Your Life Easier 🖤
          </p>
        </div>

        {/* Exactly Four Premium Category Cards — 2-column grid on desktop */}
        <div className="mt-12 grid grid-cols-1 gap-5 sm:mt-14 sm:grid-cols-2 sm:gap-6">
          {CATEGORIES.map((cat) => {
            const theme = CARD_THEMES[cat.id];
            return (
              <Link
                key={cat.id}
                href={cat.href}
                className={`group relative flex flex-col justify-between overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-7 shadow-sm shadow-orange-950/[0.04] transition-all duration-300 hover:-translate-y-1 hover:shadow-xl hover:shadow-orange-950/[0.08] dark:shadow-black/25 dark:hover:shadow-black/45 ${theme.ringHover}`}
              >
                {/* Soft colorful ambient wash inside card */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 opacity-70 transition-opacity duration-300 group-hover:opacity-100"
                  style={{ background: theme.glow }}
                />

                {/* Top gradient accent hairline */}
                <span
                  aria-hidden="true"
                  className="absolute inset-x-7 top-0 h-[3px] rounded-b-full opacity-85 transition-all duration-300 group-hover:inset-x-5 group-hover:opacity-100"
                  style={{ backgroundImage: theme.iconGradient }}
                />

                <div className="relative flex items-start justify-between gap-4">
                  <div
                    className="flex h-14 w-14 items-center justify-center rounded-2xl text-white shadow-md transition-transform duration-300 group-hover:scale-105 group-hover:rotate-1"
                    style={{
                      backgroundImage: theme.iconGradient,
                      boxShadow: `0 10px 24px -8px ${cat.accent}88`,
                    }}
                  >
                    <CategoryIcon kind={cat.icon} className="h-6 w-6" />
                  </div>

                  <span className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--bg)]/80 text-[var(--text-muted)] transition-all duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:border-transparent group-hover:bg-[var(--text)] group-hover:text-[var(--bg)]">
                    <ArrowUpRight className="h-4 w-4" />
                  </span>
                </div>

                <div className="relative mt-7">
                  <h2 className="text-xl font-bold tracking-tight text-[var(--text)] sm:text-2xl">
                    {cat.title}
                  </h2>
                  <p className="mt-1.5 text-sm font-medium text-[var(--text-muted)]">
                    {cat.description}
                  </p>

                  <div className="mt-5 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors" style={{ backgroundColor: theme.badgeBg, color: theme.badgeText }}>
                    <span>{theme.ctaLabel}</span>
                    <span aria-hidden="true" className="transition-transform duration-200 group-hover:translate-x-0.5">&rarr;</span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>

        {/* Minimal Trust Highlights Strip (no extra links) */}
        <div className="mt-12 flex flex-wrap items-center justify-center gap-x-8 gap-y-3 text-xs font-medium text-[var(--text-muted)]">
          <span className="inline-flex items-center gap-2">
            <Zap className="h-4 w-4 text-[#F97316]" />
            <span>Real document processing</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <Lock className="h-4 w-4 text-[#FFB52E]" />
            <span>Auto-deleted temporary files</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#F97316]" />
            <span>100% guest access, no sign-up</span>
          </span>
        </div>
      </div>
    </section>
  );
}

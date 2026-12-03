import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { CATEGORIES } from "@/lib/tools";
import { CategoryIcon } from "@/components/CategoryIcon";

export default function HomePage() {
  return (
    <section className="mx-auto max-w-4xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
      {/* Minimal Header */}
      <div className="mx-auto max-w-2xl text-center">
        <h1 className="text-3xl font-semibold tracking-tight text-[var(--text)] sm:text-5xl">
          MakeFileEasy
        </h1>
        <p className="mt-3 text-base text-[var(--text-muted)] sm:text-lg">
          Convert. Merge. Compress. Done.
        </p>
      </div>

      {/* Exactly Four Category Cards — 2-column grid on desktop */}
      <div className="mt-12 grid grid-cols-1 gap-5 sm:mt-16 sm:grid-cols-2 sm:gap-6">
        {CATEGORIES.map((cat) => (
          <Link
            key={cat.id}
            href={cat.href}
            className="group relative flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-7 transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] hover:shadow-md hover:shadow-black/[0.04] dark:hover:shadow-black/30"
          >
            {/* Subtle top accent bar */}
            <span
              aria-hidden="true"
              className="absolute inset-x-6 top-0 h-[2px] rounded-full opacity-75 transition-opacity group-hover:opacity-100"
              style={{ backgroundColor: cat.accent }}
            />

            <div className="flex items-start justify-between gap-4">
              <div
                className="flex h-12 w-12 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-105"
                style={{
                  backgroundColor: cat.accentSoft,
                  color: cat.accent,
                }}
              >
                <CategoryIcon kind={cat.icon} className="h-6 w-6" />
              </div>

              <ArrowRight className="h-5 w-5 text-[var(--text-subtle)] transition-all duration-200 group-hover:translate-x-1 group-hover:text-[var(--text)]" />
            </div>

            <div className="mt-6">
              <h2 className="text-xl font-semibold tracking-tight text-[var(--text)]">
                {cat.title}
              </h2>
              <p className="mt-1.5 text-sm text-[var(--text-muted)]">
                {cat.description}
              </p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

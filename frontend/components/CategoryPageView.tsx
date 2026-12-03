import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { CategoryId, getCategory, getToolsByCategory } from "@/lib/tools";
import { CategoryIcon } from "@/components/CategoryIcon";
import { BackLink } from "@/components/BackLink";

export function CategoryPageView({
  categoryId,
  subtitle,
}: {
  categoryId: Exclude<CategoryId, "image-to-pdf">;
  subtitle: string;
}) {
  const category = getCategory(categoryId);
  const tools = getToolsByCategory(categoryId);

  return (
    <section className="hero-glow">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
        <div>
          <BackLink label="Back to All Categories" href="/" accent={categoryId} />
        </div>

        <div className="mt-6 flex items-center gap-4">
          <div
            className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl text-white shadow-md"
            style={{
              backgroundColor: category.accent,
              boxShadow: `0 10px 24px -8px ${category.accent}80`,
            }}
          >
            <CategoryIcon kind={category.icon} className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text)] sm:text-3xl">
              {category.title}
            </h1>
            <p className="mt-1 text-sm text-[var(--text-muted)] sm:text-base">{subtitle}</p>
          </div>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {tools.map((tool) => (
            <Link
              key={tool.id}
              href={`/tools/${tool.id}`}
              className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-xs transition-all duration-200 hover:-translate-y-1 hover:border-[var(--border-strong)] hover:shadow-lg hover:shadow-orange-950/[0.06] dark:hover:shadow-black/40"
            >
              <span
                aria-hidden="true"
                className="absolute inset-x-5 top-0 h-[2px] rounded-b-full opacity-70 transition-opacity group-hover:opacity-100"
                style={{ backgroundColor: category.accent }}
              />
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                    style={{ backgroundColor: category.accentSoft, color: category.accent }}
                  >
                    {tool.acceptLabels.join(" / ")} &rarr; {tool.outputLabel}
                  </span>
                  <ArrowUpRight className="h-4 w-4 text-[var(--text-subtle)] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--text)]" />
                </div>
                <h2 className="mt-4 text-lg font-bold text-[var(--text)]">
                  {tool.title}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-muted)]">
                  {tool.description}
                </p>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { CategoryId, getCategory, getToolsByCategory } from "@/lib/tools";
import { CategoryIcon } from "@/components/CategoryIcon";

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
    <section className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--text)]"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>All Categories</span>
      </Link>

      <div className="mt-6 flex items-center gap-4">
        <div
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl"
          style={{ backgroundColor: category.accentSoft, color: category.accent }}
        >
          <CategoryIcon kind={category.icon} className="h-6 w-6" />
        </div>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text)] sm:text-3xl">
            {category.title}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)] sm:text-base">{subtitle}</p>
        </div>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {tools.map((tool) => (
          <Link
            key={tool.id}
            href={`/tools/${tool.id}`}
            className="group flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] hover:shadow-md hover:shadow-black/[0.04] dark:hover:shadow-black/30"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span
                  className="inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold"
                  style={{ backgroundColor: category.accentSoft, color: category.accent }}
                >
                  {tool.acceptLabels.join(" / ")} &rarr; {tool.outputLabel}
                </span>
                <ArrowRight className="h-4 w-4 text-[var(--text-subtle)] transition-transform duration-200 group-hover:translate-x-1 group-hover:text-[var(--text)]" />
              </div>
              <h2 className="mt-4 text-lg font-semibold text-[var(--text)]">
                {tool.title}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-muted)]">
                {tool.description}
              </p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

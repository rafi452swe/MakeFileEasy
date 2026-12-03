import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Clock, Lock, ShieldCheck, Trash2 } from "lucide-react";

export const metadata: Metadata = {
  title: "Privacy & Security",
  description: "How MakeFileEasy protects your uploaded documents and deletes temporary files automatically.",
};

const POINTS = [
  {
    icon: Lock,
    title: "No Account Required",
    body: "Every conversion, merge, compression, and Image-to-PDF tool works directly as a guest. We never require sign-up or login to download your files.",
  },
  {
    icon: ShieldCheck,
    title: "Isolated Processing & Validation",
    body: "Uploaded files are verified by both extension and actual file signature, checked against size and archive safety limits, and processed inside isolated temporary directories with random identifiers.",
  },
  {
    icon: Trash2,
    title: "Automatic File Deletion",
    body: "Original uploaded files are deleted as soon as processing finishes. Generated output files are automatically purged after a short retention window (default 30 minutes) and are never stored permanently.",
  },
  {
    icon: Clock,
    title: "No File Execution",
    body: "Uploaded documents are never executed. Macros are disabled during headless document conversion, and server filesystem paths are never exposed in responses or error messages.",
  },
];

export default function PrivacyPage() {
  return (
    <section className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--text)]"
      >
        <ArrowLeft className="h-4 w-4" />
        <span>Back to Home</span>
      </Link>

      <h1 className="mt-5 text-2xl font-semibold tracking-tight text-[var(--text)] sm:text-3xl">
        Privacy &amp; File Security
      </h1>
      <p className="mt-2 text-sm text-[var(--text-muted)] sm:text-base">
        MakeFileEasy is designed so your documents stay private and are deleted automatically.
      </p>

      <div className="mt-8 space-y-4">
        {POINTS.map((p) => {
          const Icon = p.icon;
          return (
            <div
              key={p.title}
              className="flex gap-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-subtle)] text-[var(--text)]">
                <Icon className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-[var(--text)]">{p.title}</h2>
                <p className="mt-1 text-sm leading-relaxed text-[var(--text-muted)]">{p.body}</p>
              </div>
            </div>
          );
        })}
      </div>

      <p className="mt-8 text-sm text-[var(--text-muted)]">
        Questions about privacy or security? Contact{" "}
        <a
          href="mailto:ulrafi318@gmail.com"
          className="font-medium text-[var(--text)] underline underline-offset-4"
        >
          ulrafi318@gmail.com
        </a>
        .
      </p>
    </section>
  );
}

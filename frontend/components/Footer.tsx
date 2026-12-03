"use client";

import Link from "next/link";
import { Mail, ShieldCheck } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";

export function Footer() {
  return (
    <footer className="mt-auto border-t border-[var(--border)] bg-[var(--bg-subtle)]/80 transition-colors">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <Link
              href="/"
              className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-[var(--text)] transition-opacity hover:opacity-85"
            >
              <BrandLogo size={30} />
              <span>MakeFileEasy</span>
            </Link>
            <p className="mt-2 text-sm text-[var(--text-muted)]">
              Convert. Merge. Compress. Done.
            </p>
          </div>

          <div className="flex flex-col gap-2 text-sm text-[var(--text-muted)] sm:items-end">
            <p className="font-semibold text-[var(--text)]">
              Made by Md. Rafiul Islam Akanda
            </p>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
              <a
                href="mailto:ulrafi318@gmail.com"
                className="inline-flex items-center gap-1.5 text-[var(--text-muted)] transition-colors hover:text-[#F97316]"
              >
                <Mail className="h-3.5 w-3.5 text-[#F97316]" />
                <span>ulrafi318@gmail.com</span>
              </a>
              <Link
                href="/privacy"
                className="inline-flex items-center gap-1.5 text-[var(--text-muted)] transition-colors hover:text-[#F97316]"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[#F97316]" />
                <span>Privacy &amp; Security</span>
              </Link>
            </div>
          </div>
        </div>

        <div className="mt-8 border-t border-[var(--border)] pt-6 text-xs text-[var(--text-subtle)] sm:flex sm:items-center sm:justify-between">
          <p>&copy; 2026 MakeFileEasy. All rights reserved.</p>
          <p className="mt-2 sm:mt-0">
            No login required. Files are processed in isolated temporary storage and deleted automatically.
          </p>
        </div>
      </div>
    </footer>
  );
}

"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export type BackLinkAccent = "brand" | "convert" | "merge" | "compress" | "image";

const ACCENT_CLASSES: Record<BackLinkAccent, string> = {
  brand:
    "border-[#F97316]/30 bg-[#F97316]/10 text-[#C2410C] hover:border-[#F97316]/55 hover:bg-[#F97316]/16 dark:border-[#FB8532]/35 dark:bg-[#F97316]/18 dark:text-[#FDBA74] dark:hover:border-[#FB8532]/60 dark:hover:bg-[#F97316]/28",
  convert:
    "border-[#3985DC]/30 bg-[#3985DC]/10 text-[#1D5EA8] hover:border-[#3985DC]/55 hover:bg-[#3985DC]/16 dark:border-[#5AA1F2]/35 dark:bg-[#3985DC]/18 dark:text-[#93C5FD] dark:hover:border-[#5AA1F2]/60 dark:hover:bg-[#3985DC]/28",
  merge:
    "border-[#F97316]/30 bg-[#F97316]/10 text-[#C2410C] hover:border-[#F97316]/55 hover:bg-[#F97316]/16 dark:border-[#FB8532]/35 dark:bg-[#F97316]/18 dark:text-[#FDBA74] dark:hover:border-[#FB8532]/60 dark:hover:bg-[#F97316]/28",
  compress:
    "border-[#16A34A]/30 bg-[#16A34A]/10 text-[#15803D] hover:border-[#16A34A]/55 hover:bg-[#16A34A]/16 dark:border-[#22C55E]/35 dark:bg-[#16A34A]/18 dark:text-[#86EFAC] dark:hover:border-[#22C55E]/60 dark:hover:bg-[#16A34A]/28",
  image:
    "border-[#A855F7]/30 bg-[#A855F7]/10 text-[#7E22CE] hover:border-[#A855F7]/55 hover:bg-[#A855F7]/16 dark:border-[#B975FB]/35 dark:bg-[#A855F7]/18 dark:text-[#D8B4FE] dark:hover:border-[#B975FB]/60 dark:hover:bg-[#A855F7]/28",
};

interface BackLinkProps {
  label: string;
  href?: string;
  onClick?: () => void;
  accent?: BackLinkAccent;
}

export function BackLink({ label, href, onClick, accent = "brand" }: BackLinkProps) {
  const classes = `group inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold shadow-xs transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg)] ${ACCENT_CLASSES[accent]}`;

  const content = (
    <>
      <ArrowLeft className="h-4 w-4 shrink-0 transition-transform duration-150 group-hover:-translate-x-0.5" />
      <span>{label}</span>
    </>
  );

  if (href) {
    return (
      <Link href={href} className={classes}>
        {content}
      </Link>
    );
  }

  return (
    <button type="button" onClick={onClick} className={classes}>
      {content}
    </button>
  );
}

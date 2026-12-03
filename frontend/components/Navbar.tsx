"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChevronDown,
  Menu,
  Monitor,
  Moon,
  Sun,
  X,
} from "lucide-react";
import { getToolsByCategory } from "@/lib/tools";
import { ThemeMode, useTheme } from "@/components/ThemeProvider";

type MenuKey = "merge" | "compress" | "convert" | "theme" | null;

const DROPDOWN_MENUS: {
  key: Exclude<MenuKey, "theme" | null>;
  label: string;
  accent: string;
  href: string;
  items: { id: string; label: string; href: string }[];
}[] = [
  {
    key: "merge",
    label: "MERGE FILES",
    accent: "#F97316",
    href: "/merge",
    items: getToolsByCategory("merge").map((t) => ({
      id: t.id,
      label: t.shortTitle,
      href: `/tools/${t.id}`,
    })),
  },
  {
    key: "compress",
    label: "COMPRESS FILES",
    accent: "#16A34A",
    href: "/compress",
    items: getToolsByCategory("compress").map((t) => ({
      id: t.id,
      label: t.shortTitle,
      href: `/tools/${t.id}`,
    })),
  },
  {
    key: "convert",
    label: "CONVERT FILES",
    accent: "#3985DC",
    href: "/convert",
    items: getToolsByCategory("convert").map((t) => ({
      id: t.id,
      label: t.shortTitle,
      href: `/tools/${t.id}`,
    })),
  },
];

const THEME_OPTIONS: { mode: ThemeMode; label: string; icon: React.ReactNode }[] = [
  { mode: "light", label: "Light Mode", icon: <Sun className="h-4 w-4" /> },
  { mode: "dark", label: "Dark Mode", icon: <Moon className="h-4 w-4" /> },
  { mode: "system", label: "System Default", icon: <Monitor className="h-4 w-4" /> },
];

export function Navbar() {
  const pathname = usePathname();
  const { theme, resolvedTheme, setTheme } = useTheme();
  const [openMenu, setOpenMenu] = useState<MenuKey>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileExpanded, setMobileExpanded] = useState<string | null>(null);
  const [authModal, setAuthModal] = useState<"login" | "signup" | null>(null);
  const navRef = useRef<HTMLDivElement>(null);

  // Close menus on route change
  useEffect(() => {
    setOpenMenu(null);
    setMobileOpen(false);
  }, [pathname]);

  // Close on outside click and Escape
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpenMenu(null);
        setMobileOpen(false);
        setAuthModal(null);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const toggleMenu = (key: Exclude<MenuKey, null>) => {
    setOpenMenu((prev) => (prev === key ? null : key));
  };

  const currentThemeIcon =
    theme === "system" ? (
      <Monitor className="h-4 w-4" />
    ) : resolvedTheme === "dark" ? (
      <Moon className="h-4 w-4" />
    ) : (
      <Sun className="h-4 w-4" />
    );

  return (
    <>
      <header
        ref={navRef}
        className="sticky top-0 z-40 w-full bg-[var(--bg)]/95 backdrop-blur-md transition-colors"
      >
        {/* Thin dark horizontal border line at the very top */}
        <div className="h-[3px] w-full bg-[var(--top-bar)]" />

        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          {/* Brand */}
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2 text-xl font-semibold tracking-tight text-[var(--text)] transition-opacity hover:opacity-80"
          >
            <span>MakeFileEasy</span>
          </Link>

          {/* Desktop navigation */}
          <nav
            aria-label="Primary"
            className="hidden items-center gap-1 lg:flex"
          >
            {DROPDOWN_MENUS.map((menu) => {
              const isOpen = openMenu === menu.key;
              return (
                <div key={menu.key} className="relative">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-haspopup="menu"
                    onClick={() => toggleMenu(menu.key)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold tracking-wider transition-colors ${
                      isOpen
                        ? "bg-[var(--surface-hover)] text-[var(--text)]"
                        : "text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                    }`}
                  >
                    <span>{menu.label}</span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform duration-150 ${
                        isOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  {isOpen && (
                    <div
                      role="menu"
                      className="animate-dropdown absolute left-0 top-full mt-2 w-56 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-lg shadow-black/5 dark:shadow-black/40"
                    >
                      {menu.items.map((item) => (
                        <Link
                          key={item.id}
                          href={item.href}
                          role="menuitem"
                          onClick={() => setOpenMenu(null)}
                          className="flex items-center justify-between rounded-lg px-3 py-2 text-sm text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)]"
                        >
                          <span>{item.label}</span>
                          <span
                            className="h-1.5 w-1.5 rounded-full opacity-75"
                            style={{ backgroundColor: menu.accent }}
                          />
                        </Link>
                      ))}
                      <div className="my-1 border-t border-[var(--border)]" />
                      <Link
                        href={menu.href}
                        role="menuitem"
                        onClick={() => setOpenMenu(null)}
                        className="block rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                      >
                        View all {menu.label.toLowerCase()}
                      </Link>
                    </div>
                  )}
                </div>
              );
            })}

            {/* IMAGE TO PDF — single direct link, no dropdown */}
            <Link
              href="/image-to-pdf"
              className={`inline-flex items-center rounded-lg px-3 py-2 text-xs font-semibold tracking-wider transition-colors ${
                pathname === "/image-to-pdf"
                  ? "bg-[var(--surface-hover)] text-[var(--text)]"
                  : "text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
              }`}
            >
              IMAGE TO PDF
            </Link>
          </nav>

          {/* Right actions */}
          <div className="flex items-center gap-2">
            {/* Theme switcher */}
            <div className="relative">
              <button
                type="button"
                aria-label="Switch theme"
                aria-expanded={openMenu === "theme"}
                aria-haspopup="menu"
                onClick={() => toggleMenu("theme")}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
              >
                {currentThemeIcon}
              </button>

              {openMenu === "theme" && (
                <div
                  role="menu"
                  aria-label="Theme options"
                  className="animate-dropdown absolute right-0 top-full mt-2 w-44 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-lg shadow-black/5 dark:shadow-black/40"
                >
                  {THEME_OPTIONS.map((opt) => {
                    const active = theme === opt.mode;
                    return (
                      <button
                        key={opt.mode}
                        type="button"
                        role="menuitemradio"
                        aria-checked={active}
                        onClick={() => {
                          setTheme(opt.mode);
                          setOpenMenu(null);
                        }}
                        className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                          active
                            ? "bg-[var(--surface-hover)] font-medium text-[var(--text)]"
                            : "text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                        }`}
                      >
                        {opt.icon}
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Optional Login / Sign Up (never required) */}
            <div className="hidden items-center gap-2 sm:flex">
              <button
                type="button"
                onClick={() => setAuthModal("login")}
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
              >
                Login
              </button>
              <button
                type="button"
                onClick={() => setAuthModal("signup")}
                className="rounded-lg border border-[var(--border-strong)] bg-[var(--text)] px-3.5 py-1.5 text-sm font-medium text-[var(--bg)] transition-opacity hover:opacity-90"
              >
                Sign Up
              </button>
            </div>

            {/* Mobile menu toggle */}
            <button
              type="button"
              aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen((v) => !v)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] lg:hidden"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Thin full-width horizontal divider underneath the navbar */}
        <div className="h-px w-full bg-[var(--border)]" />

        {/* Mobile navigation drawer */}
        {mobileOpen && (
          <div className="animate-dropdown border-b border-[var(--border)] bg-[var(--bg)] px-4 py-4 lg:hidden">
            <div className="space-y-1">
              {DROPDOWN_MENUS.map((menu) => {
                const expanded = mobileExpanded === menu.key;
                return (
                  <div key={menu.key} className="rounded-lg border border-[var(--border)] bg-[var(--surface)]">
                    <button
                      type="button"
                      aria-expanded={expanded}
                      onClick={() => setMobileExpanded(expanded ? null : menu.key)}
                      className="flex w-full items-center justify-between px-4 py-3 text-xs font-semibold tracking-wider text-[var(--text)]"
                    >
                      <span>{menu.label}</span>
                      <ChevronDown
                        className={`h-4 w-4 text-[var(--text-muted)] transition-transform ${
                          expanded ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                    {expanded && (
                      <div className="space-y-0.5 border-t border-[var(--border)] px-2 py-2">
                        {menu.items.map((item) => (
                          <Link
                            key={item.id}
                            href={item.href}
                            onClick={() => setMobileOpen(false)}
                            className="block rounded-md px-3 py-2 text-sm text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
                          >
                            {item.label}
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

              <Link
                href="/image-to-pdf"
                onClick={() => setMobileOpen(false)}
                className="block rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs font-semibold tracking-wider text-[var(--text)]"
              >
                IMAGE TO PDF
              </Link>
            </div>

            <div className="mt-4 flex items-center gap-2 sm:hidden">
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  setAuthModal("login");
                }}
                className="flex-1 rounded-lg border border-[var(--border)] py-2 text-sm font-medium text-[var(--text)]"
              >
                Login
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  setAuthModal("signup");
                }}
                className="flex-1 rounded-lg bg-[var(--text)] py-2 text-sm font-medium text-[var(--bg)]"
              >
                Sign Up
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Optional Account Modal — explicitly never blocks guest usage */}
      {authModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setAuthModal(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between">
              <div>
                <h2 id="auth-modal-title" className="text-lg font-semibold text-[var(--text)]">
                  {authModal === "login" ? "Optional Account Login" : "Optional Account Sign Up"}
                </h2>
                <p className="mt-1 text-sm text-[var(--text-muted)]">
                  All MakeFileEasy tools are completely free to use as a guest—no account or login is required.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={() => setAuthModal(null)}
                className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-5 rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] p-4 text-sm text-[var(--text-muted)]">
              Optional user accounts (for saved preferences and history) are planned for a future update. Right now you can convert, merge, compress, and scan images to PDF immediately without signing in.
            </div>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setAuthModal(null)}
                className="rounded-lg bg-[var(--text)] px-4 py-2 text-sm font-medium text-[var(--bg)] transition-opacity hover:opacity-90"
              >
                Continue as Guest
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import {
  ChevronDown,
  LogOut,
  Menu,
  Moon,
  Sun,
  User,
  X,
} from "lucide-react";
import { getToolsByCategory } from "@/lib/tools";
import { ThemeMode, useTheme } from "@/components/ThemeProvider";
import { BrandLogo } from "@/components/BrandLogo";

type MenuKey = "merge" | "compress" | "convert" | "theme" | "account" | null;

const DROPDOWN_MENUS: {
  key: "merge" | "compress" | "convert";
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
];

export function Navbar() {
  const pathname = usePathname();
  const { theme, setTheme } = useTheme();
  const { data: session, status } = useSession();
  const [openMenu, setOpenMenu] = useState<MenuKey>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileExpanded, setMobileExpanded] = useState<string | null>(null);
  const navRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setOpenMenu(null);
    setMobileOpen(false);
  }, [pathname]);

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
    theme === "dark" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />;

  const returnPath =
    pathname && !pathname.startsWith("/login") && !pathname.startsWith("/signup")
      ? pathname
      : "/";
  const loginHref =
    returnPath === "/" ? "/login" : `/login?callbackUrl=${encodeURIComponent(returnPath)}`;
  const signupHref =
    returnPath === "/" ? "/signup" : `/signup?callbackUrl=${encodeURIComponent(returnPath)}`;

  const user = status === "authenticated" ? session?.user : null;
  const userInitial = (user?.name || user?.email || "U").charAt(0).toUpperCase();

  return (
    <header
      ref={navRef}
      className="sticky top-0 z-40 w-full bg-[var(--bg)]/90 backdrop-blur-lg transition-colors"
    >
      {/* Warm orange-to-amber top accent bar */}
      <div className="h-[3px] w-full" style={{ backgroundImage: "var(--top-bar)" }} />

      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* Brand Logo + Name */}
        <Link
          href="/"
          className="group flex shrink-0 items-center gap-2.5 text-xl font-bold tracking-tight text-[var(--text)] transition-opacity hover:opacity-90"
        >
          <BrandLogo
            size={34}
            className="shrink-0 shadow-sm shadow-orange-500/25 transition-transform duration-200 group-hover:scale-105"
          />
          <span>MakeFileEasy</span>
        </Link>

        {/* Desktop navigation */}
        <nav aria-label="Primary" className="hidden items-center gap-1 lg:flex">
          {DROPDOWN_MENUS.map((menu) => {
            const isOpen = openMenu === menu.key;
            return (
              <div key={menu.key} className="relative">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-haspopup="menu"
                  onClick={() => toggleMenu(menu.key)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold tracking-wider transition-colors ${
                    isOpen
                      ? "bg-orange-500/10 text-[#F97316]"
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
                    className="animate-dropdown absolute left-0 top-full mt-2 w-60 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2 shadow-xl shadow-orange-950/10 dark:shadow-black/50"
                  >
                    {menu.items.map((item) => (
                      <Link
                        key={item.id}
                        href={item.href}
                        role="menuitem"
                        onClick={() => setOpenMenu(null)}
                        className="flex items-center justify-between rounded-xl px-3 py-2 text-sm font-medium text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)]"
                      >
                        <span>{item.label}</span>
                        <span
                          className="h-2 w-2 rounded-full opacity-80"
                          style={{ backgroundColor: menu.accent }}
                        />
                      </Link>
                    ))}
                    <div className="my-1.5 border-t border-[var(--border)]" />
                    <Link
                      href={menu.href}
                      role="menuitem"
                      onClick={() => setOpenMenu(null)}
                      className="block rounded-xl px-3 py-1.5 text-xs font-semibold text-[#F97316] transition-colors hover:bg-orange-500/10"
                    >
                      View all {menu.label.toLowerCase()} &rarr;
                    </Link>
                  </div>
                )}
              </div>
            );
          })}

          {/* IMAGE TO PDF — single direct link, no dropdown */}
          <Link
            href="/image-to-pdf"
            className={`inline-flex items-center rounded-xl px-3.5 py-2 text-xs font-semibold tracking-wider transition-colors ${
              pathname === "/image-to-pdf"
                ? "bg-purple-500/12 text-[#A855F7]"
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
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] shadow-xs transition-colors hover:border-[#F97316]/50 hover:bg-[var(--surface-hover)] hover:text-[#F97316]"
            >
              {currentThemeIcon}
            </button>

            {openMenu === "theme" && (
              <div
                role="menu"
                aria-label="Theme options"
                className="animate-dropdown absolute right-0 top-full mt-2 w-48 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-xl shadow-orange-950/10 dark:shadow-black/50"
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
                      className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm transition-colors ${
                        active
                          ? "bg-orange-500/12 font-semibold text-[#F97316]"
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

          {/* Authenticated user profile menu OR optional Login / Sign Up */}
          {user ? (
            <div className="relative hidden sm:block">
              <button
                type="button"
                aria-label="Account menu"
                aria-expanded={openMenu === "account"}
                aria-haspopup="menu"
                onClick={() => toggleMenu("account")}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] py-1 pl-1.5 pr-2.5 text-sm font-medium text-[var(--text)] shadow-xs transition-colors hover:border-[#F97316]/50 hover:bg-[var(--surface-hover)]"
              >
                {user.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={user.image}
                    alt={user.name || "Google profile"}
                    className="h-7 w-7 rounded-lg object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="brand-gradient flex h-7 w-7 items-center justify-center rounded-lg text-xs font-bold text-white">
                    {userInitial}
                  </span>
                )}
                <span className="max-w-[120px] truncate text-xs font-semibold">
                  {user.name || user.email}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              </button>

              {openMenu === "account" && (
                <div
                  role="menu"
                  aria-label="Account options"
                  className="animate-dropdown absolute right-0 top-full mt-2 w-64 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2 shadow-xl shadow-orange-950/10 dark:shadow-black/50"
                >
                  <div className="rounded-xl bg-[var(--bg-subtle)] px-3 py-2.5">
                    <p className="truncate text-sm font-semibold text-[var(--text)]">
                      {user.name || "Google User"}
                    </p>
                    {user.email && (
                      <p className="truncate text-xs text-[var(--text-muted)]">{user.email}</p>
                    )}
                  </div>
                  <div className="my-1.5 border-t border-[var(--border)]" />
                  <Link
                    href="/account"
                    role="menuitem"
                    onClick={() => setOpenMenu(null)}
                    className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)]"
                  >
                    <User className="h-4 w-4 text-[var(--text-muted)]" />
                    <span>Account Profile</span>
                  </Link>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOpenMenu(null);
                      void signOut({ callbackUrl: "/" });
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-medium text-red-600 transition-colors hover:bg-red-500/10 dark:text-red-400"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>Log out</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="hidden items-center gap-2 sm:flex">
              <Link
                href={loginHref}
                className="rounded-xl px-3.5 py-2 text-sm font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
              >
                Login
              </Link>
              <Link
                href={signupHref}
                className="brand-gradient rounded-xl px-4 py-2 text-sm font-semibold text-white shadow-sm shadow-orange-500/25 transition-all hover:-translate-y-0.5 hover:shadow-md hover:shadow-orange-500/35"
              >
                Sign Up
              </Link>
            </div>
          )}

          {/* Mobile menu toggle */}
          <button
            type="button"
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((v) => !v)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] lg:hidden"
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
          <div className="space-y-2">
            {DROPDOWN_MENUS.map((menu) => {
              const expanded = mobileExpanded === menu.key;
              return (
                <div
                  key={menu.key}
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface)]"
                >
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
                          className="block rounded-lg px-3 py-2 text-sm text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]"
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
              className="block rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs font-semibold tracking-wider text-[var(--text)]"
            >
              IMAGE TO PDF
            </Link>
          </div>

          {user ? (
            <div className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 sm:hidden">
              <p className="truncate text-sm font-semibold text-[var(--text)]">
                {user.name || "Google User"}
              </p>
              {user.email && (
                <p className="truncate text-xs text-[var(--text-muted)]">{user.email}</p>
              )}
              <div className="mt-3 flex items-center gap-2">
                <Link
                  href="/account"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 rounded-xl border border-[var(--border)] py-2 text-center text-sm font-medium text-[var(--text)]"
                >
                  Account
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    void signOut({ callbackUrl: "/" });
                  }}
                  className="flex-1 rounded-xl border border-red-500/30 bg-red-500/10 py-2 text-sm font-semibold text-red-600 dark:text-red-400"
                >
                  Log out
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-4 flex items-center gap-2 sm:hidden">
              <Link
                href={loginHref}
                onClick={() => setMobileOpen(false)}
                className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] py-2.5 text-center text-sm font-medium text-[var(--text)]"
              >
                Login
              </Link>
              <Link
                href={signupHref}
                onClick={() => setMobileOpen(false)}
                className="brand-gradient flex-1 rounded-xl py-2.5 text-center text-sm font-semibold text-white shadow-sm shadow-orange-500/25"
              >
                Sign Up
              </Link>
            </div>
          )}
        </div>
      )}
    </header>
  );
}

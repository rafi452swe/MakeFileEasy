"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { signIn, signOut, useSession } from "next-auth/react";
import { AlertCircle, ArrowRight, CheckCircle2, Info, Loader2, LogOut, ShieldCheck, User } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import { BackLink } from "@/components/BackLink";
import { getSafeCallbackUrl } from "@/lib/safeRedirect";

function GoogleIcon() {
  return (
    <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 0 0 0 10.76l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

const ERROR_MESSAGES: Record<string, string> = {
  AccessDenied: "Google sign-in was cancelled or access was denied. You can try again or continue as a guest.",
  OAuthSignin: "Could not start Google sign-in. Please verify your Google OAuth configuration.",
  OAuthCallback: "Google sign-in could not be completed. Please try again.",
  Configuration: "Google OAuth is not configured on this server yet.",
  Default: "Sign-in could not be completed. Please try again or continue as a guest.",
};

interface AuthCardProps {
  mode: "login" | "signup";
  googleConfigured: boolean;
}

export function AuthCard({ mode, googleConfigured }: AuthCardProps) {
  const searchParams = useSearchParams();
  const { data: session, status } = useSession();
  const [loading, setLoading] = useState(false);

  const callbackUrl = getSafeCallbackUrl(searchParams.get("callbackUrl"), "/");
  // Guests cannot open protected /account; send them cleanly to / if they choose Guest mode
  const guestReturnUrl = callbackUrl.startsWith("/account") ? "/" : callbackUrl;
  const errorParam = searchParams.get("error");
  const errorMessage = errorParam ? ERROR_MESSAGES[errorParam] ?? ERROR_MESSAGES.Default : null;

  const isSignup = mode === "signup";

  const handleGoogleAuth = async () => {
    if (!googleConfigured || loading) return;
    setLoading(true);
    try {
      await signIn("google", { callbackUrl });
    } catch {
      setLoading(false);
    }
  };

  return (
    <section className="hero-glow min-h-[calc(100vh-14rem)]">
      <div className="mx-auto max-w-md px-4 py-8 sm:px-6 sm:py-12">
        <div className="mb-6">
          <BackLink
            label={guestReturnUrl === "/" ? "Back to All Categories" : "Back to Previous Page"}
            href={guestReturnUrl}
            accent="brand"
          />
        </div>

        <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-7 shadow-lg shadow-orange-950/[0.06] dark:shadow-black/40 sm:p-8">
          <div className="flex flex-col items-center text-center">
            <BrandLogo size={44} className="shadow-md shadow-orange-500/25" />
            <h1 className="mt-4 text-2xl font-bold tracking-tight text-[var(--text)]">
              {isSignup ? "Create your account" : "Welcome back"}
            </h1>
            <p className="mt-1.5 text-sm text-[var(--text-muted)]">
              {isSignup
                ? "Sign up with Google or continue immediately as a guest."
                : "Log in with Google or continue using all tools as a guest."}
            </p>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-xs leading-relaxed text-red-600 dark:text-red-400"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>{errorMessage}</p>
            </div>
          )}

          {status === "authenticated" && session?.user ? (
            /* Already signed in */
            <div className="mt-6 space-y-4">
              <div className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--bg-subtle)] p-4">
                {session.user.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={session.user.image}
                    alt={session.user.name || "Google profile"}
                    className="h-11 w-11 rounded-full border border-[var(--border)] object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="brand-gradient flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white">
                    {(session.user.name || session.user.email || "U").charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 truncate text-sm font-semibold text-[var(--text)]">
                    <span>{session.user.name || "Signed-in User"}</span>
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#16A34A]" />
                  </p>
                  <p className="truncate text-xs text-[var(--text-muted)]">{session.user.email}</p>
                </div>
              </div>

              <div className="flex flex-col gap-2.5">
                <Link
                  href={callbackUrl}
                  className="brand-gradient inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold text-white shadow-sm shadow-orange-500/25 transition-opacity hover:opacity-95"
                >
                  <span>Continue to MakeFileEasy</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <div className="grid grid-cols-2 gap-2.5">
                  <Link
                    href="/account"
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] px-4 py-2.5 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-hover)]"
                  >
                    <User className="h-4 w-4" />
                    <span>Account</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => signOut({ callbackUrl: "/" })}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] px-4 py-2.5 text-sm font-medium text-[var(--text)] hover:bg-red-500/10 hover:text-red-500"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>Log out</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* Google OAuth + Continue as Guest */
            <div className="mt-6 space-y-4">
              <button
                type="button"
                disabled={!googleConfigured || loading}
                onClick={handleGoogleAuth}
                className="flex w-full items-center justify-center gap-3 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-4 py-3 text-sm font-semibold text-[var(--text)] shadow-xs transition-all hover:bg-[var(--surface-hover)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <GoogleIcon />}
                <span>
                  {loading
                    ? "Redirecting to Google..."
                    : isSignup
                    ? "Sign up with Google"
                    : "Continue with Google"}
                </span>
              </button>

              {!googleConfigured && (
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs leading-relaxed text-amber-800 dark:text-amber-300">
                  <Info className="mt-0.5 h-4 w-4 shrink-0" />
                  <p>
                    Google OAuth is not configured yet. Add{" "}
                    <code className="font-mono font-semibold">GOOGLE_CLIENT_ID</code>,{" "}
                    <code className="font-mono font-semibold">GOOGLE_CLIENT_SECRET</code>, and{" "}
                    <code className="font-mono font-semibold">NEXTAUTH_SECRET</code> to{" "}
                    <code className="font-mono">frontend/.env.local</code> to enable Google sign-in.
                  </p>
                </div>
              )}

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-[var(--border)]" />
                <span className="mx-3 shrink-0 text-xs font-medium uppercase tracking-wider text-[var(--text-subtle)]">
                  or
                </span>
                <div className="flex-grow border-t border-[var(--border)]" />
              </div>

              <Link
                href={guestReturnUrl}
                className="brand-gradient flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-white shadow-sm shadow-orange-500/25 transition-all hover:-translate-y-0.5 hover:shadow-md hover:shadow-orange-500/35"
              >
                <span>Continue as Guest</span>
                <ArrowRight className="h-4 w-4" />
              </Link>

              <p className="flex items-center justify-center gap-1.5 text-xs text-[var(--text-subtle)]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#16A34A]" />
                <span>Full access to every tool — no registration required.</span>
              </p>

              <div className="border-t border-[var(--border)] pt-4 text-center text-xs text-[var(--text-muted)]">
                {isSignup ? (
                  <>
                    Already have an account?{" "}
                    <Link
                      href={`/login?callbackUrl=${encodeURIComponent(callbackUrl)}`}
                      className="font-semibold text-[#F97316] hover:underline"
                    >
                      Log in
                    </Link>
                  </>
                ) : (
                  <>
                    New to MakeFileEasy?{" "}
                    <Link
                      href={`/signup?callbackUrl=${encodeURIComponent(callbackUrl)}`}
                      className="font-semibold text-[#F97316] hover:underline"
                    >
                      Sign up with Google
                    </Link>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

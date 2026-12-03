import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";
import { CheckCircle2, Mail, ShieldCheck } from "lucide-react";
import { authOptions } from "@/lib/auth";
import { BackLink } from "@/components/BackLink";
import { SignOutButton } from "@/components/SignOutButton";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Account",
  description: "View your signed-in MakeFileEasy Google account profile.",
};

export default async function AccountPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    redirect("/login?callbackUrl=/account");
  }

  const name = session.user.name || "Google User";
  const email = session.user.email || "";
  const image = session.user.image;

  return (
    <section className="hero-glow min-h-[calc(100vh-14rem)]">
      <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
        <div>
          <BackLink label="Back to All Categories" href="/" accent="brand" />
        </div>

        <div className="mt-6 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-7 shadow-lg shadow-orange-950/[0.05] dark:shadow-black/40 sm:p-8">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              {image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={image}
                  alt={name}
                  className="h-16 w-16 rounded-2xl border border-[var(--border)] object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="brand-gradient flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl text-xl font-bold text-white">
                  {name.charAt(0).toUpperCase()}
                </div>
              )}

              <div className="min-w-0">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>Signed in with Google</span>
                </span>
                <h1 className="mt-1.5 truncate text-xl font-bold text-[var(--text)] sm:text-2xl">
                  {name}
                </h1>
                {email && (
                  <p className="mt-0.5 flex items-center gap-1.5 truncate text-sm text-[var(--text-muted)]">
                    <Mail className="h-3.5 w-3.5 shrink-0" />
                    <span>{email}</span>
                  </p>
                )}
              </div>
            </div>

            <SignOutButton />
          </div>

          <div className="mt-7 rounded-2xl border border-[var(--border)] bg-[var(--bg-subtle)] p-4 text-sm text-[var(--text-muted)]">
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#F97316]" />
              <div>
                <p className="font-semibold text-[var(--text)]">Secure Google OAuth Session</p>
                <p className="mt-1 text-xs leading-relaxed">
                  Your Google password is never shared with or stored by MakeFileEasy. Uploaded documents are still processed privately in isolated temporary storage and automatically deleted.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/convert"
              className="rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] px-4 py-2 text-sm font-semibold text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)]"
            >
              Convert Files
            </Link>
            <Link
              href="/merge"
              className="rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] px-4 py-2 text-sm font-semibold text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)]"
            >
              Merge Files
            </Link>
            <Link
              href="/compress"
              className="rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] px-4 py-2 text-sm font-semibold text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)]"
            >
              Compress Files
            </Link>
            <Link
              href="/image-to-pdf"
              className="rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] px-4 py-2 text-sm font-semibold text-[var(--text)] transition-colors hover:bg-[var(--surface-hover)]"
            >
              Image to PDF
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

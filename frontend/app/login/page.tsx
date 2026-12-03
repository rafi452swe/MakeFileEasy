import React, { Suspense } from "react";
import type { Metadata } from "next";
import { isGoogleAuthConfigured } from "@/lib/auth";
import { AuthCard } from "@/components/AuthCard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Login",
  description: "Log in to MakeFileEasy with your Google account or continue as a guest.",
};

export default function LoginPage() {
  const googleConfigured = isGoogleAuthConfigured();
  return (
    <Suspense fallback={null}>
      <AuthCard mode="login" googleConfigured={googleConfigured} />
    </Suspense>
  );
}

import React, { Suspense } from "react";
import type { Metadata } from "next";
import { isGoogleAuthConfigured } from "@/lib/auth";
import { AuthCard } from "@/components/AuthCard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sign Up",
  description: "Sign up for MakeFileEasy with your Google account or continue immediately as a guest.",
};

export default function SignUpPage() {
  const googleConfigured = isGoogleAuthConfigured();
  return (
    <Suspense fallback={null}>
      <AuthCard mode="signup" googleConfigured={googleConfigured} />
    </Suspense>
  );
}

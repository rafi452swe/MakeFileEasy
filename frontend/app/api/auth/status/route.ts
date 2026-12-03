import { NextResponse } from "next/server";
import { getMissingAuthEnvVars, isGoogleAuthConfigured } from "@/lib/auth";

export async function GET() {
  return NextResponse.json(
    {
      googleConfigured: isGoogleAuthConfigured(),
      missing: getMissingAuthEnvVars(),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

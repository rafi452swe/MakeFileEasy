import type { NextAuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";

function isRealValue(val: string | undefined): boolean {
  if (!val) return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  if (
    trimmed.startsWith("your-") ||
    trimmed.startsWith("replace-with-") ||
    trimmed.startsWith("<")
  ) {
    return false;
  }
  return true;
}

export function getMissingAuthEnvVars(): string[] {
  const missing: string[] = [];
  if (!isRealValue(process.env.GOOGLE_CLIENT_ID)) missing.push("GOOGLE_CLIENT_ID");
  if (!isRealValue(process.env.GOOGLE_CLIENT_SECRET)) missing.push("GOOGLE_CLIENT_SECRET");
  if (!isRealValue(process.env.NEXTAUTH_SECRET)) missing.push("NEXTAUTH_SECRET");
  return missing;
}

export function isGoogleAuthConfigured(): boolean {
  return getMissingAuthEnvVars().length === 0;
}

export const authOptions: NextAuthOptions = {
  providers: isGoogleAuthConfigured()
    ? [
        GoogleProvider({
          clientId: process.env.GOOGLE_CLIENT_ID!,
          clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
          authorization: {
            params: {
              prompt: "select_account",
              access_type: "online",
              response_type: "code",
            },
          },
        }),
      ]
    : [],
  session: {
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60, // 30 days
  },
  secret: process.env.NEXTAUTH_SECRET,
  pages: {
    signIn: "/login",
    error: "/login",
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.name = user.name;
        token.email = user.email;
        token.picture = user.image;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.name = token.name ?? session.user.name;
        session.user.email = token.email ?? session.user.email;
        session.user.image = (token.picture as string | undefined) ?? session.user.image;
      }
      return session;
    },
    async redirect({ url, baseUrl }) {
      // Only allow relative internal URLs or same-origin redirects
      if (url.startsWith("/") && !url.startsWith("//")) {
        return `${baseUrl}${url}`;
      }
      try {
        const parsed = new URL(url);
        if (parsed.origin === baseUrl) {
          return url;
        }
      } catch {
        // fall through to baseUrl
      }
      return baseUrl;
    },
  },
};

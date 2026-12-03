import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { signIn, signOut, useSession } from "next-auth/react";
import { useSearchParams } from "next/navigation";
import { Navbar } from "@/components/Navbar";
import { ThemeProvider } from "@/components/ThemeProvider";
import { AuthCard } from "@/components/AuthCard";
import { getSafeCallbackUrl } from "@/lib/safeRedirect";

const mockedUseSession = vi.mocked(useSession);
const mockedSignIn = vi.mocked(signIn);
const mockedSignOut = vi.mocked(signOut);
const mockedUseSearchParams = vi.mocked(useSearchParams);

describe("Authentication & Guest Access", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedUseSession.mockReturnValue({
      data: null,
      status: "unauthenticated",
      update: vi.fn(),
    });
    mockedUseSearchParams.mockReturnValue(new URLSearchParams() as ReturnType<typeof useSearchParams>);
  });

  it("validates callback URLs to prevent open redirects", () => {
    expect(getSafeCallbackUrl("/tools/pdf-to-word")).toBe("/tools/pdf-to-word");
    expect(getSafeCallbackUrl("/image-to-pdf")).toBe("/image-to-pdf");
    expect(getSafeCallbackUrl("https://evil.example")).toBe("/");
    expect(getSafeCallbackUrl("//evil.example")).toBe("/");
    expect(getSafeCallbackUrl("/login")).toBe("/");
    expect(getSafeCallbackUrl(null)).toBe("/");
  });

  it("shows Login and Sign Up links for guests without blocking navigation", () => {
    render(
      <ThemeProvider>
        <Navbar />
      </ThemeProvider>
    );
    expect(screen.getByRole("link", { name: "Login" })).toHaveAttribute("href", "/login");
    expect(screen.getByRole("link", { name: "Sign Up" })).toHaveAttribute("href", "/signup");
  });

  it("triggers Google OAuth sign-in with callbackUrl and offers Continue as Guest", () => {
    mockedUseSearchParams.mockReturnValue(
      new URLSearchParams("callbackUrl=/tools/merge-pdf") as ReturnType<typeof useSearchParams>
    );
    render(<AuthCard mode="login" googleConfigured={true} />);

    const googleBtn = screen.getByRole("button", { name: /Continue with Google/i });
    fireEvent.click(googleBtn);
    expect(mockedSignIn).toHaveBeenCalledWith("google", {
      callbackUrl: "/tools/merge-pdf",
    });

    const guestLink = screen.getByRole("link", { name: /Continue as Guest/i });
    expect(guestLink).toHaveAttribute("href", "/tools/merge-pdf");
  });

  it("sends Continue as Guest to homepage when redirected from protected /account", () => {
    mockedUseSearchParams.mockReturnValue(
      new URLSearchParams("callbackUrl=/account") as ReturnType<typeof useSearchParams>
    );
    render(<AuthCard mode="login" googleConfigured={true} />);
    expect(screen.getByRole("link", { name: /Continue as Guest/i })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "Back to All Categories" })).toHaveAttribute("href", "/");
  });

  it("renders Sign up with Google on signup mode and shows setup note when unconfigured", () => {
    render(<AuthCard mode="signup" googleConfigured={false} />);
    const googleBtn = screen.getByRole("button", { name: /Sign up with Google/i });
    expect(googleBtn).toBeDisabled();
    expect(screen.getByText(/Google OAuth is not configured yet/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Continue as Guest/i })).toHaveAttribute("href", "/");
  });

  it("displays signed-in Google profile name, email, and working Log out in Navbar", () => {
    mockedUseSession.mockReturnValue({
      data: {
        user: {
          name: "Rafiul Islam",
          email: "ulrafi318@gmail.com",
          image: null,
        },
        expires: "2099-01-01T00:00:00.000Z",
      },
      status: "authenticated",
      update: vi.fn(),
    });

    render(
      <ThemeProvider>
        <Navbar />
      </ThemeProvider>
    );

    expect(screen.queryByRole("link", { name: "Login" })).not.toBeInTheDocument();
    const accountBtn = screen.getByRole("button", { name: "Account menu" });
    fireEvent.click(accountBtn);

    expect(screen.getByText("ulrafi318@gmail.com")).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /Account Profile/i })).toHaveAttribute("href", "/account");

    fireEvent.click(screen.getByRole("menuitem", { name: /Log out/i }));
    expect(mockedSignOut).toHaveBeenCalledWith({ callbackUrl: "/" });
  });
});

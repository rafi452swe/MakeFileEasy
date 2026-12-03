import type { Metadata } from "next";
import "@/styles/globals.css";
import { ThemeProvider } from "@/components/ThemeProvider";
import { AuthProvider } from "@/components/AuthProvider";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";

export const metadata: Metadata = {
  title: {
    default: "MakeFileEasy — Convert. Merge. Compress. Done.",
    template: "%s | MakeFileEasy",
  },
  description:
    "Fast, private, and free document tools. Convert, merge, and compress PDF, Word, PowerPoint, and scan images to PDF with no login required.",
};

const themeInitScript = `
(function() {
  try {
    var saved = localStorage.getItem('mfe-theme') === 'dark' ? 'dark' : 'light';
    document.documentElement.classList.toggle('dark', saved === 'dark');
    document.documentElement.dataset.theme = saved;
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="flex min-h-screen flex-col">
        <AuthProvider>
          <ThemeProvider>
            <Navbar />
            <main className="flex-1">{children}</main>
            <Footer />
          </ThemeProvider>
        </AuthProvider>
      </body>
    </html>
  );
}

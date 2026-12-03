import React from "react";
import { describe, expect, it, beforeEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import HomePage from "@/app/page";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { ThemeProvider } from "@/components/ThemeProvider";
import { ToolWorkspace } from "@/components/ToolWorkspace";
import { ImageToPdfWorkspace } from "@/components/ImageToPdfWorkspace";
import { CategoryPageView } from "@/components/CategoryPageView";
import { getTool } from "@/lib/tools";

function renderWithTheme(ui: React.ReactElement) {
  return render(<ThemeProvider>{ui}</ThemeProvider>);
}

describe("MakeFileEasy frontend", () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.classList.remove("dark");
  });

  it("renders exactly four category cards on the minimal homepage", () => {
    render(<HomePage />);
    expect(screen.getByRole("heading", { name: "MakeFileEasy" })).toBeInTheDocument();
    expect(
      screen.getByText("Make Your Files Easy. Make Your Life Easier 🖤")
    ).toBeInTheDocument();

    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(4);
    expect(screen.getByText("Convert Files")).toBeInTheDocument();
    expect(screen.getByText("6 File Conversions")).toBeInTheDocument();
    expect(screen.getByText("Merge Files")).toBeInTheDocument();
    expect(screen.getByText("PDF, DOCX, PPTX")).toBeInTheDocument();
    expect(screen.getByText("Compress Files")).toBeInTheDocument();
    expect(screen.getByText("PDF, Word, PPTX")).toBeInTheDocument();
    expect(screen.getByText("Image to PDF")).toBeInTheDocument();
    expect(screen.getByText("Automatic Scan & Enhancement")).toBeInTheDocument();
  });

  it("supports navbar dropdowns (open on click, close on Escape and outside click) and direct Image to PDF link", () => {
    renderWithTheme(<Navbar />);
    // Image to PDF is a direct link, not a dropdown button
    const imgLink = screen.getByRole("link", { name: "IMAGE TO PDF" });
    expect(imgLink).toHaveAttribute("href", "/image-to-pdf");

    // Open CONVERT FILES dropdown
    const convertBtn = screen.getByRole("button", { name: /CONVERT FILES/i });
    fireEvent.click(convertBtn);
    const menu = screen.getByRole("menu");
    expect(within(menu).getByText("Word to PDF")).toBeInTheDocument();
    expect(within(menu).getByText("PowerPoint to PDF")).toBeInTheDocument();

    // Close on Escape
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    // Open MERGE FILES and close on outside click
    fireEvent.click(screen.getByRole("button", { name: /MERGE FILES/i }));
    expect(screen.getByRole("menu")).toBeInTheDocument();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("toggles dark mode and light mode without System Default and persists preference", () => {
    renderWithTheme(<Navbar />);
    const themeBtn = screen.getByRole("button", { name: "Switch theme" });

    fireEvent.click(themeBtn);
    expect(screen.queryByRole("menuitemradio", { name: "System Default" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Dark Mode" }));
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(window.localStorage.getItem("mfe-theme")).toBe("dark");

    fireEvent.click(themeBtn);
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Light Mode" }));
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(window.localStorage.getItem("mfe-theme")).toBe("light");
  });

  it("renders mobile hamburger menu", () => {
    renderWithTheme(<Navbar />);
    const toggle = screen.getByRole("button", { name: "Open navigation menu" });
    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: "Close navigation menu" })).toBeInTheDocument();
  });

  it("renders footer with creator, clickable mailto link, and copyright", () => {
    render(<Footer />);
    expect(screen.getByText("Made by Md. Rafiul Islam Akanda")).toBeInTheDocument();
    const mail = screen.getByRole("link", { name: /ulrafi318@gmail.com/i });
    expect(mail).toHaveAttribute("href", "mailto:ulrafi318@gmail.com");
    expect(screen.getByText(/© 2026 MakeFileEasy\. All rights reserved\./i)).toBeInTheDocument();
  });

  it("validates invalid file types and displays compression levels in ToolWorkspace", () => {
    const tool = getTool("compress-pdf")!;
    const { container } = render(<ToolWorkspace tool={tool} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;

    // Upload invalid type
    const badFile = new File(["hello"], "notes.txt", { type: "text/plain" });
    fireEvent.change(input, { target: { files: [badFile] } });
    expect(screen.getByRole("alert")).toHaveTextContent(/unsupported type/i);

    // Upload valid PDF
    const goodFile = new File(["%PDF-1.7 test"], "doc.pdf", { type: "application/pdf" });
    fireEvent.change(input, { target: { files: [goodFile] } });
    expect(screen.getByText("doc.pdf")).toBeInTheDocument();
    expect(screen.getByText("Low Compression")).toBeInTheDocument();
    expect(screen.getByText("Recommended Compression")).toBeInTheDocument();
    expect(screen.getByText("High Compression")).toBeInTheDocument();
  });

  it("renders English-only Image to PDF interface and validates invalid formats", () => {
    const { container } = render(<ImageToPdfWorkspace />);
    expect(screen.getByRole("heading", { name: "Convert Images to PDF" })).toBeInTheDocument();
    expect(screen.getByText("Upload your images and create a PDF in seconds.")).toBeInTheDocument();
    expect(screen.getByText("Upload Your First Image")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Choose Images" })).toBeInTheDocument();

    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const badImg = new File(["GIF89a"], "anim.gif", { type: "image/gif" });
    fireEvent.change(input, { target: { files: [badImg] } });
    expect(screen.getByRole("alert")).toHaveTextContent(/unsupported format/i);

    const backLink = screen.getByRole("link", { name: "Back to All Categories" });
    expect(backLink).toHaveAttribute("href", "/");
  });

  it("renders clearly visible Back Navigation links on category and tool pages", () => {
    const { unmount } = render(
      <CategoryPageView categoryId="convert" subtitle="Choose a converter." />
    );
    expect(screen.getByRole("link", { name: "Back to All Categories" })).toHaveAttribute("href", "/");
    unmount();

    const { unmount: unmountConvert } = render(<ToolWorkspace tool={getTool("word-to-pdf")!} />);
    expect(screen.getByRole("link", { name: "Back to Convert Files" })).toHaveAttribute("href", "/convert");
    unmountConvert();

    const { unmount: unmountMerge } = render(<ToolWorkspace tool={getTool("merge-pdf")!} />);
    expect(screen.getByRole("link", { name: "Back to Merge Files" })).toHaveAttribute("href", "/merge");
    unmountMerge();

    render(<ToolWorkspace tool={getTool("compress-pdf")!} />);
    expect(screen.getByRole("link", { name: "Back to Compress Files" })).toHaveAttribute("href", "/compress");
  });
});

import type { Metadata } from "next";
import { ImageToPdfWorkspace } from "@/components/ImageToPdfWorkspace";

export const metadata: Metadata = {
  title: "Convert Images to PDF",
  description: "Upload your images and create an automatically scanned and enhanced A4 PDF in seconds.",
};

export default function ImageToPdfPage() {
  return <ImageToPdfWorkspace />;
}

import type { Metadata } from "next";
import { CategoryPageView } from "@/components/CategoryPageView";

export const metadata: Metadata = {
  title: "Merge Files",
  description: "Merge multiple PDF, Word, or PowerPoint files in your chosen order.",
};

export default function MergePage() {
  return (
    <CategoryPageView
      categoryId="merge"
      subtitle="Combine multiple PDF, Word, or PowerPoint files into one document."
    />
  );
}

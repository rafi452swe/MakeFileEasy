import type { Metadata } from "next";
import { CategoryPageView } from "@/components/CategoryPageView";

export const metadata: Metadata = {
  title: "Compress Files",
  description: "Reduce PDF, Word, and PowerPoint file sizes while preserving quality.",
};

export default function CompressPage() {
  return (
    <CategoryPageView
      categoryId="compress"
      subtitle="Shrink PDF, Word, and PowerPoint files with honest size reporting."
    />
  );
}

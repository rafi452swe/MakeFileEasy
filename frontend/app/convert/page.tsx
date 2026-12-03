import type { Metadata } from "next";
import { CategoryPageView } from "@/components/CategoryPageView";

export const metadata: Metadata = {
  title: "Convert Files",
  description: "Convert between Word, PowerPoint, and PDF formats quickly and securely.",
};

export default function ConvertPage() {
  return (
    <CategoryPageView
      categoryId="convert"
      subtitle="Choose one of 6 document conversions. No login required."
    />
  );
}

"use client";

import { Files, Image as ImageIcon, Minimize2, RefreshCw } from "lucide-react";

interface Props {
  kind: "convert" | "merge" | "compress" | "image";
  className?: string;
}

export function CategoryIcon({ kind, className = "h-6 w-6" }: Props) {
  switch (kind) {
    case "convert":
      return <RefreshCw className={className} strokeWidth={1.9} />;
    case "merge":
      return <Files className={className} strokeWidth={1.9} />;
    case "compress":
      return <Minimize2 className={className} strokeWidth={1.9} />;
    case "image":
      return <ImageIcon className={className} strokeWidth={1.9} />;
  }
}

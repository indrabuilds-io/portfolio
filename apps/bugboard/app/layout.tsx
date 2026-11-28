import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@p10/core/ui/styles.css";
import "./app.css";
import { RootHtml } from "@p10/core/ui/shell.tsx";
import { brand } from "@/lib/brand.ts";

export const metadata: Metadata = {
  title: { default: "BugBoard — bug tracking with screenshots", template: "%s · BugBoard" },
  description: "Collect bug reports with screenshots, set priorities, assign the work and close bugs only after the fix is checked.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return <RootHtml brand={brand}>{children}</RootHtml>;
}

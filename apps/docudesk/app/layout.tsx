import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@p10/core/ui/styles.css";
import "./app.css";
import { RootHtml } from "@p10/core/ui/shell.tsx";
import { brand } from "@/lib/brand.ts";

export const metadata: Metadata = {
  title: { default: "DocuDesk — searchable document hub", template: "%s · DocuDesk" },
  description: "Upload PDFs and notes, find any line in seconds, and ask questions across all your documents.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return <RootHtml brand={brand}>{children}</RootHtml>;
}

import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@p10/core/ui/styles.css";
import "./app.css";
import { RootHtml } from "@p10/core/ui/shell.tsx";
import { brand } from "@/lib/brand.ts";

export const metadata: Metadata = {
  title: { default: "DataClean Studio — clean CSV and Excel data", template: "%s · DataClean Studio" },
  description: "Import CSV or Excel, find bad rows, fix them in one click and export clean data. Every fix is a step you can undo.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return <RootHtml brand={brand}>{children}</RootHtml>;
}

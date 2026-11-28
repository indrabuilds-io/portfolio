import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@p10/core/ui/styles.css";
import "./app.css";
import { RootHtml } from "@p10/core/ui/shell.tsx";
import { brand } from "@/lib/brand.ts";

export const metadata: Metadata = {
  title: { default: "OutreachOS — an evidence-based remote job search", template: "%s · OutreachOS" },
  description: "Save remote jobs from anywhere, see which skills they ask for, and keep your skills and project evidence in one place.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return <RootHtml brand={brand}>{children}</RootHtml>;
}

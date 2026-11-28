import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@p10/core/ui/styles.css";
import "./app.css";
import { RootHtml } from "@p10/core/ui/shell.tsx";
import { brand } from "@/lib/brand.ts";

export const metadata: Metadata = {
  title: { default: "InvoiceFlow — invoices, expenses and payments", template: "%s · InvoiceFlow" },
  description: "Create invoices, send a link, download a PDF, record payments and track expenses. See what you are owed at a glance.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return <RootHtml brand={brand}>{children}</RootHtml>;
}

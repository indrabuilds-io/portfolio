import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@p10/core/ui/styles.css";
import "./app.css";
import { RootHtml } from "@p10/core/ui/shell.tsx";
import { brand } from "@/lib/brand.ts";

export const metadata: Metadata = {
  title: { default: "BookFlow — online appointment booking", template: "%s · BookFlow" },
  description: "Let clients book appointments online. Services, opening hours, time zones and a calendar that never double-books.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return <RootHtml brand={brand}>{children}</RootHtml>;
}

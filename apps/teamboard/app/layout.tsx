import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@p10/core/ui/styles.css";
import "./app.css";
import { RootHtml } from "@p10/core/ui/shell.tsx";
import { brand } from "@/lib/brand.ts";

export const metadata: Metadata = {
  title: { default: "TeamBoard — projects and Kanban boards", template: "%s · TeamBoard" },
  description: "Plan projects on drag-and-drop Kanban boards. Assign tasks, set due dates, comment and track progress as a team.",
};

export default function Layout({ children }: { children: ReactNode }) {
  return <RootHtml brand={brand}>{children}</RootHtml>;
}

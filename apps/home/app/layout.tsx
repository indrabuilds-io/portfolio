import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@p10/core/ui/styles.css";
import "./home.css";
import { RootHtml } from "@p10/core/ui/shell.tsx";
import { profile } from "@/lib/profile.ts";

export const metadata: Metadata = {
  title: `${profile.name} — ${profile.role}`,
  description: profile.description,
};

const brand = { name: profile.name, icon: "code" as const, accent: "#4f46e5", accent2: "#c026d3", tagline: profile.role };

export default function Layout({ children }: { children: ReactNode }) {
  return <RootHtml brand={brand}>{children}</RootHtml>;
}

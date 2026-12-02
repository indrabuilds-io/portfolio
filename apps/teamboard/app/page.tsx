import { after } from "next/server";
import { Landing } from "@p10/core/ui/shell.tsx";
import { auth } from "@/lib/auth.ts";
import { brand, help } from "@/lib/brand.ts";
import { demoAction } from "./actions.ts";

export default async function Home() {
  const session = await auth.getSession().catch(() => null);
  // Get a ready-made demo waiting while the visitor reads, so "Try the live demo" opens at once.
  if (!session) after(() => auth.warmDemo().catch(() => {}));
  return (
    <Landing
      brand={brand}
      headline="Plan the work."
      highlight="Watch it move."
      sub="Kanban boards for small teams. Drag tasks across columns, assign people, set due dates and keep every detail in one place."
      shot="/shot-light.png"
      signedIn={!!session}
      demo={demoAction}
      forWho={["Small product teams", "Agencies", "Project leads"]}
      steps={["Create a project", "Add and assign tasks", "Drag tasks across the board", "See your next best action"]}
      ai={{ does: "Suggests what to do next and who has room.", you: "You choose and assign." }}
      faq={help.faq}
      features={[
        { icon: "grid", title: "Drag-and-drop boards", text: "Move cards between columns and reorder them. The board updates instantly." },
        { icon: "users", title: "Assign the team", text: "Filter the board by person and see everyone's workload at a glance." },
        { icon: "clock", title: "Due dates", text: "Late and due-soon tasks stand out. My tasks groups your work by day." },
        { icon: "check", title: "Checklists", text: "Break big tasks into steps and watch the progress bar fill up." },
        { icon: "chat", title: "Comments", text: "Discuss each task right where the work is." },
        { icon: "bolt", title: "Keyboard and touch", text: "Every card has a Move menu, so it works without a mouse too." },
      ]}
      photos={["/photo-1.webp", "/photo-2.webp"]}
      tour={[
        { src: "/tour-1.jpg", title: "The team at a glance", text: "Workload, overdue work and progress." },
        { src: "/tour-2.jpg", title: "What to do next", text: "The most useful next steps, ranked." },
        { src: "/tour-3.jpg", title: "Just your tasks", text: "Everything on your plate, by due date." },
      ]}
      phoneShot="/shot-phone.jpg"
      stack={["Next.js 16", "React 19", "TypeScript", "PostgreSQL", "HTML5 drag and drop", "Optimistic UI", "Vercel"]}
    />
  );
}

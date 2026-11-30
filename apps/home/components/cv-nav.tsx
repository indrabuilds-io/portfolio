"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Icon } from "@p10/core/ui/icons.tsx";

const ITEMS = [
  { id: "cv-profile", label: "Profile", icon: "users" },
  { id: "cv-skills", label: "Skills", icon: "code" },
  { id: "cv-flagship", label: "Flagship projects", icon: "star" },
  { id: "cv-other", label: "Other projects", icon: "grid" },
  { id: "cv-languages", label: "Languages", icon: "chat" },
  { id: "cv-work", label: "Work with me", icon: "mail" },
] as const;

/** The CV's jump menu: sticky on wide screens, a pill bar on phones; highlights the section being read. Not printed. */
export function CvNav() {
  const [active, setActive] = useState<string>(ITEMS[0].id);
  useEffect(() => {
    const els = ITEMS.map((i) => document.getElementById(i.id)).filter((e): e is HTMLElement => !!e);
    let frame = 0;
    // Active = the last section whose top has passed a reading line at 35% of the screen. Short sections at the very
    // end (Languages, Work with me) can never reach that line, so each of them gets an equal slice (160px) of the
    // final scroll distance instead — every item lights up in turn.
    const STEP = 160;
    const update = () => {
      frame = 0;
      const h = window.innerHeight, y = window.scrollY;
      const max = document.documentElement.scrollHeight - h;
      const line = h * 0.35;
      // Scroll position where each section lights up, pulled earlier from the bottom so the last one lights up exactly
      // at the end of the page and each one before it gets at least STEP pixels of its own.
      const at = els.map((e) => e.getBoundingClientRect().top + y - line);
      for (let i = at.length - 1; i >= 0; i--) at[i] = Math.min(at[i]!, i === at.length - 1 ? max : at[i + 1]! - STEP);
      let current = els[0]?.id;
      for (const [i, e] of els.entries()) if (at[i]! <= y + 1) current = e.id;
      if (current) setActive(current);
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => { window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); if (frame) cancelAnimationFrame(frame); };
  }, []);
  // Phones: the menu is a sideways pill row; slide it so the lit pill is in view (only the row moves, never the page).
  useEffect(() => {
    const list = document.querySelector<HTMLElement>(".cv-nav-list");
    const a = list?.querySelector<HTMLElement>(`a[href="#${active}"]`);
    if (list && a && list.scrollWidth > list.clientWidth + 1) list.scrollTo({ left: Math.max(0, a.offsetLeft - 16), behavior: "smooth" });
  }, [active]);
  return (
    <nav className="cv-nav no-print" aria-label="CV sections">
      <Link href="/" className="cv-nav-back"><Icon name="arrowLeft" size={14} /> Portfolio</Link>
      <ul className="cv-nav-list">
        {ITEMS.map((i) => (
          <li key={i.id}>
            <a href={`#${i.id}`} onClick={() => setActive(i.id)} aria-current={active === i.id ? "true" : undefined}>
              <span className="cv-nav-ic"><Icon name={i.icon} size={14} /></span>{i.label}
            </a>
          </li>
        ))}
      </ul>
      <div className="cv-nav-print">
        <a href="/Indra-CV.pdf" download className="btn btn-primary"><Icon name="download" size={16} /> Download CV (PDF)</a>
        <a href="/Indra-CV.docx" download className="cv-nav-word">or Word (.docx)</a>
      </div>
    </nav>
  );
}

"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { SearchHit } from "../search-types.ts";
import type { NavItem } from "./client.tsx";
import { Icon, type IconName } from "./icons.tsx";
import { SHORTCUTS } from "./shortcuts.ts";

/** "Create" commands an app offers in Ctrl+K (links to its own new-record screens). */
export type CreateItem = { label: string; href: string };

export type CommandProps = {
  app: string;
  nav: NavItem[];
  create: CreateItem[];
  search: (q: string) => Promise<SearchHit[]>;
  track: (name: string, path: string) => Promise<void>;
};

type Item = { key: string; group: string; label: string; sub?: string; icon: IconName; href?: string; action?: "shortcuts" };

/** Phone header button: opens the one command centre mounted in the sidebar. */
export function CommandButton() {
  return (
    <button type="button" className="btn btn-ghost btn-icon" aria-label="Search and commands" title="Search"
      onClick={() => window.dispatchEvent(new Event("p10:open-command"))}>
      <Icon name="search" />
    </button>
  );
}

const RECENT_MAX = 6;
const typing = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));

function readRecent(app: string): Item[] {
  try {
    const raw = JSON.parse(localStorage.getItem(`p10:recent:${app}`) ?? "[]") as { label: string; sub?: string; href: string }[];
    return raw.filter((r) => typeof r.href === "string" && r.href.startsWith("/app")).slice(0, RECENT_MAX)
      .map((r) => ({ key: `recent:${r.href}`, group: "Recent", label: r.label, sub: r.sub, icon: "clock" as const, href: r.href }));
  } catch {
    return [];
  }
}

function saveRecent(app: string, it: Item) {
  try {
    const list = readRecent(app).filter((r) => r.href !== it.href).map((r) => ({ label: r.label, sub: r.sub, href: r.href! }));
    localStorage.setItem(`p10:recent:${app}`, JSON.stringify([{ label: it.label, sub: it.sub, href: it.href }, ...list].slice(0, RECENT_MAX)));
  } catch {
    // private mode: no recent list
  }
}

/**
 * Ctrl+K command centre (G2): search records, jump to screens, create, recent items, and the keyboard shortcuts list.
 * Records come from the app's own server action (`search`), which checks the session and the workspace.
 */
export function CommandCentre({ app, nav, create, search, track }: CommandProps) {
  const router = useRouter();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"commands" | "shortcuts">("commands");
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState<Item[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLElement | null>(null);
  const reqId = useRef(0);
  const uid = useId();

  // Anonymous screen-view event (the shape of the path only; see usage-rules.ts).
  useEffect(() => {
    void track("page_view", path).catch(() => {});
  }, [path, track]);

  function show(v: "commands" | "shortcuts") {
    back.current = document.activeElement as HTMLElement | null;
    setView(v);
    setQ("");
    setHits([]);
    setActive(0);
    setRecent(readRecent(app));
    setOpen(true);
    void track(v === "shortcuts" ? "shortcuts_open" : "command_open", path).catch(() => {});
  }
  function close() {
    setOpen(false);
    back.current?.focus?.();
  }

  useEffect(() => {
    const onOpen = () => show("commands");
    window.addEventListener("p10:open-command", onOpen);
    return () => window.removeEventListener("p10:open-command", onOpen);
  });

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (open) close();
        else show("commands");
        return;
      }
      if (open || typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "/") { e.preventDefault(); show("commands"); }
      else if (e.key === "?") { e.preventDefault(); show("shortcuts"); }
      else if ((e.key === "n" || e.key === "N") && create[0]) { e.preventDefault(); router.push(create[0].href); }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    if (!open) return;
    if (view === "commands") input.current?.focus();
    else dialog.current?.querySelector("button")?.focus();
  }, [open, view]);

  // Record search: waits until typing pauses; an older answer never replaces a newer one.
  useEffect(() => {
    if (!open || q.trim().length < 2) return;
    const id = ++reqId.current;
    const t = setTimeout(() => {
      setSearching(true);
      search(q)
        .then((h) => { if (id === reqId.current) setHits(h); })
        .catch(() => { if (id === reqId.current) setHits([]); })
        .finally(() => { if (id === reqId.current) setSearching(false); });
      void track("command_search", path).catch(() => {});
    }, 200);
    return () => clearTimeout(t);
  }, [q, open, search, track, path]);

  const words = q.trim().toLowerCase();
  const match = (s: string) => !words || s.toLowerCase().includes(words);
  const items: Item[] = [
    ...(words ? [] : recent),
    ...(words.length >= 2 ? hits.map((h, i) => ({ key: `hit:${i}:${h.href}`, group: h.group, label: h.label, sub: h.sub, icon: "search" as const, href: h.href })) : []),
    ...create.filter((c) => match(c.label)).map((c) => ({ key: `new:${c.href}`, group: "Create", label: c.label, icon: "plus" as const, href: c.href })),
    // A menu screen that is also a create command (e.g. OutreachOS "Add jobs") is listed once, under Create.
    ...nav.filter((n) => match(n.label) && !create.some((c) => c.href === n.href)).map((n) => ({ key: `go:${n.href}`, group: "Go to", label: n.label, icon: n.icon, href: n.href })),
    ...[{ label: "Account and team", href: "/app/account", icon: "settings" as const }, { label: "Help and feedback", href: "/app/help", icon: "chat" as const }].filter((x) => match(x.label)).map((x) => ({ key: `go:${x.href}`, group: "Go to", ...x })),
    ...(match("keyboard shortcuts") ? [{ key: "shortcuts", group: "Help", label: "Keyboard shortcuts", icon: "list" as const, action: "shortcuts" as const }] : []),
  ];
  const sel = Math.min(active, Math.max(0, items.length - 1));

  function choose(it: Item | undefined) {
    if (!it) return;
    if (it.action === "shortcuts") return show("shortcuts");
    if (!it.href) return;
    if (it.group !== "Help") saveRecent(app, it);
    void track("command_used", path).catch(() => {});
    setOpen(false);
    router.push(it.href);
  }

  function onListKey(e: React.KeyboardEvent) {
    if (e.key === "Escape") { e.preventDefault(); close(); return; }
    // Keep focus inside the dialog: it has one control per view.
    if (e.key === "Tab") { e.preventDefault(); (view === "commands" ? input.current : dialog.current?.querySelector("button"))?.focus(); return; }
    if (view !== "commands") return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((sel + 1) % Math.max(1, items.length)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((sel - 1 + items.length) % Math.max(1, items.length)); }
    else if (e.key === "Enter") { e.preventDefault(); choose(items[sel]); }
  }

  const trigger = (
    <button type="button" className="cmd-trigger" onClick={() => show("commands")} aria-keyshortcuts="Control+K Meta+K">
      <Icon name="search" size={16} /> <span className="cmd-trigger-text">Search…</span> <kbd className="kbd">Ctrl K</kbd>
    </button>
  );

  if (!open) return trigger;
  // Portal: the sidebar that holds the trigger is hidden on phones, and a hidden parent would hide the dialog too.
  return (
    <>
      {trigger}
      {createPortal(<div className="cmd-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
        <div className="cmd" ref={dialog} role="dialog" aria-modal="true" aria-label={view === "shortcuts" ? "Keyboard shortcuts" : "Command centre"} onKeyDown={onListKey}>
          {view === "shortcuts" ? (
            <div className="cmd-shortcuts">
              <div className="row between">
                <h2 style={{ fontSize: 17, margin: 0 }}>Keyboard shortcuts</h2>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => show("commands")}>
                  <Icon name="arrowLeft" size={14} /> Commands
                </button>
              </div>
              <table className="table" aria-label="Shortcuts">
                <tbody>
                  {SHORTCUTS.map((s) => (
                    <tr key={s.text}><td style={{ whiteSpace: "nowrap" }}>{s.keys.map((k) => <kbd key={k} className="kbd">{k}</kbd>)}</td><td>{s.text}</td></tr>
                  ))}
                </tbody>
              </table>
              <p className="faint" style={{ margin: 0, fontSize: 13 }}>Shortcuts do nothing while you are typing in a field, except Ctrl K.</p>
            </div>
          ) : (
            <>
              <div className="cmd-input">
                <Icon name="search" size={18} />
                <input
                  ref={input}
                  value={q}
                  onChange={(e) => { setQ(e.target.value); setActive(0); if (e.target.value.trim().length < 2) setHits([]); }}
                  placeholder="Search records, screens and actions…"
                  role="combobox"
                  aria-expanded="true"
                  aria-controls={`${uid}-list`}
                  aria-activedescendant={items[sel] ? `${uid}-${sel}` : undefined}
                  aria-label="Search records, screens and actions"
                  autoComplete="off"
                  spellCheck={false}
                />
                <kbd className="kbd">Esc</kbd>
              </div>
              <ul className="cmd-list" id={`${uid}-list`} role="listbox" aria-label="Results">
                {items.map((it, i) => (
                  <li key={it.key} role="presentation">
                    {(i === 0 || items[i - 1]!.group !== it.group) && <div className="cmd-group" role="presentation">{it.group}</div>}
                    <div
                      id={`${uid}-${i}`}
                      role="option"
                      aria-selected={i === sel}
                      className="cmd-item"
                      onMouseMove={() => { if (i !== sel) setActive(i); }}
                      onClick={() => choose(it)}
                    >
                      <Icon name={it.icon} size={16} />
                      <span className="cmd-label">{it.label}</span>
                      {it.sub && <span className="cmd-sub">{it.sub}</span>}
                    </div>
                  </li>
                ))}
              </ul>
              <div className="cmd-foot faint" aria-live="polite">
                {searching ? "Searching…" : words.length >= 2 && hits.length === 0 ? `No records match “${q.trim()}”.` : words.length === 1 ? "Type one more letter to search records." : "↑ ↓ to move · Enter to open · ? for shortcuts"}
              </div>
            </>
          )}
        </div>
      </div>, document.body)}
    </>
  );
}

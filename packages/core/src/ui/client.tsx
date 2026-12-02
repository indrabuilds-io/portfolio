"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useActionState, useEffect, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { Icon, type IconName } from "./icons.tsx";

/**
 * A number that goes up by one each time `state` (an action result) is a new object. Use it as a form key to
 * clear the form after each save. Unlike Math.random()/Date.now() it renders the same on the server and the browser.
 */
export function useResetKey(state: unknown): number {
  const [seen, setSeen] = useState({ state, n: 0 });
  if (seen.state !== state) {
    const next = { state, n: seen.n + 1 };
    setSeen(next);
    return next.n;
  }
  return seen.n;
}

export type NavItem = { href: string; label: string; icon: IconName; count?: number };

export function NavLinks({ items }: { items: NavItem[] }) {
  const path = usePathname();
  return (
    <>
      {items.map((it) => {
        const active = it.href === "/app" ? path === "/app" : path.startsWith(it.href);
        return (
          <Link key={it.href} href={it.href} className="nav-item" aria-current={active ? "page" : undefined}>
            <Icon name={it.icon} />
            {it.label}
            {it.count ? <span className="nav-count" aria-label={`${it.count} new`}>{it.count > 99 ? "99+" : it.count}</span> : null}
            <NavPending />
          </Link>
        );
      })}
    </>
  );
}

/** Instant feedback the moment a menu item is clicked: the item lights up and a thin line runs along the top. */
function NavPending() {
  const { pending } = useLinkStatus();
  return <span className="nav-pending" data-pending={pending ? "" : undefined} aria-hidden="true" />;
}

export function ThemeToggle() {
  const [, force] = useState(0);
  function toggle() {
    const el = document.documentElement;
    // Light is the default look (UI/UX plan); dark only when chosen.
    const now = el.dataset.theme ?? "light";
    const next = now === "dark" ? "light" : "dark";
    el.dataset.theme = next;
    document.cookie = `theme=${next}; path=/; max-age=31536000; samesite=lax`;
    force((n) => n + 1);
  }
  return (
    <button type="button" className="btn btn-ghost btn-icon" onClick={toggle} aria-label="Switch light or dark mode" title="Light / dark">
      <Icon name="sun" />
    </button>
  );
}

export function SubmitButton({
  children,
  pending,
  className = "btn btn-primary",
}: {
  children: ReactNode;
  pending?: ReactNode;
  className?: string;
}) {
  const { pending: busy } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={busy} aria-busy={busy}>
      {busy && pending ? pending : children}
    </button>
  );
}

type AuthState = { error?: string; values?: Record<string, string> } | undefined;

export function AuthForm({
  mode,
  action,
}: {
  mode: "login" | "signup";
  action: (prev: AuthState, fd: FormData) => Promise<AuthState>;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const v = state?.values ?? {};
  if (mode === "login" && v.twoStep === "1") {
    // Second step: the password was right; the session starts after the authenticator code.
    return (
      <form action={formAction} className="stack" key="two-step" aria-label="Two-step code">
        {state?.error && <p className="form-error" role="status">{state.error}</p>}
        <input type="hidden" name="email" value={v.email ?? ""} />
        <label className="field">
          <span className="label">6-digit code</span>
          <input className="input" name="otp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" required autoFocus aria-label="6-digit code" />
        </label>
        <SubmitButton className="btn btn-primary btn-lg" pending="Checking…">Confirm</SubmitButton>
        <a href="/login" className="faint" style={{ textAlign: "center" }}>Start again</a>
      </form>
    );
  }
  return (
    // key: React 19 resets a form after an action; remount with the returned values instead.
    <form action={formAction} className="stack" key={JSON.stringify(v)}>
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      {mode === "signup" && (
        <label className="field">
          <span className="label">Your name</span>
          <input className="input" name="fullname" autoComplete="name" required defaultValue={v.fullname} />
        </label>
      )}
      <label className="field">
        <span className="label">Email</span>
        <input className="input" name="email" type="email" autoComplete="email" required defaultValue={v.email} />
      </label>
      <label className="field">
        <span className="label">Password</span>
        <input
          className="input"
          name="password"
          type="password"
          minLength={mode === "signup" ? 8 : undefined}
          autoComplete={mode === "signup" ? "new-password" : "current-password"}
          required
        />
      </label>
      {mode === "login" && <a href="/forgot" className="faint" style={{ marginTop: -6, fontSize: 13 }}>Forgot password?</a>}
      <SubmitButton className="btn btn-primary btn-lg" pending="Please wait…">
        {mode === "signup" ? "Create account" : "Sign in"}
      </SubmitButton>
    </form>
  );
}

/**
 * U6: a `.table-wrap` that really scrolls sideways (usually on a phone) becomes a keyboard stop with a name, so
 * keyboard users can scroll it with the arrow keys (WCAG 2.1.1). Boxes that fit stay out of the Tab order.
 */
export function ScrollRegions() {
  const path = usePathname();
  useEffect(() => {
    const sync = () => {
      for (const el of document.querySelectorAll<HTMLElement>(".table-wrap, [data-scroll]")) {
        const name = el.dataset.scroll || "Scrollable table";
        if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) {
          if (el.dataset.scrollAdded !== undefined) continue;
          const added: string[] = [];
          if (!el.hasAttribute("tabindex")) { el.tabIndex = 0; added.push("tabindex"); }
          if (!el.getAttribute("role")) { el.setAttribute("role", "region"); added.push("role"); }
          if (!el.hasAttribute("aria-label")) { el.setAttribute("aria-label", name); added.push("aria-label"); }
          el.dataset.scrollAdded = added.join(" ");
        } else if (el.dataset.scrollAdded !== undefined) {
          // fits again: undo only what this helper added, never the page's own attributes
          for (const a of el.dataset.scrollAdded.split(" ").filter(Boolean)) el.removeAttribute(a);
          delete el.dataset.scrollAdded;
        }
      }
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(document.body);
    const mo = new MutationObserver(sync);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => { ro.disconnect(); mo.disconnect(); };
  }, [path]);
  return null;
}

/**
 * Landing showcase autoplay, like Apple's galleries: every `ms` the next tab of the radio group `name` is chosen.
 * It runs while the showcase is on screen and the browser tab is visible. Picking a tab shows it and the cycle carries
 * on from there; only keyboard focus inside pauses it. With reduced motion it still changes, without the zoom.
 * `data-playing` on `.lx-show` drives the progress line; `--lx-show-ms` gives the line its length.
 */
export function ShowcaseAutoplay({ name, ms = 6000 }: { name: string; ms?: number }) {
  useEffect(() => {
    const inputs = () => [...document.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`)];
    const root = inputs()[0]?.closest<HTMLElement>(".lx-show");
    if (!root || inputs().length < 2) return;
    root.style.setProperty("--lx-show-ms", `${ms}ms`);
    let timer = 0, onScreen = false, keyboard = false;
    const schedule = () => {
      window.clearTimeout(timer);
      const play = onScreen && !keyboard && !document.hidden;
      root.dataset.playing = String(play);
      if (play) timer = window.setTimeout(next, ms);
    };
    const next = () => {
      const list = inputs();
      const i = list.findIndex((x) => x.checked);
      list[(i + 1) % list.length]!.checked = true; // setting .checked fires no change event
      schedule();
    };
    const focusIn = (e: FocusEvent) => { keyboard = (e.target as HTMLElement).matches(":focus-visible"); schedule(); };
    const focusOut = () => { keyboard = false; schedule(); };
    const io = new IntersectionObserver(([e]) => { onScreen = !!e?.isIntersecting; schedule(); }, { threshold: 0.35 });
    io.observe(root);
    root.addEventListener("focusin", focusIn);
    root.addEventListener("focusout", focusOut);
    root.addEventListener("change", schedule); // a picked tab gets its full time, then the cycle goes on
    document.addEventListener("visibilitychange", schedule);
    return () => {
      window.clearTimeout(timer);
      io.disconnect();
      root.removeEventListener("focusin", focusIn);
      root.removeEventListener("focusout", focusOut);
      root.removeEventListener("change", schedule);
      document.removeEventListener("visibilitychange", schedule);
      delete root.dataset.playing;
    };
  }, [name, ms]);
  return null;
}

/**
 * Hide / show the desktop side menu (owner request, iPadOS style). "close" sits in the menu's header; "open" floats at
 * the top left while the menu is hidden. The choice is kept in a cookie so the server renders the same layout next time.
 */
export function SideToggle({ mode }: { mode: "open" | "close" }) {
  function toggle() {
    const shell = document.querySelector<HTMLElement>(".shell");
    const side = document.getElementById("side-menu");
    if (!shell || !side) return;
    const closing = mode === "close";
    if (closing) shell.dataset.side = "closed";
    else delete shell.dataset.side;
    side.inert = closing;
    document.cookie = `side=${closing ? "closed" : "open"}; path=/; max-age=31536000; samesite=lax`;
    // Keep keyboard focus on the button that is now visible.
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`.side-toggle-${closing ? "open" : "close"}`)?.focus());
  }
  const label = mode === "close" ? "Hide side menu" : "Show side menu";
  return (
    <button type="button" className={`side-toggle side-toggle-${mode}`} onClick={toggle} aria-label={label} title={label}
      aria-controls="side-menu" aria-expanded={mode === "close"}>
      <Icon name="sidebar" size={19} />
    </button>
  );
}

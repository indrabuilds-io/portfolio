"use client";

import Link from "next/link";
import { Icon } from "./icons.tsx";

/** Friendly "page not found" for every app. */
export function NotFoundView({ name }: { name: string }) {
  return (
    <main className="err-page" id="main" tabIndex={-1}>
      <div className="card err-card">
        <span className="err-code" aria-hidden="true">404</span>
        <h1>This page does not exist</h1>
        <p className="muted">The link may be old, or the page was moved or deleted. Nothing is wrong with your account.</p>
        <div className="row" style={{ gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
          <Link href="/" className="btn btn-primary"><Icon name="arrowLeft" size={16} /> {name} home</Link>
          <Link href="/app" className="btn">Open the app</Link>
        </div>
      </div>
    </main>
  );
}

/** Friendly error page: what happened, a retry, and a reference the support team can look up. */
export function ErrorView({ reset, digest }: { reset: () => void; digest?: string }) {
  return (
    <main className="err-page" id="main" tabIndex={-1}>
      <div className="card err-card" role="alert">
        <span className="err-code" aria-hidden="true"><Icon name="bolt" size={30} /></span>
        <h1>Something went wrong</h1>
        <p className="muted">The page could not be shown. Your data is safe. Please try again; if it keeps happening, share the reference below.</p>
        <div className="row" style={{ gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
          <button type="button" className="btn btn-primary" onClick={reset}>Try again</button>
          <Link href="/" className="btn">Go to the start</Link>
        </div>
        {digest && <p className="faint mono" style={{ fontSize: 12 }}>Reference: {digest}</p>}
      </div>
    </main>
  );
}

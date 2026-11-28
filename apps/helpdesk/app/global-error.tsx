"use client";

/** Last-resort error page when even the root layout fails. Plain HTML so it always renders. */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", minHeight: "100vh", margin: 0, padding: 24, textAlign: "center" }}>
        <main id="main">
          <h1 style={{ fontSize: 26 }}>Something went wrong</h1>
          <p>The page could not be shown. Your data is safe. Please try again.</p>
          <p><button type="button" onClick={reset} style={{ padding: "10px 18px", borderRadius: 10, border: "1px solid #ccc", cursor: "pointer" }}>Try again</button></p>
          {error.digest && <p style={{ fontSize: 12, color: "#666" }}>Reference: {error.digest}</p>}
        </main>
      </body>
    </html>
  );
}

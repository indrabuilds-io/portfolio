import { Icon } from "@p10/core/ui/icons.tsx";
import { listingWarnings } from "@/lib/safety.ts";

type J = { company: string; description: string; salary?: string };

export function WarningBadge({ job }: { job: J }) {
  const w = listingWarnings(job);
  if (!w.length) return null;
  const high = w.some((x) => x.level === "high");
  return <span className={`badge ${high ? "badge-bad" : "badge-warn"}`} title={w.map((x) => x.title).join(", ")}><Icon name="shield" size={12} /> {w.length} warning{w.length === 1 ? "" : "s"}</span>;
}

export function WarningsCard({ job }: { job: J }) {
  const w = listingWarnings(job);
  if (!w.length) return null;
  const high = w.some((x) => x.level === "high");
  return (
    <section className={`card card-pad stack warn-card ${high ? "warn-high" : ""}`} aria-label="Warning signs">
      <h2 style={{ fontSize: 16 }} className="row"><Icon name="shield" size={16} /> {high ? "This listing shows signs of a scam" : "Check this listing carefully"}</h2>
      <ul className="warn-list">
        {w.map((x) => (
          <li key={x.title}>
            <strong>{x.title}</strong>{x.level === "high" && <span className="badge badge-bad" style={{ marginLeft: 6 }}>Serious</span>}
            {x.evidence && <blockquote className="evidence">{x.evidence}</blockquote>}
          </li>
        ))}
      </ul>
      <p className="faint" style={{ margin: 0, fontSize: 12.5 }}>Real employers do not charge you, pay in crypto, or ask for bank details before an interview. Check the company&apos;s own website before you reply.</p>
    </section>
  );
}

import Link from "next/link";
import { Icon } from "@p10/core/ui/icons.tsx";
import type { Match } from "@/lib/match.ts";

const VERDICT = { strong: "Strong match", partial: "Partial match", weak: "Weak match" } as const;
const LEVEL = { strong: "Strong", working: "Working", learning: "Learning" } as const;

export function MatchChip({ m }: { m: Match }) {
  if (!m.rows.length) return <span className="badge" title="No known skills in the posting">No skills listed</span>;
  return <span className={`badge match-${m.verdict}`} title={m.lines.join(" ")}>{m.score}% match</span>;
}

/** The signature card: score, plain explanation, and each skill with the live projects that prove it. */
export function MatchCard({ m }: { m: Match }) {
  return (
    <section className={`card card-pad stack match-card match-card-${m.verdict}`} aria-label="Job match and portfolio proof">
      <div className="match-head">
        <div className="match-score" aria-label={`Match score ${m.score} out of 100`}>
          <svg viewBox="0 0 36 36" aria-hidden="true">
            <circle cx="18" cy="18" r="15.5" className="ring-bg" />
            <circle cx="18" cy="18" r="15.5" className="ring" strokeDasharray={`${(m.score / 100) * 97.4} 97.4`} />
          </svg>
          <strong>{m.score}</strong>
        </div>
        <div className="stack" style={{ gap: 4, minWidth: 0 }}>
          <span className="label">Job match + portfolio proof</span>
          <h2 style={{ fontSize: 20 }}>{m.rows.length ? VERDICT[m.verdict] : "Nothing to compare"}</h2>
          <ul className="match-lines">{m.lines.map((l) => <li key={l}>{l}</li>)}</ul>
        </div>
      </div>

      {m.rows.length > 0 && (
        <div className="table-wrap">
          <table className="table proof-table">
            <thead><tr><th>Skill the job asks for</th><th>You</th><th>Proof</th></tr></thead>
            <tbody>
              {m.rows.map((r) => (
                <tr key={r.skill} className={r.level ? "" : "is-missing"}>
                  <td>
                    <strong>{r.skill}</strong>{" "}
                    <span className={`badge ${r.need === "required" ? "" : "badge-info"}`}>{r.need === "required" ? "Required" : "Nice to have"}</span>
                  </td>
                  <td>
                    {r.level
                      ? <span className={`lvl lvl-${r.level}`}><Icon name="check" size={12} /> {LEVEL[r.level]}</span>
                      : <span className="lvl lvl-none"><Icon name="x" size={12} /> Missing</span>}
                  </td>
                  <td>
                    {r.proof.length > 0 ? (
                      <span className="proof">
                        {r.proof.slice(0, 4).map((p) => (
                          p.live_url || p.github_url
                            ? <a key={p.id} href={p.live_url || p.github_url} target="_blank" rel="noopener noreferrer" className="proof-link">{p.name} <Icon name="external" size={11} /></a>
                            : <span key={p.id} className="proof-link">{p.name}</span>
                        ))}
                        {r.proof.length > 4 && <span className="faint">+{r.proof.length - 4} more</span>}
                      </span>
                    ) : r.level ? (
                      <span className="faint" style={{ fontSize: 13 }}>{r.evidence || "No project yet"}</span>
                    ) : <span className="faint" style={{ fontSize: 13 }}>—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {m.missing.length > 0 && (
        <div className="gap-box">
          <strong>To close the gap</strong>
          <p className="muted" style={{ margin: 0, fontSize: 14 }}>
            {m.missing.filter((r) => r.need === "required").length > 0
              ? `Required and missing: ${m.missing.filter((r) => r.need === "required").map((r) => r.skill).join(", ")}. `
              : "Every required skill is covered. "}
            {m.missing.some((r) => r.need === "nice") ? `Nice to have: ${m.missing.filter((r) => r.need === "nice").map((r) => r.skill).join(", ")}. ` : ""}
            If you have used any of these, add them with evidence in <Link href="/app/profile" className="link-accent">My profile</Link>. Never claim a skill you cannot show.
          </p>
        </div>
      )}
      <p className="faint" style={{ fontSize: 12 }}>
        How the score works: each required skill is worth 2 points and each nice-to-have 1; you earn 100% for strong, 80% for working, 30% for learning,
        and 80% of that when no project proves it. 10 points off per year below the experience asked for.
      </p>
    </section>
  );
}

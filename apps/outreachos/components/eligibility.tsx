import { Icon } from "@p10/core/ui/icons.tsx";
import { ELIGIBILITY, checkEligibility, timezoneOverlap, type Eligibility } from "@/lib/eligibility.ts";
import type { Job } from "@/lib/data.ts";
import { ConfirmEligibilityForm } from "./forms.tsx";

type J = Pick<Job, "location" | "description" | "remote" | "eligibility_confirmed">;

/** What to show: the person's own confirmation wins; otherwise the text check. */
export function effectiveEligibility(j: J) {
  const check = checkEligibility(j);
  if (j.eligibility_confirmed === "yes") return { key: "confirmed-yes" as const, open: true, label: "Confirmed: open to India", check };
  if (j.eligibility_confirmed === "no") return { key: "confirmed-no" as const, open: false, label: "Confirmed: not open", check };
  return { key: check.status, open: ELIGIBILITY[check.status].open, label: ELIGIBILITY[check.status].label, check };
}

const CLS: Record<Eligibility | "confirmed-yes" | "confirmed-no", string> = {
  india: "badge-ok", worldwide: "badge-ok", region: "badge-info", restricted: "badge-bad", unknown: "badge-warn",
  "confirmed-yes": "badge-ok", "confirmed-no": "badge-bad",
};

export function EligibilityBadge({ job }: { job: J }) {
  const e = effectiveEligibility(job);
  return (
    <span className={`badge ${CLS[e.key]}`} title={e.check.evidence || e.check.reason}>
      <Icon name={e.key.startsWith("confirmed") ? "check" : e.open ? "shield" : e.key === "unknown" ? "eye" : "x"} size={12} /> {e.label}
    </span>
  );
}

const SIGNAL: Record<string, string> = {
  contract: "Contract work", employment: "Employment", eor: "Employer of record", visa: "Visa", relocation: "Relocation", timezone: "Working hours",
};

/** Highlights the words in the evidence sentence that decided the answer. */
function Quote({ text }: { text: string }) {
  const re = /(india|indian|ist|worldwide|anywhere in the world|anywhere|globally|apac|asia(?:[- ]pacific)?|us only|usa|united states|emea|europe|uk|canada|authori[sz]ed to work|must be based|on-?site|hybrid|office|except|excluding)/gi;
  const parts = text.split(re);
  return <blockquote className="evidence">{parts.map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : <span key={i}>{p}</span>))}</blockquote>;
}

export function EligibilityCard({ job }: { job: Job }) {
  const e = effectiveEligibility(job);
  const tz = job.description ? timezoneOverlap(job.description) : null;
  return (
    <section className="card side-card" aria-label="Eligibility">
      <div className="row between" style={{ gap: 8 }}>
        <span className="label">Can you apply from India?</span>
        <EligibilityBadge job={job} />
      </div>
      {job.eligibility_confirmed && (
        <p className="confirmed" role="status">
          <Icon name="check" size={13} /> You checked with the employer
          {job.eligibility_confirmed_at ? ` on ${new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(job.eligibility_confirmed_at))}` : ""}.
          {job.eligibility_note ? ` “${job.eligibility_note}”` : ""}
        </p>
      )}
      <div className="stack" style={{ gap: 6 }}>
        <span className="faint" style={{ fontSize: 12.5 }}>From the posting: <strong>{ELIGIBILITY[e.check.status].label}</strong>. {e.check.reason}</span>
        {e.check.evidence ? <Quote text={e.check.evidence} /> : <p className="faint" style={{ fontSize: 13, margin: 0 }}>No sentence about location was found.</p>}
      </div>
      {tz && (
        <div className={`tz ${tz.fits ? "tz-ok" : "tz-bad"}`}>
          <Icon name="clock" size={14} />
          <span>Asks for {tz.zone} hours = <strong>{tz.local}</strong>. {tz.fits ? "Fits an Indian working day." : `Only ${tz.inside} h fall before 23:00 IST.`}</span>
        </div>
      )}
      {e.check.signals.filter((s) => s.kind !== "timezone").length > 0 && (
        <ul className="signals">
          {e.check.signals.filter((s) => s.kind !== "timezone").map((s) => (
            <li key={s.kind}><strong>{SIGNAL[s.kind]}:</strong> <span className="muted">{s.text}</span></li>
          ))}
        </ul>
      )}
      <ConfirmEligibilityForm id={job.id} current={job.eligibility_confirmed} note={job.eligibility_note} />
      <p className="faint" style={{ fontSize: 12 }}>Read from the text only. Always confirm with the employer before you rely on it.</p>
    </section>
  );
}

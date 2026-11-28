import Link from "next/link";
import type { OnboardingView } from "../onboarding.ts";
import { SubmitButton } from "./client.tsx";
import { Icon } from "./icons.tsx";

/** The getting-started checklist at the top of an app's home screen (G2d). Hidden once skipped or finished. */
export function OnboardingCard({ name, view, skip }: { name: string; view: OnboardingView; skip: () => Promise<void> }) {
  if (view.state === "hidden") return null;
  const total = view.steps.length;
  return (
    <section className="card onboard" aria-labelledby="onboard-h">
      <div className="onboard-head">
        <h2 id="onboard-h">Get started with {name}</h2>
        <span className="faint">{view.done} of {total} done</span>
        <div className="progress onboard-bar" role="progressbar" aria-label="Getting started progress" aria-valuemin={0} aria-valuemax={total} aria-valuenow={view.done}>
          <span style={{ width: `${(view.done / total) * 100}%` }} />
        </div>
      </div>
      <ol className="onboard-steps">
        {view.steps.map((s, i) => (
          <li key={s.id} className={s.done ? "done" : ""} title={s.done ? "Done" : s.text}>
            <span className="onboard-mark" aria-hidden="true">{s.done ? <Icon name="check" size={13} /> : i + 1}</span>
            {s.done ? <span className="onboard-title">{s.title}</span> : <Link href={s.href} className="onboard-title">{s.title}</Link>}
            <span className="sr-only">{s.done ? "(done)" : `(not done yet: ${s.text})`}</span>
          </li>
        ))}
      </ol>
      <form action={skip} className="onboard-skip">
        <SubmitButton className="btn btn-ghost btn-sm" pending="Hiding…">Skip for now</SubmitButton>
      </form>
    </section>
  );
}

/** Help page button: only when the checklist was skipped. */
export function OnboardingAgain({ skipped, show }: { skipped: boolean; show: () => Promise<void> }) {
  if (!skipped) return null;
  return (
    <form action={show}>
      <SubmitButton className="btn btn-sm" pending="Bringing it back…"><Icon name="list" size={14} /> Show the getting-started checklist again</SubmitButton>
    </form>
  );
}

"use client";

import { useActionState } from "react";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { describeFormAction } from "@/app/actions.ts";

/** "Describe your form": a first draft from one sentence, which the person then checks in the builder. */
export function DescribeForm({ ai }: { ai: boolean }) {
  const [state, action] = useActionState(describeFormAction, undefined);
  return (
    <form action={action} className="stack describe" style={{ gap: 8 }} aria-label="Describe your form">
      <p className="label">Or describe it</p>
      <textarea className="textarea" name="describe" rows={3} maxLength={1000} required defaultValue={state?.values?.describe}
        aria-label="Describe your form" placeholder="A volunteer sign-up asking for name, email, which days you can help (Sat, Sun) and T-shirt size" />
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      <SubmitButton className="btn btn-sm btn-primary" pending="Drafting…"><Icon name="sparkles" size={14} /> Draft the form</SubmitButton>
      <p className="faint" style={{ fontSize: 12, margin: 0 }}>{ai ? "Claude drafts it; you check every question before publishing." : "Drafted by the built-in rules (no AI key set). You check every question before publishing."}</p>
    </form>
  );
}

"use client";

import { useResetKey } from "@p10/core/ui/client.tsx";
import { useActionState } from "react";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { addAttachmentsAction, saveTemplateAction } from "@/app/actions.ts";


export function AttachForm({ taskId }: { taskId: string }) {
  const [state, action] = useActionState(addAttachmentsAction, undefined);
  const rk = useResetKey(state);
  return (
    // A new key after each upload clears the file picker.
    <form action={action} className="stack" style={{ gap: 6 }} key={state?.ok ? `ok${rk}` : state?.error ?? "form"}>
      <input type="hidden" name="taskId" value={taskId} />
      <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
        <input type="file" name="files" multiple required aria-label="Choose files to attach"
          accept=".png,.jpg,.jpeg,.gif,.webp,.pdf,.txt,.log,.json" className="file-input" />
        <SubmitButton className="btn btn-sm" pending="Uploading…"><Icon name="upload" size={14} /> Upload</SubmitButton>
      </div>
      <p className="faint" style={{ fontSize: 12 }}>Images, PDFs or text files, up to 4 MB each.</p>
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
    </form>
  );
}

export function SaveTemplateForm({ projectId, name }: { projectId: string; name: string }) {
  const [state, action] = useActionState(saveTemplateAction, undefined);
  return (
    <form action={action} className="card card-pad stack add-col-pop" style={{ width: 300 }}>
      <input type="hidden" name="projectId" value={projectId} />
      <label className="field"><span className="label">Template name</span>
        <input className="input" name="templateName" defaultValue={`${name} template`} maxLength={80} required /></label>
      <p className="faint" style={{ fontSize: 12.5 }}>Saves the columns, tasks, checklists and due dates (as days from the start). People and comments are not copied.</p>
      {state?.error && <p className="form-error">{state.error}</p>}
      {state?.ok && <p className="badge badge-ok" role="status"><Icon name="check" size={12} /> Saved “{state.values?.name}”</p>}
      <SubmitButton className="btn btn-primary btn-sm" pending="Saving…">Save template</SubmitButton>
    </form>
  );
}

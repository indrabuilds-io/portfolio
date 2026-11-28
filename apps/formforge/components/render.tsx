import { Icon } from "@p10/core/ui/icons.tsx";
import type { Field } from "@/lib/fields.ts";

/**
 * One question as a person sees it. Used by the public form (real answers, name = q_<id>)
 * and by the builder's live preview (prefix "p_", not inside any form).
 */
export function FieldView({ field: f, prefix = "q_", value = [], error, n }: {
  field: Field; prefix?: string; value?: string[]; error?: string; n: number;
}) {
  const name = `${prefix}${f.id}`;
  const id = `${prefix}${f.id}-input`;
  const errId = error ? `${id}-err` : undefined;
  const helpId = f.help ? `${id}-help` : undefined;
  const describedBy = [helpId, errId].filter(Boolean).join(" ") || undefined;
  const mark = f.required ? <span className="req" aria-hidden="true">*</span> : null;
  const head = (
    <>
      <span className="q-n" aria-hidden="true">{n}</span>
      <span>{f.label || <em className="faint">Untitled question</em>}{mark}</span>
    </>
  );
  const help = f.help ? <p id={helpId} className="q-help">{f.help}</p> : null;
  const err = error ? <p id={errId} className="q-err" role="alert">{error}</p> : null;
  const one = value[0] ?? "";

  if (f.type === "choice" || f.type === "multi" || f.type === "yesno" || f.type === "rating") {
    const opts = f.type === "yesno" ? ["Yes", "No"] : f.type === "rating" ? ["1", "2", "3", "4", "5"] : f.options.filter(Boolean);
    const multi = f.type === "multi";
    return (
      <fieldset className="q" aria-invalid={!!error} aria-describedby={describedBy} aria-required={f.required}>
        <legend className="q-label">{head}</legend>
        {help}
        <div className={f.type === "rating" ? "stars" : f.type === "yesno" ? "seg" : "opts"}>
          {(f.type === "rating" ? [...opts].reverse() : opts).map((o) => (
            <label key={o} className={f.type === "rating" ? "star" : f.type === "yesno" ? "seg-item" : "opt"}>
              <input type={multi ? "checkbox" : "radio"} name={name} value={o} defaultChecked={value.includes(o)} required={f.required && !multi}
                aria-label={f.type === "rating" ? `${o} star${o === "1" ? "" : "s"}` : undefined} />
              {f.type === "rating" ? <Icon name="star" size={28} /> : <span>{o}</span>}
            </label>
          ))}
        </div>
        {err}
      </fieldset>
    );
  }

  if (f.type === "file") {
    return (
      <div className="q">
        <label className="q-label" htmlFor={id}>{head}</label>
        {help}
        <input id={id} name={name} type="file" className="input file-input" accept=".pdf,.png,.jpg,.jpeg,.gif,.webp,.docx,.txt,.csv"
          aria-invalid={!!error} aria-describedby={describedBy} required={f.required} />
        <p className="q-help">PDF, image, Word or text file, up to 4 MB.{one ? " Please choose the file again." : ""}</p>
        {err}
      </div>
    );
  }

  const common = {
    id, name, defaultValue: one, required: f.required, "aria-invalid": !!error, "aria-describedby": describedBy,
  };
  return (
    <div className="q">
      <label className="q-label" htmlFor={id}>{head}</label>
      {help}
      {f.type === "long" ? (
        <textarea className="textarea" rows={4} maxLength={f.maxLength ?? 5000} minLength={f.minLength ?? undefined} {...common} />
      ) : (
        <input className="input" maxLength={f.type === "short" ? f.maxLength ?? 300 : 200} minLength={f.type === "short" ? f.minLength ?? undefined : undefined} {...common}
          type={f.type === "email" ? "email" : f.type === "number" ? "number" : f.type === "date" ? "date" : "text"}
          step={f.type === "number" ? "any" : undefined} min={f.type === "number" ? (f.min ?? undefined) : undefined}
          max={f.type === "number" ? (f.max ?? undefined) : undefined}
          autoComplete={f.type === "email" ? "email" : "off"} />
      )}
      {err}
    </div>
  );
}

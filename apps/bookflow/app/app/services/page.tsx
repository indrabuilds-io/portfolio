import { PageHead } from "@p10/core/ui/shell.tsx";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { ServiceForm } from "@/components/forms.tsx";
import { auth } from "@/lib/auth.ts";
import { listServices } from "@/lib/booking.ts";
import { deleteQuestionAction, moveQuestionAction, toggleServiceAction } from "../../actions.ts";
import { NeedsForm, QuestionForm } from "@/components/g9-forms.tsx";
import { listResources, needsByService } from "@/lib/g9.ts";
import { workspaceQuestions } from "@/lib/g9-base.ts";
import { QUESTION_KINDS } from "@/lib/g9-rules.ts";

export const metadata = { title: "Services" };
const money = (c: number) => (c === 0 ? "Free" : new Intl.NumberFormat("en", { style: "currency", currency: "USD" }).format(c / 100));

export default async function Services() {
  const s = await auth.requireSession();
  const [services, questions, resources, needs] = await Promise.all([
    listServices(s.workspaceId), workspaceQuestions(s.workspaceId), listResources(s.workspaceId), needsByService(s.workspaceId),
  ]);
  const svcName = (id: string | null) => (id ? services.find((x) => x.id === id)?.name ?? "?" : "Every service");
  return (
    <>
      <PageHead title="Services" sub="What people can book, how long it takes and what it costs." />
      <div className="grid split">
        <div className="stack">
          {services.map((svc) => (
            <details key={svc.id} className={`card svc-card ${svc.active ? "" : "off"}`}>
              <summary>
                <span className="svc-bar" style={{ "--sc": svc.color } as React.CSSProperties} />
                <span style={{ flex: 1 }}>
                  <strong>{svc.name}</strong>
                  <span className="faint" style={{ display: "block" }}>{svc.description}</span>
                </span>
                <span className="svc-meta"><span>{svc.duration_min} min</span><strong>{money(svc.price_cents)}</strong></span>
                {!svc.active && <span className="badge">Hidden</span>}
              </summary>
              <div className="stack" style={{ padding: "0 18px 18px" }}>
                <ServiceForm service={svc} />
                <NeedsForm serviceId={svc.id} resources={resources.map((r) => ({ id: r.id, name: r.name, active: r.active }))} chosen={needs.get(svc.id) ?? []} />
                <form action={toggleServiceAction}>
                  <input type="hidden" name="id" value={svc.id} />
                  <SubmitButton className="btn btn-ghost btn-sm">{svc.active ? "Hide from booking page" : "Show on booking page"}</SubmitButton>
                </form>
              </div>
            </details>
          ))}
        </div>
        <div className="stack" style={{ alignSelf: "start" }}>
        <section className="card card-pad stack">
          <h2 style={{ fontSize: 16 }}>New service</h2>
          <ServiceForm />
        </section>
        <section className="card card-pad stack" aria-label="Booking questions" style={{ gap: 10 }}>
          <div>
            <h2 style={{ fontSize: 16, margin: 0 }}>Booking questions</h2>
            <p className="faint" style={{ margin: 0, fontSize: 13 }}>Asked on your booking page before people confirm. Answers show on the booking.</p>
          </div>
          {questions.length > 0 && (
            <ul className="q-list" aria-label="Questions">
              {questions.map((q, i) => (
                <li key={q.id}>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <strong>{q.label}</strong>{q.required && <span className="badge" style={{ marginLeft: 6 }}>Required</span>}
                    <span className="faint" style={{ display: "block", fontSize: 12.5 }}>{QUESTION_KINDS[q.kind]}{q.options.length ? `: ${q.options.join(", ")}` : ""} · {svcName(q.service_id)}</span>
                  </span>
                  <form action={moveQuestionAction}><input type="hidden" name="id" value={q.id} /><input type="hidden" name="dir" value="-1" />
                    <button className="btn btn-ghost btn-icon btn-sm" disabled={i === 0} aria-label={`Move up: ${q.label}`}>↑</button></form>
                  <form action={deleteQuestionAction}><input type="hidden" name="id" value={q.id} />
                    <button className="btn btn-ghost btn-icon btn-sm" aria-label={`Delete question: ${q.label}`}>×</button></form>
                </li>
              ))}
            </ul>
          )}
          <QuestionForm services={services.map((x) => ({ id: x.id, name: x.name }))} />
        </section>
        </div>
      </div>
    </>
  );
}

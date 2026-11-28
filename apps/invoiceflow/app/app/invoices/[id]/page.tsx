import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Icon } from "@p10/core/ui/icons.tsx";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { RiskBadge, StatusBadge, fmtDate } from "@/components/bits.tsx";
import { ReminderForm } from "@/components/tracker.tsx";
import { EstimateDecision, NewCreditButton, ScheduleForm } from "@/components/doc-forms.tsx";
import { EVERY_LABEL, KIND_NAME } from "@/lib/documents.ts";
import { scheduleFor } from "@/lib/documents-data.ts";
import { addDays } from "@/lib/money.ts";
import { aiAvailable } from "@p10/core/ai.ts";
import { trackerFor } from "@/lib/tracker-data.ts";
import { ActionButton, InvoiceEditor, PaymentForm } from "@/components/forms.tsx";
import { InvoicePaper } from "@/components/InvoicePaper.tsx";
import { auth } from "@/lib/auth.ts";
import { getInvoice, getSettings, listClients } from "@/lib/invoices.ts";
import { money } from "@/lib/money.ts";
import { deletePaymentAction, duplicateAction } from "../../../actions.ts";
import { SaveTemplateForm } from "@/components/g12.tsx";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props) {
  const s = await auth.getSession();
  const i = s ? await getInvoice(s.workspaceId, (await params).id) : null;
  return { title: i?.label ?? "Invoice" };
}

export default async function InvoicePage({ params }: Props) {
  const s = await auth.requireSession();
  const inv = await getInvoice(s.workspaceId, (await params).id);
  if (!inv) notFound();
  const [settings, clients] = await Promise.all([getSettings(s.workspaceId), listClients(s.workspaceId)]);
  const m = (c: number) => money(c, inv.currency);
  const h = await headers();
  const publicUrl = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}/i/${inv.token}`;
  const isDraft = inv.base === "draft";
  const isInvoice = inv.kind === "invoice";
  const tr = isDraft || !isInvoice ? null : await trackerFor(s.workspaceId, inv, publicUrl);
  const schedule = isInvoice ? await scheduleFor(s.workspaceId, inv.id) : null;
  const back = inv.kind === "estimate" ? "/app/estimates" : inv.kind === "credit" ? "/app/credits" : "/app/invoices";
  const STATE: Record<string, [string, string]> = {
    sent: ["Sent", "badge-ok"], skipped: ["Skipped", ""], ready: ["Send now", "badge-warn"], passed: ["Missed", ""], upcoming: ["Planned", "badge-info"], "not-needed": ["Not needed", ""],
  };

  return (
    <>
      <div className="row between" style={{ marginBottom: 18, flexWrap: "wrap", gap: 12 }}>
        <div className="row" style={{ gap: 12 }}>
          <Link href={back} className="btn btn-ghost btn-icon" aria-label={`All ${KIND_NAME[inv.kind]}s`}><Icon name="arrowLeft" /></Link>
          <div>
            <p className="faint">{inv.client_name ?? "No client yet"}</p>
            <h1 className="page-title mono" style={{ fontSize: 26 }}>{inv.label}</h1>
          </div>
          <StatusBadge status={inv.status} />
        </div>
        <div className="toolbar">
          <a href={`/api/pdf/${inv.id}`} className="btn"><Icon name="download" /> PDF</a>
          {inv.kind !== "credit" && <form action={duplicateAction}><input type="hidden" name="id" value={inv.id} /><SubmitButton className="btn">Duplicate</SubmitButton></form>}
        </div>
      </div>

      <div className="grid split">
        <div className="stack">
          {isDraft ? (
            <InvoiceEditor
              id={inv.id}
              clients={clients.map((c) => ({ id: c.id, name: c.name }))}
              currency={inv.currency}
              lockCurrency={inv.kind === "credit"}
              defaultTax={settings.default_tax}
              initial={{ clientId: inv.client_id ?? "", issue: inv.issue_date, due: inv.due_date, notes: inv.notes, lines: inv.lines }}
              dueLabel={inv.kind === "estimate" ? "Valid until" : "Due date"}
            />
          ) : (
            <InvoicePaper inv={inv} settings={settings} />
          )}
          {tr && (
            <section className="card card-pad stack" aria-label="Payment tracker">
              <div className="row between">
                <h2 style={{ fontSize: 16 }}>Payment tracker</h2>
                {tr.risk && <RiskBadge level={tr.risk.level} />}
              </div>
              <div className="tracker">
                <ol className="timeline" aria-label="Timeline">
                  {tr.events.map((e, i) => (
                    <li key={i} className={`tl-${e.kind}${e.future ? " future" : ""}`}>
                      <span className="tl-dot" />
                      <div><strong>{e.text}</strong><div className="faint">{fmtDate(e.date)}</div></div>
                    </li>
                  ))}
                </ol>
                <div aria-label="Reminder schedule" role="group">
                  <h3 className="sched-title">Reminder schedule</h3>
                  <ul className="sched">
                    {tr.plan.map((r) => {
                      const txt = tr.sentTexts.find((x) => x.step === r.key);
                      return (
                        <li key={r.key}>
                          <div className="row between" style={{ gap: 8 }}>
                            <span><strong>{r.label}</strong><span className="faint"> · {fmtDate(r.date)}</span></span>
                            <span className={`badge ${STATE[r.state]![1]}`}>{STATE[r.state]![0]}</span>
                          </div>
                          {txt && <details><summary className="faint">What was sent{r.by ? ` by ${r.by}` : ""}</summary><p className="pre sent-text"><strong>{txt.subject}</strong>{"\n\n"}{txt.body}</p></details>}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>
            </section>
          )}
        </div>
        <aside className="stack">
          {inv.kind === "invoice" && (
            <section className="card card-pad stack" aria-label="Template" style={{ gap: 8 }}>
              <h2 style={{ fontSize: 16 }}>Reuse these lines</h2>
              <SaveTemplateForm id={inv.id} />
            </section>
          )}
          {isDraft && (
            <section className="card card-pad stack">
              <h2 style={{ fontSize: 16 }}>Ready?</h2>
              <p className="faint">{inv.kind === "credit"
                ? `Issuing it takes the total off what is still owed on ${inv.related_label}. It can take off at most what is still owed.`
                : `Sending locks the ${KIND_NAME[inv.kind]} and gives you a link to share with ${inv.client_name ?? "the client"}.`}</p>
              <ActionButton id={inv.id} kind="send" doc={inv.kind} />
              <ActionButton id={inv.id} kind="delete" />
            </section>
          )}
          {inv.related_label && inv.related_id && (
            <p className="card card-pad related" style={{ margin: 0 }}>
              {inv.kind === "credit" ? "Credits invoice " : inv.kind === "estimate" ? "Became invoice " : "From estimate "}
              <Link href={`/app/invoices/${inv.related_id}`} className="strong-link mono">{inv.related_label}</Link>
            </p>
          )}
          {inv.kind === "estimate" && ["sent", "accepted", "declined", "expired"].includes(inv.status) && (
            <section className="card card-pad stack" aria-label="Estimate decision">
              <h2 style={{ fontSize: 16 }}>Client&apos;s answer</h2>
              <p className="faint" style={{ margin: 0 }}>{inv.status === "accepted" ? "Accepted. Turn it into an invoice when the work is done or due."
                : inv.status === "declined" ? "Declined."
                : inv.status === "expired" ? `Expired on ${fmtDate(inv.due_date)}. You can still turn it into an invoice if the client agrees.`
                : `Waiting. Valid until ${fmtDate(inv.due_date)}. The client can accept it from their link.`}</p>
              <EstimateDecision id={inv.id} status={inv.status} />
            </section>
          )}
          {!isDraft && inv.base === "sent" && (
            <section className="card card-pad stack">
              <h2 style={{ fontSize: 16 }}>Share with the client</h2>
              <input className="input mono" readOnly value={publicUrl} aria-label="Client invoice link" />
              <div className="row" style={{ flexWrap: "wrap" }}>
                <a href={`/i/${inv.token}`} target="_blank" rel="noopener" className="btn btn-sm"><Icon name="eye" size={14} /> What the client sees</a>
                {inv.client_email && <a href={`mailto:${inv.client_email}?subject=${encodeURIComponent(`${inv.label} from ${settings.business_name}`)}&body=${encodeURIComponent(`Hi,\n\nYour ${KIND_NAME[inv.kind]} ${inv.label} for ${m(inv.totals.total)} is here:\n${publicUrl}\n\nThank you!`)}`} className="btn btn-sm"><Icon name="mail" size={14} /> Email it</a>}
              </div>
              <p className="faint">{inv.viewed_at ? `Client opened it ${fmtDate(new Date(inv.viewed_at).toISOString().slice(0, 10))}.` : "Not opened by the client yet."}</p>
            </section>
          )}
          {inv.base === "sent" && isInvoice && (
            <section className="card card-pad stack" aria-label="Payments">
              <div className="row between">
                <h2 style={{ fontSize: 16 }}>Payments</h2>
                <span className="faint">{m(inv.paid)} of {m(inv.totals.total)}</span>
              </div>
              <div className="progress"><span style={{ width: `${inv.totals.total ? Math.min(100, (inv.paid / inv.totals.total) * 100) : 0}%`, background: "var(--ok)" }} /></div>
              {inv.payments.map((p) => (
                <div key={p.id} className="row between" style={{ fontSize: 14 }}>
                  <span>{fmtDate(p.paid_on)} · {p.method}</span>
                  <span className="row" style={{ gap: 4 }}>
                    <strong className="num">{m(p.amount_cents)}</strong>
                    <form action={deletePaymentAction}><input type="hidden" name="paymentId" value={p.id} />
                      <button className="btn btn-ghost btn-icon btn-sm" aria-label={`Remove payment of ${m(p.amount_cents)}`}><Icon name="x" size={13} /></button></form>
                  </span>
                </div>
              ))}
              {inv.credits.map((c) => (
                <div key={c.id} className="row between" style={{ fontSize: 14 }}>
                  <span>{fmtDate(c.on)} · Credit note <Link href={`/app/invoices/${c.id}`} className="mono">{c.label}</Link></span>
                  <strong className="num">−{m(c.total)}</strong>
                </div>
              ))}
              {inv.credited > 0 && <p className="faint" style={{ margin: 0 }}>Still owed: <strong className="num">{m(inv.balance)}</strong></p>}
              {inv.balance > 0 ? <PaymentForm id={inv.id} balance={inv.balance} currency={inv.currency} /> : <p className="badge badge-ok" style={{ justifySelf: "start" }}><Icon name="check" size={13} /> Paid in full</p>}
              {inv.balance > 0 && <NewCreditButton id={inv.id} />}
            </section>
          )}
          {isInvoice && inv.base !== "void" && (
            <section className="card card-pad stack" aria-label="Recurring" style={{ gap: 8 }}>
              <h2 style={{ fontSize: 16 }}>Recurring</h2>
              {schedule ? (
                <p style={{ margin: 0 }}>{EVERY_LABEL[schedule.every_months]}{schedule.active ? `, next draft on ${fmtDate(schedule.next_on)}` : " (paused)"}. <Link href="/app/recurring" className="faint">Manage →</Link></p>
              ) : <ScheduleForm id={inv.id} suggested={addDays(inv.issue_date > new Date().toISOString().slice(0, 10) ? inv.issue_date : new Date().toISOString().slice(0, 10), 30)} />}
              {inv.schedule_id && <p className="faint" style={{ margin: 0 }}>This draft was made by a recurring invoice.</p>}
            </section>
          )}
          {tr?.risk && (
            <section className="card card-pad stack" aria-label="Payment risk" style={{ gap: 8 }}>
              <div className="row between"><h2 style={{ fontSize: 16 }}>Payment risk</h2><RiskBadge level={tr.risk.level} /></div>
              <ul className="reasons">{tr.risk.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
              {inv.client_id && <Link href={`/app/clients/${inv.client_id}`} className="faint">See {inv.client_name}&apos;s payment history →</Link>}
            </section>
          )}
          {tr?.ready && tr.draft && (
            <section className="card card-pad stack" id="reminder" aria-label="Reminder to send">
              <div className="row between"><h2 style={{ fontSize: 16 }}>Reminder to send</h2><span className="badge badge-warn">{tr.ready.label}</span></div>
              <ReminderForm key={tr.ready.key} id={inv.id} step={tr.ready.key} label={tr.ready.label} subject={tr.draft.subject} body={tr.draft.body} email={inv.client_email} ai={aiAvailable()} />
            </section>
          )}
          {inv.base === "sent" && <ActionButton id={inv.id} kind="void" doc={inv.kind} />}
        </aside>
      </div>
    </>
  );
}

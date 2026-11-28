import { PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { RuleRow, SlaForm, TemplateForm } from "@/components/settings.tsx";
import { auth } from "@/lib/auth.ts";
import { CATEGORIES, CATEGORY_LABEL } from "@/lib/insight-rules.ts";
import { getSla, listRules, listTemplates } from "@/lib/settings.ts";
import { members } from "@/lib/tickets.ts";
import { deleteTemplateAction } from "../../actions.ts";

export const metadata = { title: "Settings" };

/** G6: reply-time targets, auto-assign rules and ticket templates. Owners and admins change them; others can read them. */
export default async function Settings() {
  const s = await auth.requireSession();
  const canEdit = s.role === "owner" || s.role === "admin";
  const [hours, rules, templates, team] = await Promise.all([getSla(s.workspaceId), listRules(s.workspaceId), listTemplates(s.workspaceId), members(s.workspaceId)]);
  const agents = team.filter((m) => m.role !== "viewer").map((m) => ({ id: m.id, name: m.name }));
  return (
    <>
      <PageHead title="Settings" sub={canEdit ? "Targets, assignment rules and templates for your whole team." : "Only owners and admins can change these."} />
      <div className="stack" style={{ gap: 16, maxWidth: 820 }}>
        <section className="card card-pad stack" aria-labelledby="sla-h">
          <h2 id="sla-h" style={{ fontSize: 16 }}>Reply-time targets</h2>
          <p className="muted" style={{ margin: 0 }}>How soon each priority should get its first reply. Late tickets show an overdue badge and are escalated once, with a notification.</p>
          <SlaForm hours={hours} canEdit={canEdit} />
        </section>

        <section className="card card-pad stack" aria-labelledby="rules-h">
          <h2 id="rules-h" style={{ fontSize: 16 }}>Auto-assign by category</h2>
          <p className="muted" style={{ margin: 0 }}>A new ticket that nobody was picked for goes to this person, with a note on the ticket and a notification.</p>
          <div className="rules">{CATEGORIES.map((c) => <RuleRow key={c} category={c} value={rules[c] ?? ""} agents={agents} canEdit={canEdit} />)}</div>
        </section>

        <section className="card card-pad stack" aria-labelledby="tpl-h">
          <h2 id="tpl-h" style={{ fontSize: 16 }}>Ticket templates</h2>
          <p className="muted" style={{ margin: 0 }}>Common requests you log by hand. Pick one on “New ticket” to fill in the subject, message, priority and category.</p>
          {templates.length === 0 ? <p className="faint" style={{ margin: 0 }}>No templates yet.</p> : (
            <ul className="tpl-list" aria-label="Templates">
              {templates.map((t) => (
                <li key={t.id}>
                  <div style={{ minWidth: 0 }}><strong>{t.name}</strong><div className="faint" style={{ fontSize: 13 }}>{t.subject} · {t.priority}{t.category ? ` · ${CATEGORY_LABEL[t.category]}` : ""}</div></div>
                  {canEdit && (
                    <form action={deleteTemplateAction}>
                      <input type="hidden" name="id" value={t.id} />
                      <button className="btn btn-ghost btn-sm" aria-label={`Delete template ${t.name}`}><Icon name="trash" size={14} /></button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          )}
          {canEdit && <TemplateForm />}
        </section>
      </div>
    </>
  );
}

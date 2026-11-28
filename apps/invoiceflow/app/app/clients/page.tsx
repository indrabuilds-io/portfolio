import Link from "next/link";
import { PageHead } from "@p10/core/ui/shell.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { ClientForm } from "@/components/forms.tsx";
import { auth } from "@/lib/auth.ts";
import { getSettings, listClients, listInvoices } from "@/lib/invoices.ts";
import { sumByCurrency } from "@/lib/money.ts";
import { newInvoiceAction } from "../../actions.ts";

export const metadata = { title: "Clients" };

export default async function Clients() {
  const s = await auth.requireSession();
  const [clients, invoices, settings] = await Promise.all([listClients(s.workspaceId), listInvoices(s.workspaceId), getSettings(s.workspaceId)]);
  return (
    <>
      <PageHead title="Clients" sub="Who you bill" />
      <div className="grid split">
        <div className="card">
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Client</th><th className="hide-sm">Invoices</th><th style={{ textAlign: "right" }}>Paid</th><th style={{ textAlign: "right" }}>Owed</th><th /></tr></thead>
              <tbody>
                {clients.map((c) => {
                  const mine = invoices.filter((i) => i.client_id === c.id && i.status !== "void" && i.status !== "draft");
                  return (
                    <tr key={c.id}>
                      <td><Link href={`/app/clients/${c.id}`} className="strong-link">{c.name}</Link><div className="faint">{c.email}</div></td>
                      <td className="hide-sm muted">{mine.length}</td>
                      <td className="num" style={{ textAlign: "right" }}>{sumByCurrency(mine.map((i) => ({ currency: i.currency, amount: i.paid })), settings.currency).text}</td>
                      <td className="num" style={{ textAlign: "right" }}>{sumByCurrency(mine.map((i) => ({ currency: i.currency, amount: i.balance })), settings.currency).text}</td>
                      <td style={{ textAlign: "right" }}>
                        <form action={newInvoiceAction}><input type="hidden" name="clientId" value={c.id} />
                          <SubmitButton className="btn btn-sm"><Icon name="plus" size={13} /> Invoice</SubmitButton></form>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        <section className="card card-pad stack" style={{ alignSelf: "start" }}>
          <h2 style={{ fontSize: 16 }}>New client</h2>
          <ClientForm />
        </section>
      </div>
    </>
  );
}

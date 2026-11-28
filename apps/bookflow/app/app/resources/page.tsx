import { PageHead } from "@p10/core/ui/shell.tsx";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { ResourceForm } from "@/components/g9-forms.tsx";
import { auth } from "@/lib/auth.ts";
import { listResources } from "@/lib/g9.ts";
import { toggleResourceAction } from "../../actions.ts";

export const metadata = { title: "Rooms & equipment" };

/** Shared resources (G9): a service that needs them is only offered when enough are free. */
export default async function Resources() {
  const s = await auth.requireSession();
  const rows = await listResources(s.workspaceId);
  return (
    <>
      <PageHead title="Rooms & equipment" sub="Things bookings share. A time is only offered when every room or item the service needs is free." />
      <div className="grid split" style={{ alignItems: "start" }}>
        <section className="card card-pad stack" aria-label="Your rooms and equipment" style={{ gap: 10 }}>
          {rows.length === 0 && <p className="faint" style={{ margin: 0 }}>Nothing yet. Add a room or piece of equipment, then link it to services on the Services page.</p>}
          {rows.map((r) => (
            <div key={r.id} className={`stack res-row ${r.active ? "" : "off"}`} style={{ gap: 4 }}>
              <ResourceForm r={r} />
              <div className="row between faint" style={{ gap: 8, fontSize: 13, flexWrap: "wrap" }}>
                <span>{r.services.length ? `Used by ${r.services.join(", ")}` : "Not linked to a service yet"}{r.quantity > 1 ? ` · ${r.quantity} available at once` : ""}</span>
                <form action={toggleResourceAction}><input type="hidden" name="id" value={r.id} />
                  <SubmitButton className="btn btn-ghost btn-sm">{r.active ? "Turn off" : "Turn on"}</SubmitButton></form>
              </div>
            </div>
          ))}
        </section>
        <section className="card card-pad stack" style={{ gap: 10 }}>
          <h2 style={{ fontSize: 16, margin: 0 }}>Add</h2>
          <ResourceForm />
          <p className="faint" style={{ margin: 0, fontSize: 13 }}>“How many”: e.g. 3 massage tables means three bookings can use one at the same time.</p>
        </section>
      </div>
    </>
  );
}

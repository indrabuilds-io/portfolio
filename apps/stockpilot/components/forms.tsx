"use client";

import { useResetKey } from "@p10/core/ui/client.tsx";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { addLocationAction, adjustAction, advanceAction, returnAction, transferAction, lineAction, newOrderAction, saveProductAction, supplierAction } from "@/app/actions.ts";

type St = { error?: string; ok?: boolean; values?: Record<string, string> } | undefined;
const errKey = (s: St) => (s?.error ? `err:${s.error}:${JSON.stringify(s.values ?? {})}` : "form");
type Sup = { id: string; name: string };
type Prod = { id: string; sku: string; name: string; category: string; cost_cents: number; price_cents: number; reorder_point: number; reorder_qty: number; supplier_id: string | null; barcode?: string };

export function ProductForm({ product, suppliers, categories, barcode }: { product?: Prod; suppliers: Sup[]; categories: string[]; barcode?: string }) {
  const [state, action] = useActionState(saveProductAction, undefined);
  const v = state?.error ? state.values ?? {} : {};
  const d = (k: string, fallback: string | number) => v[k] ?? String(fallback);
  return (
    <form action={action} className="stack" key={errKey(state) + JSON.stringify(product ?? {})}>
      {product && <input type="hidden" name="id" value={product.id} />}
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      <div className="grid cols-2">
        <label className="field"><span className="label">Product name</span>
          <input className="input" name="productName" required maxLength={120} defaultValue={d("productName", product?.name ?? "")} /></label>
        <label className="field"><span className="label">SKU</span>
          <input className="input mono" name="sku" required maxLength={40} defaultValue={d("sku", product?.sku ?? "")} placeholder="MUG-STONE-WH" /></label>
        <label className="field"><span className="label">Category</span>
          <input className="input" name="category" list="cats" maxLength={40} defaultValue={d("category", product?.category ?? "")} />
          <datalist id="cats">{categories.map((c) => <option key={c} value={c} />)}</datalist></label>
        <label className="field"><span className="label">Barcode (optional)</span>
          <input className="input mono" name="barcode" maxLength={48} autoComplete="off" defaultValue={d("barcode", product?.barcode ?? barcode ?? "")} placeholder="EAN / UPC, or scan it" /></label>
        <label className="field"><span className="label">Supplier</span>
          <select className="select" name="supplier" defaultValue={d("supplier", product?.supplier_id ?? "")}>
            <option value="">None</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select></label>
        <label className="field"><span className="label">Cost (USD)</span>
          <input className="input" name="cost" type="number" min={0} step="0.01" defaultValue={d("cost", product ? product.cost_cents / 100 : "")} /></label>
        <label className="field"><span className="label">Sale price (USD)</span>
          <input className="input" name="price" type="number" min={0} step="0.01" defaultValue={d("price", product ? product.price_cents / 100 : "")} /></label>
        <label className="field"><span className="label">Reorder when stock is at or below</span>
          <input className="input" name="reorder_point" type="number" min={0} defaultValue={d("reorder_point", product?.reorder_point ?? 5)} /></label>
        <label className="field"><span className="label">Reorder quantity</span>
          <input className="input" name="reorder_qty" type="number" min={0} defaultValue={d("reorder_qty", product?.reorder_qty ?? 10)} /></label>
        {!product && (
          <label className="field"><span className="label">Opening stock</span>
            <input className="input" name="opening" type="number" min={0} defaultValue={d("opening", 0)} /></label>
        )}
      </div>
      <div className="row">
        <SubmitButton pending="Saving…">{product ? "Save product" : "Add product"}</SubmitButton>
        {state?.ok && <span className="badge badge-ok"><Icon name="check" size={13} /> Saved</span>}
      </div>
    </form>
  );
}

type Loc = { id: string; name: string; on_hand?: number };

export function AdjustForm({ productId, onHand, unit, locations = [] }: { productId: string; onHand: number; unit: string; locations?: Loc[] }) {
  const [state, action] = useActionState(adjustAction, undefined);
  const v = state?.error ? state.values ?? {} : {};
  return (
    <form action={action} className="stack" key={errKey(state) + onHand}>
      <input type="hidden" name="productId" value={productId} />
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      {locations.length > 1 && (
        <select className="select" name="location" defaultValue={v.location ?? locations[0]!.id} aria-label="Location">
          {locations.map((l) => <option key={l.id} value={l.id}>{l.name}{l.on_hand !== undefined ? ` (${l.on_hand} now)` : ""}</option>)}
        </select>
      )}
      <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
        <select className="select" name="mode" defaultValue={v.mode ?? "set"} aria-label="Adjustment type" style={{ width: "auto" }}>
          <option value="set">Set count to</option>
          <option value="change">Add / remove</option>
        </select>
        <input className="input" name="qty" type="number" required defaultValue={v.qty ?? onHand} aria-label={`Quantity (${unit})`} style={{ width: 110 }} />
      </div>
      <input className="input" name="reason" required maxLength={120} defaultValue={v.reason} placeholder="Reason, e.g. Monthly stock count" aria-label="Reason" />
      <div className="row">
        <SubmitButton className="btn" pending="Saving…">Update stock</SubmitButton>
        {state?.ok && <span className="badge badge-ok"><Icon name="check" size={13} /> Stock updated</span>}
      </div>
    </form>
  );
}

export function SupplierForm() {
  const [state, action] = useActionState(supplierAction, undefined);
  const v = state?.error ? state.values ?? {} : {};
  return (
    <form action={action} className="stack" key={errKey(state)}>
      {state?.error && <p className="form-error">{state.error}</p>}
      {state?.ok && <p className="badge badge-ok" style={{ justifySelf: "start" }}>Supplier added</p>}
      <label className="field"><span className="label">Supplier name</span>
        <input className="input" name="supplierName" required maxLength={80} defaultValue={v.supplierName} /></label>
      <label className="field"><span className="label">Order email</span>
        <input className="input" name="email" type="email" defaultValue={v.email} /></label>
      <label className="field"><span className="label">Delivery time (days)</span>
        <input className="input" name="lead" type="number" min={0} max={365} defaultValue={v.lead ?? 7} /></label>
      <SubmitButton pending="Saving…">Add supplier</SubmitButton>
    </form>
  );
}

export function NewOrderForm({ kind, suppliers, locations = [] }: { kind: "purchase" | "sales"; suppliers: Sup[]; locations?: Loc[] }) {
  const [state, action] = useActionState(newOrderAction, undefined);
  return (
    <form action={action} className="stack" key={errKey(state)}>
      <input type="hidden" name="kind" value={kind} />
      {state?.error && <p className="form-error">{state.error}</p>}
      {kind === "purchase" ? (
        <label className="field"><span className="label">Supplier</span>
          <select className="select" name="supplier" required defaultValue="">
            <option value="" disabled>Choose…</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select></label>
      ) : (
        <label className="field"><span className="label">Customer</span>
          <input className="input" name="customer" required maxLength={80} placeholder="e.g. Harbour Café" /></label>
      )}
      {locations.length > 1 && (
        <label className="field"><span className="label">{kind === "purchase" ? "Deliver to" : "Ship from"}</span>
          <select className="select" name="location" defaultValue={locations[0]!.id} aria-label={kind === "purchase" ? "Deliver to" : "Ship from"}>
            {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select></label>
      )}
      <SubmitButton pending="Creating…">Create {kind === "purchase" ? "purchase" : "sales"} order</SubmitButton>
    </form>
  );
}

export function LineForm({ orderId, products }: { orderId: string; products: { id: string; label: string }[] }) {
  const [state, action] = useActionState(lineAction, undefined);
  const v = state?.error ? state.values ?? {} : {};
  return (
    <form action={action} className="row line-form" key={errKey(state)}>
      <input type="hidden" name="orderId" value={orderId} />
      <select className="select" name="product" required defaultValue={v.product ?? ""} aria-label="Product" style={{ flex: 2, minWidth: 200 }}>
        <option value="" disabled>Add a product…</option>
        {products.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
      </select>
      <input className="input" name="qty" type="number" min={1} required defaultValue={v.qty ?? 1} aria-label="Quantity" style={{ width: 90 }} />
      <input className="input" name="price" type="number" min={0} step="0.01" defaultValue={v.price} placeholder="Price" aria-label="Unit price (optional)" style={{ width: 110 }} />
      <SubmitButton className="btn">Add</SubmitButton>
      {state?.error && <p className="form-error" style={{ width: "100%" }}>{state.error}</p>}
    </form>
  );
}

export function QtyEdit({ orderId, productId, qty, name }: { orderId: string; productId: string; qty: number; name: string }) {
  const [state, action] = useActionState(lineAction, undefined);
  return (
    <form action={action} className="row" style={{ gap: 4 }} key={`${qty}-${errKey(state)}`}>
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="product" value={productId} />
      <input className="input" name="qty" type="number" min={0} defaultValue={qty} aria-label={`Quantity of ${name}`} style={{ width: 80, height: 32 }}
        onBlur={(e) => Number(e.currentTarget.value) !== qty && e.currentTarget.form?.requestSubmit()} />
    </form>
  );
}

/** The main order buttons: send / receive / confirm / ship / cancel, with the server's answer shown. */
export function AdvanceButtons({ orderId, actions }: { orderId: string; actions: { to: string; label: string; primary?: boolean; danger?: boolean }[] }) {
  const [state, action] = useActionState(advanceAction, undefined);
  return (
    <form action={action} className="stack" style={{ gap: 8 }}>
      <input type="hidden" name="orderId" value={orderId} />
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      <div className="row" style={{ flexWrap: "wrap" }}>
        {actions.map((a) => <Advance key={a.to} {...a} />)}
      </div>
    </form>
  );
}

function Advance({ to, label, primary, danger }: { to: string; label: string; primary?: boolean; danger?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" name="to" value={to} disabled={pending} className={`btn ${primary ? "btn-primary" : ""} ${danger ? "btn-ghost btn-danger" : ""}`}>
      {label}
    </button>
  );
}

export function LocationForm() {
  const [state, action] = useActionState(addLocationAction, undefined);
  return (
    <form action={action} className="row" style={{ gap: 6, flexWrap: "wrap" }} key={errKey(state) + (state?.ok ? "ok" : "")}>
      <input className="input" name="locationName" required maxLength={60} placeholder="e.g. Pop-up stand" aria-label="New location" style={{ flex: 1, minWidth: 160 }} defaultValue={state?.error ? state.values?.locationName : ""} />
      <SubmitButton className="btn">Add location</SubmitButton>
      {state?.error && <p className="form-error" style={{ width: "100%" }}>{state.error}</p>}
    </form>
  );
}

export function TransferForm({ products, locations }: { products: { id: string; label: string }[]; locations: Loc[] }) {
  const [state, action] = useActionState(transferAction, undefined);
  const v = state?.error ? state.values ?? {} : {};
  return (
    <form action={action} className="stack" key={errKey(state) + (state?.ok ? state.values?.number : "")} aria-label="Move stock">
      <label className="field"><span className="label">Product</span>
        <select className="select" name="product" required defaultValue={v.product ?? ""} aria-label="Product to move">
          <option value="" disabled>Choose…</option>
          {products.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select></label>
      <div className="grid cols-2">
        <label className="field"><span className="label">From</span>
          <select className="select" name="from" defaultValue={v.from ?? locations[0]?.id} aria-label="From">{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
        <label className="field"><span className="label">To</span>
          <select className="select" name="to" defaultValue={v.to ?? locations[1]?.id} aria-label="To">{locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
      </div>
      <div className="grid cols-2">
        <label className="field"><span className="label">Quantity</span><input className="input" name="qty" type="number" min={1} required defaultValue={v.qty} /></label>
        <label className="field"><span className="label">Note (optional)</span><input className="input" name="note" maxLength={200} defaultValue={v.note} /></label>
      </div>
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      {state?.ok && <p className="badge badge-ok" role="status" style={{ justifySelf: "start" }}><Icon name="check" size={12} /> Moved (TR-{state.values?.number})</p>}
      <div><SubmitButton pending="Moving…">Move stock</SubmitButton></div>
    </form>
  );
}

export function ReturnForm({ productId, locations }: { productId: string; locations: Loc[] }) {
  const [state, action] = useActionState(returnAction, undefined);
  const v = state?.error ? state.values ?? {} : {};
  const rk = useResetKey(state);
  return (
    <form action={action} className="stack" key={errKey(state) + rk} aria-label="Record a return">
      <input type="hidden" name="productId" value={productId} />
      <div className="grid cols-2">
        <label className="field"><span className="label">How many</span><input className="input" name="qty" type="number" min={1} required defaultValue={v.qty ?? 1} /></label>
        <label className="field"><span className="label">Condition</span>
          <select className="select" name="condition" defaultValue={v.condition ?? "restock"} aria-label="Condition">
            <option value="restock">Good: back on the shelf</option><option value="damaged">Damaged: do not restock</option>
          </select></label>
      </div>
      {locations.length > 1 && (
        <select className="select" name="location" defaultValue={v.location ?? locations[0]!.id} aria-label="Return to location">
          {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
      )}
      {locations.length === 1 && <input type="hidden" name="location" value={locations[0]!.id} />}
      <input className="input" name="reason" required maxLength={160} placeholder="Why it came back" aria-label="Why it came back" defaultValue={v.reason} />
      <input className="input" name="customer" maxLength={80} placeholder="Customer (optional)" aria-label="Return customer" defaultValue={v.customer} />
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      {state?.ok && <p className="badge badge-ok" role="status" style={{ justifySelf: "start" }}><Icon name="check" size={12} /> {state.values?.restocked ? "Return recorded, back in stock" : "Return recorded (not restocked)"}</p>}
      <div><SubmitButton className="btn" pending="Saving…">Record return</SubmitButton></div>
    </form>
  );
}

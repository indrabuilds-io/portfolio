"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { SubmitButton } from "@p10/core/ui/client.tsx";
import { Icon } from "@p10/core/ui/icons.tsx";
import { addVariantsAction } from "@/app/actions.ts";

type St = { error?: string; ok?: boolean; values?: Record<string, string> } | undefined;

/** "Size: S, M, L; Colour: Red, Blue" → one variant per combination (G10). */
export function VariantsForm({ productId, hasVariants }: { productId: string; hasVariants: boolean }) {
  const [state, action] = useActionState<St, FormData>(addVariantsAction, undefined);
  const v = state?.error ? state.values ?? {} : {};
  return (
    <form action={action} className="stack" key={state?.error ? `e:${state.error}` : `ok:${state?.values?.added ?? ""}`}>
      <input type="hidden" name="productId" value={productId} />
      {state?.error && <p className="form-error" role="alert">{state.error}</p>}
      <label className="field"><span className="label">{hasVariants ? "Add more options" : "Options"}</span>
        <input className="input" name="options" required maxLength={400} defaultValue={v.options ?? ""} placeholder="Size: S, M, L; Colour: Black, White" /></label>
      <p className="faint" style={{ margin: 0, fontSize: 12.5 }}>One variant per combination, each with its own SKU and stock. Existing ones are skipped.</p>
      <div className="row">
        <SubmitButton className="btn" pending="Adding…">Add variants</SubmitButton>
        {state?.ok && <span className="badge badge-ok"><Icon name="check" size={13} /> {state.values?.added} added</span>}
      </div>
    </form>
  );
}

type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type DetectorCtor = new (o: { formats: string[] }) => Detector;

/**
 * Scan box: USB/Bluetooth scanners type the code and press Enter, so a plain input works everywhere.
 * Where the browser has BarcodeDetector (Chrome on Android, for example) a camera button also appears.
 */
export function ScanBox() {
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [canCamera, setCanCamera] = useState(false);
  const [on, setOn] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => setCanCamera(typeof window !== "undefined" && "BarcodeDetector" in window && !!navigator.mediaDevices), []);

  useEffect(() => {
    if (!on) return;
    let stream: MediaStream | null = null;
    let stop = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        if (!video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        const Ctor = (window as unknown as { BarcodeDetector: DetectorCtor }).BarcodeDetector;
        const det = new Ctor({ formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "qr_code"] });
        while (!stop) {
          const found = await det.detect(video.current).catch(() => []);
          if (found[0]?.rawValue) {
            input.current!.value = found[0].rawValue;
            setOn(false);
            form.current!.requestSubmit();
            return;
          }
          await new Promise((r) => setTimeout(r, 250));
        }
      } catch {
        setMsg("The camera could not start. Allow camera access, or type the code.");
        setOn(false);
      }
    })();
    return () => {
      stop = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [on]);

  return (
    <div className="stack" style={{ gap: 8 }}>
      <form ref={form} action="/app/products/scan" className="row" style={{ gap: 6 }} role="search" aria-label="Scan or look up a barcode">
        <input ref={input} className="input mono" name="code" required maxLength={48} autoComplete="off" placeholder="Scan or type a barcode / SKU" aria-label="Barcode or SKU" style={{ minWidth: 0, flex: 1 }} />
        <button className="btn" type="submit">Look up</button>
        {canCamera && (
          <button className="btn btn-ghost" type="button" onClick={() => { setMsg(""); setOn(!on); }} aria-pressed={on}>
            {on ? "Stop camera" : "Use camera"}
          </button>
        )}
      </form>
      {on && <video ref={video} muted playsInline aria-label="Camera preview" style={{ width: "100%", maxHeight: 220, borderRadius: 12, background: "#000", objectFit: "cover" }} />}
      {msg && <p className="form-error" role="alert">{msg}</p>}
    </div>
  );
}

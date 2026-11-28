"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@p10/core/ui/icons.tsx";

type Shape = { kind: "box" | "arrow"; x1: number; y1: number; x2: number; y2: number; color: string };
const COLORS = [["#ef2b2b", "Red"], ["#f5b400", "Yellow"], ["#1f6feb", "Blue"]] as const;
const MAX = 4 * 1024 * 1024;

function draw(ctx: CanvasRenderingContext2D, img: HTMLImageElement, shapes: Shape[]) {
  const w = img.naturalWidth, h = img.naturalHeight;
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0);
  const lw = Math.max(3, Math.round(Math.max(w, h) / 220));
  for (const s of shapes) {
    ctx.strokeStyle = s.color;
    ctx.fillStyle = s.color;
    ctx.lineWidth = lw;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    if (s.kind === "box") {
      ctx.strokeRect(Math.min(s.x1, s.x2), Math.min(s.y1, s.y2), Math.abs(s.x2 - s.x1), Math.abs(s.y2 - s.y1));
    } else {
      const a = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
      const head = lw * 5;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2 - Math.cos(a) * head * 0.6, s.y2 - Math.sin(a) * head * 0.6);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(s.x2, s.y2);
      ctx.lineTo(s.x2 - head * Math.cos(a - 0.45), s.y2 - head * Math.sin(a - 0.45));
      ctx.lineTo(s.x2 - head * Math.cos(a + 0.45), s.y2 - head * Math.sin(a + 0.45));
      ctx.closePath();
      ctx.fill();
    }
  }
}

/**
 * Draw boxes and arrows on a screenshot before it is uploaded. Everything happens in the browser:
 * the annotated picture replaces the original in the form. Shapes are kept in the image's own pixels,
 * so the saved file has the full resolution.
 */
export function Annotator({ file, onSave, onClose }: { file: File; onSave: (f: File) => void; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [draft, setDraft] = useState<Shape | null>(null);
  const [tool, setTool] = useState<Shape["kind"]>("box");
  const [color, setColor] = useState<string>(COLORS[0][0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    // The link is released only once the picture has loaded (releasing it earlier breaks a load still in progress).
    let live = true;
    const url = URL.createObjectURL(file);
    const i = new Image();
    i.onload = () => { URL.revokeObjectURL(url); if (live) setImg(i); };
    i.onerror = () => { URL.revokeObjectURL(url); if (live) setError("This image could not be opened."); };
    i.src = url;
    return () => { live = false; };
  }, [file]);

  useEffect(() => {
    const c = canvas.current;
    if (!c || !img) return;
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    draw(c.getContext("2d")!, img, draft ? [...shapes, draft] : shapes);
  }, [img, shapes, draft]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); setShapes((s) => s.slice(0, -1)); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const point = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * img!.naturalWidth, y: ((e.clientY - r.top) / r.height) * img!.naturalHeight };
  };

  function save() {
    const c = canvas.current;
    if (!c || !img) return;
    setBusy(true);
    const base = file.name.replace(/\.[^.]+$/, "").replace(/-annotated$/, "");
    c.toBlob((png) => {
      if (png && png.size <= MAX) return onSave(new File([png], `${base}-annotated.png`, { type: "image/png" }));
      // Very large screenshots: JPEG keeps it under the upload limit.
      c.toBlob((jpg) => {
        if (jpg && jpg.size <= MAX) return onSave(new File([jpg], `${base}-annotated.jpg`, { type: "image/jpeg" }));
        setBusy(false);
        setError("The annotated picture is over 4 MB. Try a smaller screenshot.");
      }, "image/jpeg", 0.85);
    }, "image/png");
  }

  return (
    <div className="annot-backdrop" role="dialog" aria-modal="true" aria-label="Annotate screenshot">
      <div className="annot card">
        <div className="annot-bar">
          <div className="row" style={{ gap: 6 }} role="group" aria-label="Tool">
            <button type="button" className={`btn btn-sm ${tool === "box" ? "btn-primary" : ""}`} aria-pressed={tool === "box"} onClick={() => setTool("box")}>▢ Box</button>
            <button type="button" className={`btn btn-sm ${tool === "arrow" ? "btn-primary" : ""}`} aria-pressed={tool === "arrow"} onClick={() => setTool("arrow")}>↗ Arrow</button>
          </div>
          <div className="row" style={{ gap: 6 }} role="group" aria-label="Colour">
            {COLORS.map(([c, name]) => (
              <button key={c} type="button" className="annot-swatch" style={{ background: c }} aria-label={name} aria-pressed={color === c} onClick={() => setColor(c)} />
            ))}
          </div>
          <div className="row" style={{ gap: 6 }}>
            <button type="button" className="btn btn-sm btn-ghost" disabled={!shapes.length} onClick={() => setShapes((s) => s.slice(0, -1))}>Undo</button>
            <button type="button" className="btn btn-sm btn-ghost" disabled={!shapes.length} onClick={() => setShapes([])}>Clear</button>
          </div>
        </div>
        <div className="annot-stage">
          {img ? (
            <canvas ref={canvas} className="annot-canvas" aria-label={`Drawing area: ${shapes.length} mark${shapes.length === 1 ? "" : "s"}`}
              onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); const p = point(e); setDraft({ kind: tool, x1: p.x, y1: p.y, x2: p.x, y2: p.y, color }); }}
              onPointerMove={(e) => { if (draft) { const p = point(e); setDraft({ ...draft, x2: p.x, y2: p.y }); } }}
              onPointerUp={() => {
                if (draft && Math.hypot(draft.x2 - draft.x1, draft.y2 - draft.y1) > 4) setShapes((s) => [...s, draft]);
                setDraft(null);
              }} />
          ) : <p className="faint">{error || "Opening…"}</p>}
        </div>
        {error && img && <p className="form-error" role="alert">{error}</p>}
        <div className="row between" style={{ gap: 8, flexWrap: "wrap" }}>
          <span className="faint">Drag to draw. Ctrl + Z undoes. The original is replaced by the marked-up copy.</span>
          <div className="row" style={{ gap: 6 }}>
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={!img || busy} onClick={save}><Icon name="check" size={15} /> Use marked-up picture</button>
          </div>
        </div>
      </div>
    </div>
  );
}

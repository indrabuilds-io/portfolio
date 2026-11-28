"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Icon } from "@p10/core/ui/icons.tsx";
import { uploadAction } from "@/app/actions.ts";

const ACCEPT = ".pdf,.docx,.txt,.md,.csv";
const MAX = 4 * 1024 * 1024;

export function Upload({ folder }: { folder?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [over, setOver] = useState(false);
  const [busy, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: number; errors: string[] } | null>(null);

  function send(list: FileList | File[]) {
    const files = [...list];
    if (!files.length) return;
    const tooBig = files.filter((f) => f.size > MAX).map((f) => `${f.name}: files can be up to 4 MB.`);
    const fd = new FormData();
    files.filter((f) => f.size <= MAX).forEach((f) => fd.append("files", f));
    if (folder) fd.set("folder", folder);
    start(async () => {
      const r = fd.has("files") ? await uploadAction(fd) : { ok: 0, errors: [] };
      setMsg({ ok: r.ok, errors: [...tooBig, ...r.errors] });
      if (input.current) input.current.value = "";
      router.refresh();
    });
  }

  return (
    <div className="stack" style={{ gap: 8 }}>
      <div
        className="dropzone"
        data-over={over}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          send(e.dataTransfer.files);
        }}
      >
        <span className="empty-icon" style={{ width: 44, height: 44 }}>
          <Icon name="upload" size={20} />
        </span>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 600 }}>{busy ? "Uploading and reading text…" : "Drop files here to upload"}</div>
          <div className="faint">PDF, Word, TXT, MD or CSV · up to 4 MB each</div>
        </div>
        <input
          ref={input}
          type="file"
          multiple
          accept={ACCEPT}
          className="sr-only"
          id="file-input"
          onChange={(e) => e.target.files && send(e.target.files)}
        />
        <label htmlFor="file-input" className="btn btn-primary" aria-disabled={busy}>
          <Icon name="plus" /> Choose files
        </label>
      </div>
      {msg && (msg.ok > 0 || msg.errors.length > 0) && (
        <div role="status" className="stack" style={{ gap: 6 }}>
          {msg.ok > 0 && <p className="badge badge-ok" style={{ justifySelf: "start" }}><Icon name="check" size={14} /> {msg.ok} file{msg.ok > 1 ? "s" : ""} uploaded</p>}
          {msg.errors.map((e) => <p key={e} className="form-error">{e}</p>)}
        </div>
      )}
    </div>
  );
}

"use client";

import { useState } from "react";
import { Icon } from "@p10/core/ui/icons.tsx";

/**
 * Optional contact form (Part 3G). There is no server mailbox: it opens the visitor's own email app with the
 * message filled in, so nothing is stored and nothing can be sent in someone else's name.
 */
export function ContactForm({ email }: { email: string }) {
  const [name, setName] = useState("");
  const [from, setFrom] = useState("");
  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  if (!email) return <p className="faint">The contact form opens once an email address is published (at launch).</p>;
  return (
    <form className="stack contact-form" aria-label="Contact form" onSubmit={(e) => {
      e.preventDefault();
      if (!name.trim() || !from.trim() || !msg.trim()) return setError("Please add your name, your email and a message.");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(from.trim())) return setError("Please check your email address.");
      const body = `${msg.trim()}\n\n— ${name.trim()} (${from.trim()})`;
      window.location.href = `mailto:${email}?subject=${encodeURIComponent(`Portfolio: message from ${name.trim()}`)}&body=${encodeURIComponent(body)}`;
    }}>
      <div className="grid cols-2">
        <label className="field"><span className="label">Your name</span><input className="input" required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></label>
        <label className="field"><span className="label">Your email</span><input className="input" type="email" required autoComplete="email" value={from} onChange={(e) => setFrom(e.target.value)} maxLength={160} /></label>
      </div>
      <label className="field"><span className="label">Message</span><textarea className="textarea" required rows={4} value={msg} onChange={(e) => setMsg(e.target.value)} maxLength={3000} /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div><button className="btn btn-primary"><Icon name="mail" size={16} /> Write the email</button></div>
      <p className="faint" style={{ fontSize: 12.5, margin: 0 }}>Opens your email app with this message filled in. Nothing is stored on this site.</p>
    </form>
  );
}

export function PrintButton() {
  return <button type="button" className="btn btn-primary no-print" onClick={() => window.print()}><Icon name="download" size={16} /> Print or save as PDF</button>;
}

/** Renders plain article text safely: blank line = new paragraph; "1." / "-" lines = lists. No HTML is ever injected. */
const ITEM = /^(\d+[.)]|[-•*])\s/;

export function ArticleBody({ text }: { text: string }) {
  const blocks = text.replace(/\r\n/g, "\n").split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  return (
    <div className="article-body">
      {blocks.map((b, i) => {
        const lines = b.split("\n").map((l) => l.trim()).filter(Boolean);
        // Optional lead-in line(s), then list lines ("Each plan has…:\n- Starter…").
        const first = lines.findIndex((l) => ITEM.test(l));
        if (first >= 0 && lines.slice(first).every((l) => ITEM.test(l))) {
          const ordered = /^\d/.test(lines[first]!);
          const items = lines.slice(first).map((l, j) => <li key={j}>{l.replace(/^(\d+[.)]|[-•*])\s+/, "")}</li>);
          return (
            <div key={i}>
              {first > 0 && <p>{lines.slice(0, first).join(" ")}</p>}
              {ordered ? <ol>{items}</ol> : <ul>{items}</ul>}
            </div>
          );
        }
        return <p key={i}>{lines.join("\n")}</p>;
      })}
    </div>
  );
}

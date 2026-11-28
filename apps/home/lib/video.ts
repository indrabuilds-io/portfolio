/**
 * Demo videos (plan Part 14.4: a 2–3 minute demo per flagship). The owner records them later and pastes the link
 * into `demoVideos` in lib/profile.ts. This turns that link into something the page can show safely:
 * an embed address for YouTube, Loom or Vimeo, a video file for .mp4/.webm, or null (then nothing is shown —
 * never an empty video box).
 *
 * Embed hosts must match `frame-src` in next.config.ts.
 */
export type Video = { kind: "embed" | "file"; src: string; href: string };

export const VIDEO_FRAME_HOSTS = ["https://www.youtube-nocookie.com", "https://www.loom.com", "https://player.vimeo.com"];

export function videoFrom(link: string | undefined): Video | null {
  if (!link?.trim()) return null;
  let u: URL;
  try {
    u = new URL(link.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:") return null;
  const href = u.toString();
  const host = u.hostname.replace(/^(www|m)\./, "");
  const parts = u.pathname.split("/").filter(Boolean);

  let yt: string | null = null;
  if (host === "youtu.be") yt = parts[0] ?? null;
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (parts[0] === "watch") yt = u.searchParams.get("v");
    else if (["embed", "shorts", "live"].includes(parts[0] ?? "")) yt = parts[1] ?? null;
  }
  if (yt !== null) return /^[\w-]{11}$/.test(yt) ? { kind: "embed", src: `https://www.youtube-nocookie.com/embed/${yt}`, href } : null;

  if (host === "loom.com") {
    const id = parts[0] === "share" || parts[0] === "embed" ? parts[1] : undefined;
    return id && /^[a-f0-9]{32}$/.test(id) ? { kind: "embed", src: `https://www.loom.com/embed/${id}`, href } : null;
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const id = parts.find((x) => /^\d{6,12}$/.test(x));
    return id ? { kind: "embed", src: `https://player.vimeo.com/video/${id}`, href } : null;
  }
  if (/\.(mp4|webm)$/i.test(u.pathname)) return { kind: "file", src: href, href };
  return null;
}

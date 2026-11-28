import { describe, expect, it } from "vitest";
import { videoFrom } from "../lib/video.ts";

describe("videoFrom", () => {
  it("shows nothing for an empty or broken link", () => {
    expect(videoFrom("")).toBeNull();
    expect(videoFrom(undefined)).toBeNull();
    expect(videoFrom("not a link")).toBeNull();
  });

  it("refuses plain http and unknown pages", () => {
    expect(videoFrom("http://youtu.be/dQw4w9WgXcQ")).toBeNull();
    expect(videoFrom("https://example.com/my-demo")).toBeNull();
    expect(videoFrom("javascript:alert(1)")).toBeNull();
  });

  it("turns YouTube links into the privacy-friendly embed", () => {
    const want = "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ";
    for (const l of ["https://youtu.be/dQw4w9WgXcQ", "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10", "https://m.youtube.com/watch?v=dQw4w9WgXcQ", "https://youtube.com/shorts/dQw4w9WgXcQ"]) {
      expect(videoFrom(l)).toMatchObject({ kind: "embed", src: want });
    }
    expect(videoFrom("https://youtube.com/watch?v=short")).toBeNull();
    expect(videoFrom("https://youtube.com/watch?v=dQw4w9WgXcQ\"><script>")).toBeNull();
  });

  it("handles Loom and Vimeo", () => {
    const loom = "0123456789abcdef0123456789abcdef";
    expect(videoFrom(`https://www.loom.com/share/${loom}`)).toMatchObject({ kind: "embed", src: `https://www.loom.com/embed/${loom}` });
    expect(videoFrom("https://www.loom.com/share/nope")).toBeNull();
    expect(videoFrom("https://vimeo.com/123456789")).toMatchObject({ kind: "embed", src: "https://player.vimeo.com/video/123456789" });
  });

  it("plays .mp4 and .webm files directly and keeps the original link", () => {
    const v = videoFrom("https://cdn.example.com/demos/docudesk.mp4");
    expect(v).toEqual({ kind: "file", src: "https://cdn.example.com/demos/docudesk.mp4", href: "https://cdn.example.com/demos/docudesk.mp4" });
    expect(videoFrom("https://youtu.be/dQw4w9WgXcQ")?.href).toBe("https://youtu.be/dQw4w9WgXcQ");
  });
});

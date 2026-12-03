// One app's walkthrough with a voice-over: no captions, no music, exactly as long as the voice file.
// Records the live app with make-walkthrough-video.mjs (WALK_PLAIN=1), cuts out the part from the landing page to the
// last screen, speeds it up or slows it down evenly to the voice length, and adds the voice as the only sound (MP4).
// Usage: node scripts/make-app-video.mjs <app> <voice.m4a|mp3|wav> [out.mp4]
// Needs a full ffmpeg (FFMPEG env, else the one from `python -m pip install imageio-ffmpeg`).
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [app, voice, outArg] = process.argv.slice(2);
if (!app || !voice) { console.log("usage: node scripts/make-app-video.mjs <app> <voice file> [out.mp4]"); process.exit(1); }
const out = outArg ?? path.join(os.homedir(), "Downloads", `${app}-walkthrough.mp4`);

function findFfmpeg() {
  if (process.env.FFMPEG) return process.env.FFMPEG;
  const py = path.join(os.homedir(), "AppData", "Roaming", "Python");
  for (const v of existsSync(py) ? readdirSync(py) : []) {
    const bin = path.join(py, v, "site-packages", "imageio_ffmpeg", "binaries");
    const exe = existsSync(bin) && readdirSync(bin).find((f) => f.startsWith("ffmpeg") && f.endsWith(".exe"));
    if (exe) return path.join(bin, exe);
  }
  throw new Error("no full ffmpeg: python -m pip install imageio-ffmpeg, or set FFMPEG");
}
const ff = findFfmpeg();

// Voice length (ffmpeg prints "Duration: hh:mm:ss.xx" and exits non-zero when given no output).
let info = "";
try { execFileSync(ff, ["-hide_banner", "-i", voice], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }); } catch (e) { info = String(e.stderr); }
const m = info.match(/Duration: (\d+):(\d+):([\d.]+)/);
if (!m) throw new Error("could not read the voice length:\n" + info.slice(0, 400));
const voiceSecs = +m[1] * 3600 + +m[2] * 60 + +m[3];

const raw = path.join(os.tmpdir(), `${app}-raw-${Date.now()}.webm`);
const here = path.dirname(fileURLToPath(import.meta.url));
const log = execFileSync(process.execPath, [path.join(here, "make-walkthrough-video.mjs"), raw, app], { encoding: "utf8", env: { WALK_PACE: "0.65", ...process.env, WALK_PLAIN: "1" } });
const marks = log.match(/MARKS ([\d.]+) ([\d.]+)/);
if (!marks) throw new Error("recording gave no time marks:\n" + log);
const start = +marks[1], end = +marks[2];
const factor = voiceSecs / (end - start);
console.log(`voice ${voiceSecs.toFixed(2)} s · app part ${(end - start).toFixed(2)} s · speed ×${(1 / factor).toFixed(2)}`);

execFileSync(ff, [
  "-hide_banner", "-loglevel", "error", "-y",
  "-ss", String(start), "-to", String(end), "-i", raw,
  "-i", voice,
  "-filter:v", `setpts=PTS*${factor.toFixed(5)},fps=30`,
  "-map", "0:v", "-map", "1:a",
  "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p",
  "-c:a", "aac", "-b:a", "192k",
  "-t", String(voiceSecs), "-movflags", "+faststart",
  out,
], { stdio: "inherit" });
console.log("saved", out);

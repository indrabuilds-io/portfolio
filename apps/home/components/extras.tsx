import { Icon } from "@p10/core/ui/icons.tsx";
import { demoVideos, profile } from "@/lib/profile.ts";
import { videoFrom } from "@/lib/video.ts";

/** The flagship's demo video, if the owner has added one. No link = nothing rendered (never an empty box). */
export function demoVideo(slug: string) {
  return videoFrom(demoVideos[slug]);
}

export function DemoPlayer({ slug, name }: { slug: string; name: string }) {
  const v = demoVideo(slug);
  if (!v) return null;
  return (
    <figure className="demo" aria-label={`${name} demo video`}>
      {v.kind === "embed" ? (
        <iframe src={v.src} title={`${name} demo video`} loading="lazy" allow="fullscreen; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" />
      ) : (
        <video src={v.src} controls preload="metadata" />
      )}
      <figcaption className="faint">Two to three minutes: the problem, who it is for, the main workflow, the signature capability, a real result and a short look at the code. <a href={v.href}>Open the video <Icon name="external" size={12} /></a></figcaption>
    </figure>
  );
}

/**
 * Visitor feedback entry point. Goes to the owner's FormForge form when published, else to email,
 * else says plainly that it opens at launch. `about` tells the owner which page the visitor came from.
 */
export function FeedbackLink({ about, className = "btn" }: { about: string; className?: string }) {
  if (profile.feedbackUrl) {
    return <a href={profile.feedbackUrl} className={className}><Icon name="chat" size={15} /> Give feedback</a>;
  }
  if (profile.email) {
    const subject = encodeURIComponent(`Portfolio feedback: ${about}`);
    const body = encodeURIComponent("What did you look at?\n\nWhat was clear?\n\nWhat was confusing or missing?\n");
    return <a href={`mailto:${profile.email}?subject=${subject}&body=${body}`} className={className}><Icon name="chat" size={15} /> Give feedback</a>;
  }
  return <span className="faint feedback-note">The feedback form opens at launch.</span>;
}

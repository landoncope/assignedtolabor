/**
 * The releases (2026-12-09, Travis; reworded 2026-12-18 with the rules for minors).
 *
 * 1. What an uploader agrees to before their first video: the right to use their words,
 *    voice, image and likeness in a post. Asked once per person (profiles.release_version)
 *    and recorded on every upload it covers (videos.release_version, stamped by the
 *    database). Someone of 13 to 17 agrees to the same, knowing a parent must agree too.
 * 2. What a parent or guardian signs for a 13-to-17-year-old's video, from the link we
 *    email them (/parent/<token>; the wording alone is at /parent/release). Their name,
 *    the time and the version are kept with the video (video_consents).
 *
 * When the wording changes in substance, change RELEASE_VERSION: everyone is then asked
 * again at their next upload. The same text is on /terms. The wording is Claude's draft;
 * Travis's lawyer is reading it (2026-12-18). It names the party receiving the
 * permission as Travis's own page does: a project of The Holy Rebellion.
 */
export const RELEASE_VERSION = "2026-12-18";
/** The day a release was first asked at all: videos sent before it came in under the two consent screens only. */
export const RELEASE_FIRST_ASKED = "2026-12-09";

/** Who receives the permission, as named on theholyrebellion.org/assignedtolabor. */
export const RELEASE_PARTY = "Assigned To Labor (a project of The Holy Rebellion, a 501(c)(3) nonprofit based in Pleasant Grove, Utah)";

export const RELEASE_TITLE = "Permission to share your video";

const SHARED_POINTS: string[] = [
  `You give ${RELEASE_PARTY} and the volunteer team that reviews your video permission to use it, including your words, your voice, your image and your likeness, in posts on the team's social media accounts.`,
  "We may edit it for that purpose: trim it, add captions or a headline, even out the sound.",
  "You are not paid for it, and you keep ownership of your video.",
  "You can ask for a post to be taken down at any time from My videos. We will remove it from the team's accounts; copies other people have already shared are beyond our reach.",
];

/** An adult's release. */
export const RELEASE_POINTS: string[] = [
  ...SHARED_POINTS,
  "Everyone who appears in your video is 13 or older. If anyone in it is under 18, you are their parent or legal guardian and you agree to all of this for them.",
];
export const RELEASE_AGREE = "I agree, and everyone who appears in my video has agreed too.";

/** The same, as someone of 13 to 17 sees it: their own agreement, which a parent's must join. */
export const RELEASE_POINTS_MINOR: string[] = [
  ...SHARED_POINTS,
  "Everyone who appears in your video is 13 or older. Because you are under 18, nothing is shared until your parent or legal guardian has agreed too. After you send your video we help you ask them.",
];
export const RELEASE_AGREE_MINOR = "I agree, I understand my parent or guardian must also agree, and everyone who appears in my video has agreed too.";

/* ───────── what a parent or guardian signs ───────── */

export const PARENT_RELEASE_TITLE = "A parent's or guardian's permission";

export const PARENT_RELEASE_POINTS: string[] = [
  `You give ${RELEASE_PARTY} and the volunteer team that reviews this video permission to use it, including your child's words, voice, image and likeness, in posts on the team's social media accounts. Those accounts are public.`,
  "We may edit it for that purpose: trim it, add captions or a headline, even out the sound.",
  "Nobody is paid for it, and the video stays your child's.",
  "You or your child can ask for a post to be taken down at any time: your child from My videos, you from the link in our email. We will remove it from the team's accounts; copies other people have already shared are beyond our reach.",
  "You are the parent or legal guardian of the person who sent this video, they are 13 or older, and you have had the chance to watch it.",
];

/** The sentence a parent ticks. `child` is the first name the uploader gave, or "my child". */
export function parentReleaseAgree(child: string | null): string {
  return `I am the parent or legal guardian of ${child?.trim() || "my child"}, and I agree.`;
}

/** A username as Instagram writes it, from whatever a person typed ("@Name", a profile link). Null when it cannot be one. */
export function cleanInstagramHandle(raw: string): string | null {
  const h = raw.trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/[/?#].*$/, "").replace(/^@+/, "").toLowerCase();
  return /^[a-z0-9._]{1,30}$/.test(h) ? h : null;
}

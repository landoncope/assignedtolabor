/**
 * The release an uploader agrees to before their first video (2026-12-09, Travis): the
 * right to use their words, voice, image and likeness in a post. Asked once per person
 * (profiles.release_version) and recorded on every upload it covers
 * (videos.release_version, stamped by the database). When the wording changes in
 * substance, change RELEASE_VERSION: everyone is then asked again at their next upload.
 * The same text is on /terms. The wording is Claude's draft; a lawyer has not read it.
 */
export const RELEASE_VERSION = "2026-12-09";

export const RELEASE_TITLE = "Permission to share your video";

export const RELEASE_POINTS: string[] = [
  "You give Assigned To Labor and the volunteer team that reviews your video permission to use it, including your words, your voice, your image and your likeness, in posts on the team's social media accounts.",
  "We may edit it for that purpose: trim it, add captions or a headline, even out the sound.",
  "You are not paid for it, and you keep ownership of your video.",
  "You can ask for a post to be taken down at any time from My videos. We will remove it from the team's accounts; copies other people have already shared are beyond our reach.",
];

export const RELEASE_AGREE = "I agree, and everyone who appears in my video has agreed too.";

/** A username as Instagram writes it, from whatever a person typed ("@Name", a profile link). Null when it cannot be one. */
export function cleanInstagramHandle(raw: string): string | null {
  const h = raw.trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/[/?#].*$/, "").replace(/^@+/, "").toLowerCase();
  return /^[a-z0-9._]{1,30}$/.test(h) ? h : null;
}

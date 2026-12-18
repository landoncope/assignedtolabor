// Shared by the scripts that drive /upload: the "before you start" screens. Since
// 2026-12-09 they end with the release (a tick), and since 2026-12-18 they ask a birth
// date first (src/lib/age.ts). Which screens appear depends on the visitor: an account
// that gave its birth date is not asked again, an adult who agreed to the current release
// is not shown it again, and someone of 13 to 17 gets one screen more.

/** A birth date that makes someone `years` old today (their birthday was in January). */
export function bornYearsAgo(years) {
  return { m: "1", d: "1", y: String(new Date().getFullYear() - years) };
}
export const ADULT = bornYearsAgo(30);
export const TEEN = bornYearsAgo(16);
export const CHILD = bornYearsAgo(10);

/** Fill the three selects of the birth date screen and continue. */
export async function answerAge(page, born = ADULT) {
  const age = page.locator("[data-age]");
  await age.waitFor({ timeout: 10_000 });
  await age.getByLabel("Month").selectOption(born.m);
  await age.getByLabel("Day").selectOption(born.d);
  await age.getByLabel("Year").selectOption(born.y);
  await age.getByRole("button", { name: "Continue" }).click();
}

/**
 * From wherever the "before you start" screens stand to the step after them: answers the
 * birth date when asked, passes the word for a minor, ticks the release. Returns the
 * kinds of screen it went through, in order ("text", "age", "minor", "release").
 */
export async function passBeforeYouStart(page, { born = ADULT } = {}) {
  const seen = [];
  for (let i = 0; i < 8; i++) {
    const which = await page.evaluate(() => {
      if (document.querySelector("[data-too-young]")) return "tooyoung";
      if (document.querySelector("[data-age]")) return "age";
      if (document.querySelector("[data-minor-note]")) return "minor";
      if (document.querySelector("[data-release]")) return "release";
      if ([...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "I understand")) return "text";
      return "past";
    });
    if (which === "past" || which === "tooyoung") { if (which === "tooyoung") seen.push(which); break; }
    seen.push(which);
    if (which === "text") await page.getByRole("button", { name: "I understand" }).click();
    else if (which === "age") await answerAge(page, born);
    else if (which === "minor") await page.getByRole("button", { name: "Got it" }).click();
    else {
      const release = page.locator("[data-release]");
      if (!(await release.getByRole("checkbox").isChecked())) await release.getByRole("checkbox").check();
      await release.getByRole("button", { name: "Continue" }).click();
    }
    await page.waitForTimeout(150);
  }
  return seen;
}

/** From the welcome screen to the first step of the script. */
export async function startUpload(page, opts = {}) {
  await page.getByRole("button", { name: "Get started" }).click();
  return passBeforeYouStart(page, opts);
}

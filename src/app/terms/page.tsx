import type { Metadata } from "next";
import LegalPage from "@/components/LegalPage";
import { RELEASE_AGREE, RELEASE_POINTS, RELEASE_TITLE } from "@/lib/release";

export const metadata: Metadata = { title: "Terms of service" };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of service" updated="December 9, 2026">
      <p>By using Assigned To Labor you agree to these terms.</p>
      <h2>Your videos</h2>
      <ul>
        <li>You must be the person in the video, or have permission from everyone who appears in it. If you are under 18, a parent or guardian must agree to these terms for you.</li>
        <li>You keep ownership of your video. You give us and the team&rsquo;s volunteer leads permission to review it, edit it lightly for length or captions, and publish it on social media accounts run by the team, without payment.</li>
        <li>Submitting a video does not guarantee it will be posted. Reviewers may decline any video for any reason.</li>
        <li>Do not submit content that is hateful, harassing, sexual, violent, misleading, or that you do not have the right to share.</li>
      </ul>
      <h2 id="release">{RELEASE_TITLE}</h2>
      <p>Before your first video we ask you to agree to this, once. We keep a record of when you did.</p>
      <ul>
        {RELEASE_POINTS.map((p) => <li key={p}>{p}</li>)}
      </ul>
      <p>What you tick: &ldquo;{RELEASE_AGREE}&rdquo;</p>
      <h2>Our service</h2>
      <ul>
        <li>The service is run by volunteers and provided as is, without warranties. We may change or stop it at any time.</li>
        <li>We may remove content or close accounts that break these terms.</li>
        <li>Assigned To Labor is an independent volunteer project. It is not an official site of The Church of Jesus Christ of Latter-day Saints.</li>
      </ul>
      <h2>Contact</h2>
      <p><a href="mailto:landoncope@gmail.com" className="text-accent underline">landoncope@gmail.com</a></p>
    </LegalPage>
  );
}

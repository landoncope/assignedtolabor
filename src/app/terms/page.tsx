import type { Metadata } from "next";
import LegalPage from "@/components/LegalPage";
import Link from "next/link";
import { PARENT_RELEASE_POINTS, PARENT_RELEASE_TITLE, parentReleaseAgree, RELEASE_AGREE, RELEASE_AGREE_MINOR, RELEASE_POINTS, RELEASE_POINTS_MINOR, RELEASE_TITLE } from "@/lib/release";

export const metadata: Metadata = { title: "Terms of service" };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of service" updated="December 18, 2026">
      <p>By using Assigned To Labor you agree to these terms. Assigned To Labor is a project of The Holy Rebellion, a 501(c)(3) nonprofit based in Pleasant Grove, Utah; &ldquo;we&rdquo; means that project and its volunteers.</p>
      <h2 id="age">How old you must be</h2>
      <ul>
        <li><b>Nobody under 13 may take part.</b> That means sending a video or appearing in one, even with a parent&rsquo;s agreement.</li>
        <li><b>If you are 13 to 17</b>, you may send a video, but nothing is shared unless a parent or legal guardian agrees. After you send it we ask you for their email address and send them a private link, where they watch the video and sign the permission set out <a href="#parent-release" className="text-accent underline">below</a>. Until they do, your video stays private and no one on a team can approve or post it. If no parent agrees within 14 days, the video is withdrawn and its file deleted.</li>
        <li>We ask everyone who sends a video for their date of birth, to apply these rules. Please answer truthfully.</li>
      </ul>
      <h2>Your videos</h2>
      <ul>
        <li>You must be the person in the video, or have permission from everyone who appears in it. Everyone in it must be 13 or older, and if anyone in it is under 18 you must be their parent or legal guardian.</li>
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
      <p>If you are 13 to 17 we ask you with every video, and the last point reads instead: &ldquo;{RELEASE_POINTS_MINOR[RELEASE_POINTS_MINOR.length - 1]}&rdquo; What you tick: &ldquo;{RELEASE_AGREE_MINOR}&rdquo;</p>
      <h2 id="parent-release">{PARENT_RELEASE_TITLE}</h2>
      <p>What the parent or legal guardian of someone aged 13 to 17 agrees to, for one video, from the link we email them. We keep their name, the time, the version of these words and the internet address the answer came from. The page as a parent sees it is <Link href="/parent/release" className="text-accent underline">here</Link>.</p>
      <ul>
        {PARENT_RELEASE_POINTS.map((p) => <li key={p}>{p}</li>)}
      </ul>
      <p>What they tick, under their typed name: &ldquo;{parentReleaseAgree("(their child's first name)")}&rdquo;</p>
      <h2>Our service</h2>
      <ul>
        <li>The service is run by volunteers and provided as is, without warranties. We may change or stop it at any time.</li>
        <li>We may remove content or close accounts that break these terms.</li>
        <li>Assigned To Labor is a project of The Holy Rebellion, an independent 501(c)(3) nonprofit. It is not an official site or program of The Church of Jesus Christ of Latter-day Saints.</li>
      </ul>
      <h2>Contact</h2>
      <p><a href="mailto:landoncope@gmail.com" className="text-accent underline">landoncope@gmail.com</a></p>
    </LegalPage>
  );
}

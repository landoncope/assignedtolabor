import type { Metadata } from "next";
import Link from "next/link";
import LegalPage from "@/components/LegalPage";

export const metadata: Metadata = { title: "Privacy policy" };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy" updated="December 18, 2026">
      <p>Assigned To Labor (&ldquo;we&rdquo;), a project of The Holy Rebellion, a 501(c)(3) nonprofit based in Pleasant Grove, Utah, helps people share short videos about their faith. This page explains what we collect and how we use it.</p>
      <h2>What we collect</h2>
      <ul>
        <li><b>Videos you submit</b>, along with the script you built, the language and team you chose, and the first name you enter, if any.</li>
        <li><b>Your agreement to the release</b> (the permission to share your video, set out in our <Link href="/terms#release" className="text-accent underline">terms</Link>): which wording you agreed to and when, kept with each video it covers.</li>
        <li><b>Your date of birth</b>, asked before every video, to apply our age rules (nobody under 13; a parent&rsquo;s permission from 13 to 17; see our <Link href="/terms#age" className="text-accent underline">terms</Link>). It is kept with the record of the video it was given for, and with your account so we need not ask again. The volunteers on a team never see it: they see only whether a video is from someone under 18 and whether a parent has agreed. If the date you give makes you under 13 we do not keep it; we only stop that phone or session from sending a video for a day.</li>
        <li><b>A parent&rsquo;s or guardian&rsquo;s name and email address</b>, given by someone aged 13 to 17 so that we can ask for permission to share their video. We use the address only to send that request and one reminder. If the parent agrees, we keep their name, the time, the wording they agreed to and the internet address the answer came from, as the record of their permission; the team&rsquo;s leads see the name and the date. If the parent says no, if nobody answers within 14 days, or if the video is withdrawn or not selected first, the address is deleted.</li>
        <li><b>Your Instagram username</b>, if you ask us to invite your own account as a collaborator when your video is posted. It is passed to Instagram with the post, which sends your account the invitation, and it is kept on your profile so the next upload can offer it again. You can clear it under About you.</li>
        <li><b>Your email address</b> if you sign in or ask to be kept posted. If you sign in with Google, we receive your name and email from Google.</li>
        <li><b>A team lead application</b>, if you apply to lead a team: your name, email address, phone number, the language and audience you want to serve, your reasons, and the short video you record for the application.</li>
        <li><b>A team&rsquo;s Instagram connection</b>, if a team lead connects the team&rsquo;s Instagram account so approved videos can be posted from this site: the account&rsquo;s id and username and an access token issued by Instagram. We use it only to publish videos the team approved. A lead can disconnect it at any time, which deletes the token.</li>
        <li><b>An automatic transcript and a suggested caption</b> for each video you submit, to save the volunteer lead time. The audio is transcribed by a speech-to-text service (ElevenLabs) and a draft caption is written from the transcript by an AI model (Anthropic&rsquo;s Claude). Both providers process the audio and text only on our behalf; they do not receive your name or email. The transcript and the draft stay with the video&rsquo;s record and are deleted with it. The lead may change or discard the draft before anything is posted. Since November 2026 the words of the transcript are also drawn into the video as captions before it is posted, with a short headline the lead chooses and the sound level evened out; the lead reads and can correct the words first, and the captioned copy is deleted with the original.</li>
        <li><b>A recommendation for the lead from an AI model</b> (since December 2026, as a trial). The same AI model (Anthropic&rsquo;s Claude) reads the transcript and looks at one still frame of your video and tells the team&rsquo;s lead whether it sees anything to check before posting. It decides nothing: a person still approves and posts every video. The provider processes the text and the frame only on our behalf and does not receive your name or email.</li>
        <li><b>Messages on a team&rsquo;s board</b>, if you are on a team: what you write there, shown with your name to the other people on that team. When a team lead mentions you, we email you once about it; you can switch those emails off under About you.</li>
        <li><b>An upload goal and, if you add it, a phone number</b>, both chosen by you on your dashboard. The goal (how often you mean to send a video) is used to email you a reminder when the next one is nearly due; the leads of your teams and site administrators can see your goal, when you last sent a video, and your phone number, so they can encourage you. You can change or remove both at any time.</li>
        <li><b>A team&rsquo;s Instagram numbers</b> (followers, recent posts with their likes and comments, and reach and views when the account allowed it), fetched with the team&rsquo;s connection and shown only to the people on that team.</li>
        <li><b>A team&rsquo;s form page</b> (an address such as assignedtolabor.org/philippines, linked from the team&rsquo;s social media). The form shown there, for people who would like to meet with missionaries, is not ours: it is run by the organisation named on the form (today Gathering Israel, through Google Forms), and what you type into it goes to them under their privacy policy, never to us. We only count how many times the page was opened, per day, with nothing about who opened it.</li>
        <li><b>What a team&rsquo;s channel has led to</b>: totals (how many people asked to meet missionaries, how many were baptized) and short stories that the team&rsquo;s leads enter, shown only to the people on that team. The totals may instead be read from a sheet of totals per channel that the organisation running the forms shares with us; it holds numbers only. We do not receive the names or contact details of people who filled in a form; a story holds only what a lead chose to write.</li>
        <li><b>Basic technical data</b> needed to run the service, such as the time of your upload and standard server logs.</li>
      </ul>
      <h2>How we use it</h2>
      <ul>
        <li>Volunteer leads of the team your video goes to watch your video and decide whether to share it.</li>
        <li>If your video is approved, it is posted publicly on that team&rsquo;s social media accounts. By submitting, you agree to that.</li>
        <li>A video from someone aged 13 to 17 is not shown to be approved or posted until a parent or guardian has agreed. The parent can say no, which withdraws the video and deletes its file at once, and can take a yes back later from the same link.</li>
        <li>You can take a video back from My videos. Before it is posted, it is withdrawn at once and its file deleted. After it is posted, the team&rsquo;s lead is asked to delete the post, and we email you when that is done; copies other people have already saved or shared are beyond our reach.</li>
        <li>We use your email only to let you sign in and to tell you what happened to your video. We do not sell or rent your information.</li>
        <li>Site administrators read team lead applications and watch the application video to decide who leads a team. They may contact you by email or phone about your application. An application video is never posted.</li>
      </ul>
      <h2>How long we keep it</h2>
      <p>The original video file is deleted from our servers about seven days after it is posted or declined. A record that it existed, including the script text, stays so reviewers can see history. A team lead application video is deleted about thirty days after the decision; the answers stay with the record of the decision. You can ask us to delete your account and records at any time, including a team&rsquo;s Instagram connection: email the address below from the account&rsquo;s email and we delete it within a few days.</p>
      <h2>Who can see it</h2>
      <p>Videos are private while under review. Only you, the leads of your team, and site administrators can view them. Team lead applications are visible only to you and to site administrators. Our data is stored with Supabase and the site is hosted on Vercel.</p>
      <h2>Contact</h2>
      <p>Questions or deletion requests: <a href="mailto:landoncope@gmail.com" className="text-accent underline">landoncope@gmail.com</a>.</p>
    </LegalPage>
  );
}

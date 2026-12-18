import type { Metadata } from "next";
import Link from "next/link";
import Nav from "@/components/Nav";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import ProfileCard from "../ProfileCard";

export const metadata: Metadata = { title: "Your details" };

/**
 * Your details: name, phone, Instagram handle and the mention emails. It was the "About
 * you" card on the dashboard until 2026-12-18, when Travis's sketch left the dashboard
 * with the streak, the team and the bulletin board only.
 */
export default async function ProfilePage() {
  const viewer = await requireUser("/my/profile");
  const supabase = await createClient();
  const { count } = await supabase.from("area_members").select("area_id", { count: "exact", head: true }).eq("user_id", viewer.userId);
  const profile = viewer.profile;
  return (
    <>
      <Nav current="my" />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8">
        <Link href="/my" className="text-sm text-accent">‹ Dashboard</Link>
        <h1 className="mt-2 text-3xl uppercase">Your details</h1>
        <div className="mt-5">
          <ProfileCard name={profile?.display_name ?? ""} phone={profile?.phone ?? ""} email={viewer.email} instagram={profile?.instagram_handle ?? ""} mentionEmails={profile?.mention_emails ?? true} onTeam={(count ?? 0) > 0 || viewer.managedAreaIds.length > 0} />
        </div>
      </main>
    </>
  );
}

"use server";

import { revalidatePath } from "next/cache";
import { requireManager } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

/**
 * A lead's door into parental consent (2026-12-18): "this person looks under 18". The
 * uploader gave an adult birth date (or sent the video before birth dates were asked)
 * and the lead doubts it: the video moves to "waiting for a parent's permission", where
 * nobody can approve or post it, and the uploader is emailed to add a parent's address
 * from My videos. The same people can undo it. The database functions check who may
 * (the team's leads and admins) and do the work: consent_flag, consent_unflag.
 */
export async function flagMinor(videoId: string) {
  await requireManager(`/review/${videoId}`);
  const supabase = await createClient();
  const { error } = await supabase.rpc("consent_flag", { vid: videoId });
  if (error) return { error: error.message };
  for (const p of ["/review", `/review/${videoId}`, "/my/videos"]) revalidatePath(p);
  return { ok: true };
}

export async function unflagMinor(videoId: string) {
  await requireManager(`/review/${videoId}`);
  const supabase = await createClient();
  const { error } = await supabase.rpc("consent_unflag", { vid: videoId });
  if (error) return { error: error.message };
  for (const p of ["/review", `/review/${videoId}`, "/my/videos"]) revalidatePath(p);
  return { ok: true };
}

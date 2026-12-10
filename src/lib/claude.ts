import Anthropic from "@anthropic-ai/sdk";

/**
 * The one Claude client (server-only): the caption drafts (src/lib/captions.ts) and the
 * AI lead's recommendations (src/lib/ai-review.ts) both call through it. ANTHROPIC_BASE
 * points it at the mock (scripts/dev/captions-mock.mjs). No retries inside a call: the
 * crons run every couple of minutes and decide themselves what a failure counts as.
 */
export const CLAUDE_BASE = (process.env.ANTHROPIC_BASE ?? "https://api.anthropic.com").replace(/\/$/, "");

export function claude(timeoutMs = 90_000): Anthropic | null {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return null;
  return new Anthropic({
    apiKey: key,
    baseURL: CLAUDE_BASE,
    maxRetries: 0,
    timeout: timeoutMs,
    // An organization-level key must name the workspace to bill; a workspace-scoped key needs nothing.
    defaultHeaders: process.env.ANTHROPIC_WORKSPACE_ID ? { "anthropic-workspace-id": process.env.ANTHROPIC_WORKSPACE_ID } : undefined,
  });
}

/**
 * What a failed call means for the video it was about. "stop": the account or the
 * service is the problem (key, workspace, credit, rate limit, outage, no answer), so
 * nothing is counted against the video and the sweep ends. "retry": our request for
 * this video was refused (a 400 that is not about the key or the workspace; seen live
 * 2026-10-15: an organization-level key without anthropic-workspace-id is a 400 too).
 */
export function claudeFailure(e: unknown): { message: string; kind: "stop" | "retry"; status?: number } {
  if (e instanceof Anthropic.APIConnectionError) return { message: `Claude did not answer: ${e.message}`, kind: "stop" };
  if (e instanceof Anthropic.APIError) {
    const body = e.error as { error?: { type?: string; message?: string } } | undefined;
    const type = body?.error?.type;
    const text = body?.error?.message ?? e.message;
    const ours = e instanceof Anthropic.BadRequestError && !/api key|workspace|authentication|credit|billing/i.test(text);
    return { message: `Claude: ${type ? `${type}: ` : ""}${text}`, kind: ours ? "retry" : "stop", status: e.status };
  }
  return { message: `Claude: ${e instanceof Error ? e.message : String(e)}`, kind: "stop" };
}

/** The text of an answer (thinking blocks and the like left out). */
export function answerText(content: { type: string; text?: string }[]): string {
  return content.filter((c) => c.type === "text" && typeof c.text === "string").map((c) => c.text).join("\n");
}

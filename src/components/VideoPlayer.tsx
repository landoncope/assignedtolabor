"use client";

import { useEffect, useRef, useState } from "react";
import { CAPTION_BOTTOM, CAPTION_PAD, CAPTION_SIDE, captionEm, captionFont, HEADLINE_SECONDS, HEADLINE_SHADOW } from "@/lib/caption-ass";
import { cueAt, type Cue } from "@/lib/caption-cues";
import { FONT_METRICS, type FontKey } from "@/lib/font-metrics";
import { headlineLayout } from "@/lib/headline";
import { overlaySans, overlayTitle } from "./overlay-fonts";

/** The captions and headline to preview over the picture, as the render will draw them. `lang` is the transcript's language (it picks the caption font). */
export type Overlay = { cues: Cue[]; headline: string | null; lang?: string | null };

/** The render's fonts in the browser. Chinese, Japanese and Korean use the device's own bold sans: Noto Sans TC is 6 MB. */
const FAMILY: Record<FontKey, string> = {
  sans: overlaySans.style.fontFamily,
  title: overlayTitle.style.fontFamily,
  cjk: '"Noto Sans TC", "PingFang TC", "Hiragino Sans", "Microsoft JhengHei", "Noto Sans CJK TC", sans-serif',
};
const WEIGHT: Record<FontKey, number> = { sans: 700, title: 900, cjk: 700 };

/**
 * Plays a private video through a short-lived signed URL fetched from our API.
 * `endpoint` names a different source than a testimony, e.g. a team lead
 * application's video (`/api/lead-applications/<id>/playback-url`).
 * `overlay` (2026-11-01) previews the captions and headline the render step draws into
 * the posted file: the words at the moment they are said, placed as in the rendered video.
 */
export default function VideoPlayer({ videoId, poster, endpoint, overlay }: { videoId: string; poster?: string | null; endpoint?: string; overlay?: Overlay | null }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState("");
  const source = endpoint ?? `/api/videos/${videoId}/playback-url`;
  useEffect(() => {
    let cancelled = false;
    fetch(source)
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error ?? "Could not load video");
        if (!cancelled) setUrl(j.url);
      })
      .catch((e) => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; };
  }, [source]);
  if (error) return <div className="flex aspect-[9/16] max-h-[60vh] items-center justify-center rounded-xl bg-neutral-900 p-4 text-center text-sm text-neutral-400">{error}</div>;
  const video = <video src={url ?? undefined} poster={poster ?? undefined} controls playsInline className="max-h-[60vh] w-full rounded-xl bg-black" />;
  if (!overlay || (overlay.cues.length === 0 && !overlay.headline)) return video;
  return <WithOverlay overlay={overlay}>{video}</WithOverlay>;
}

/**
 * Finds where the picture sits inside the <video> box (it is letterboxed when the box and
 * the picture differ in shape) and draws the current cue and the headline over it as the
 * render does (src/lib/caption-ass.ts). The headline comes from the same layout the
 * render uses (src/lib/headline.ts), drawn as SVG text in the same fonts at the same
 * baselines; the caption is the render's font and size in a half-black box that ends at
 * 82% of the height (the browser breaks its lines, so a break can differ from the file's).
 */
function WithOverlay({ overlay, children }: { overlay: Overlay; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [t, setT] = useState(0);
  /** The picture's place in the page (CSS pixels) and its own size (frame pixels). */
  const [rect, setRect] = useState<{ left: number; top: number; width: number; height: number; vw: number; vh: number } | null>(null);
  useEffect(() => {
    const el = box.current?.querySelector("video");
    if (!el) return;
    const onTime = () => setT(el.currentTime);
    const measure = () => {
      const vw = el.videoWidth, vh = el.videoHeight;
      if (!vw || !vh) return setRect(null);
      const scale = Math.min(el.clientWidth / vw, el.clientHeight / vh);
      const width = vw * scale, height = vh * scale;
      setRect({ left: (el.clientWidth - width) / 2 + el.offsetLeft, top: (el.clientHeight - height) / 2 + el.offsetTop, width, height, vw, vh });
    };
    el.addEventListener("timeupdate", onTime); el.addEventListener("seeking", onTime); el.addEventListener("loadedmetadata", measure);
    const ro = new ResizeObserver(measure); ro.observe(el);
    measure();
    return () => { el.removeEventListener("timeupdate", onTime); el.removeEventListener("seeking", onTime); el.removeEventListener("loadedmetadata", measure); ro.disconnect(); };
  }, [overlay]);
  const cue = cueAt(overlay.cues, t);
  // k: CSS pixels for one pixel of the 1080-wide frame the look is specified on.
  const k = rect ? rect.width / 1080 : 0;
  const layout = rect && (HEADLINE_SECONDS === null || t < HEADLINE_SECONDS) ? headlineLayout(overlay.headline, rect.vw, rect.vh) : null;
  const cf = captionFont(overlay.lang);
  const ring = CAPTION_PAD * k;
  const captionStyle: React.CSSProperties = {
    fontFamily: FAMILY[cf], fontWeight: 700, fontKerning: "none", fontSize: captionEm(cf) * k, lineHeight: FONT_METRICS[cf].line / FONT_METRICS[cf].upm,
    padding: ring, maxWidth: (1080 - 2 * CAPTION_SIDE + 2 * CAPTION_PAD) * k, background: "rgba(0,0,0,0.5)", color: "#fff", textAlign: "center", textWrap: "balance",
    // libass draws the outline (as wide as the box's padding) around the letters as well as the box.
    textShadow: [1, 0.55].flatMap((f) => Array.from({ length: 16 }, (_, i) => `${(Math.cos((i * Math.PI) / 8) * ring * f).toFixed(2)}px ${(Math.sin((i * Math.PI) / 8) * ring * f).toFixed(2)}px 0 #000`)).join(", "),
  };
  // The render's two dark layers (a border, blurred, under the letters) as CSS drop shadows: close, not the same pixels.
  const shadow = (s: { blur: number; alpha: string; dy: number; border: number }, spread = 0.6) => `drop-shadow(0 ${(s.dy * k).toFixed(2)}px ${((s.blur + s.border) * spread * k).toFixed(2)}px rgba(0,0,0,${(1 - parseInt(s.alpha, 16) / 255).toFixed(2)}))`;
  return (
    <div ref={box} className="relative">
      {children}
      {rect && (
        <div className="pointer-events-none absolute" style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }} aria-hidden="true" data-overlay>
          {layout && (
            <svg viewBox={`0 0 ${rect.vw} ${rect.vh}`} width="100%" height="100%" className="absolute inset-0" style={{ filter: `${shadow(HEADLINE_SHADOW.edge, 0.25)} ${shadow(HEADLINE_SHADOW.edge)} ${shadow(HEADLINE_SHADOW.cloud)}`, overflow: "visible" }} data-headline>
              {layout.lines.map((l, i) => (
                <text key={i} x={l.x + l.spacing / 2} y={l.baseline} textAnchor="middle" fontSize={l.em} letterSpacing={l.spacing} fill={l.color === "cream" ? "#F4EEDF" : "#FFFFFF"} style={{ fontFamily: FAMILY[l.font], fontWeight: WEIGHT[l.font], fontKerning: "none" }} data-line={l.font}>{l.text}</text>
              ))}
            </svg>
          )}
          {cue && <div className="absolute left-0 right-0 flex justify-center" style={{ bottom: rect.height * CAPTION_BOTTOM - ring }}><div style={captionStyle} data-cue>{cue.text}</div></div>}
          <div className="absolute right-1 top-1 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-medium text-white/80">Preview</div>
        </div>
      )}
    </div>
  );
}

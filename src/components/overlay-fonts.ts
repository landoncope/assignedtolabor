import localFont from "next/font/local";

/**
 * The fonts the render step draws with (the very files in assets/fonts), for the preview
 * over the player on the review page. Not preloaded: the browser fetches one only when
 * a preview actually shows text in it.
 */
export const overlaySans = localFont({ src: "../../assets/fonts/Montserrat-Bold.ttf", weight: "700", style: "normal", display: "swap", preload: false, adjustFontFallback: false, fallback: ["system-ui", "sans-serif"] });
export const overlayTitle = localFont({ src: "../../assets/fonts/BodoniModa-Black.ttf", weight: "900", style: "normal", display: "swap", preload: false, adjustFontFallback: false, fallback: ["Didot", "Bodoni MT", "Georgia", "serif"] });

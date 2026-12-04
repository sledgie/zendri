import type { DesktopApi } from "./desktop-api";

/**
 * The Electron preload API, or null when Live Translate runs in an ordinary browser
 * (a remote family device). Components branch on `isDesktop` instead of probing Electron.
 */
export const desktop: DesktopApi | null = typeof window !== "undefined" && window.liveTranslate?.isDesktop ? window.liveTranslate : null;
export const isDesktop = desktop !== null;

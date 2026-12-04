import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AlertTriangle, ExternalLink, Globe, RefreshCw, ShieldAlert } from "lucide-react";
import { useApp } from "../../state/AppContext";
import { desktop } from "../../platform/desktop";
import { useOverlayOpen } from "../../platform/overlays";
import { NEW_TAB, displayUrl, hostOf } from "../../data/web";
import { Button } from "../../components/ui/primitives";
import { NewTabPage } from "./sites/ContentSites";

/**
 * The page area of the active tab.
 *  - Desktop: an empty box whose position is sent to the Browser Manager, which draws the real
 *    Chromium view exactly on top of it. While a menu or dialog is open the view is hidden and a
 *    still image of the page stands in, so React overlays stay visible.
 *  - Remote web: a sandboxed iframe (works only for sites that allow being embedded).
 */
export function BrowserViewport({ fill = false }: { fill?: boolean }) {
  const app = useApp();
  const tab = app.activeTab;

  if (tab.url === NEW_TAB && !tab.native) {
    return (
      <div key={tab.id} className="anim-fade-in flex min-h-0 flex-1 flex-col overflow-hidden">
        <NewTabPage />
      </div>
    );
  }
  if (tab.error) return <ErrorView />;
  return desktop ? <NativeView fill={fill} /> : <FrameView key={`${tab.id}-${tab.pendingUrl ?? ""}`} />;
}

function NativeView({ fill }: { fill: boolean }) {
  const app = useApp();
  const tab = app.activeTab;
  const ref = useRef<HTMLDivElement>(null);
  const overlayOpen = useOverlayOpen();
  const [still, setStill] = useState<string | null>(null);

  // Freeze-frame while something covers the browser.
  useEffect(() => {
    if (!desktop || !overlayOpen) {
      setStill(null);
      return;
    }
    let alive = true;
    void desktop.browser.capture(tab.id).then((img) => alive && setStill(img)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [overlayOpen, tab.id]);

  // Report our rectangle to the Browser Manager whenever it changes.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !desktop) return;
    const api = desktop;
    let frame = 0;
    const send = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        void api.browser.setBounds({ x: r.left, y: r.top, width: r.width, height: r.height }, overlayOpen).catch(() => {});
      });
    };
    send();
    const ro = new ResizeObserver(send);
    ro.observe(el);
    ro.observe(document.documentElement);
    window.addEventListener("resize", send);
    // Layout transitions (panel collapse) move the box without resizing it.
    const t = window.setInterval(send, 500);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      window.removeEventListener("resize", send);
      window.clearInterval(t);
    };
  }, [overlayOpen, tab.id, fill]);

  // Leaving the browser page hides the view.
  useEffect(
    () => () => {
      void desktop?.browser.setBounds({ x: 0, y: 0, width: 0, height: 0 }, true).catch(() => {});
    },
    [],
  );

  return (
    <div ref={ref} className="relative min-h-0 flex-1 bg-canvas" data-testid="browser-viewport">
      {still && <img src={still} alt="" className="absolute inset-0 size-full object-fill" draggable={false} />}
      {!still && tab.loading && (
        <div className="absolute inset-0 flex items-center justify-center gap-3 text-[12.5px] text-ink-2">
          <span className="size-4 rounded-full border-2 border-accent/25 border-t-accent anim-spin" />
          Loading <span className="font-medium text-ink">{displayUrl(tab.pendingUrl ?? tab.url)}</span>…
        </div>
      )}
    </div>
  );
}

function FrameView() {
  const app = useApp();
  const tab = app.activeTab;
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    setSlow(false);
    if (!tab.loading) return;
    const t = window.setTimeout(() => setSlow(true), 8000);
    return () => window.clearTimeout(t);
  }, [tab.url, tab.loading]);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col bg-canvas" data-testid="browser-viewport">
      <div className="flex shrink-0 items-center gap-2 border-b border-stroke bg-gold/8 px-3 py-1.5 text-[11.5px] text-ink-2">
        <ShieldAlert className="size-3.5 shrink-0 text-gold" strokeWidth={2} />
        <span className="min-w-0 flex-1 truncate">
          Remote web view: many sites (including most video sites) refuse to be shown inside another page and will appear blank. Use the
          Live Translate desktop app on the Family Cloud computer for full browsing.
        </span>
        <a href={tab.url} target="_blank" rel="noopener noreferrer" className="flex shrink-0 items-center gap-1 font-semibold text-accent hover:underline">
          Open in a new browser tab <ExternalLink className="size-3" />
        </a>
      </div>
      <iframe
        title={tab.title || hostOf(tab.url)}
        src={tab.url}
        // The site keeps its own origin, which is cross-origin to the app, so it can't reach Live Translate.
        sandbox="allow-scripts allow-forms allow-popups allow-presentation allow-same-origin"
        referrerPolicy="strict-origin-when-cross-origin"
        // No "fullscreen": a remote page must not take over the screen; use Expand video instead.
        allow="autoplay; picture-in-picture"
        onLoad={() => app.markFrameLoaded(tab.id)}
        className="min-h-0 w-full flex-1 border-0 bg-white"
      />
      {tab.loading && (
        <div className="pointer-events-none absolute inset-x-0 top-9 flex justify-center">
          <span className="mt-3 flex items-center gap-2 rounded-full bg-panel/95 px-3 py-1.5 text-[12px] text-ink-2 shadow-lg">
            <span className="size-3.5 rounded-full border-2 border-accent/25 border-t-accent anim-spin" />
            {slow ? "Still loading… the site may be blocking embedding." : `Loading ${displayUrl(tab.url)}…`}
          </span>
        </div>
      )}
    </div>
  );
}

const FRIENDLY: Record<number, string> = {
  [-105]: "The address couldn't be found. Check the spelling, or the site may be down.",
  [-106]: "This computer appears to be offline.",
  [-102]: "The site refused the connection.",
  [-118]: "The site took too long to respond.",
  [-109]: "The address can't be reached.",
  [-200]: "The site's security certificate isn't valid.",
  [-201]: "The site's security certificate has expired.",
  [-202]: "The site's security certificate isn't trusted.",
  [-1000]: "The page stopped working.",
};

function ErrorView() {
  const app = useApp();
  const tab = app.activeTab;
  const err = tab.error!;
  const cert = err.code <= -200 && err.code > -300;
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center bg-canvas p-6" data-testid="browser-error">
      <div className="max-w-md text-center">
        <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-warn/12 text-warn">
          {cert ? <ShieldAlert className="size-6" /> : err.code === -106 ? <Globe className="size-6" /> : <AlertTriangle className="size-6" />}
        </span>
        <h2 className="mt-4 text-[17px] font-semibold text-ink">Can't open {hostOf(err.url) || "this page"}</h2>
        <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-2">{FRIENDLY[err.code] ?? err.description}</p>
        <p className="mono mt-1 text-[11px] text-ink-3">
          {err.description} ({err.code})
        </p>
        <div className="mt-5 flex justify-center gap-2">
          <Button variant="primary" size="sm" icon={RefreshCw} onClick={() => app.reloadTab(tab.id)}>
            Try again
          </Button>
          <Button variant="secondary" size="sm" onClick={() => app.navigateTab(tab.id, NEW_TAB)}>
            New tab page
          </Button>
        </div>
      </div>
    </div>
  );
}

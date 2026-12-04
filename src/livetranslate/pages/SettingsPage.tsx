import { useState, type ReactNode } from "react";
import { Captions, Globe, Languages, Server, ShieldCheck, SlidersHorizontal, Star, Trash2, Plus, Activity, Cpu, MemoryStick, HardDrive, Timer, Users, Wifi, RotateCcw, Check } from "lucide-react";
import type { LangCode, LayoutPreset, PermissionKey, PermissionValue, Preferences, TranslationMode } from "../types";
import { useApp, LAYOUT_PRESETS } from "../state/AppContext";
import { useSession } from "../state/SessionContext";
import { useSystemStats, pct, gb } from "../hooks/useSystemStats";
import { useBackend } from "../state/BackendContext";
import { isDesktop } from "../platform/desktop";
import { LANGUAGES } from "../data/languages";
import { SEARCH_ENGINES, displayUrl, normalizeInput, pageTitle, type SearchEngineId } from "../data/web";
import { fmtRelative } from "../lib/format";
import { cn } from "../utils/cn";
import { Badge, Button, IconButton, LangBadge, ProgressBar, Segmented, SettingRow, SectionTitle, Slider, Switch } from "../components/ui/primitives";
import { LanguageSelect } from "../components/ui/LanguageSelect";
import { Select } from "../components/ui/Popover";
import { Sparkline } from "../components/ui/Sparkline";
import { MODE_OPTIONS } from "../components/player/VideoPlayer";
import { Subtitles } from "lucide-react";

type SectionId = "general" | "browser" | "subtitles" | "translation" | "privacy" | "server";

const SECTIONS: { id: SectionId; label: string; icon: typeof Globe; desc: string }[] = [
  { id: "general", label: "General", icon: SlidersHorizontal, desc: "Appearance, layout and startup" },
  { id: "browser", label: "Browser", icon: Globe, desc: "Homepage, search, bookmarks and permissions" },
  { id: "subtitles", label: "Subtitles", icon: Captions, desc: "Font, colour and position on video" },
  { id: "translation", label: "Translation", icon: Languages, desc: "Detection, languages and retention" },
  { id: "privacy", label: "Privacy", icon: ShieldCheck, desc: "Audio capture, indicators and history" },
  { id: "server", label: "Server", icon: Server, desc: "Connection and live server status" },
];

export function SettingsPage() {
  const [section, setSection] = useState<SectionId>("general");
  const meta = SECTIONS.find((s) => s.id === section)!;

  return (
    <div className="flex min-h-0 flex-1">
      <nav className="flex w-[212px] shrink-0 flex-col gap-0.5 border-r border-stroke bg-mica/50 p-2.5" aria-label="Settings sections">
        <p className="px-2.5 pb-1.5 pt-1 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-3">Settings</p>
        {SECTIONS.map((s) => {
          const active = s.id === section;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setSection(s.id)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-left text-[12.5px] font-medium transition-colors",
                active ? "bg-accent/12 text-ink" : "text-ink-2 hover:bg-hover hover:text-ink",
              )}
            >
              {active && <span className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-accent" />}
              <s.icon className={cn("size-4", active && "text-accent")} strokeWidth={1.9} />
              {s.label}
            </button>
          );
        })}
        <div className="mt-auto rounded-lg bg-well/60 p-2.5 text-[11px] leading-relaxed text-ink-3">
          Changes save automatically to this device.
        </div>
      </nav>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[780px] space-y-6 p-6 anim-slide-up" key={section}>
          <div>
            <h2 className="text-[18px] font-semibold tracking-tight text-ink">{meta.label}</h2>
            <p className="mt-0.5 text-[12.5px] text-ink-3">{meta.desc}</p>
          </div>
          {section === "general" && <GeneralSection />}
          {section === "browser" && <BrowserSection />}
          {section === "subtitles" && <SubtitlesSection />}
          {section === "translation" && <TranslationSection />}
          {section === "privacy" && <PrivacySection />}
          {section === "server" && <ServerSection />}
        </div>
      </div>
    </div>
  );
}

function Card({ title, description, children, actions }: { title: string; description?: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="rounded-xl border border-stroke bg-panel p-5">
      <SectionTitle title={title} description={description} actions={actions} className="mb-1" />
      <div className="mt-3">{children}</div>
    </section>
  );
}

/* ───────────────────────── General ───────────────────────── */

function GeneralSection() {
  const app = useApp();
  const g = app.prefs.general;
  const accents: { id: Preferences["general"]["accent"]; color: string; label: string }[] = [
    { id: "teal", color: "#4fd1c0", label: "Jade teal" },
    { id: "gold", color: "#e9b96a", label: "Kintsugi gold" },
    { id: "indigo", color: "#8ea2ff", label: "Indigo" },
  ];
  return (
    <>
      <Card title="Appearance" description="How Live Translate looks on this device.">
        <SettingRow title="Theme" description="Dark is designed for watching video. System follows your Windows setting.">
          <Segmented
            size="sm"
            ariaLabel="Theme"
            value={g.theme}
            onChange={(v) => app.updatePrefs("general", { theme: v })}
            options={[
              { value: "dark", label: "Dark" },
              { value: "light", label: "Light" },
              { value: "system", label: "System" },
            ]}
          />
        </SettingRow>
        <SettingRow title="Accent colour" description="Used for active states, progress and primary actions.">
          <div className="flex items-center gap-2">
            {accents.map((a) => (
              <button
                key={a.id}
                type="button"
                title={a.label}
                aria-label={`${a.label} accent`}
                aria-pressed={g.accent === a.id}
                onClick={() => app.updatePrefs("general", { accent: a.id })}
                className={cn("flex size-7 items-center justify-center rounded-full ring-2 ring-offset-2 ring-offset-panel transition-all", g.accent === a.id ? "ring-[color:var(--color-ink)]/60" : "ring-transparent hover:scale-110")}
                style={{ background: a.color }}
              >
                {g.accent === a.id && <Check className="size-3.5 text-black/70" strokeWidth={3} />}
              </button>
            ))}
          </div>
        </SettingRow>
        <SettingRow title="Reduce motion" description="Turns off most animations and transitions.">
          <Switch checked={g.reduceMotion} onChange={(v) => app.updatePrefs("general", { reduceMotion: v })} label="Reduce motion" />
        </SettingRow>
        <SettingRow title="Expanded sidebar" description="Show labels in the navigation sidebar. Ctrl+B toggles it at any time.">
          <Switch checked={g.sidebarExpanded} onChange={(v) => app.updatePrefs("general", { sidebarExpanded: v })} label="Expanded sidebar" />
        </SettingRow>
      </Card>

      <Card title="Workspace & translation defaults" description="Starting point for new sessions and layouts.">
        <SettingRow title="Default workspace layout" description="Used by Reset layout and when the browser workspace first opens.">
          <Select<LayoutPreset>
            label="Default layout"
            width={200}
            size="md"
            value={g.defaultLayout}
            onChange={(v) => app.updatePrefs("general", { defaultLayout: v })}
            options={[
              { value: "browser-focus", label: "Browser Focus" },
              { value: "split", label: "Split View" },
              { value: "transcript", label: "Browser + Transcript" },
            ]}
          />
        </SettingRow>
        <SettingRow title="Default subtitle mode" description="How subtitles appear in new sessions.">
          <Select<TranslationMode>
            label="Default subtitle mode"
            width={200}
            value={g.defaultMode}
            onChange={(v) => app.updatePrefs("general", { defaultMode: v })}
            options={MODE_OPTIONS.map((m) => ({ value: m.value, label: m.label }))}
          />
        </SettingRow>
        <SettingRow title="Default target language" description="Subtitles are translated into this language.">
          <div className="w-[220px]">
            <LanguageSelect label="Default target language" value={g.defaultTarget} onChange={(c: LangCode) => app.updatePrefs("general", { defaultTarget: c })} />
          </div>
        </SettingRow>
        <SettingRow title="Startup" description="The page Live Translate opens on.">
          <Select<Preferences["general"]["startup"]>
            label="Startup page"
            width={200}
            value={g.startup}
            onChange={(v) => app.updatePrefs("general", { startup: v })}
            options={[
              { value: "overview", label: "Overview" },
              { value: "last", label: "Last page I used" },
              { value: "translator", label: "Live Translator" },
            ]}
          />
        </SettingRow>
        <div className="flex flex-wrap gap-2 pt-3">
          <Button size="sm" variant="secondary" icon={RotateCcw} onClick={() => { app.resetLayout(); app.toast("Default workspace layout restored", "success"); }}>
            Restore default layout
          </Button>
          <Button
            size="sm"
            variant="danger"
            onClick={async () => {
              const ok = await app.confirm({ title: "Reset all settings?", message: "Appearance, subtitle style, browser and privacy options return to their defaults. History and bookmarks are kept.", confirmLabel: "Reset settings", danger: true });
              if (ok) {
                app.resetPrefs();
                app.toast("Settings restored to defaults", "info");
              }
            }}
          >
            Reset all settings
          </Button>
        </div>
      </Card>
    </>
  );
}

/* ───────────────────────── Browser ───────────────────────── */

function BrowserSection() {
  const app = useApp();
  const b = app.prefs.browser;
  const [home, setHome] = useState(b.homepage);
  const [newBm, setNewBm] = useState("");
  const current = app.activeTab;
  const perms: { key: PermissionKey; label: string; hint: string; prefKey: keyof Preferences["browser"] }[] = [
    { key: "audio", label: "Tab audio capture", hint: "Asked before any live translation captures a tab", prefKey: "defaultAudio" },
    { key: "autoplay", label: "Autoplay with sound", hint: "Whether pages may start videos on their own", prefKey: "defaultAutoplay" },
    { key: "notifications", label: "Notifications", hint: "Alerts from websites", prefKey: "defaultNotifications" },
    { key: "camera", label: "Camera", hint: "Not used by Live Translate", prefKey: "defaultCamera" },
  ];
  const permOptions: { value: PermissionValue; label: string }[] = [
    { value: "ask", label: "Ask" },
    { value: "allow", label: "Allow" },
    { value: "block", label: "Block" },
  ];

  return (
    <>
      <Card title="Start & search">
        <SettingRow title="Homepage" description="Opened by the Home button in the browser toolbar." stack>
          <div className="flex w-full gap-2">
            <input
              value={home}
              onChange={(e) => setHome(e.target.value)}
              aria-label="Homepage address"
              className="h-8 min-w-0 flex-1 rounded-lg border border-stroke bg-well px-3 text-[12.5px] text-ink outline-none focus:border-accent/60"
            />
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                const url = normalizeInput(home, b.searchEngine as SearchEngineId);
                app.updatePrefs("browser", { homepage: url });
                setHome(url);
                app.toast("Homepage saved", "success");
              }}
            >
              Save
            </Button>
          </div>
        </SettingRow>
        <SettingRow title="Default search engine" description="Used when you type a search in the address bar.">
          <Select<SearchEngineId>
            label="Search engine"
            width={200}
            value={b.searchEngine as SearchEngineId}
            onChange={(v) => app.updatePrefs("browser", { searchEngine: v })}
            options={(Object.keys(SEARCH_ENGINES) as SearchEngineId[]).map((k) => ({ value: k, label: SEARCH_ENGINES[k].name }))}
          />
        </SettingRow>
        <SettingRow title="Open links in a new tab" description="Links you click in a page open next to the current tab.">
          <Switch checked={b.openLinksInNewTab} onChange={(v) => app.updatePrefs("browser", { openLinksInNewTab: v })} label="Open links in a new tab" />
        </SettingRow>
        <SettingRow title="Restore tabs on startup" description="Reopen the tabs you had when Live Translate last closed.">
          <Switch checked={b.restoreTabs} onChange={(v) => app.updatePrefs("browser", { restoreTabs: v })} label="Restore tabs" />
        </SettingRow>
        <SettingRow title="Bookmarks bar" description="Show saved bookmarks under the address bar.">
          <Switch checked={b.showBookmarksBar} onChange={(v) => app.updatePrefs("browser", { showBookmarksBar: v })} label="Show bookmarks bar" />
        </SettingRow>
      </Card>

      <Card
        title="Bookmarks"
        description={`${app.bookmarks.length} saved`}
        actions={
          <Button
            size="sm"
            variant="subtle"
            icon={Star}
            onClick={() => {
              app.addBookmark(pageTitle(current.url), current.url);
              app.toast(`Bookmarked “${pageTitle(current.url)}”`, "success");
            }}
          >
            Bookmark current page
          </Button>
        }
      >
        <ul className="divide-y divide-stroke/70 overflow-hidden rounded-lg border border-stroke">
          {app.bookmarks.length === 0 && <li className="px-3 py-6 text-center text-[12px] text-ink-3">No bookmarks. Add the page you're viewing above.</li>}
          {app.bookmarks.map((bm) => (
            <li key={bm.id} className="flex items-center gap-3 bg-well/40 px-3 py-2">
              <Star className="size-3.5 shrink-0 fill-gold text-gold" strokeWidth={1.8} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12.5px] font-medium text-ink">{bm.title}</p>
                <p className="truncate text-[11px] text-ink-3">{displayUrl(bm.url)}</p>
              </div>
              <Button size="xs" variant="ghost" onClick={() => app.navigateTab(current.id, bm.url)}>Open</Button>
              <IconButton icon={Trash2} label={`Remove ${bm.title}`} size="sm" variant="danger" onClick={() => app.removeBookmark(bm.id)} />
            </li>
          ))}
        </ul>
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!newBm.trim()) return;
            const url = normalizeInput(newBm, b.searchEngine as SearchEngineId);
            app.addBookmark(displayUrl(url) || "New bookmark", url);
            setNewBm("");
            app.toast("Bookmark added", "success");
          }}
        >
          <input
            value={newBm}
            onChange={(e) => setNewBm(e.target.value)}
            placeholder="Add a bookmark by address, e.g. kyoto-guide.org"
            aria-label="New bookmark address"
            className="h-8 min-w-0 flex-1 rounded-lg border border-stroke bg-well px-3 text-[12.5px] text-ink outline-none placeholder:text-ink-3 focus:border-accent/60"
          />
          <Button type="submit" size="sm" variant="secondary" icon={Plus}>Add</Button>
        </form>
      </Card>

      <Card title="Browsing history" description={`${app.browserHistory.length} entries${b.saveHistory ? "" : " · saving is off"}`}>
        <SettingRow title="Save browsing history" description="Keep a list of pages in the browser's history panel.">
          <Switch checked={b.saveHistory} onChange={(v) => app.updatePrefs("browser", { saveHistory: v })} label="Save browsing history" />
        </SettingRow>
        <SettingRow title="Clear browsing history" description="Removes the browser's history list. Translation history is separate.">
          <Button
            size="sm"
            variant="danger"
            disabled={app.browserHistory.length === 0}
            onClick={async () => {
              const ok = await app.confirm({ title: "Clear browsing history?", message: "The list of pages you visited in the browser will be removed.", confirmLabel: "Clear", danger: true });
              if (ok) {
                app.clearBrowserHistory();
                app.toast("Browsing history cleared", "info");
              }
            }}
          >
            Clear history
          </Button>
        </SettingRow>
      </Card>

      <Card
        title="Site permissions"
        description="Defaults for sites you haven't set yet. Each site can override these from the address bar."
        actions={
          <Button size="sm" variant="ghost" onClick={() => { app.resetPermissions(); app.toast("Site permissions reset to defaults", "info"); }}>
            Reset site overrides
          </Button>
        }
      >
        {perms.map((p) => (
          <SettingRow key={p.key} title={p.label} description={p.hint}>
            <Segmented<PermissionValue>
              size="sm"
              ariaLabel={`${p.label} default`}
              value={b[p.prefKey] as PermissionValue}
              onChange={(v) => app.updatePrefs("browser", { [p.prefKey]: v } as Partial<Preferences["browser"]>)}
              options={permOptions}
            />
          </SettingRow>
        ))}
      </Card>
    </>
  );
}

/* ───────────────────────── Subtitles ───────────────────────── */

const TEXT_SWATCHES = ["#f6f0e3", "#ffffff", "#ffe9a8", "#ffd1c7", "#c7d2ff"];
const TR_SWATCHES = ["#9af2e2", "#bff5ea", "#ffe9a8", "#b8f5a5", "#c7d2ff"];

function SubtitlesSection() {
  const app = useApp();
  const s = app.prefs.subtitles;
  const fontStyle = {
    system: "var(--font-sans)",
    serif: "'Noto Serif JP', 'Yu Mincho', Georgia, serif",
    rounded: "'Nunito', 'Segoe UI', var(--font-sans)",
    mono: "var(--font-mono)",
  }[s.font];
  const shadow = { none: "none", shadow: "0 2px 4px rgb(0 0 0 / 0.9), 0 0 14px rgb(0 0 0 / 0.55)", outline: "-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000" }[s.outline];

  return (
    <>
      <Card title="Live preview" description="Shows how subtitles will look over the video.">
        <div className="relative flex aspect-video items-end justify-center overflow-hidden rounded-lg bg-[radial-gradient(ellipse_at_top,#1e2a3a,#07090c)] p-6">
          <div
            className={cn("flex w-full flex-col items-center gap-1.5 text-center", s.position === "top" && "absolute top-4", s.position === "middle" && "absolute top-1/2 -translate-y-1/2", s.position === "bottom" && "mb-2")}
          >
            <span
              className="inline-block rounded-md px-3 py-1"
              style={{ background: `rgb(0 0 0 / ${s.bgOpacity / 100})`, color: s.textColor, fontFamily: fontStyle, fontSize: Math.min(s.fontSize, 30), fontWeight: 600, textShadow: shadow }}
            >
              こんにちは。今日は日本の文化について話します。
            </span>
            <span
              className="inline-block rounded-md px-3 py-1"
              style={{ background: `rgb(0 0 0 / ${s.bgOpacity / 100})`, color: s.translatedColor, fontFamily: fontStyle, fontSize: Math.round(Math.min(s.fontSize, 30) * 0.78), fontWeight: 600, textShadow: shadow }}
            >
              Hello. Today, we are going to talk about Japanese culture.
            </span>
          </div>
          <span className="absolute left-3 top-3 rounded bg-black/55 px-1.5 py-0.5 text-[10.5px] text-white/70">Sample line · {s.maxLines} max lines</span>
        </div>
      </Card>

      <Card title="Text">
        <SettingRow title="Font" description="Used for subtitle text on video.">
          <Select<Preferences["subtitles"]["font"]>
            label="Subtitle font"
            width={200}
            value={s.font}
            onChange={(v) => app.updatePrefs("subtitles", { font: v })}
            options={[
              { value: "system", label: "System UI (Segoe UI)" },
              { value: "serif", label: "Serif (Mincho-style)" },
              { value: "rounded", label: "Rounded" },
              { value: "mono", label: "Monospace" },
            ]}
          />
        </SettingRow>
        <SettingRow title="Font size" description="Original text. The translated line scales with it." stack>
          <div className="flex w-full items-center gap-3">
            <Slider label="Font size" min={16} max={44} value={s.fontSize} onChange={(v) => app.updatePrefs("subtitles", { fontSize: v })} className="flex-1" />
            <span className="mono w-12 text-right text-[12px] text-ink">{s.fontSize}px</span>
          </div>
        </SettingRow>
        <SettingRow title="Original text colour" description="Shown for the spoken language.">
          <Swatches value={s.textColor} options={TEXT_SWATCHES} label="Original text colour" onChange={(c) => app.updatePrefs("subtitles", { textColor: c })} />
        </SettingRow>
        <SettingRow title="Translated text colour" description="Shown for the target language.">
          <Swatches value={s.translatedColor} options={TR_SWATCHES} label="Translated text colour" onChange={(c) => app.updatePrefs("subtitles", { translatedColor: c })} />
        </SettingRow>
        <SettingRow title="Text outline or shadow" description="Keeps subtitles readable over bright scenes.">
          <Segmented<Preferences["subtitles"]["outline"]>
            size="sm"
            ariaLabel="Outline"
            value={s.outline}
            onChange={(v) => app.updatePrefs("subtitles", { outline: v })}
            options={[
              { value: "none", label: "None" },
              { value: "shadow", label: "Shadow" },
              { value: "outline", label: "Outline" },
            ]}
          />
        </SettingRow>
      </Card>

      <Card title="Placement">
        <SettingRow title="Subtitle position" description="Where subtitles sit on the video frame.">
          <Segmented<Preferences["subtitles"]["position"]>
            size="sm"
            ariaLabel="Subtitle position"
            value={s.position}
            onChange={(v) => app.updatePrefs("subtitles", { position: v })}
            options={[
              { value: "top", label: "Top" },
              { value: "middle", label: "Middle" },
              { value: "bottom", label: "Bottom" },
            ]}
          />
        </SettingRow>
        <SettingRow title="Background opacity" description="Dark box behind subtitle text." stack>
          <div className="flex w-full items-center gap-3">
            <Slider label="Background opacity" min={0} max={100} step={5} value={s.bgOpacity} onChange={(v) => app.updatePrefs("subtitles", { bgOpacity: v })} className="flex-1" />
            <span className="mono w-12 text-right text-[12px] text-ink">{s.bgOpacity}%</span>
          </div>
        </SettingRow>
        <SettingRow title="Maximum subtitle lines" description="Longer segments are shortened on screen; full text stays in the transcript.">
          <Segmented<"1" | "2" | "3">
            size="sm"
            ariaLabel="Maximum lines"
            value={String(s.maxLines) as "1" | "2" | "3"}
            onChange={(v) => app.updatePrefs("subtitles", { maxLines: Number(v) as 1 | 2 | 3 })}
            options={[
              { value: "1", label: "1" },
              { value: "2", label: "2" },
              { value: "3", label: "3" },
            ]}
          />
        </SettingRow>
      </Card>
    </>
  );
}

function Swatches({ value, options, onChange, label }: { value: string; options: string[]; onChange: (c: string) => void; label: string }) {
  return (
    <div className="flex items-center gap-1.5" role="radiogroup" aria-label={label}>
      {options.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value === c}
          aria-label={c}
          onClick={() => onChange(c)}
          className={cn("size-6 rounded-full ring-2 ring-offset-2 ring-offset-panel transition-transform hover:scale-110", value === c ? "ring-accent" : "ring-transparent")}
          style={{ background: c }}
        />
      ))}
    </div>
  );
}

/* ───────────────────────── Translation ───────────────────────── */

function TranslationSection() {
  const app = useApp();
  const t = app.prefs.translation;
  const toggleLang = (code: LangCode) => {
    const has = t.preferredLangs.includes(code);
    app.updatePrefs("translation", { preferredLangs: has ? t.preferredLangs.filter((c) => c !== code) : [...t.preferredLangs, code] });
  };
  return (
    <>
      <Card title="Detection">
        <SettingRow title="Automatic language detection" description="Identify the spoken language when a session starts. You can still choose it manually.">
          <Switch checked={t.autoDetect} onChange={(v) => app.updatePrefs("translation", { autoDetect: v })} label="Automatic language detection" />
        </SettingRow>
        <SettingRow title="Quality profile" description="Trades speed for accuracy. Simulated on the server.">
          <Segmented<Preferences["translation"]["qualityProfile"]>
            size="sm"
            ariaLabel="Quality profile"
            value={t.qualityProfile}
            onChange={(v) => app.updatePrefs("translation", { qualityProfile: v })}
            options={[
              { value: "fast", label: "Fast" },
              { value: "balanced", label: "Balanced" },
              { value: "accurate", label: "Accurate" },
            ]}
          />
        </SettingRow>
      </Card>

      <Card title="Preferred translation languages" description="Shown first in language pickers. Install models in the Language Library.">
        <div className="flex flex-wrap gap-2">
          {LANGUAGES.map((l) => {
            const on = t.preferredLangs.includes(l.code);
            const installed = app.installedModels.includes(l.code);
            return (
              <button
                key={l.code}
                type="button"
                aria-pressed={on}
                onClick={() => toggleLang(l.code)}
                className={cn(
                  "flex h-8 items-center gap-2 rounded-full border px-3 text-[12px] font-medium transition-colors",
                  on ? "border-accent/50 bg-accent/12 text-accent" : "border-stroke text-ink-2 hover:border-stroke-strong hover:text-ink",
                )}
              >
                <LangBadge code={l.code} />
                {l.name}
                {!installed && <span className="text-[10px] text-ink-3">· not installed</span>}
              </button>
            );
          })}
        </div>
      </Card>

      <Card title="Retention" description="How long Live Translate keeps results on the server.">
        <SettingRow title="Translation history" description="Subtitles and session records.">
          <Select<Preferences["translation"]["translationRetention"]>
            label="Translation retention"
            width={170}
            value={t.translationRetention}
            onChange={(v) => app.updatePrefs("translation", { translationRetention: v })}
            options={[
              { value: "7d", label: "7 days" },
              { value: "30d", label: "30 days" },
              { value: "forever", label: "Keep forever" },
            ]}
          />
        </SettingRow>
        <SettingRow title="Live transcripts" description="Text transcripts generated during sessions.">
          <Select<Preferences["translation"]["transcriptRetention"]>
            label="Transcript retention"
            width={170}
            value={t.transcriptRetention}
            onChange={(v) => app.updatePrefs("translation", { transcriptRetention: v })}
            options={[
              { value: "24h", label: "24 hours" },
              { value: "7d", label: "7 days" },
              { value: "30d", label: "30 days" },
              { value: "never", label: "Don't store" },
            ]}
          />
        </SettingRow>
      </Card>
    </>
  );
}

/* ───────────────────────── Privacy ───────────────────────── */

function PrivacySection() {
  const app = useApp();
  const p = app.prefs.privacy;
  const session = useSession();
  return (
    <>
      <div className="flex gap-3 rounded-xl border border-ok/30 bg-ok/6 p-4">
        <ShieldCheck className="mt-0.5 size-4.5 shrink-0 text-ok" strokeWidth={1.9} />
        <div className="text-[12px] leading-relaxed text-ink-2">
          <p className="font-semibold text-ink">Your choices come first</p>
          <p className="mt-0.5">Audio is only captured after you allow it. Protected (DRM) content is never captured or bypassed, and raw audio isn't kept unless you change retention below.</p>
        </div>
      </div>

      <Card title="Audio capture" description="When Live Translate may listen to a browser tab.">
        <SettingRow title="Capture permission" description="Applies to browser tabs. Per-site choices in the browser override this.">
          <Select<Preferences["privacy"]["capturePolicy"]>
            label="Capture permission"
            width={220}
            value={p.capturePolicy}
            onChange={(v) => app.updatePrefs("privacy", { capturePolicy: v })}
            options={[
              { value: "ask", label: "Ask every time" },
              { value: "trusted", label: "Allow on trusted sites" },
              { value: "never", label: "Never allow" },
            ]}
          />
        </SettingRow>
        <SettingRow title="Show capture indicator" description="A red “Tab audio” pill appears in the title bar whenever audio is being captured.">
          <Switch checked={p.showCaptureIndicator} onChange={(v) => app.updatePrefs("privacy", { showCaptureIndicator: v })} label="Show capture indicator" />
        </SettingRow>
        <SettingRow title="Current session" description={session.status === "idle" ? "No translation is running." : `Running: ${session.source?.origin ?? "unknown source"}`}>
          <Button size="sm" variant="danger" disabled={session.status === "idle"} onClick={session.stopTranslation}>
            Stop translation now
          </Button>
        </SettingRow>
      </Card>

      <Card title="Audio & transcripts" description="What is kept after a session ends.">
        <SettingRow title="Keep raw audio" description="Stage 1 never stores audio. This option previews what the server will allow.">
          <Segmented<Preferences["privacy"]["audioRetention"]>
            size="sm"
            ariaLabel="Audio retention"
            value={p.audioRetention}
            onChange={(v) => app.updatePrefs("privacy", { audioRetention: v })}
            options={[
              { value: "none", label: "Never" },
              { value: "24h", label: "24 hours" },
              { value: "7d", label: "7 days" },
            ]}
          />
        </SettingRow>
      </Card>

      <Card title="History" description="Translation sessions are private to your account.">
        <SettingRow title="Save translation history" description="Record each session so you can reopen it, view transcripts and export subtitles.">
          <Switch checked={p.keepHistory} onChange={(v) => app.updatePrefs("privacy", { keepHistory: v })} label="Save translation history" />
        </SettingRow>
        <SettingRow title="Delete all translation history" description={`${app.records.length} saved sessions. Exported files are not affected.`}>
          <Button
            size="sm"
            variant="danger"
            icon={Trash2}
            disabled={app.records.length === 0}
            onClick={async () => {
              const ok = await app.confirm({ title: "Delete all translation history?", message: "Every saved session and its transcript will be removed from this server.", confirmLabel: "Delete all", danger: true });
              if (ok) {
                app.clearRecords();
                app.toast("Translation history deleted", "info");
              }
            }}
          >
            Delete history
          </Button>
        </SettingRow>
        <SettingRow title="Subtitle drafts" description="Edits made in the Subtitle Editor that haven't been reset.">
          <Button size="sm" variant="secondary" disabled={Object.keys(app.drafts).length === 0} onClick={() => { Object.keys(app.drafts).forEach((id) => app.resetDraft(id)); app.toast("Subtitle drafts discarded", "info"); }}>
            Discard drafts
          </Button>
        </SettingRow>
      </Card>
    </>
  );
}

/* ───────────────────────── Server ───────────────────────── */

function ServerSection() {
  const app = useApp();
  const stats = useSystemStats();
  const session = useSession();
  const s = app.prefs.server;
  const backend = useBackend();
  const [testing, setTesting] = useState(false);
  const [latency, setLatency] = useState<number | null>(null);
  const vramPct = stats.gpuMemUsedGb !== null && stats.gpuMemTotalGb ? (stats.gpuMemUsedGb / stats.gpuMemTotalGb) * 100 : null;
  const status = testing || backend.status === "connecting" ? "testing" : backend.status === "connected" ? "connected" : "offline";

  const test = async () => {
    setTesting(true);
    const t0 = performance.now();
    try {
      const res = await fetch(`${backend.base}/api/health`, { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const ms = Math.round(performance.now() - t0);
      setLatency(ms);
      app.toast(`Live Translate server answered in ${ms} ms`, "success");
    } catch {
      setLatency(null);
      app.toast("The Live Translate server didn't answer. Is it running?", "warning");
    } finally {
      setTesting(false);
      backend.retry();
    }
  };

  return (
    <>
      <Card
        title="Connection"
        description="Family Cloud Server that runs transcription and translation."
        actions={
          <Badge tone={status === "connected" ? "ok" : status === "testing" ? "gold" : "danger"} dot>
            {status === "connected" ? "Connected" : status === "testing" ? "Testing…" : backend.status === "signed-out" ? "Not signed in" : "Offline"}
          </Badge>
        }
      >
        <SettingRow
          title="Server address"
          description={`${backend.lastChecked ? `Last checked ${fmtRelative(new Date(backend.lastChecked).toISOString())}` : "Not checked yet"}${latency !== null ? ` · ${latency} ms round trip` : ""}${backend.message ? ` · ${backend.message}` : ""}`}
          stack
        >
          <div className="flex w-full gap-2">
            <div className="relative min-w-0 flex-1">
              <Wifi className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-3" strokeWidth={2} />
              <input
                value={backend.base ?? ""}
                readOnly
                aria-label="Server address"
                title={isDesktop ? "Set with the LT_API_URL environment variable" : "Set at build time with VITE_LT_API_URL (or VITE_HOMEROOM_AGENT_URL + /lt)"}
                className="mono h-8 w-full rounded-lg border border-stroke bg-well pl-8 pr-3 text-[12.5px] text-ink-2 outline-none"
              />
            </div>
            <Button size="sm" variant="primary" loading={status === "testing"} onClick={() => void test()}>
              Test connection
            </Button>
          </div>
        </SettingRow>
        <SettingRow title="Connect automatically" description="Reconnect when Live Translate opens.">
          <Switch checked={s.autoConnect} onChange={(v) => app.updatePrefs("server", { autoConnect: v })} label="Connect automatically" />
        </SettingRow>
      </Card>

      <Card
        title="Live server status"
        description={stats.source === "server" ? `Real metrics from the Family Cloud Server${stats.host ? ` (${stats.host})` : ""}.` : stats.source === "desktop" ? "Server not connected: showing this computer." : "No metrics: the server isn't connected."}
      >
        <div className="grid gap-4 md:grid-cols-2">
          <Meter label="CPU" value={pct(stats.cpu)} percent={stats.cpu} icon={Cpu} />
          <Meter label={stats.gpuName ? `GPU · ${stats.gpuName}` : "GPU"} value={pct(stats.gpu)} percent={stats.gpu} icon={Activity} note={stats.gpuAvailable ? stats.gpuNote ?? "Not reported by the driver" : "No GPU metrics on this machine"} />
          <Meter label="Memory" value={gb(stats.memUsedGb, stats.memTotalGb)} percent={stats.memory} icon={MemoryStick} />
          <Meter label="GPU memory" value={gb(stats.gpuMemUsedGb, stats.gpuMemTotalGb)} percent={vramPct} icon={HardDrive} />
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2.5">
          <Figure icon={Users} label="Active translation sessions" value={stats.sessions === null ? (session.status === "idle" ? "—" : "1") : String(stats.sessions)} />
          <Figure icon={Activity} label="Active browser sessions" value={stats.browserSessions === null ? "—" : String(stats.browserSessions)} />
          <Figure icon={Timer} label="Speech engine" value={stats.speechEngineInstalled ? "Ready" : stats.speechEngineInstalled === false ? "Not installed" : "—"} />
        </div>
        {stats.gpuHistory.length > 1 && (
          <div className="mt-4 rounded-lg bg-well/60 p-3">
            <div className="mb-1 flex justify-between text-[11px] text-ink-3">
              <span>GPU load history</span>
              <span className="mono text-ink-2">{pct(stats.gpu)}</span>
            </div>
            <Sparkline values={stats.gpuHistory} className="h-14 w-full" />
          </div>
        )}
      </Card>
    </>
  );
}

function Meter({ label, value, percent, icon: Icon, note }: { label: string; value: string; percent: number | null; icon: typeof Cpu; note?: string }) {
  return (
    <div className="space-y-1.5" title={percent === null ? note ?? "Not available" : undefined}>
      <div className="flex justify-between text-[12px]">
        <span className="flex items-center gap-1.5 text-ink-2"><Icon className="size-3.5 text-ink-3" strokeWidth={2} />{label}</span>
        <span className="mono text-ink">{value}</span>
      </div>
      {percent === null ? <p className="text-[10.5px] text-ink-3">{note ?? "Not available"}</p> : <ProgressBar value={percent} tone={percent > 85 ? "live" : percent > 70 ? "warn" : "accent"} />}
    </div>
  );
}

function Figure({ icon: Icon, label, value }: { icon: typeof Cpu; label: string; value: string }) {
  return (
    <div className="rounded-lg bg-well/60 px-3 py-2.5">
      <p className="flex items-center gap-1.5 text-[11px] text-ink-3"><Icon className="size-3" strokeWidth={2} />{label}</p>
      <p className="mono mt-0.5 text-[17px] font-semibold text-ink">{value}</p>
    </div>
  );
}

export { Subtitles, Star, Check, Languages, displayUrl, PermissionValue, Timer, LAYOUT_PRESETS, LanguageSelect, Button as _Btn, normalizeInput, pageTitle, SettingRow as _SR, SectionTitle as _ST, Trash2 as _Tr, Plus as _P };

import { CheckCircle2, FileUp, Info, Loader2, LockKeyhole, TriangleAlert, X } from "lucide-react";
import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LogoMark } from "../components/shared/Logo";
import type { EditorHost } from "../pdf-editor/PdfEditor";
import { cn } from "../utils/cn";

/**
 * The standalone PDF editor at /pdfedit/: choose a PDF from this device, edit it, download it.
 * Nothing is uploaded; the file is read and written in the browser.
 */

const loadEditor = () => import("../pdf-editor/PdfEditor");
const PdfEditor = lazy(() => loadEditor().then((m) => ({ default: m.PdfEditor })));

type ToastKind = "success" | "info" | "error";
type Toast = { id: number; message: string; kind: ToastKind };
type Opened = { key: number; name: string; bytes: Uint8Array };

const isPdf = (f: File) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);

export default function App() {
  const [opened, setOpened] = useState<Opened | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const toast = useCallback((message: string, kind: ToastKind = "success") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-3), { id, message, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "error" ? 7000 : 4000);
  }, []);

  const open = useCallback(
    async (files: FileList | File[] | null | undefined) => {
      const f = files?.[0];
      if (!f) return;
      if (!isPdf(f)) return toast(`"${f.name}" isn't a PDF.`, "error");
      setOpened({ key: Date.now(), name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
    },
    [toast],
  );

  // Fetch the editor while the person is choosing a file.
  useEffect(() => {
    const t = setTimeout(() => void loadEditor().catch(() => {}), 800);
    return () => clearTimeout(t);
  }, []);

  // Drop a PDF anywhere on the start screen. Always stop the browser from opening dropped files itself.
  useEffect(() => {
    let depth = 0;
    const over = (e: DragEvent) => e.preventDefault();
    const enter = (e: DragEvent) => {
      e.preventDefault();
      if (!opened && e.dataTransfer?.types.includes("Files")) (depth++, setDragging(true));
    };
    const leave = () => {
      if (--depth <= 0) (depth = 0, setDragging(false));
    };
    const drop = (e: DragEvent) => {
      e.preventDefault();
      depth = 0;
      setDragging(false);
      if (!opened) void open(e.dataTransfer?.files);
    };
    window.addEventListener("dragover", over);
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, [opened, open]);

  const host = useMemo<EditorHost | null>(
    () =>
      opened && {
        fileName: opened.name,
        load: async () => opened.bytes,
        close: () => setOpened(null),
        toast,
      },
    [opened, toast],
  );

  return (
    <div className="min-h-dvh bg-app text-ink">
      {!opened && (
        <main className="mx-auto flex min-h-dvh max-w-2xl flex-col px-5 py-8 sm:py-14">
          <header className="flex items-center gap-2.5">
            <LogoMark />
            <span className="text-[15px] font-semibold">PDF editor</span>
          </header>

          <div className="mt-10 sm:mt-16">
            <h1 className="text-[28px] leading-tight font-semibold tracking-tight sm:text-[34px]">Edit a PDF, then download it</h1>
            <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-ink-2">
              Add text, pictures and signatures, fill in forms, highlight, add a watermark or a password, and rearrange, add or remove pages.
            </p>
          </div>

          <button
            onClick={() => input.current?.click()}
            className={cn(
              "focus-ring mt-8 flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed px-6 py-12 text-center transition-colors",
              dragging ? "border-brand bg-brand-soft" : "border-line-strong bg-surface hover:border-brand hover:bg-subtle",
            )}
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-soft text-brand">
              <FileUp size={24} />
            </span>
            <span className="text-[15px] font-semibold">{dragging ? "Drop the PDF to open it" : "Choose a PDF"}</span>
            <span className="text-[13px] text-ink-3">or drag one here</span>
          </button>
          <input
            ref={input}
            type="file"
            accept="application/pdf,.pdf"
            hidden
            onChange={(e) => {
              void open(e.currentTarget.files);
              e.currentTarget.value = "";
            }}
          />

          <p className="mt-5 flex items-start gap-2 text-[13px] leading-relaxed text-ink-3">
            <LockKeyhole size={15} className="mt-0.5 shrink-0" />
            Your PDF stays on this device. It's opened and saved in your browser and never uploaded.
          </p>
        </main>
      )}

      {host && opened && (
        <EditorBoundary key={opened.key} onClose={() => setOpened(null)}>
          <Suspense
            fallback={
              <div className="fixed inset-0 flex items-center justify-center gap-2 text-ink-2">
                <Loader2 size={18} className="spin" /> Opening the editor…
              </div>
            }
          >
            <PdfEditor host={host} />
          </Suspense>
        </EditorBoundary>
      )}

      <div className="pointer-events-none fixed right-4 bottom-6 z-[100] flex w-[360px] max-w-[calc(100vw-2rem)] flex-col gap-2" aria-live="polite">
        {toasts.map((t) => {
          const Icon = t.kind === "success" ? CheckCircle2 : t.kind === "error" ? TriangleAlert : Info;
          return (
            <div key={t.id} className="anim-pop pointer-events-auto flex items-center gap-3 rounded-xl border border-line bg-surface py-2.5 pr-2 pl-3.5 shadow-pop">
              <Icon size={18} className={cn("shrink-0", t.kind === "success" ? "text-ok" : t.kind === "error" ? "text-danger" : "text-brand")} />
              <p className="min-w-0 flex-1 text-[13px] leading-snug text-ink">{t.message}</p>
              <button onClick={() => setToasts((l) => l.filter((x) => x.id !== t.id))} aria-label="Dismiss" className="flex h-6 w-6 items-center justify-center rounded-md text-ink-3 hover:bg-subtle hover:text-ink">
                <X size={14} />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** If the editor fails to load (e.g. an old tab after an update) or crashes, say so instead of showing a blank page. */
class EditorBoundary extends Component<{ onClose: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="fixed inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="max-w-sm text-[14px]">Couldn't open the PDF editor. Reload the page and try again.</p>
        <button className="focus-ring h-9 rounded-lg border border-line-strong bg-surface px-4 text-[13.5px] hover:bg-subtle" onClick={this.props.onClose}>
          Back
        </button>
      </div>
    );
  }
}

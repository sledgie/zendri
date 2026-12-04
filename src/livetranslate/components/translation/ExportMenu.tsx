import { useCallback } from "react";
import { ChevronDown, Download } from "lucide-react";
import type { Cue, ExportFormat, LangCode } from "../../types";
import { useApp } from "../../state/AppContext";
import { buildSubtitleFile, type ExportContent } from "../../lib/subtitles";
import { useAnchoredOpen, Popover } from "../ui/Popover";
import { Button } from "../ui/primitives";

export const FORMAT_INFO: Record<ExportFormat, { label: string; ext: string; desc: string }> = {
  srt: { label: "SubRip", ext: ".srt", desc: "Most compatible · plain text timing" },
  vtt: { label: "WebVTT", ext: ".vtt", desc: "Web players and HTML5 video" },
  ass: { label: "ASS / SSA", ext: ".ass", desc: "Styled lines, positions and colours" },
};

export interface ExportArgs {
  cues: Cue[];
  title: string;
  target: LangCode;
  content: ExportContent;
  recordId?: string;
}

/**
 * Builds the subtitle file, triggers a browser download and logs the export.
 * Stage 1 writes the file locally; the server-side export lands with the backend stage.
 */
export function useExporter() {
  const { logExport, addRecordExport, toast } = useApp();
  return useCallback(
    (format: ExportFormat, args: ExportArgs) => {
      const { body, filename } = buildSubtitleFile(format, args.cues, {
        content: args.content,
        target: args.target,
        title: args.title,
      });
      const blob = new Blob([body], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      logExport({ title: args.title, format, lang: args.target, sizeKb: Math.max(0.1, Math.round((blob.size / 1024) * 10) / 10) });
      if (args.recordId) addRecordExport(args.recordId, format);
      toast(`Exported ${filename}`, "success");
      return { body, filename };
    },
    [logExport, addRecordExport, toast],
  );
}

export function ExportMenu({
  cues,
  title,
  target,
  content = "dual",
  recordId,
  disabled,
  size = "sm",
  label = "Export",
  align = "end",
  variant = "secondary",
  className,
}: {
  cues: Cue[];
  title: string;
  target: LangCode;
  content?: ExportContent;
  recordId?: string;
  disabled?: boolean;
  size?: "xs" | "sm" | "md";
  label?: string;
  align?: "start" | "end";
  variant?: "secondary" | "primary" | "ghost" | "subtle";
  className?: string;
}) {
  const { ref, open, toggle, close } = useAnchoredOpen();
  const exportFile = useExporter();
  const formats: ExportFormat[] = ["srt", "vtt", "ass"];
  const contentLabel = content === "dual" ? "dual-language" : content === "original" ? "original" : "translated";

  return (
    <>
      <Button ref={ref} variant={variant} size={size} icon={Download} iconRight={ChevronDown} disabled={disabled || cues.length === 0} onClick={toggle} className={className} aria-expanded={open}>
        {label}
      </Button>
      <Popover anchor={ref} open={open} onClose={close} align={align} width={268} role="menu" label="Export subtitles">
        <p className="px-2.5 pb-1 pt-1.5 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-ink-3">
          Export {contentLabel} · {cues.length} segments
        </p>
        {formats.map((f) => (
          <button
            key={f}
            type="button"
            role="menuitem"
            onClick={() => {
              close();
              exportFile(f, { cues, title, target, content, recordId });
            }}
            className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-hover"
          >
            <span className="mono flex h-7 w-11 shrink-0 items-center justify-center rounded-md bg-raised text-[10.5px] font-bold uppercase text-ink-2 ring-1 ring-inset ring-stroke">
              {f}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[12.5px] font-medium text-ink">
                {FORMAT_INFO[f].label} <span className="text-ink-3">{FORMAT_INFO[f].ext}</span>
              </span>
              <span className="block text-[11px] text-ink-3">{FORMAT_INFO[f].desc}</span>
            </span>
          </button>
        ))}
        <p className="px-2.5 pb-1 pt-2 text-[10.5px] text-ink-3">Generated in your browser for Stage 1.</p>
      </Popover>
    </>
  );
}

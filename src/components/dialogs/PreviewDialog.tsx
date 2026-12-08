import { AlertCircle, Download, ExternalLink, FilePen, Loader2, Share2, Star, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useApp } from "../../state/AppContext";
import type { FileItem } from "../../types";
import { supabase } from "../../lib/supabase";
import { getFileLinks, type FileLinks } from "../../lib/agent";
import { FileIcon } from "../file-cards/FileIcon";
import { Avatar } from "../shared/Avatar";
import { Button, IconButton } from "../shared/Button";
import { memberById } from "../../data/members";
import { errorMessage } from "../../utils/errorMessage";
import { formatBytes, formatModified, KIND_LABEL } from "../../utils/format";

/** Largest text file shown inline; bigger ones get a download prompt. */
const MAX_TEXT_BYTES = 1024 * 1024;

const ext = (name: string) => (name.includes(".") ? name.slice(name.lastIndexOf(".") + 1).toLowerCase() : "");
/** Text formats the browser can show; csv/json open as plain text. */
const TEXT_EXTS = ["txt", "md", "log", "csv", "json"];
/** Images browsers can't decode (shown as a download instead). */
const UNSUPPORTED_IMAGE_EXTS = ["heic", "heif", "tif", "tiff"];

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex h-full flex-col items-center justify-center gap-3 bg-subtle p-6 text-center">{children}</div>;
}

function NoPreview({ file, links, reason }: { file: FileItem; links: FileLinks | null; reason: string }) {
  return (
    <Centered>
      <FileIcon kind={file.kind} size={72} />
      <p className="text-[14px] font-semibold text-ink">{file.name}</p>
      <p className="max-w-[360px] text-[13px] text-ink-2">{reason}</p>
      {links && (
        <div className="mt-1 flex gap-2">
          <Button variant="primary" icon={Download} onClick={() => (window.location.href = links.downloadUrl)}>Download</Button>
          <Button icon={ExternalLink} onClick={() => window.open(links.url, "_blank", "noopener")}>Open in new tab</Button>
        </div>
      )}
    </Centered>
  );
}

function TextBody({ url }: { url: string }) {
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch(url)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`Couldn't load the file (${r.status})`))))
      .then((t) => !cancelled && setText(t))
      .catch((e) => !cancelled && setError(errorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, [url]);
  if (error) return <Centered><AlertCircle className="text-danger" /><p className="text-[13px] text-danger">{error}</p></Centered>;
  if (text === null) return <Centered><Loader2 className="spin text-brand" /></Centered>;
  return (
    <div className="h-full overflow-auto bg-subtle p-6">
      <pre className="mx-auto max-w-[820px] rounded-lg border border-line bg-surface p-5 font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap text-ink shadow-card">{text}</pre>
    </div>
  );
}

function Body({ file, links, error }: { file: FileItem; links: FileLinks | null; error: string | null }) {
  const [mediaFailed, setMediaFailed] = useState(false);
  if (error) {
    return (
      <Centered>
        <AlertCircle size={32} className="text-danger" />
        <p className="text-[14px] font-semibold text-ink">Couldn't open this file</p>
        <p className="max-w-[380px] text-[13px] text-ink-2">{error}</p>
      </Centered>
    );
  }
  if (!links) return <Centered><Loader2 size={28} className="spin text-brand" /><p className="text-[13px] text-ink-3">Opening from your home drive…</p></Centered>;

  const e = ext(file.name);
  if (mediaFailed) return <NoPreview file={file} links={links} reason="Your browser can't play or display this file. Download it to open it with another app." />;
  if (file.kind === "image" && !UNSUPPORTED_IMAGE_EXTS.includes(e)) {
    return (
      <div className="flex h-full items-center justify-center bg-[#0d1220] p-4">
        <img src={links.url} alt={file.name} onError={() => setMediaFailed(true)} className="max-h-full max-w-full rounded-lg object-contain shadow-pop" />
      </div>
    );
  }
  if (file.kind === "video") {
    return (
      <div className="flex h-full items-center justify-center bg-black">
        <video src={links.url} controls autoPlay playsInline onError={() => setMediaFailed(true)} className="max-h-full max-w-full" />
      </div>
    );
  }
  if (file.kind === "pdf") {
    return <iframe src={links.url} title={file.name} className="h-full w-full border-0 bg-white" />;
  }
  if (TEXT_EXTS.includes(e)) {
    return file.size > MAX_TEXT_BYTES ? (
      <NoPreview file={file} links={links} reason={`This file is ${formatBytes(file.size)}, too big to preview here.`} />
    ) : (
      <TextBody url={links.url} />
    );
  }
  return <NoPreview file={file} links={links} reason={`${KIND_LABEL[file.kind] ?? "This"} files can't be previewed in Zendri Space yet.`} />;
}

export function PreviewDialog({ id }: { id: string }) {
  const app = useApp();
  const file = app.getFile(id);
  const [links, setLinks] = useState<FileLinks | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && app.closeDialog();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [app]);

  useEffect(() => {
    let cancelled = false;
    setLinks(null);
    setError(null);
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!data.session) throw new Error("You're signed out. Please sign in again.");
        return getFileLinks(data.session.access_token, id);
      })
      .then((l) => !cancelled && setLinks(l))
      .catch((e) => !cancelled && setError(errorMessage(e, "The home drive couldn't be reached.")));
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (!file) return null;
  const owner = memberById(file.ownerId);
  return (
    <div className="anim-fade fixed inset-0 z-[80] flex items-center justify-center bg-[#0b1220]/50 p-4 backdrop-blur-sm" onMouseDown={app.closeDialog}>
      <div onMouseDown={(e) => e.stopPropagation()} className="anim-pop flex h-[min(86vh,720px)] w-full max-w-[920px] flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-pop">
        <div className="flex h-14 shrink-0 items-center gap-3 border-b border-line px-4">
          <FileIcon kind={file.kind} size={28} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] font-semibold text-ink">{file.name}</p>
            <p className="flex items-center gap-1.5 truncate text-[12px] text-ink-2">
              {KIND_LABEL[file.kind]} · {formatBytes(file.size)} ·
              <Avatar id={owner.id} size={16} /> {owner.fullName} · {formatModified(file.modified)}
            </p>
          </div>
          <IconButton icon={Star} label="Favorite" active={file.starred} onClick={() => app.toggleStar(file.id)} />
          {file.kind === "pdf" && <Button size="sm" icon={FilePen} onClick={() => app.openDialog({ type: "editPdf", id: file.id })}>Edit</Button>}
          <Button size="sm" icon={Share2} onClick={() => app.openDialog({ type: "share", id: file.id })}>Share</Button>
          <Button size="sm" variant="primary" icon={Download} disabled={!links} onClick={() => links && (window.location.href = links.downloadUrl)}>Download</Button>
          <IconButton icon={ExternalLink} label="Open in new tab" disabled={!links} onClick={() => links && window.open(links.url, "_blank", "noopener")} />
          <IconButton icon={X} label="Close" onClick={app.closeDialog} />
        </div>
        <div className="min-h-0 flex-1">
          <Body key={links?.url ?? "loading"} file={file} links={links} error={error} />
        </div>
      </div>
    </div>
  );
}

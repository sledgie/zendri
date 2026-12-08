import { FileText, Image as ImageIcon, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "../components/shared/Button";
import { Modal } from "../components/shared/Modal";
import { getFileLinks, replaceFileContents, uploadFile } from "../lib/agent";
import { toFileItem } from "../lib/files";
import { supabase } from "../lib/supabase";
import { useApp } from "../state/AppContext";
import type { FileItem } from "../types";
import { cn } from "../utils/cn";
import { formatBytes } from "../utils/format";
import { inputCls } from "./Inspector";
import { PdfEditor, type EditorHost, type SpaceHost } from "./PdfEditor";

/** The PDF editor opened on a file in Zendri Space: saves go back to the home PC. */

async function token() {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error("You're signed out. Please sign in again.");
  return data.session.access_token;
}

async function fetchSpaceFile(id: string): Promise<Blob> {
  const { url } = await getFileLinks(await token(), id);
  const res = await fetch(url);
  if (!res.ok) throw new Error("Couldn't read the file from the home PC. Is it switched on?");
  return res.blob();
}

const pdfFile = (bytes: Uint8Array, name: string) => new File([bytes as BlobPart], name, { type: "application/pdf" });

export default function SpaceEditor({ id }: { id: string }) {
  const app = useApp();
  // Read once: the editor keeps working on this file even if the list changes meanwhile.
  const [host] = useState<EditorHost>(() => {
    const file = app.getFile(id);
    const parentId = file?.parentId ?? null;
    const space: SpaceHost = {
      async replace(bytes, progress) {
        const row = await replaceFileContents(await token(), id, new Blob([bytes as BlobPart], { type: "application/pdf" }), progress);
        const before = app.getFile(id);
        app.syncFiles({ upsert: [{ ...(before ?? toFileItem(row)), size: row.size, modified: row.updated_at }] });
        app.refreshFiles().catch(() => {});
      },
      async saveCopy(bytes, name, progress) {
        const row = await uploadFile(await token(), pdfFile(bytes, name), parentId, progress);
        app.addFiles([toFileItem(row)]);
        return row.name;
      },
      async saveFiles(files, progress) {
        const t = await token();
        const rows = [];
        for (const [i, f] of files.entries()) {
          progress(i / files.length);
          rows.push(await uploadFile(t, pdfFile(f.bytes, f.name), parentId, () => {}));
        }
        app.addFiles(rows.map(toFileItem));
        return rows.map((r) => r.name);
      },
      Picker: ({ purpose, onPick, onCancel }) => (
        <SpacePicker
          title={purpose === "pages" ? "Add pages from Zendri Space" : "Choose a picture"}
          kinds={purpose === "pages" ? ["pdf", "image"] : ["image"]}
          multiple={purpose === "pages"}
          excludeId={purpose === "pages" ? undefined : id}
          onPick={(fs) => onPick(fs.map((f) => ({ name: f.name, load: () => fetchSpaceFile(f.id) })))}
          onCancel={onCancel}
        />
      ),
    };
    return {
      fileName: file?.name ?? "document.pdf",
      load: async () => {
        if (!file) throw new Error("This file isn't available any more.");
        return new Uint8Array(await (await fetchSpaceFile(id)).arrayBuffer());
      },
      close: app.closeDialog,
      toast: app.toast,
      space,
    };
  });
  return <PdfEditor host={host} />;
}

function SpacePicker({ kinds, multiple, title, onPick, onCancel, excludeId }: { kinds: FileItem["kind"][]; multiple: boolean; title: string; onPick: (files: FileItem[]) => void; onCancel: () => void; excludeId?: string }) {
  const app = useApp();
  const [q, setQ] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const list = useMemo(
    () =>
      app.files
        .filter((f) => kinds.includes(f.kind) && f.id !== excludeId && f.name.toLowerCase().includes(q.trim().toLowerCase()))
        .sort((a, b) => b.modified.localeCompare(a.modified))
        .slice(0, 300),
    [app.files, kinds, q, excludeId],
  );
  const folder = (f: FileItem) => (f.parentId ? (app.getFile(f.parentId)?.name ?? "") : "Zendri Space");
  const toggle = (fid: string) => setChosen((c) => (multiple ? (c.includes(fid) ? c.filter((x) => x !== fid) : [...c, fid]) : [fid]));
  return (
    <Modal
      title={title}
      icon={Search}
      onClose={onCancel}
      width={520}
      footer={
        <>
          <span className="mr-auto text-[12.5px] text-ink-3">{chosen.length ? `${chosen.length} selected` : ""}</span>
          <Button onClick={onCancel}>Cancel</Button>
          <Button variant="primary" disabled={!chosen.length} onClick={() => onPick(chosen.map((fid) => app.getFile(fid)!).filter(Boolean))}>
            Add
          </Button>
        </>
      }
    >
      <input autoFocus className={cn(inputCls, "mb-3")} placeholder="Search by name" value={q} onChange={(e) => setQ(e.target.value)} />
      {!list.length && <p className="py-8 text-center text-[13px] text-ink-3">No {kinds.includes("pdf") && kinds.includes("image") ? "PDFs or pictures" : kinds.includes("pdf") ? "PDFs" : "pictures"} found.</p>}
      <ul className="space-y-0.5">
        {list.map((f) => (
          <li key={f.id}>
            <button
              onClick={() => toggle(f.id)}
              onDoubleClick={() => !multiple && onPick([f])}
              aria-pressed={chosen.includes(f.id)}
              className={cn("focus-ring flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-subtle", chosen.includes(f.id) && "bg-brand-soft hover:bg-brand-soft")}
            >
              {f.kind === "pdf" ? <FileText size={18} className="shrink-0 text-danger" /> : <ImageIcon size={18} className="shrink-0 text-brand" />}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] text-ink">{f.name}</span>
                <span className="block truncate text-[11.5px] text-ink-3">
                  {folder(f)} · {formatBytes(f.size)}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

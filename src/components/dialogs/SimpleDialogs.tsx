import { AlertTriangle, FolderPlus, Pencil, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useApp } from "../../state/AppContext";
import { Modal } from "../shared/Modal";
import { Button } from "../shared/Button";
import { FileIcon } from "../file-cards/FileIcon";
import { pluralize } from "../../utils/format";
import { errorMessage } from "../../utils/errorMessage";

const INVALID = /[\\/:*?"<>|]/;

function NameField({ value, onChange, error, placeholder, selectBase }: { value: string; onChange: (v: string) => void; error?: string | null; placeholder?: string; selectBase?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    const dot = value.lastIndexOf(".");
    if (selectBase && dot > 0) el.setSelectionRange(0, dot);
    else el.select();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div>
      <input
        ref={ref}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        maxLength={120}
        className={`focus-ring h-10 w-full rounded-lg border bg-surface px-3 text-[14px] text-ink shadow-card placeholder:text-ink-3 ${error ? "border-danger" : "border-line-strong focus:border-brand"}`}
      />
      {error && <p className="mt-1.5 text-[12.5px] text-danger">{error}</p>}
    </div>
  );
}

export function NewFolderDialog() {
  const app = useApp();
  const [name, setName] = useState("New folder");
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const error = !name.trim()
    ? "Folder name can't be empty"
    : INVALID.test(name)
      ? 'Names can\'t contain \\ / : * ? " < > |'
      : /[. ]$/.test(name)
        ? "Names can't end with a dot or a space"
        : null;
  const submit = async () => {
    if (error || busy) return;
    setBusy(true);
    setServerError(null);
    try {
      await app.createFolder(name);
      app.closeDialog();
    } catch (e) {
      setServerError(errorMessage(e, "Couldn't create the folder. Please try again."));
      setBusy(false);
    }
  };
  return (
    <Modal
      title="Create new folder"
      subtitle="Organize your family's files"
      icon={FolderPlus}
      onClose={app.closeDialog}
      width={420}
      footer={
        <>
          <Button variant="ghost" onClick={app.closeDialog}>Cancel</Button>
          <Button variant="primary" disabled={!!error || busy} onClick={submit}>{busy ? "Creating…" : "Create folder"}</Button>
        </>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className="flex items-start gap-3 pt-2">
        <FileIcon kind="folder" size={44} className="mt-0.5 shrink-0" />
        <div className="flex-1">
          <NameField value={name} onChange={(v) => { setName(v); setServerError(null); }} error={error ?? serverError} placeholder="Folder name" />
        </div>
      </form>
    </Modal>
  );
}

export function RenameDialog({ id }: { id: string }) {
  const app = useApp();
  const file = app.getFile(id);
  const [name, setName] = useState(file?.name ?? "");
  const [busy, setBusy] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  if (!file) return null;
  const error = !name.trim()
    ? "Name can't be empty"
    : INVALID.test(name)
      ? 'Names can\'t contain \\ / : * ? " < > |'
      : /[. ]$/.test(name)
        ? "Names can't end with a dot or a space"
        : null;
  const submit = async () => {
    if (error || busy) return;
    setBusy(true);
    setServerError(null);
    try {
      await app.renameFile(id, name);
      app.closeDialog();
    } catch (e) {
      setServerError(errorMessage(e, "Couldn't rename. Please try again."));
      setBusy(false);
    }
  };
  return (
    <Modal
      title={file.kind === "folder" ? "Rename folder" : "Rename file"}
      icon={Pencil}
      onClose={app.closeDialog}
      width={420}
      footer={
        <>
          <Button variant="ghost" onClick={app.closeDialog}>Cancel</Button>
          <Button variant="primary" disabled={!!error || busy} onClick={() => void submit()}>{busy ? "Renaming…" : "Rename"}</Button>
        </>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className="flex items-start gap-3 pt-2">
        <FileIcon kind={file.kind} size={44} className="mt-0.5 shrink-0" />
        <div className="flex-1">
          <NameField value={name} onChange={(v) => { setName(v); setServerError(null); }} error={error ?? serverError} selectBase={file.kind !== "folder"} />
        </div>
      </form>
    </Modal>
  );
}

export function DeleteDialog({ ids }: { ids: string[] }) {
  const app = useApp();
  const items = ids.map((i) => app.getFile(i)).filter(Boolean) as NonNullable<ReturnType<typeof app.getFile>>[];
  if (!items.length) return null;
  const folders = items.filter((i) => i.kind === "folder").length;
  return (
    <Modal
      title={items.length === 1 ? `Delete “${items[0].name}”?` : `Delete ${pluralize(items.length, "item")}?`}
      subtitle="Items move to the Recycle Bin until it is emptied"
      icon={Trash2}
      tone="danger"
      onClose={app.closeDialog}
      width={430}
      footer={
        <>
          <Button variant="ghost" onClick={app.closeDialog}>Cancel</Button>
          <Button
            variant="danger"
            icon={Trash2}
            onClick={() => {
              void app.deleteFiles(ids);
              app.closeDialog();
            }}
          >
            Move to Recycle Bin
          </Button>
        </>
      }
    >
      <div className="pt-1">
        <ul className="max-h-40 space-y-1 overflow-y-auto rounded-xl border border-line bg-subtle p-2">
          {items.slice(0, 6).map((f) => (
            <li key={f.id} className="flex items-center gap-2.5 rounded-lg px-1.5 py-1 text-[13px] text-ink">
              <FileIcon kind={f.kind} size={22} />
              <span className="truncate">{f.name}</span>
            </li>
          ))}
          {items.length > 6 && <li className="px-2 py-1 text-[12.5px] text-ink-3">and {items.length - 6} more…</li>}
        </ul>
        {folders > 0 && <p className="mt-3 text-[13px] text-ink-2">Everything inside {folders === 1 ? "the folder" : "these folders"} will be moved too. Family members who had access will lose it.</p>}
      </div>
    </Modal>
  );
}

export function ConfirmDialog({ title, message, confirmLabel, danger, onConfirm }: { title: string; message: string; confirmLabel: string; danger?: boolean; onConfirm: () => void }) {
  const app = useApp();
  return (
    <Modal
      title={title}
      icon={AlertTriangle}
      tone={danger ? "danger" : "brand"}
      onClose={app.closeDialog}
      width={420}
      footer={
        <>
          <Button variant="ghost" onClick={app.closeDialog}>Cancel</Button>
          <Button
            variant={danger ? "danger" : "primary"}
            onClick={() => {
              onConfirm();
              app.closeDialog();
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="pt-1 text-[13.5px] leading-relaxed text-ink-2">{message}</p>
    </Modal>
  );
}

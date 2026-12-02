import { Check, Copy, Globe, Link2, Lock, Share2, UserPlus, X } from "lucide-react";
import { useState } from "react";
import { useApp } from "../../state/AppContext";
import type { FileLink, Role, Share } from "../../types";
import { MEMBERS, memberById } from "../../data/members";
import { Modal } from "../shared/Modal";
import { Button } from "../shared/Button";
import { Avatar } from "../shared/Avatar";
import { Select, Toggle } from "../shared/Controls";
import { FileIcon } from "../file-cards/FileIcon";

export function ShareDialog({ id }: { id: string }) {
  const app = useApp();
  const file = app.getFile(id);
  const [shares, setShares] = useState<Share[]>(file?.shares ?? []);
  const [link, setLink] = useState<FileLink | null>(file?.link ?? null);
  const [copied, setCopied] = useState(false);
  if (!file) return null;
  const isFolder = file.kind === "folder";
  const available = MEMBERS.filter((m) => m.id !== file.ownerId && !shares.some((s) => s.memberId === m.id));

  const toggleLink = (on: boolean) => {
    if (on) {
      setLink(
        link
          ? { ...link, enabled: true }
          : { url: `https://homeroom.family/s/${file.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-$/, "")}`, access: "view", expires: null, views: 0, enabled: true }
      );
    } else if (link) setLink({ ...link, enabled: false });
  };

  const copy = () => {
    setCopied(true);
    app.toast("Link copied to clipboard", "info");
    setTimeout(() => setCopied(false), 1800);
  };

  const save = () => {
    app.setShares(id, shares, link);
    app.toast(shares.length || link?.enabled ? `Sharing updated for "${file.name}"` : `"${file.name}" is now private`);
    app.closeDialog();
  };

  return (
    <Modal
      title={isFolder ? "Share folder" : "Share file"}
      icon={Share2}
      onClose={app.closeDialog}
      width={500}
      footer={
        <>
          <Button variant="ghost" onClick={app.closeDialog}>Cancel</Button>
          <Button variant="primary" onClick={save}>Save changes</Button>
        </>
      }
    >
      <div className="mb-4 flex items-center gap-3 rounded-xl border border-line bg-subtle p-3">
        <FileIcon kind={file.kind} size={34} />
        <div className="min-w-0">
          <p className="truncate text-[14px] font-semibold text-ink">{file.name}</p>
          <p className="text-[12.5px] text-ink-2">Owned by {memberById(file.ownerId).name}</p>
        </div>
      </div>

      <h4 className="mb-2 text-[12px] font-semibold tracking-wide text-ink-3 uppercase">People with access</h4>
      <ul className="space-y-1">
        <li className="flex items-center gap-3 rounded-lg px-2 py-1.5">
          <Avatar id={file.ownerId} size={32} status />
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] font-medium text-ink">{memberById(file.ownerId).fullName}</p>
            <p className="text-[12px] text-ink-3">{memberById(file.ownerId).email}</p>
          </div>
          <span className="pr-2 text-[12.5px] text-ink-3">Owner</span>
        </li>
        {shares.map((s) => (
          <li key={s.memberId} className="flex items-center gap-3 rounded-lg px-2 py-1.5 transition-colors hover:bg-subtle">
            <Avatar id={s.memberId} size={32} />
            <div className="min-w-0 flex-1">
              <p className="text-[13.5px] font-medium text-ink">{memberById(s.memberId).fullName}</p>
              <p className="text-[12px] text-ink-3">{memberById(s.memberId).email}</p>
            </div>
            <Select
              value={s.role}
              onChange={(e) => setShares(shares.map((x) => (x.memberId === s.memberId ? { ...x, role: e.target.value as Role } : x)))}
              className="w-[116px]"
            >
              <option value="view">Can view</option>
              <option value="edit">Can edit</option>
            </Select>
            <button onClick={() => setShares(shares.filter((x) => x.memberId !== s.memberId))} aria-label="Remove access" className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-3 hover:bg-danger-soft hover:text-danger">
              <X size={16} />
            </button>
          </li>
        ))}
      </ul>

      {available.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1.5 text-[12.5px] text-ink-3">
            <UserPlus size={14} /> Add family:
          </span>
          {available.map((m) => (
            <button
              key={m.id}
              onClick={() => setShares([...shares, { memberId: m.id, role: "view" }])}
              className="focus-ring flex items-center gap-1.5 rounded-full border border-line py-0.5 pr-3 pl-0.5 text-[12.5px] font-medium text-ink transition-all hover:border-brand/40 hover:bg-brand-soft"
            >
              <Avatar id={m.id} size={22} /> {m.name}
            </button>
          ))}
        </div>
      )}

      <div className="mt-5 rounded-xl border border-line p-3.5">
        <div className="flex items-center gap-3">
          <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${link?.enabled ? "bg-brand-soft text-brand" : "bg-sunken text-ink-3"}`}>
            {link?.enabled ? <Globe size={18} /> : <Lock size={18} />}
          </span>
          <div className="flex-1">
            <p className="text-[13.5px] font-semibold text-ink">{link?.enabled ? "Anyone with the link" : "Link sharing is off"}</p>
            <p className="text-[12.5px] text-ink-2">{link?.enabled ? "Anyone you send this link to can open it" : "Only people listed above can open this"}</p>
          </div>
          <Toggle checked={!!link?.enabled} onChange={toggleLink} label="Link sharing" />
        </div>
        {link?.enabled && (
          <div className="anim-fade mt-3 flex items-center gap-2">
            <div className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-lg bg-subtle px-3 text-[12.5px] text-ink-2">
              <Link2 size={14} className="shrink-0 text-ink-3" />
              <span className="truncate">{link.url}</span>
            </div>
            <Select value={link.access} onChange={(e) => setLink({ ...link, access: e.target.value as Role })} className="w-[104px]">
              <option value="view">Can view</option>
              <option value="edit">Can edit</option>
            </Select>
            <Button size="md" icon={copied ? Check : Copy} onClick={copy}>
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}

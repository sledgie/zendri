import { Mail, MessageCircle, Share2 } from "lucide-react";
import { useMemo } from "react";
import { useApp } from "../../state/AppContext";
import { CURRENT_USER, memberById } from "../../data/members";
import { STORAGE } from "../../data/misc";
import { Avatar } from "../../components/shared/Avatar";
import { Badge, ProgressBar } from "../../components/shared/Controls";
import { Button } from "../../components/shared/Button";
import { EmptyState } from "../../components/shared/EmptyState";
import { SectionHeader } from "../../components/shared/SectionHeader";
import { FileCollection } from "../../components/file-explorer/FileCollection";
import { DetailsToggle } from "../../components/file-explorer/ExplorerToolbar";
import { useExplorerKeys } from "../../components/file-explorer/useExplorerKeys";
import { formatBytes, pluralize } from "../../utils/format";
import { Users } from "lucide-react";

export default function MemberPage() {
  const app = useApp();
  const { files, loc } = app;
  const m = memberById(loc.memberId ?? CURRENT_USER);
  const isMe = m.id === CURRENT_USER;

  const theirs = useMemo(
    () => files.filter((f) => f.ownerId === m.id && (isMe || f.shares.some((s) => s.memberId === CURRENT_USER))).sort((a, b) => +new Date(b.modified) - +new Date(a.modified)).slice(0, 12),
    [files, m.id, isMe]
  );
  const mine = useMemo(
    () => files.filter((f) => f.ownerId === CURRENT_USER && (isMe ? f.shares.length > 0 : f.shares.some((s) => s.memberId === m.id))).sort((a, b) => +new Date(b.modified) - +new Date(a.modified)).slice(0, 12),
    [files, m.id, isMe]
  );
  useExplorerKeys([...theirs, ...mine].map((i) => i.id));

  return (
    <div className="h-full overflow-y-auto bg-surface">
      <div className="relative h-[116px] overflow-hidden" style={{ background: `linear-gradient(120deg, ${m.from}, ${m.to})` }}>
        <div className="absolute -top-10 right-10 h-40 w-40 rounded-full bg-white/15" />
        <div className="absolute -bottom-16 right-48 h-44 w-44 rounded-full bg-white/10" />
        <div className="absolute top-3 right-4"><DetailsToggle /></div>
      </div>
      <div className="mx-auto max-w-[1100px] px-6 pb-10">
        <div className="-mt-10 flex flex-wrap items-end gap-4">
          <div className="rounded-full bg-surface p-1.5 shadow-lift"><Avatar id={m.id} size={84} status /></div>
          <div className="min-w-0 flex-1 pb-1">
            <div className="flex items-center gap-2">
              <h1 className="text-[24px] font-semibold text-ink">{m.fullName}</h1>
              {isMe && <Badge tone="brand">You</Badge>}
            </div>
            <p className="text-[13.5px] text-ink-2">{m.role} · {m.lastSeen}</p>
          </div>
          {!isMe && (
            <div className="flex gap-2 pb-1">
              <Button icon={MessageCircle} onClick={() => app.toast(`Messaging ${m.name} isn't part of the prototype`, "info")}>Message</Button>
              <Button variant="primary" icon={Share2} onClick={() => mine[0] ? app.openDialog({ type: "share", id: mine[0].id }) : app.toast("Select a file in My Files to share it", "info")}>Share a file</Button>
            </div>
          )}
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          <div className="rounded-2xl border border-line bg-subtle/50 p-4">
            <p className="text-[12px] font-medium text-ink-3">Storage used</p>
            <p className="mt-1 text-[20px] font-semibold text-ink">{formatBytes(m.used)}</p>
            <ProgressBar value={m.used / STORAGE.total} className="mt-2 h-1.5" color={m.to} />
          </div>
          <div className="rounded-2xl border border-line bg-subtle/50 p-4">
            <p className="text-[12px] font-medium text-ink-3">{isMe ? "Files you own" : `Shared with you`}</p>
            <p className="mt-1 text-[20px] font-semibold text-ink">{theirs.length}</p>
            <p className="mt-1 text-[12px] text-ink-3">{isMe ? "most recent shown below" : `from ${m.name}`}</p>
          </div>
          <div className="rounded-2xl border border-line bg-subtle/50 p-4">
            <p className="text-[12px] font-medium text-ink-3">{isMe ? "Shared by you" : `You shared with ${m.name}`}</p>
            <p className="mt-1 text-[20px] font-semibold text-ink">{mine.length}</p>
            <p className="mt-1 flex items-center gap-1.5 text-[12px] text-ink-3"><Mail size={12} /> {m.email}</p>
          </div>
        </div>

        <div className="mt-8">
          <SectionHeader title={isMe ? "Your files" : `Shared with you by ${m.name}`} subtitle={pluralize(theirs.length, "item")} />
          <div className="-mx-3">
            <FileCollection items={theirs} view="grid" compact empty={<EmptyState icon={Users} title={`Nothing from ${m.name} yet`} description={`When ${m.name} shares something with you it will show up here.`} />} />
          </div>
        </div>
        {mine.length > 0 && (
          <div className="mt-8">
            <SectionHeader title={isMe ? "Files you've shared" : `You've shared with ${m.name}`} subtitle={pluralize(mine.length, "item")} />
            <div className="-mx-3">
              <FileCollection items={mine} view="grid" compact />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

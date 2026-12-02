import { Mail, Users } from "lucide-react";
import { useMemo } from "react";
import { useApp } from "../../state/AppContext";
import { useFamily } from "../../state/FamilyContext";
import { Badge, ProgressBar } from "../../components/shared/Controls";
import { EmptyState } from "../../components/shared/EmptyState";
import { SectionHeader } from "../../components/shared/SectionHeader";
import { ProfileAvatar, personName, personShortName } from "../../components/shared/ProfileAvatar";
import { FileCollection } from "../../components/file-explorer/FileCollection";
import { DetailsToggle } from "../../components/file-explorer/ExplorerToolbar";
import { useExplorerKeys } from "../../components/file-explorer/useExplorerKeys";
import { formatBytes, pluralize } from "../../utils/format";

export default function MemberPage() {
  const { files, loc } = useApp();
  const { members, me, storage } = useFamily();
  const m = members?.find((x) => x.id === loc.memberId) ?? (me && loc.memberId === me.id ? me : null);
  const isMe = !!m && m.id === me?.id;

  // Every loaded file is the signed-in user's own until sharing between members exists.
  const theirs = useMemo(
    () => (isMe ? [...files].sort((a, b) => +new Date(b.modified) - +new Date(a.modified)).slice(0, 12) : []),
    [files, isMe]
  );
  const usedBytes = isMe ? files.reduce((sum, f) => sum + f.size, 0) : 0;
  useExplorerKeys(theirs.map((i) => i.id));

  if (!m) {
    return (
      <div className="flex h-full items-center justify-center bg-surface">
        <EmptyState icon={Users} title={members ? "Not in your family" : "Loading…"} description={members ? "This person isn't a member of your family." : ""} />
      </div>
    );
  }

  const name = personName(m);
  const short = personShortName(m);
  return (
    <div className="h-full overflow-y-auto bg-surface">
      <div className="relative h-[116px] overflow-hidden" style={{ background: `linear-gradient(120deg, ${m.avatar_from}, ${m.avatar_to})` }}>
        <div className="absolute -top-10 right-10 h-40 w-40 rounded-full bg-white/15" />
        <div className="absolute -bottom-16 right-48 h-44 w-44 rounded-full bg-white/10" />
        <div className="absolute top-3 right-4"><DetailsToggle /></div>
      </div>
      <div className="mx-auto max-w-[1100px] px-6 pb-10">
        <div className="-mt-10 flex flex-wrap items-end gap-4">
          <div className="rounded-full bg-surface p-1.5 shadow-lift"><ProfileAvatar person={m} size={84} /></div>
          <div className="min-w-0 flex-1 pb-1">
            <div className="flex items-center gap-2">
              <h1 className="text-[24px] font-semibold text-ink">{name}</h1>
              {isMe && <Badge tone="brand">You</Badge>}
              {m.is_organizer && <Badge>Organizer</Badge>}
            </div>
            <p className="flex items-center gap-1.5 text-[13.5px] text-ink-2">
              {m.role_title && <>{m.role_title} · </>}
              <Mail size={13} /> {m.email}
            </p>
          </div>
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-line bg-subtle/50 p-4">
            <p className="text-[12px] font-medium text-ink-3">Storage used</p>
            <p className="mt-1 text-[20px] font-semibold text-ink">{isMe ? formatBytes(usedBytes) : "—"}</p>
            {isMe && <ProgressBar value={storage ? usedBytes / storage.total : 0} className="mt-2 h-1.5" color={m.avatar_to} />}
          </div>
          <div className="rounded-2xl border border-line bg-subtle/50 p-4">
            <p className="text-[12px] font-medium text-ink-3">{isMe ? "Your items" : "Shared with you"}</p>
            <p className="mt-1 text-[20px] font-semibold text-ink">{isMe ? files.length : 0}</p>
            <p className="mt-1 text-[12px] text-ink-3">{isMe ? "files and folders in My Files" : `from ${short}`}</p>
          </div>
        </div>

        <div className="mt-8">
          <SectionHeader title={isMe ? "Your recent items" : `Shared with you by ${short}`} subtitle={pluralize(theirs.length, "item")} />
          <div className="-mx-3">
            <FileCollection
              items={theirs}
              view="grid"
              compact
              empty={
                <EmptyState
                  icon={Users}
                  title={isMe ? "Nothing here yet" : `Nothing from ${short} yet`}
                  description={isMe ? "Folders you create in My Files show up here." : `When ${short} shares something with you it will show up here.`}
                />
              }
            />
          </div>
        </div>
      </div>
    </div>
  );
}

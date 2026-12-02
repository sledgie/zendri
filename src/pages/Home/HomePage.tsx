import { FolderPlus, Image, Share2, Upload, Users } from "lucide-react";
import { useMemo } from "react";
import { useApp } from "../../state/AppContext";
import { ACTIVITY, STORAGE } from "../../data/misc";
import { CURRENT_USER, memberName } from "../../data/members";
import { useFamily } from "../../state/FamilyContext";
import { personShortName } from "../../components/shared/ProfileAvatar";
import { Avatar, AvatarStack } from "../../components/shared/Avatar";
import { Button } from "../../components/shared/Button";
import { SectionHeader } from "../../components/shared/SectionHeader";
import { StorageRing } from "../../components/shared/StorageRing";
import { FileIcon } from "../../components/file-cards/FileIcon";
import { FileThumb } from "../../components/file-cards/FileThumb";
import { Badge } from "../../components/shared/Controls";
import { formatBytes, formatRelative, greeting, pathString, pluralize } from "../../utils/format";

export default function HomePage() {
  const app = useApp();
  const { files, navigate } = app;
  const { me } = useFamily();

  const quick = useMemo(() => files.filter((f) => f.parentId === null && f.kind === "folder"), [files]);
  const recent = useMemo(
    () =>
      files
        .filter((f) => f.kind !== "folder" && f.lastOpened)
        .sort((a, b) => +new Date(b.lastOpened!) - +new Date(a.lastOpened!))
        .slice(0, 6),
    [files]
  );
  const sharedWithMe = useMemo(
    () => files.filter((f) => f.ownerId !== CURRENT_USER && f.shares.some((s) => s.memberId === CURRENT_USER)).sort((a, b) => +new Date(b.modified) - +new Date(a.modified)).slice(0, 5),
    [files]
  );

  const reveal = (name: string) => {
    const f = files.find((x) => x.name === name);
    if (!f) return;
    if (f.kind === "folder") return app.openItem(f.id);
    navigate({ page: "files", folderId: f.parentId });
    app.setSelection([f.id]);
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1220px] px-6 py-6 lg:px-8">
        {/* Greeting */}
        <div className="anim-up flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[13px] font-medium text-ink-3">
              {new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}
            </p>
            <h1 className="mt-1 text-[28px] leading-tight font-semibold tracking-tight text-ink">
              {greeting()}{me ? `, ${personShortName(me)}` : ""}
            </h1>
            <p className="mt-1 text-[14px] text-ink-2">Jamie updated a project 3 hours ago, and Taylor added new picnic photos. Here's what's happening at home.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" icon={Upload} onClick={() => app.openDialog({ type: "upload" })}>Upload files</Button>
            <Button icon={FolderPlus} onClick={() => { navigate({ page: "files" }); app.openDialog({ type: "newFolder" }); }}>New folder</Button>
            <Button icon={Image} onClick={() => navigate({ page: "photos" })}>Photos</Button>
          </div>
        </div>

        <div className="mt-7 grid gap-7 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0 space-y-8">
            {/* Quick access */}
            <section className="anim-up" style={{ animationDelay: "60ms" }}>
              <SectionHeader title="Quick access" subtitle="Your family's most-used folders" action="All files" onAction={() => navigate({ page: "files" })} />
              <div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-3">
                {quick.map((f) => (
                  <button
                    key={f.id}
                    onClick={() => app.openItem(f.id)}
                    className="group flex flex-col rounded-2xl border border-line bg-surface p-3.5 text-left shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:border-brand/30 hover:shadow-lift"
                  >
                    <div className="flex items-start justify-between">
                      <FileIcon kind="folder" size={44} shared={f.shares.length > 0} className="transition-transform group-hover:scale-105" />
                      {f.shares.length > 0 && <AvatarStack ids={[f.ownerId, ...f.shares.map((s) => s.memberId)]} size={20} max={3} />}
                    </div>
                    <p className="mt-2.5 truncate text-[14px] font-semibold text-ink">{f.name}</p>
                    <p className="text-[12px] text-ink-3">
                      {pluralize(files.filter((c) => c.parentId === f.id).length, "item")} · {formatRelative(f.modified)}
                    </p>
                  </button>
                ))}
              </div>
            </section>

            {/* Recents */}
            <section className="anim-up" style={{ animationDelay: "120ms" }}>
              <SectionHeader title="Recently accessed" action="See all" onAction={() => navigate({ page: "recent" })} />
              <div className="grid grid-cols-[repeat(auto-fill,minmax(176px,1fr))] gap-3">
                {recent.map((f) => (
                  <button
                    key={f.id}
                    onClick={() => app.openItem(f.id)}
                    onContextMenu={(e) => app.openContextMenu(e, [f.id])}
                    className="group overflow-hidden rounded-2xl border border-line bg-surface text-left shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lift"
                  >
                    <div className="h-[104px] bg-subtle">
                      <FileThumb file={f} iconSize={54} />
                    </div>
                    <div className="flex items-center gap-2 p-2.5">
                      <FileIcon kind={f.kind} size={22} className="shrink-0" />
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-medium text-ink">{f.name}</p>
                        <p className="truncate text-[11.5px] text-ink-3">Opened {formatRelative(f.lastOpened!)}</p>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </section>

            {/* Shared with me */}
            <section className="anim-up" style={{ animationDelay: "180ms" }}>
              <SectionHeader title="Shared with me" subtitle="Files your family has shared with you" action="View all" onAction={() => navigate({ page: "shared" })} />
              <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
                {sharedWithMe.map((f, i) => {
                  const role = f.shares.find((s) => s.memberId === CURRENT_USER)?.role;
                  return (
                    <button key={f.id} onClick={() => app.openItem(f.id)} className={`flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-subtle ${i > 0 ? "border-t border-line" : ""}`}>
                      <FileIcon kind={f.kind} size={30} shared={f.kind === "folder"} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13.5px] font-medium text-ink">{f.name}</p>
                        <p className="truncate text-[12px] text-ink-3">{pathString(files, f.parentId)}</p>
                      </div>
                      <span className="hidden items-center gap-2 text-[12.5px] text-ink-2 sm:flex">
                        <Avatar id={f.ownerId} size={20} /> {memberName(f.ownerId)}
                      </span>
                      <Badge tone={role === "edit" ? "brand" : "neutral"}>{role === "edit" ? "Can edit" : "View only"}</Badge>
                      <span className="hidden w-[84px] text-right text-[12px] text-ink-3 md:block">{formatRelative(f.modified)}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Right column */}
          <div className="space-y-6">
            <section className="anim-up rounded-2xl border border-line bg-surface p-4 shadow-card" style={{ animationDelay: "100ms" }}>
              <SectionHeader title="Family activity" />
              <ol className="relative space-y-4">
                <span className="absolute top-2 bottom-2 left-[15px] w-px bg-line" />
                {ACTIVITY.map((a) => (
                  <li key={a.id} className="relative flex gap-3">
                    <Avatar id={a.memberId} size={30} className="relative z-10 ring-4 ring-surface" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] leading-snug text-ink-2">
                        <span className="font-semibold text-ink">{memberName(a.memberId)}</span> {a.verb}{" "}
                        <button onClick={() => reveal(a.target)} className="font-medium text-ink hover:text-brand hover:underline">{a.target}</button>
                      </p>
                      <p className="mt-0.5 text-[11.5px] text-ink-3">
                        in {a.place} · {formatRelative(a.time)}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>

            <section className="anim-up rounded-2xl border border-line bg-surface p-4 shadow-card" style={{ animationDelay: "160ms" }}>
              <SectionHeader title="Storage" action="Manage" onAction={() => { app.setSettingsTab("storage"); navigate({ page: "settings" }); }} />
              <div className="flex items-center gap-5">
                <StorageRing size={116} stroke={13} />
                <ul className="min-w-0 flex-1 space-y-1.5">
                  {STORAGE.breakdown.map((b) => (
                    <li key={b.id} className="flex items-center gap-2 text-[12.5px]">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: b.color }} />
                      <span className="flex-1 truncate text-ink-2">{b.label}</span>
                      <span className="font-medium text-ink tabular-nums">{formatBytes(b.bytes)}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="mt-4 flex items-center justify-between rounded-xl bg-brand-soft px-3.5 py-2.5 text-[13px]">
                <span className="text-brand-ink">Room to grow</span>
                <span className="font-semibold text-brand-ink">{formatBytes(STORAGE.total - STORAGE.used)} free</span>
              </div>
            </section>

            <section className="anim-up rounded-2xl border border-line bg-surface p-4 shadow-card" style={{ animationDelay: "220ms" }}>
              <SectionHeader title="Quick actions" />
              <div className="grid grid-cols-2 gap-2">
                {[
                  { icon: Upload, label: "Upload", run: () => app.openDialog({ type: "upload" }) },
                  { icon: FolderPlus, label: "New folder", run: () => { navigate({ page: "files" }); app.openDialog({ type: "newFolder" }); } },
                  { icon: Share2, label: "Share a file", run: () => app.openDialog({ type: "share", id: files.find((f) => f.name === "Family Budget.xlsx")?.id ?? files[0].id }) },
                  { icon: Users, label: "Family", run: () => navigate({ page: "settings" }) },
                ].map((q) => (
                  <button key={q.label} onClick={q.run} className="flex items-center gap-2.5 rounded-xl border border-line px-3 py-2.5 text-[13px] font-medium text-ink transition-all hover:border-brand/40 hover:bg-brand-soft hover:text-brand-ink">
                    <q.icon size={16} className="text-brand" /> {q.label}
                  </button>
                ))}
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

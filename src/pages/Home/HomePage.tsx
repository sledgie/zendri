import { FolderOpen, FolderPlus, Image, Upload, UserCog, Users } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../../state/AppContext";
import { useFamily } from "../../state/FamilyContext";
import { supabase } from "../../lib/supabase";
import { activityContext, activityVerb, loadActivity, type ActivityEntry } from "../../lib/activity";
import { useStorageBreakdown } from "../../hooks/useStorageBreakdown";
import { ProfileAvatar, personShortName } from "../../components/shared/ProfileAvatar";
import { AvatarStack } from "../../components/shared/Avatar";
import { Button } from "../../components/shared/Button";
import { SectionHeader } from "../../components/shared/SectionHeader";
import { StorageRing } from "../../components/shared/StorageRing";
import { FileIcon } from "../../components/file-cards/FileIcon";
import { FileThumb } from "../../components/file-cards/FileThumb";
import { errorMessage } from "../../utils/errorMessage";
import { formatBytes, formatRelative, greeting, pluralize } from "../../utils/format";

function EmptyNote({ children }: { children: React.ReactNode }) {
  return <p className="rounded-2xl border border-dashed border-line-strong px-4 py-5 text-center text-[13px] text-ink-3">{children}</p>;
}

export default function HomePage() {
  const app = useApp();
  const { files, navigate } = app;
  const { me, members, family } = useFamily();
  const breakdown = useStorageBreakdown();

  const [activity, setActivity] = useState<ActivityEntry[] | null>(null);
  const [activityError, setActivityError] = useState<string | null>(null);
  const familyId = family?.id;
  useEffect(() => {
    const reload = () =>
      loadActivity()
        .then((a) => {
          setActivity(a);
          setActivityError(null);
        })
        .catch((e) => setActivityError(errorMessage(e, "Couldn't load family activity.")));
    void reload();
    if (!familyId) return;
    // New entries from anyone in the family show up live.
    const channel = supabase
      .channel(`activity:${familyId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "activity", filter: `family_id=eq.${familyId}` }, () => void reload())
      .subscribe();
    return () => void supabase.removeChannel(channel);
  }, [familyId]);

  const quick = useMemo(() => files.filter((f) => f.parentId === null && f.kind === "folder"), [files]);
  const recent = useMemo(
    () =>
      files
        .filter((f) => f.kind !== "folder" && f.lastOpened)
        .sort((a, b) => +new Date(b.lastOpened!) - +new Date(a.lastOpened!))
        .slice(0, 6),
    [files]
  );

  const actor = (id: string | null) => members?.find((m) => m.id === id) ?? null;
  const actorName = (id: string | null) => (id && id === me?.id ? "You" : (() => { const a = actor(id); return a ? personShortName(a) : "A former member"; })());

  const openTarget = (a: ActivityEntry) => {
    const f = a.file_id ? files.find((x) => x.id === a.file_id) : undefined;
    if (!f) return;
    if (f.kind === "folder") return app.openItem(f.id);
    navigate({ page: "files", folderId: f.parentId });
    app.setSelection([f.id]);
  };

  const newFolder = () => {
    navigate({ page: "files", folderId: null });
    app.openDialog({ type: "newFolder" });
  };
  const openSettings = (tab: string) => {
    app.setSettingsTab(tab);
    navigate({ page: "settings" });
  };

  // "Abner created folder Photos 5 min ago." — the latest thing someone else did, else your own.
  const latest = activity?.find((a) => a.actor_id !== me?.id) ?? activity?.[0];
  const headline = latest
    ? `${actorName(latest.actor_id)} ${activityVerb(latest)} "${latest.target_name}" ${formatRelative(latest.created_at).toLowerCase()}. Here's what's happening at home.`
    : "Here's what's happening at home.";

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
            <p className="mt-1 text-[14px] text-ink-2">{headline}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" icon={Upload} onClick={() => app.openDialog({ type: "upload" })}>Upload files</Button>
            <Button icon={FolderPlus} onClick={newFolder}>New folder</Button>
            <Button icon={Image} onClick={() => navigate({ page: "photos" })}>Photos</Button>
          </div>
        </div>

        <div className="mt-7 grid gap-7 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="min-w-0 space-y-8">
            {/* Quick access */}
            <section className="anim-up" style={{ animationDelay: "60ms" }}>
              <SectionHeader title="Quick access" subtitle="Your top-level folders" action="All files" onAction={() => navigate({ page: "files" })} />
              {quick.length === 0 ? (
                <EmptyNote>Folders you create in My Files will appear here.</EmptyNote>
              ) : (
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
              )}
            </section>

            {/* Recents */}
            <section className="anim-up" style={{ animationDelay: "120ms" }}>
              <SectionHeader title="Recently accessed" action="See all" onAction={() => navigate({ page: "recent" })} />
              {recent.length === 0 ? (
                <EmptyNote>Files you open will show up here.</EmptyNote>
              ) : (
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
              )}
            </section>

            {/* Shared with me */}
            <section className="anim-up" style={{ animationDelay: "180ms" }}>
              <SectionHeader title="Shared with me" subtitle="Files your family has shared with you" action="View all" onAction={() => navigate({ page: "shared" })} />
              <EmptyNote>Nothing has been shared with you yet.</EmptyNote>
            </section>
          </div>

          {/* Right column */}
          <div className="space-y-6">
            <section className="anim-up rounded-2xl border border-line bg-surface p-4 shadow-card" style={{ animationDelay: "100ms" }}>
              <SectionHeader title="Family activity" />
              {activityError && <p className="text-[13px] text-danger">{activityError}</p>}
              {!activity && !activityError && <p className="text-[13px] text-ink-3">Loading…</p>}
              {activity?.length === 0 && <p className="text-[13px] text-ink-3">No activity yet.</p>}
              {activity && activity.length > 0 && (
                <ol className="relative space-y-4">
                  <span className="absolute top-2 bottom-2 left-[15px] w-px bg-line" />
                  {activity.map((a) => {
                    const who = actor(a.actor_id);
                    const context = activityContext(a);
                    const clickable = !!a.file_id && files.some((f) => f.id === a.file_id);
                    return (
                      <li key={a.id} className="relative flex gap-3">
                        {who ? (
                          <ProfileAvatar person={who} size={30} className="relative z-10 ring-4 ring-surface" />
                        ) : (
                          <span className="relative z-10 h-[30px] w-[30px] shrink-0 rounded-full bg-sunken ring-4 ring-surface" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="text-[13px] leading-snug text-ink-2">
                            <span className="font-semibold text-ink">{actorName(a.actor_id)}</span> {activityVerb(a)}{" "}
                            {clickable ? (
                              <button onClick={() => openTarget(a)} className="font-medium text-ink hover:text-brand hover:underline">{a.target_name}</button>
                            ) : (
                              <span className="font-medium text-ink">{a.target_name}</span>
                            )}
                          </p>
                          <p className="mt-0.5 text-[11.5px] text-ink-3">
                            {context && <>{context} · </>}
                            {formatRelative(a.created_at)}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>

            <section className="anim-up rounded-2xl border border-line bg-surface p-4 shadow-card" style={{ animationDelay: "160ms" }}>
              <SectionHeader title="Storage" action="Manage" onAction={() => openSettings("storage")} />
              {breakdown ? (
                <>
                  <div className="flex items-center gap-5">
                    <StorageRing segments={breakdown.categories} total={breakdown.total} size={116} stroke={13} />
                    <ul className="min-w-0 flex-1 space-y-1.5">
                      {breakdown.categories.map((b) => (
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
                    <span className="font-semibold text-brand-ink">{formatBytes(breakdown.free)} free of {formatBytes(breakdown.total)}</span>
                  </div>
                </>
              ) : (
                <p className="text-[13px] text-ink-3">The home drive can't be reached right now.</p>
              )}
            </section>

            <section className="anim-up rounded-2xl border border-line bg-surface p-4 shadow-card" style={{ animationDelay: "220ms" }}>
              <SectionHeader title="Quick actions" />
              <div className="grid grid-cols-2 gap-2">
                {[
                  { icon: FolderPlus, label: "New folder", run: newFolder },
                  { icon: FolderOpen, label: "My Files", run: () => navigate({ page: "files", folderId: null }) },
                  { icon: Users, label: "Family", run: () => openSettings("family") },
                  { icon: UserCog, label: "Your profile", run: () => openSettings("general") },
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

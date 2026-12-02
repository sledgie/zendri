import { Copy, ExternalLink, Eye, Globe, Link2, Lock, Pencil, Settings2, Share2, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { useApp } from "../../state/AppContext";
import type { FileItem, Role } from "../../types";
import { CURRENT_USER, memberById, memberName } from "../../data/members";
import { Avatar, AvatarStack } from "../../components/shared/Avatar";
import { Badge, Toggle } from "../../components/shared/Controls";
import { Button, IconButton } from "../../components/shared/Button";
import { EmptyState } from "../../components/shared/EmptyState";
import { PageHeader } from "../../components/shared/SectionHeader";
import { FileIcon } from "../../components/file-cards/FileIcon";
import { descendantsOf, formatDay, formatRelative, pathString, pluralize } from "../../utils/format";
import { cn } from "../../utils/cn";

type Tab = "with" | "by" | "family" | "links";

function RoleBadge({ role }: { role: Role | "owner" }) {
  if (role === "owner") return <Badge tone="ok"><Lock size={11} /> Owner</Badge>;
  return role === "edit" ? (
    <Badge tone="brand"><Pencil size={11} /> Can edit</Badge>
  ) : (
    <Badge><Eye size={11} /> Can view</Badge>
  );
}

export default function SharedPage() {
  const app = useApp();
  const { files } = app;
  const [tab, setTab] = useState<Tab>("with");

  const withMe = useMemo(() => files.filter((f) => f.ownerId !== CURRENT_USER && f.shares.some((s) => s.memberId === CURRENT_USER)).sort((a, b) => +new Date(b.modified) - +new Date(a.modified)), [files]);
  const byMe = useMemo(() => files.filter((f) => f.ownerId === CURRENT_USER && f.shares.length > 0).sort((a, b) => +new Date(b.modified) - +new Date(a.modified)), [files]);
  const family = useMemo(() => files.filter((f) => f.kind === "folder" && f.shares.length >= 2), [files]);
  const links = useMemo(() => files.filter((f) => f.link), [files]);

  const tabs: { id: Tab; label: string; count: number; icon: typeof Users }[] = [
    { id: "with", label: "Shared with me", count: withMe.length, icon: Users },
    { id: "by", label: "Shared by me", count: byMe.length, icon: Share2 },
    { id: "family", label: "Family folders", count: family.length, icon: Users },
    { id: "links", label: "Shared links", count: links.length, icon: Link2 },
  ];

  const open = (f: FileItem) => app.openItem(f.id);

  return (
    <div className="flex h-full flex-col bg-surface">
      <PageHeader title="Shared" subtitle="Everything your family has shared — and who can do what" icon={<span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand"><Users size={20} /></span>}>
        <Button variant="primary" icon={Share2} onClick={() => app.navigate({ page: "files" })}>Share something</Button>
      </PageHeader>

      <div className="flex gap-1 border-b border-line px-6">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={cn("relative flex h-10 items-center gap-2 px-3 text-[13.5px] font-medium transition-colors", tab === t.id ? "text-brand-ink" : "text-ink-2 hover:text-ink")}
          >
            {t.label}
            <span className={cn("rounded-full px-1.5 py-px text-[11px] font-semibold", tab === t.id ? "bg-brand-soft text-brand-ink" : "bg-sunken text-ink-2")}>{t.count}</span>
            {tab === t.id && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-brand" />}
          </button>
        ))}
      </div>

      <div key={tab} className="anim-fade min-h-0 flex-1 overflow-auto px-6 py-5">
        {tab === "with" &&
          (withMe.length === 0 ? (
            <EmptyState icon={Users} title="Nothing shared with you yet" description="When someone in your family shares a file or folder with you, it will appear here." />
          ) : (
            <div className="overflow-hidden rounded-2xl border border-line">
              <div className="grid grid-cols-[minmax(220px,1fr)_160px_120px_130px_110px] gap-3 border-b border-line bg-subtle/60 px-4 py-2 text-[12px] font-medium text-ink-3 max-lg:hidden">
                <span>Name</span><span>Shared by</span><span>Permission</span><span>Location</span><span className="text-right">Modified</span>
              </div>
              {withMe.map((f) => (
                <div
                  key={f.id}
                  onClick={() => open(f)}
                  onContextMenu={(e) => app.openContextMenu(e, [f.id])}
                  className="grid cursor-default grid-cols-[minmax(220px,1fr)_160px_120px_130px_110px] items-center gap-3 border-b border-line px-4 py-2.5 transition-colors last:border-0 hover:bg-subtle max-lg:grid-cols-[1fr_auto]"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <FileIcon kind={f.kind} size={32} shared={f.kind === "folder"} />
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-medium text-ink">{f.name}</p>
                      <p className="truncate text-[12px] text-ink-3">Shared with {pluralize(f.shares.length, "person", "people")}</p>
                    </div>
                  </div>
                  <span className="flex items-center gap-2 text-[13px] text-ink-2 max-lg:hidden"><Avatar id={f.ownerId} size={22} />{memberName(f.ownerId)}</span>
                  <span className="max-lg:hidden"><RoleBadge role={f.shares.find((s) => s.memberId === CURRENT_USER)!.role} /></span>
                  <span className="truncate text-[12.5px] text-ink-2 max-lg:hidden">{pathString(files, f.parentId).replace("My Files / ", "")}</span>
                  <span className="text-right text-[12.5px] text-ink-3">{formatRelative(f.modified)}</span>
                </div>
              ))}
            </div>
          ))}

        {tab === "by" &&
          (byMe.length === 0 ? (
            <EmptyState icon={Share2} title="You haven't shared anything" description="Right-click any file in My Files and choose Share to give family members access." action={<Button variant="primary" onClick={() => app.navigate({ page: "files" })}>Go to My Files</Button>} />
          ) : (
            <div className="overflow-hidden rounded-2xl border border-line">
              <div className="grid grid-cols-[minmax(220px,1fr)_150px_200px_100px_96px] gap-3 border-b border-line bg-subtle/60 px-4 py-2 text-[12px] font-medium text-ink-3 max-lg:hidden">
                <span>Name</span><span>Shared with</span><span>Permissions</span><span className="text-right">Modified</span><span />
              </div>
              {byMe.map((f) => {
                const edit = f.shares.filter((s) => s.role === "edit").length;
                const view = f.shares.length - edit;
                return (
                  <div
                    key={f.id}
                    onContextMenu={(e) => app.openContextMenu(e, [f.id])}
                    className="grid grid-cols-[minmax(220px,1fr)_150px_200px_100px_96px] items-center gap-3 border-b border-line px-4 py-2.5 transition-colors last:border-0 hover:bg-subtle max-lg:grid-cols-[1fr_auto]"
                  >
                    <button onClick={() => open(f)} className="flex min-w-0 items-center gap-3 text-left">
                      <FileIcon kind={f.kind} size={32} shared={f.kind === "folder"} />
                      <div className="min-w-0">
                        <p className="truncate text-[13.5px] font-medium text-ink">{f.name}</p>
                        <p className="truncate text-[12px] text-ink-3">{pathString(files, f.parentId)}</p>
                      </div>
                    </button>
                    <span className="max-lg:hidden"><AvatarStack ids={f.shares.map((s) => s.memberId)} size={26} /></span>
                    <span className="flex flex-wrap gap-1 max-lg:hidden">
                      {edit > 0 && <Badge tone="brand">{edit} can edit</Badge>}
                      {view > 0 && <Badge>{view} can view</Badge>}
                      {f.link?.enabled && <Badge tone="warn"><Globe size={11} /> Link</Badge>}
                    </span>
                    <span className="text-right text-[12.5px] text-ink-3 max-lg:hidden">{formatDay(f.modified)}</span>
                    <div className="flex justify-end"><Button size="sm" icon={Settings2} onClick={() => app.openDialog({ type: "share", id: f.id })}>Manage</Button></div>
                  </div>
                );
              })}
            </div>
          ))}

        {tab === "family" &&
          (family.length === 0 ? (
            <EmptyState icon={Users} title="No family folders yet" description="Share a folder with two or more family members to create a shared space." />
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(290px,1fr))] gap-4">
              {family.map((f) => {
                const owner = memberById(f.ownerId);
                const desc = descendantsOf(files, f.id);
                const covers = desc.filter((d) => d.image).slice(0, 3);
                const members = [f.ownerId, ...f.shares.map((s) => s.memberId)];
                const myRole = f.ownerId === CURRENT_USER ? "owner" : f.shares.find((s) => s.memberId === CURRENT_USER)?.role ?? "view";
                return (
                  <article key={f.id} className="group overflow-hidden rounded-2xl border border-line bg-surface shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lift">
                    <button onClick={() => open(f)} className="relative block h-[132px] w-full overflow-hidden text-left" style={{ background: `linear-gradient(135deg, ${owner.from}33, ${owner.to}14)` }}>
                      {covers.length > 0 ? (
                        <div className="grid h-full grid-cols-[1.5fr_1fr] grid-rows-2 gap-0.5">
                          <img src={covers[0].image} alt="" className="row-span-2 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
                          {covers[1] && <img src={covers[1].image} alt="" className="h-full w-full object-cover" />}
                          {covers[2] ? <img src={covers[2].image} alt="" className="h-full w-full object-cover" /> : <div className="bg-sunken/60" />}
                        </div>
                      ) : (
                        <div className="flex h-full items-center justify-center"><FileIcon kind="folder" size={72} shared /></div>
                      )}
                      <span className="absolute top-2.5 left-2.5 flex items-center gap-1.5 rounded-full bg-white/90 py-0.5 pr-2.5 pl-1.5 text-[11px] font-semibold text-slate-700 shadow-sm backdrop-blur"><Users size={12} className="text-brand" /> {members.length} people</span>
                    </button>
                    <div className="p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="truncate text-[15px] font-semibold text-ink">{f.name}</h3>
                          <p className="text-[12px] text-ink-3">Owned by {owner.name} · {pluralize(desc.filter((d) => d.kind !== "folder").length, "file")}</p>
                        </div>
                        <RoleBadge role={myRole} />
                      </div>
                      <div className="mt-3 flex items-center justify-between">
                        <AvatarStack ids={members} size={28} />
                        <span className="text-[12px] text-ink-3">Updated {formatRelative(f.modified)}</span>
                      </div>
                      <div className="mt-4 flex gap-2">
                        <Button size="sm" variant="soft" icon={ExternalLink} className="flex-1" onClick={() => open(f)}>Open</Button>
                        <Button size="sm" icon={Settings2} className="flex-1" onClick={() => app.openDialog({ type: "share", id: f.id })}>Permissions</Button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ))}

        {tab === "links" &&
          (links.length === 0 ? (
            <EmptyState icon={Link2} title="No shared links" description="Create a link from the Share dialog to let someone outside the family view a file." />
          ) : (
            <div className="overflow-hidden rounded-2xl border border-line">
              <div className="grid grid-cols-[minmax(200px,1fr)_minmax(180px,1.1fr)_100px_110px_70px_70px_80px] gap-3 border-b border-line bg-subtle/60 px-4 py-2 text-[12px] font-medium text-ink-3 max-xl:hidden">
                <span>File</span><span>Link</span><span>Access</span><span>Expires</span><span>Views</span><span>Active</span><span />
              </div>
              {links.map((f) => {
                const l = f.link!;
                return (
                  <div key={f.id} className={cn("grid grid-cols-[minmax(200px,1fr)_minmax(180px,1.1fr)_100px_110px_70px_70px_80px] items-center gap-3 border-b border-line px-4 py-2.5 transition-colors last:border-0 hover:bg-subtle max-xl:grid-cols-[1fr_auto]", !l.enabled && "opacity-60")}>
                    <div className="flex min-w-0 items-center gap-3">
                      <FileIcon kind={f.kind} size={30} />
                      <div className="min-w-0">
                        <p className="truncate text-[13.5px] font-medium text-ink">{f.name}</p>
                        <p className="truncate text-[12px] text-ink-3">by {memberName(f.ownerId)}</p>
                      </div>
                    </div>
                    <div className="flex min-w-0 items-center gap-2 rounded-lg bg-subtle px-2.5 py-1.5 text-[12px] text-ink-2 max-xl:hidden">
                      <Link2 size={13} className="shrink-0 text-brand" /><span className="truncate">{l.url.replace("https://", "")}</span>
                    </div>
                    <span className="max-xl:hidden"><RoleBadge role={l.access} /></span>
                    <span className="text-[12.5px] text-ink-2 max-xl:hidden">{l.expires ? formatDay(l.expires) : "Never"}</span>
                    <span className="text-[12.5px] text-ink-2 max-xl:hidden">{l.views}</span>
                    <span className="max-xl:hidden"><Toggle checked={l.enabled} onChange={(v) => { app.updateLink(f.id, { enabled: v }); app.toast(v ? "Link turned on" : "Link turned off", "info"); }} label="Link active" /></span>
                    <div className="flex justify-end gap-0.5">
                      <IconButton icon={Copy} label="Copy link" onClick={() => app.toast("Link copied to clipboard", "info")} />
                      <IconButton
                        icon={Lock}
                        label="Revoke link"
                        tone="danger"
                        onClick={() => app.openDialog({ type: "confirm", title: "Revoke this link?", message: `Anyone with the link to “${f.name}” will lose access immediately.`, confirmLabel: "Revoke link", danger: true, onConfirm: () => { app.updateLink(f.id, null); app.toast("Link revoked", "info"); } })}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
      </div>
    </div>
  );
}

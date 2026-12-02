import { ArrowLeft, FolderPlus, Heart, Images, Plus, Upload, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { useApp } from "../../state/AppContext";
import type { MemberId, Photo } from "../../types";
import { ALBUMS, INITIAL_PHOTO_FAVS, PHOTOS, photoUrl } from "../../data/photos";
import { MEMBERS } from "../../data/members";
import { Avatar } from "../../components/shared/Avatar";
import { Button } from "../../components/shared/Button";
import { EmptyState } from "../../components/shared/EmptyState";
import { PageHeader } from "../../components/shared/SectionHeader";
import { useFakeLoading } from "../../hooks/useFakeLoading";
import { dateGroup, formatDay, formatRelative, pluralize } from "../../utils/format";
import { cn } from "../../utils/cn";
import { PhotoTile } from "./PhotoTile";
import { PhotoViewer } from "./PhotoViewer";

type Tab = "all" | "albums" | "favorites" | "recent" | "family";

const TABS: { id: Tab; label: string }[] = [
  { id: "all", label: "Timeline" },
  { id: "albums", label: "Albums" },
  { id: "favorites", label: "Favorites" },
  { id: "recent", label: "Recently added" },
  { id: "family", label: "Family" },
];

function dayLabel(iso: string) {
  const g = dateGroup(iso);
  const date = new Date(iso).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: new Date(iso).getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
  return g === "Today" || g === "Yesterday" ? { main: g, sub: date } : { main: date, sub: "" };
}

export default function PhotosPage() {
  const app = useApp();
  const [tab, setTab] = useState<Tab>("all");
  const [album, setAlbum] = useState<string | null>(null);
  const [person, setPerson] = useState<MemberId | "all">("all");
  const [favs, setFavs] = useState<string[]>(INITIAL_PHOTO_FAVS);
  const [viewer, setViewer] = useState<{ list: Photo[]; index: number } | null>(null);
  const loading = useFakeLoading(`${tab}-${album}`, 380);

  const toggleFav = (id: string) => {
    const on = favs.includes(id);
    setFavs(on ? favs.filter((f) => f !== id) : [...favs, id]);
    app.toast(on ? "Removed from favorite photos" : "Added to favorite photos", "info");
  };

  const byDate = useMemo(() => [...PHOTOS].sort((a, b) => +new Date(b.date) - +new Date(a.date)), []);
  const byAdded = useMemo(() => [...PHOTOS].sort((a, b) => +new Date(b.addedAt) - +new Date(a.addedAt)), []);

  const grouped = (list: Photo[], key: (p: Photo) => string, label: (iso: string) => { main: string; sub: string }) => {
    const groups: { key: string; main: string; sub: string; items: Photo[] }[] = [];
    list.forEach((p) => {
      const k = new Date(key(p)).toDateString();
      let g = groups.find((x) => x.key === k);
      if (!g) {
        g = { key: k, ...label(key(p)), items: [] };
        groups.push(g);
      }
      g.items.push(p);
    });
    return groups;
  };

  const open = (list: Photo[], p: Photo) => setViewer({ list, index: list.findIndex((x) => x.id === p.id) });

  const renderGrid = ({ list, caption }: { list: Photo[]; caption?: (p: Photo) => string }) => (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-2.5">
      {list.map((p) => (
        <PhotoTile key={p.id} photo={p} fav={favs.includes(p.id)} onOpen={() => open(list, p)} onFav={() => toggleFav(p.id)} caption={caption?.(p)} />
      ))}
    </div>
  );

  // Timeline renders each group's items only
  const renderTimeline = ({ list, by, label }: { list: Photo[]; by: (p: Photo) => string; label: (iso: string) => { main: string; sub: string } }) => (
    <div className="space-y-7">
      {grouped(list, by, label).map((g) => (
        <section key={g.key}>
          <div className="mb-2.5 flex items-baseline gap-2">
            <h2 className="text-[15px] font-semibold text-ink">{g.main}</h2>
            {g.sub && <span className="text-[12.5px] text-ink-3">{g.sub}</span>}
            <span className="text-[12px] text-ink-3">· {pluralize(g.items.length, "photo")}</span>
          </div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-2.5">
            {g.items.map((p) => (
              <PhotoTile key={p.id} photo={p} fav={favs.includes(p.id)} onOpen={() => open(list, p)} onFav={() => toggleFav(p.id)} caption={p.place} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );

  const skeleton = (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-2.5">
      {Array.from({ length: 12 }).map((_, i) => (
        <div key={i} className="skeleton aspect-[4/3] !rounded-xl" />
      ))}
    </div>
  );

  const currentAlbum = ALBUMS.find((a) => a.id === album);
  const favList = byDate.filter((p) => favs.includes(p.id));
  const personList = byDate.filter((p) => person === "all" || p.ownerId === person);

  let content: React.ReactNode;
  if (tab === "all") content = renderTimeline({ list: byDate, by: (p) => p.date, label: dayLabel });
  else if (tab === "recent")
    content = (
      <div>
        <p className="mb-4 text-[13px] text-ink-2">Photos your family added most recently — newest first.</p>
        {renderTimeline({ list: byAdded, by: (p) => p.addedAt, label: (iso) => ({ main: `Added ${formatRelative(iso).toLowerCase()}`, sub: formatDay(iso) }) })}
      </div>
    );
  else if (tab === "favorites")
    content = favList.length ? renderGrid({ list: favList, caption: (p) => p.place }) : <EmptyState icon={Heart} title="No favorite photos yet" description="Tap the heart on any photo to keep your best moments close." />;
  else if (tab === "family")
    content = (
      <div>
        <div className="mb-5 flex flex-wrap gap-2.5">
          <button onClick={() => setPerson("all")} className={cn("flex items-center gap-2 rounded-2xl border px-3.5 py-2 text-[13px] font-medium transition-all", person === "all" ? "border-brand/40 bg-brand-soft text-brand-ink" : "border-line bg-surface text-ink-2 hover:bg-subtle")}>
            <Users size={16} /> Everyone <span className="text-ink-3">{PHOTOS.length}</span>
          </button>
          {MEMBERS.map((m) => (
            <button key={m.id} onClick={() => setPerson(m.id)} className={cn("flex items-center gap-2 rounded-2xl border py-1.5 pr-3.5 pl-1.5 text-[13px] font-medium transition-all", person === m.id ? "border-brand/40 bg-brand-soft text-brand-ink" : "border-line bg-surface text-ink-2 hover:bg-subtle")}>
              <Avatar id={m.id} size={26} /> {m.name} <span className="text-ink-3">{PHOTOS.filter((p) => p.ownerId === m.id).length}</span>
            </button>
          ))}
        </div>
        {personList.length ? renderGrid({ list: personList, caption: (p) => p.place }) : <EmptyState icon={Images} title="No photos from this person yet" />}
      </div>
    );
  else if (currentAlbum) {
    const list = byDate.filter((p) => p.albumId === currentAlbum.id);
    content = (
      <div>
        <button onClick={() => setAlbum(null)} className="mb-3 flex items-center gap-1.5 rounded-lg px-2 py-1 text-[13px] font-medium text-brand hover:bg-brand-soft"><ArrowLeft size={15} /> All albums</button>
        <h2 className="text-[20px] font-semibold text-ink">{currentAlbum.title}</h2>
        <p className="mb-4 text-[13px] text-ink-2">{currentAlbum.description} · {pluralize(list.length, "photo")}</p>
        {renderGrid({ list, caption: (p) => p.place })}
      </div>
    );
  } else
    content = (
      <div className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-5">
        {ALBUMS.map((a) => {
          const list = byDate.filter((p) => p.albumId === a.id);
          const cover = PHOTOS.find((p) => p.id === a.coverId)!;
          return (
            <button key={a.id} onClick={() => setAlbum(a.id)} className="group text-left">
              <div className="relative">
                <div className="absolute inset-x-3 -top-1.5 h-full rounded-2xl bg-sunken transition-transform group-hover:-translate-y-0.5" />
                <div className="absolute inset-x-1.5 -top-0.5 h-full rounded-2xl bg-line-strong/70 transition-transform group-hover:-translate-y-0.5" />
                <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-sunken shadow-lift">
                  <img src={photoUrl(cover, 520, 390)} alt={a.title} loading="lazy" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" draggable={false} />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/45 to-transparent" />
                  <span className="absolute bottom-2.5 left-3 rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-semibold text-slate-700">{list.length} photos</span>
                </div>
              </div>
              <p className="mt-3 text-[14px] font-semibold text-ink">{a.title}</p>
              <p className="text-[12.5px] text-ink-3">{a.description}</p>
            </button>
          );
        })}
        <button onClick={() => app.toast("Creating albums isn't wired up in the prototype", "info")} className="flex aspect-[4/3] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line-strong text-ink-3 transition-colors hover:border-brand hover:bg-brand-soft hover:text-brand">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-sunken"><Plus size={20} /></span>
          <span className="text-[13px] font-medium">New album</span>
        </button>
      </div>
    );

  return (
    <div className="flex h-full flex-col bg-surface">
      <PageHeader title="Photos" subtitle={`${PHOTOS.length} photos and ${ALBUMS.length} albums from the whole family`} icon={<span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand"><Images size={20} /></span>}>
        <Button icon={FolderPlus} onClick={() => app.toast("Creating albums isn't wired up in the prototype", "info")}>New album</Button>
        <Button icon={Images} onClick={() => app.openDialog({ type: "googleImport" })}>Import from Google Photos</Button>
        <Button variant="primary" icon={Upload} onClick={() => app.openDialog({ type: "upload" })}>Add photos</Button>
      </PageHeader>
      <div className="flex gap-1 border-b border-line px-6">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => { setTab(t.id); setAlbum(null); }}
            className={cn("relative flex h-10 items-center gap-1.5 px-3 text-[13.5px] font-medium transition-colors", tab === t.id ? "text-brand-ink" : "text-ink-2 hover:text-ink")}
          >
            {t.id === "favorites" && <Heart size={14} />}
            {t.label}
            {t.id === "favorites" && <span className="rounded-full bg-sunken px-1.5 py-px text-[11px] font-semibold text-ink-2">{favs.length}</span>}
            {tab === t.id && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-brand" />}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{loading ? skeleton : <div className="anim-fade">{content}</div>}</div>

      {viewer && (
        <PhotoViewer
          photos={viewer.list}
          index={viewer.index}
          favs={favs}
          onIndex={(i) => setViewer({ ...viewer, index: i })}
          onClose={() => setViewer(null)}
          onFav={toggleFav}
          onToast={(m) => app.toast(m, "info")}
        />
      )}
    </div>
  );
}

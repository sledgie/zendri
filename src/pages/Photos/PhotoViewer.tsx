import { CalendarDays, ChevronLeft, ChevronRight, Download, Heart, Image as ImageIcon, Info, MapPin, Share2, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { Photo } from "../../types";
import { ALBUMS, photoUrl } from "../../data/photos";
import { memberById } from "../../data/members";
import { Avatar } from "../../components/shared/Avatar";
import { formatDateLong } from "../../utils/format";
import { cn } from "../../utils/cn";

interface Props {
  photos: Photo[];
  index: number;
  favs: string[];
  onIndex: (i: number) => void;
  onClose: () => void;
  onFav: (id: string) => void;
  onToast: (m: string) => void;
}

export function PhotoViewer({ photos, index, favs, onIndex, onClose, onFav, onToast }: Props) {
  const [info, setInfo] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const p = photos[index];
  const prev = () => onIndex((index - 1 + photos.length) % photos.length);
  const next = () => onIndex((index + 1) % photos.length);

  useEffect(() => {
    setLoaded(false);
  }, [p.id]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") prev();
      else if (e.key === "ArrowRight") next();
      else if (e.key === "Escape") onClose();
      else if (e.key.toLowerCase() === "i") setInfo((v) => !v);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  const owner = memberById(p.ownerId);
  const album = ALBUMS.find((a) => a.id === p.albumId);
  const isFav = favs.includes(p.id);
  const iconBtn = "flex h-9 w-9 items-center justify-center rounded-full text-white/85 transition-colors hover:bg-white/15 hover:text-white";

  return (
    <div className="anim-fade fixed inset-0 z-[85] flex flex-col bg-[#0a0e17]/95 backdrop-blur-md">
      <div className="flex h-14 shrink-0 items-center gap-3 px-4 text-white">
        <button onClick={onClose} aria-label="Close viewer" className={iconBtn}><X size={20} /></button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-semibold">{p.title}</p>
          <p className="truncate text-[12px] text-white/60">{index + 1} of {photos.length} · {new Date(p.date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</p>
        </div>
        <button onClick={() => onFav(p.id)} aria-label="Favorite" className={cn(iconBtn, isFav && "text-rose-400 hover:text-rose-400")}><Heart size={19} fill={isFav ? "currentColor" : "none"} /></button>
        <button onClick={() => onToast("Share dialog for photos isn't part of this prototype")} aria-label="Share" className={iconBtn}><Share2 size={18} /></button>
        <button onClick={() => onToast(`Downloading “${p.title}.jpg”…`)} aria-label="Download" className={iconBtn}><Download size={18} /></button>
        <button onClick={() => setInfo((v) => !v)} aria-label="Info" className={cn(iconBtn, info && "bg-white/15 text-white")}><Info size={18} /></button>
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="relative flex min-w-0 flex-1 items-center justify-center px-16 pb-2">
          <button onClick={prev} aria-label="Previous photo" className="absolute left-4 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur transition-all hover:scale-105 hover:bg-white/25"><ChevronLeft size={24} /></button>
          <div className="relative flex h-full w-full items-center justify-center">
            {!loaded && <div className="skeleton absolute h-[60%] w-[70%] opacity-30" />}
            <img
              key={p.id}
              src={photoUrl(p, 1600, 1067)}
              alt={p.title}
              onLoad={() => setLoaded(true)}
              draggable={false}
              className={cn("max-h-full max-w-full rounded-lg object-contain shadow-2xl transition-opacity duration-300", loaded ? "opacity-100" : "opacity-0")}
            />
          </div>
          <button onClick={next} aria-label="Next photo" className="absolute right-4 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur transition-all hover:scale-105 hover:bg-white/25"><ChevronRight size={24} /></button>
        </div>

        {info && (
          <aside className="anim-slide-r hidden w-[290px] shrink-0 overflow-y-auto border-l border-white/10 bg-white/[0.04] p-5 text-white md:block">
            <h3 className="text-[15px] font-semibold">{p.title}</h3>
            <dl className="mt-5 space-y-4 text-[13px]">
              <div className="flex gap-3"><Avatar id={owner.id} size={32} /><div><dt className="text-white/50">Added by</dt><dd className="font-medium">{owner.fullName}</dd></div></div>
              <div className="flex gap-3"><CalendarDays size={18} className="mt-0.5 text-white/50" /><div><dt className="text-white/50">Taken</dt><dd className="font-medium">{formatDateLong(p.date)}</dd></div></div>
              <div className="flex gap-3"><MapPin size={18} className="mt-0.5 text-white/50" /><div><dt className="text-white/50">Place</dt><dd className="font-medium">{p.place}</dd></div></div>
              <div className="flex gap-3"><ImageIcon size={18} className="mt-0.5 text-white/50" /><div><dt className="text-white/50">Album</dt><dd className="font-medium">{album?.title}</dd></div></div>
            </dl>
            <p className="mt-6 text-[12px] text-white/40">{p.w} × {p.h} · JPEG</p>
          </aside>
        )}
      </div>

      <div className="flex h-[74px] shrink-0 items-center justify-center gap-1.5 overflow-x-auto px-4 pb-3">
        {photos.map((t, i) => (
          <button key={t.id} onClick={() => onIndex(i)} className={cn("h-[50px] w-[68px] shrink-0 overflow-hidden rounded-lg transition-all", i === index ? "scale-105 opacity-100 ring-2 ring-white" : "opacity-50 hover:opacity-90")}>
            <img src={photoUrl(t, 136, 100)} alt="" className="h-full w-full object-cover" draggable={false} />
          </button>
        ))}
      </div>
    </div>
  );
}

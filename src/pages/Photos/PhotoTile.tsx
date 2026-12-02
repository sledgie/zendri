import { Heart } from "lucide-react";
import { useState } from "react";
import type { Photo } from "../../types";
import { photoUrl } from "../../data/photos";
import { cn } from "../../utils/cn";
import { Avatar } from "../../components/shared/Avatar";

export function PhotoTile({
  photo,
  fav,
  onOpen,
  onFav,
  caption,
  className,
}: {
  photo: Photo;
  fav: boolean;
  onOpen: () => void;
  onFav: () => void;
  caption?: string;
  className?: string;
}) {
  const [loaded, setLoaded] = useState(false);
  return (
    <div
      onClick={onOpen}
      className={cn("group relative aspect-[4/3] cursor-pointer overflow-hidden rounded-xl bg-sunken shadow-card transition-all duration-200 hover:shadow-lift", !loaded && "skeleton", className)}
    >
      <img
        src={photoUrl(photo, 480, 360)}
        alt={photo.title}
        loading="lazy"
        draggable={false}
        onLoad={() => setLoaded(true)}
        className={cn("h-full w-full object-cover transition-all duration-500 group-hover:scale-105", loaded ? "opacity-100" : "opacity-0")}
      />
      <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/25 opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-2.5 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
        <div className="min-w-0">
          <p className="truncate text-[12.5px] font-semibold text-white">{photo.title}</p>
          {caption && <p className="truncate text-[11px] text-white/80">{caption}</p>}
        </div>
        <Avatar id={photo.ownerId} size={22} ring />
      </div>
      <button
        onClick={(e) => {
          e.stopPropagation();
          onFav();
        }}
        aria-label={fav ? "Remove from favorites" : "Add to favorites"}
        className={cn(
          "absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-full backdrop-blur transition-all",
          fav ? "bg-white/95 text-rose-500 opacity-100" : "bg-black/30 text-white opacity-0 group-hover:opacity-100 hover:bg-black/45"
        )}
      >
        <Heart size={14} fill={fav ? "currentColor" : "none"} />
      </button>
    </div>
  );
}

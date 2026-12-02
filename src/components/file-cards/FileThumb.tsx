import { Play } from "lucide-react";
import { useState } from "react";
import type { FileItem } from "../../types";
import { cn } from "../../utils/cn";
import { FileIcon } from "./FileIcon";
import { useThumbUrl } from "../../lib/thumbs";

interface Props {
  file: FileItem;
  iconSize?: number;
  className?: string;
  /** use photo preview when available */
  cover?: boolean;
}

export function FileThumb({ file, iconSize = 56, className, cover = true }: Props) {
  const [failed, setFailed] = useState(false);
  const thumb = useThumbUrl(cover ? file : undefined);
  const src = file.image ?? thumb;
  const hasImage = cover && src && !failed && (file.kind === "image" || file.kind === "video");
  if (hasImage) {
    return (
      <div className={cn("relative h-full w-full overflow-hidden bg-sunken", className)}>
        <img src={src} alt={file.name} loading="lazy" draggable={false} onError={() => setFailed(true)} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105" />
        {file.kind === "video" && (
          <span className="absolute inset-0 flex items-center justify-center bg-black/10">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-slate-800 shadow-lift backdrop-blur">
              <Play size={15} fill="currentColor" className="ml-0.5" />
            </span>
          </span>
        )}
      </div>
    );
  }
  return (
    <div className={cn("flex h-full w-full items-center justify-center", className)}>
      <FileIcon kind={file.kind} size={iconSize} shared={file.kind === "folder" && file.shares.length > 0} className="drop-shadow-sm transition-transform duration-200 group-hover:scale-105" />
    </div>
  );
}

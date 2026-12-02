import { CheckCircle2, HardDrive, LayoutGrid, List, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { useApp } from "../../state/AppContext";
import { useFamily } from "../../state/FamilyContext";
import { formatBytes, pluralize } from "../../utils/format";
import { IconButton } from "../shared/Button";

export function StatusBar() {
  const { loc, files, selection, viewMode, setViewMode, trash } = useApp();
  const { storage } = useFamily();
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    setSyncing(true);
    const t = setTimeout(() => setSyncing(false), 1400);
    return () => clearTimeout(t);
  }, [files.length]);

  let left = "";
  if (loc.page === "files") {
    const n = files.filter((f) => f.parentId === loc.folderId).length;
    left = pluralize(n, "item");
  } else if (loc.page === "trash") left = pluralize(trash.length, "item");
  else if (loc.page === "favorites") left = pluralize(files.filter((f) => f.starred).length, "favorite");
  else left = "HOMEROOM Family Cloud";

  const sel = selection.map((id) => files.find((f) => f.id === id)).filter(Boolean) as typeof files;
  const selSize = sel.reduce((a, f) => a + f.size, 0);

  return (
    <footer className="flex h-7 shrink-0 items-center gap-4 border-t border-line bg-chrome px-4 text-[12px] text-ink-2">
      <span>{left}</span>
      {sel.length > 0 && (
        <span className="anim-fade font-medium text-ink">
          {pluralize(sel.length, "item")} selected{selSize > 0 && ` · ${formatBytes(selSize)}`}
        </span>
      )}
      <div className="ml-auto flex items-center gap-4">
        <span className="hidden items-center gap-1.5 sm:flex">
          {syncing ? (
            <>
              <RefreshCw size={12} className="spin text-brand" /> Syncing…
            </>
          ) : (
            <>
              <CheckCircle2 size={12} className="text-ok" /> Up to date
            </>
          )}
        </span>
        <span className="hidden items-center gap-1.5 md:flex">
          <HardDrive size={12} /> {storage ? `${formatBytes(storage.total - storage.free)} of ${formatBytes(storage.total)} used` : "Drive offline"}
        </span>
        {loc.page === "files" && (
          <span className="flex items-center">
            <IconButton icon={List} label="List view" size={22} iconSize={13} active={viewMode === "list"} onClick={() => setViewMode("list")} />
            <IconButton icon={LayoutGrid} label="Grid view" size={22} iconSize={13} active={viewMode === "grid"} onClick={() => setViewMode("grid")} />
          </span>
        )}
      </div>
    </footer>
  );
}

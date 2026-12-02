import { ArrowLeft, ArrowRight, ArrowUp, ChevronRight, Home, Search, X } from "lucide-react";
import { Fragment } from "react";
import { useApp } from "../../state/AppContext";
import { ancestorsOf } from "../../utils/format";
import { cn } from "../../utils/cn";
import { IconButton } from "../shared/Button";

export function NavBar({ filter, setFilter }: { filter: string; setFilter: (v: string) => void }) {
  const app = useApp();
  const { loc, files, canBack, canForward, back, forward, up, navigate, dragIds, moveFiles, setDragIds } = app;
  const crumbs = [{ id: null as string | null, name: "My Files" }, ...ancestorsOf(files, loc.folderId).map((f) => ({ id: f.id as string | null, name: f.name }))];
  const folderName = crumbs[crumbs.length - 1].name;

  return (
    <div className="flex h-[50px] shrink-0 items-center gap-2 border-b border-line bg-chrome px-3">
      <div className="flex items-center">
        <IconButton icon={ArrowLeft} label="Back" disabled={!canBack} onClick={back} />
        <IconButton icon={ArrowRight} label="Forward" disabled={!canForward} onClick={forward} />
        <IconButton icon={ArrowUp} label="Up one level" onClick={up} />
        <IconButton icon={Home} label="Home" onClick={() => navigate({ page: "home" })} />
      </div>
      <nav aria-label="Breadcrumb" className="flex h-9 min-w-0 flex-1 items-center gap-0.5 overflow-hidden rounded-lg border border-line-strong bg-surface px-1.5 shadow-card">
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1;
          const droppable = dragIds.length > 0 && !last;
          return (
            <Fragment key={c.id ?? "root"}>
              {i > 0 && <ChevronRight size={14} className="shrink-0 text-ink-3" />}
              <button
                onClick={() => navigate({ page: "files", folderId: c.id })}
                onDragOver={(e) => droppable && e.preventDefault()}
                onDrop={(e) => {
                  if (!droppable) return;
                  e.preventDefault();
                  moveFiles(dragIds, c.id);
                  setDragIds([]);
                }}
                className={cn(
                  "focus-ring flex h-7 shrink-0 items-center rounded-md px-2 text-[13px] transition-colors hover:bg-subtle",
                  last ? "font-semibold text-ink" : "text-ink-2 hover:text-ink",
                  droppable && "ring-1 ring-brand/30"
                )}
              >
                {i === 0 && <span className="mr-1.5 h-2 w-2 rounded-full bg-brand" />}
                <span className="max-w-[160px] truncate">{c.name}</span>
              </button>
            </Fragment>
          );
        })}
      </nav>
      <div className="relative hidden w-[240px] shrink-0 md:block">
        <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-3" />
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder={`Filter in ${folderName}`}
          className="focus-ring h-9 w-full rounded-lg border border-line-strong bg-surface pr-8 pl-9 text-[13px] text-ink shadow-card placeholder:text-ink-3"
        />
        {filter && (
          <button onClick={() => setFilter("")} className="absolute top-1/2 right-2 -translate-y-1/2 text-ink-3 hover:text-ink" aria-label="Clear filter">
            <X size={14} />
          </button>
        )}
      </div>
    </div>
  );
}

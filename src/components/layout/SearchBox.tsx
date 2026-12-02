import { ArrowRight, Clock, Lightbulb, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "../../state/AppContext";
import { useClickOutside } from "../../hooks/useClickOutside";
import { SEARCH_SUGGESTIONS } from "../../data/misc";
import { MEMBERS, memberName } from "../../data/members";
import { runSearch } from "../../utils/search";
import { pathString, TYPE_FILTERS } from "../../utils/format";
import { FileIcon } from "../file-cards/FileIcon";
import { Chip } from "../shared/Controls";
import { Highlight } from "../shared/Highlight";
import { Avatar } from "../shared/Avatar";
import { cn } from "../../utils/cn";

export function SearchBox() {
  const app = useApp();
  const { search, files, setQuery, setFilters, commitSearch } = app;
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useClickOutside(ref, () => setOpen(false), open);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        input.current?.focus();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  const q = search.query.trim();
  const results = useMemo(() => (q || search.filters.type !== "all" || search.filters.owner !== "all" ? runSearch(files, q, search.filters) : []), [files, q, search.filters]);

  const go = (text: string) => {
    commitSearch(text);
    setOpen(false);
    input.current?.blur();
  };

  return (
    <div ref={ref} className="relative w-full max-w-[560px]">
      <div
        className={cn(
          "flex h-9 items-center gap-2.5 rounded-lg border bg-surface px-3 shadow-card transition-all duration-150",
          open ? "border-brand ring-2 ring-brand/20" : "border-line-strong hover:border-ink-3/40"
        )}
      >
        <Search size={16} className="shrink-0 text-ink-3" />
        <input
          ref={input}
          value={search.query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") go(search.query);
            if (e.key === "Escape") {
              setOpen(false);
              input.current?.blur();
            }
          }}
          placeholder="Search files, folders and people"
          className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-3"
        />
        {search.query ? (
          <button onClick={() => { setQuery(""); input.current?.focus(); }} aria-label="Clear search" className="text-ink-3 hover:text-ink">
            <X size={15} />
          </button>
        ) : (
          <kbd className="hidden rounded-md border border-line bg-subtle px-1.5 py-0.5 text-[10.5px] font-medium text-ink-3 sm:block">Ctrl K</kbd>
        )}
      </div>

      {open && (
        <div className="anim-pop absolute top-full right-0 left-0 z-50 mt-2 max-h-[72vh] overflow-y-auto rounded-2xl border border-line bg-surface p-2 shadow-pop">
          <div className="flex flex-wrap gap-1.5 px-2 pt-1 pb-2">
            {TYPE_FILTERS.slice(0, 7).map((t) => (
              <Chip key={t.id} active={search.filters.type === t.id && t.id !== "all"} onClick={() => setFilters({ ...search.filters, type: search.filters.type === t.id ? "all" : t.id })}>
                {t.label}
              </Chip>
            ))}
          </div>
          <div className="flex items-center gap-1.5 px-2 pb-2">
            <span className="text-[11.5px] font-medium text-ink-3">Owner</span>
            {MEMBERS.map((m) => (
              <button
                key={m.id}
                onClick={() => setFilters({ ...search.filters, owner: search.filters.owner === m.id ? "all" : m.id })}
                className={cn("flex items-center gap-1.5 rounded-full border py-0.5 pr-2.5 pl-0.5 text-[12px] font-medium transition-colors", search.filters.owner === m.id ? "border-brand/40 bg-brand-soft text-brand-ink" : "border-line text-ink-2 hover:bg-subtle")}
              >
                <Avatar id={m.id} size={20} /> {m.name}
              </button>
            ))}
          </div>
          <div className="mx-1 my-1 h-px bg-line" />

          {results.length === 0 && !q && search.filters.type === "all" && search.filters.owner === "all" ? (
            <>
              {search.recent.length > 0 && (
                <div className="px-1 py-1">
                  <div className="flex items-center justify-between px-2 py-1">
                    <span className="text-[11px] font-semibold tracking-wide text-ink-3 uppercase">Recent searches</span>
                    <button onClick={app.clearRecentSearches} className="text-[12px] text-brand hover:underline">Clear</button>
                  </div>
                  {search.recent.map((r) => (
                    <div key={r} className="group flex items-center rounded-lg hover:bg-subtle">
                      <button onClick={() => go(r)} className="flex flex-1 items-center gap-3 px-2 py-2 text-left text-[13.5px] text-ink">
                        <Clock size={15} className="text-ink-3" /> {r}
                      </button>
                      <button onClick={() => app.removeRecentSearch(r)} className="mr-2 text-ink-3 opacity-0 group-hover:opacity-100 hover:text-ink" aria-label={`Remove ${r}`}>
                        <X size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <div className="px-1 py-1">
                <div className="px-2 py-1 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">Suggestions</div>
                {SEARCH_SUGGESTIONS.map((s) => (
                  <button key={s.label} onClick={() => go(s.query)} className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-[13.5px] text-ink hover:bg-subtle">
                    <Lightbulb size={15} className="text-warn" /> {s.label}
                  </button>
                ))}
              </div>
            </>
          ) : results.length === 0 ? (
            <div className="px-4 py-8 text-center">
              <p className="text-[14px] font-medium text-ink">No results for “{q}”</p>
              <p className="mt-1 text-[12.5px] text-ink-2">Check the spelling or loosen the filters above.</p>
            </div>
          ) : (
            <div className="px-1 py-1">
              <div className="px-2 py-1 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">Files &amp; folders</div>
              {results.slice(0, 6).map((f) => (
                <button
                  key={f.id}
                  onClick={() => {
                    setOpen(false);
                    if (f.kind === "folder") app.openItem(f.id);
                    else {
                      app.navigate({ page: "files", folderId: f.parentId });
                      app.setSelection([f.id]);
                    }
                  }}
                  className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-subtle"
                >
                  <FileIcon kind={f.kind} size={30} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium text-ink"><Highlight text={f.name} query={q} /></span>
                    <span className="block truncate text-[12px] text-ink-3">{pathString(files, f.parentId)} · {memberName(f.ownerId)}</span>
                  </span>
                </button>
              ))}
              <button onClick={() => go(search.query)} className="mt-1 flex w-full items-center justify-between rounded-lg bg-brand-soft px-3 py-2 text-[13px] font-semibold text-brand-ink hover:brightness-95">
                See all {results.length} result{results.length > 1 ? "s" : ""}
                <ArrowRight size={15} />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

import { Clock, Search, SearchX, X } from "lucide-react";
import { useMemo, useState } from "react";
import { useApp } from "../../state/AppContext";
import type { SortState } from "../../types";
import { FileCollection } from "../../components/file-explorer/FileCollection";
import { useExplorerKeys } from "../../components/file-explorer/useExplorerKeys";
import { EmptyState } from "../../components/shared/EmptyState";
import { Chip, Select } from "../../components/shared/Controls";
import { PageHeader } from "../../components/shared/SectionHeader";
import { Button } from "../../components/shared/Button";
import { MEMBERS, memberName } from "../../data/members";
import { runSearch } from "../../utils/search";
import { pluralize, sortFiles, TYPE_FILTERS } from "../../utils/format";

export default function SearchPage() {
  const app = useApp();
  const { files, search, setFilters } = app;
  const [sort, setSort] = useState<SortState | null>(null);
  const q = search.query.trim();
  const f = search.filters;
  const hasFilter = f.type !== "all" || f.owner !== "all" || f.location !== "all";

  const results = useMemo(() => {
    if (!q && !hasFilter) return [];
    const r = runSearch(files, q, f);
    return sort ? sortFiles(r, sort, files, memberName, false) : r;
  }, [files, q, f, hasFilter, sort]);
  useExplorerKeys(results.map((r) => r.id));

  const topFolders = files.filter((x) => x.parentId === null && x.kind === "folder");

  return (
    <div className="flex h-full flex-col bg-surface">
      <PageHeader
        title={q ? `Results for “${q}”` : "Search"}
        subtitle={q || hasFilter ? `${pluralize(results.length, "result")} across the family cloud` : "Type in the search bar above, or pick a filter to browse"}
        icon={<span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand"><Search size={20} /></span>}
      >
        {(q || hasFilter) && (
          <Button
            icon={X}
            onClick={() => {
              app.setQuery("");
              setFilters({ type: "all", owner: "all", location: "all" });
            }}
          >
            Clear search
          </Button>
        )}
      </PageHeader>

      <div className="space-y-3 border-b border-line px-6 pb-4">
        <div className="flex flex-wrap gap-1.5">
          {TYPE_FILTERS.map((t) => (
            <Chip key={t.id} active={f.type === t.id} onClick={() => setFilters({ ...f, type: t.id })}>
              {t.label}
            </Chip>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-[12.5px] text-ink-3">
            Owner
            <Select value={f.owner} onChange={(e) => setFilters({ ...f, owner: e.target.value })} className="w-[150px]">
              <option value="all">Anyone</option>
              {MEMBERS.map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </Select>
          </label>
          <label className="flex items-center gap-2 text-[12.5px] text-ink-3">
            Location
            <Select value={f.location} onChange={(e) => setFilters({ ...f, location: e.target.value })} className="w-[200px]">
              <option value="all">Everywhere</option>
              <option value="root">My Files (top level)</option>
              {topFolders.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </Select>
          </label>
          <label className="ml-auto flex items-center gap-2 text-[12.5px] text-ink-3">
            Sort
            <Select value={sort?.key ?? "relevance"} onChange={(e) => setSort(e.target.value === "relevance" ? null : { key: e.target.value as SortState["key"], dir: e.target.value === "modified" || e.target.value === "size" ? "desc" : "asc" })} className="w-[160px]">
              <option value="relevance">Best match</option>
              <option value="modified">Date modified</option>
              <option value="name">Name</option>
              <option value="size">Size</option>
            </Select>
          </label>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {!q && !hasFilter ? (
          <EmptyState
            icon={Search}
            title="Find anything, fast"
            description="Search by file name, person or type. Your recent searches are below."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                {search.recent.length === 0 && <span className="flex items-center gap-1.5 text-[13px] text-ink-3"><Clock size={14} /> No recent searches</span>}
                {search.recent.map((r) => (
                  <Chip key={r} icon={Clock} onClick={() => app.commitSearch(r)}>{r}</Chip>
                ))}
              </div>
            }
          />
        ) : (
          <FileCollection
            items={results}
            view="list"
            columns={["location", "modified", "type", "owner"]}
            sort={sort ?? undefined}
            onSort={setSort}
            empty={
              <EmptyState
                icon={SearchX}
                title="No matching files"
                description="Nothing matched your search. Try fewer words, or loosen the type, owner and location filters."
                action={<Button onClick={() => setFilters({ type: "all", owner: "all", location: "all" })}>Reset filters</Button>}
              />
            }
          />
        )}
      </div>
    </div>
  );
}

import { Clock, LayoutGrid, List } from "lucide-react";
import { useMemo, useState } from "react";
import { useApp } from "../../state/AppContext";
import type { SortState, ViewMode } from "../../types";
import { FileCollection } from "../../components/file-explorer/FileCollection";
import { useExplorerKeys } from "../../components/file-explorer/useExplorerKeys";
import { DetailsToggle } from "../../components/file-explorer/ExplorerToolbar";
import { EmptyState } from "../../components/shared/EmptyState";
import { Chip, Segmented, Select } from "../../components/shared/Controls";
import { PageHeader } from "../../components/shared/SectionHeader";
import { Button } from "../../components/shared/Button";
import { memberName } from "../../data/members";
import { category, dateGroup, sortFiles, TYPE_FILTERS } from "../../utils/format";

export default function RecentPage() {
  const app = useApp();
  const { files } = app;
  const [type, setType] = useState("all");
  const [sort, setSort] = useState<SortState>({ key: "opened", dir: "desc" });
  const [view, setView] = useState<ViewMode>("list");

  const items = useMemo(() => {
    const base = files.filter((f) => f.lastOpened && (type === "all" || category(f.kind) === type));
    return sortFiles(base, sort, files, memberName, false);
  }, [files, type, sort]);
  useExplorerKeys(items.map((i) => i.id));

  return (
    <div className="flex h-full flex-col bg-surface">
      <PageHeader title="Recent" subtitle="Files you and your family opened or changed lately" icon={<span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand"><Clock size={20} /></span>}>
        <Select value={sort.key} onChange={(e) => setSort({ key: e.target.value as SortState["key"], dir: e.target.value === "name" || e.target.value === "owner" || e.target.value === "type" ? "asc" : "desc" })} className="w-[164px]" aria-label="Sort by">
          <option value="opened">Sort: Last opened</option>
          <option value="modified">Sort: Date modified</option>
          <option value="name">Sort: Name</option>
          <option value="type">Sort: Type</option>
          <option value="owner">Sort: Owner</option>
          <option value="location">Sort: Location</option>
        </Select>
        <Segmented value={view} onChange={setView} options={[{ value: "list", icon: List, title: "List view" }, { value: "grid", icon: LayoutGrid, title: "Grid view" }]} />
        <DetailsToggle />
      </PageHeader>
      <div className="flex flex-wrap gap-1.5 px-6 pb-3">
        {TYPE_FILTERS.filter((t) => t.id !== "archive" && t.id !== "folder").map((t) => (
          <Chip key={t.id} active={type === t.id} onClick={() => setType(t.id)}>
            {t.label}
          </Chip>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        <FileCollection
          items={items}
          view={view}
          columns={["opened", "type", "owner", "location"]}
          sort={sort}
          onSort={setSort}
          groupBy={sort.key === "opened" && sort.dir === "desc" ? (f) => dateGroup(f.lastOpened ?? f.modified) : undefined}
          empty={<EmptyState icon={Clock} title="Nothing here yet" description="No recent files match this filter. Open something and it will show up here." action={<Button onClick={() => setType("all")}>Show all types</Button>} />}
        />
      </div>
    </div>
  );
}

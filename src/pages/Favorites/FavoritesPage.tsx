import { LayoutGrid, List, Star } from "lucide-react";
import { useMemo, useState } from "react";
import { useApp } from "../../state/AppContext";
import type { ViewMode } from "../../types";
import { FileCollection } from "../../components/file-explorer/FileCollection";
import { useExplorerKeys } from "../../components/file-explorer/useExplorerKeys";
import { DetailsToggle } from "../../components/file-explorer/ExplorerToolbar";
import { EmptyState } from "../../components/shared/EmptyState";
import { Segmented } from "../../components/shared/Controls";
import { PageHeader, SectionHeader } from "../../components/shared/SectionHeader";
import { Button } from "../../components/shared/Button";
import { memberName } from "../../data/members";
import { pluralize, sortFiles } from "../../utils/format";

export default function FavoritesPage() {
  const app = useApp();
  const { files, sort, setSort } = app;
  const [view, setView] = useState<ViewMode>("grid");

  const starred = useMemo(() => sortFiles(files.filter((f) => f.starred), sort, files, memberName), [files, sort]);
  const folders = starred.filter((f) => f.kind === "folder");
  const docs = starred.filter((f) => f.kind !== "folder");
  useExplorerKeys(starred.map((i) => i.id));

  const empty = (
    <EmptyState
      icon={Star}
      title="No favorites yet"
      description="Star the folders and files your family reaches for most, and they'll be waiting for you right here."
      action={<Button variant="primary" onClick={() => app.navigate({ page: "files" })}>Browse My Files</Button>}
    />
  );

  return (
    <div className="flex h-full flex-col bg-surface">
      <PageHeader
        title="Favorites"
        subtitle={starred.length ? `${pluralize(starred.length, "starred item")} · click the star on any file to remove it` : "Your starred files and folders"}
        icon={<span className="flex h-10 w-10 items-center justify-center rounded-xl bg-warn-soft text-amber-500"><Star size={20} fill="currentColor" /></span>}
      >
        <Segmented value={view} onChange={setView} options={[{ value: "grid", icon: LayoutGrid, title: "Grid view" }, { value: "list", icon: List, title: "List view" }]} />
        <DetailsToggle />
      </PageHeader>
      <div className="min-h-0 flex-1 overflow-auto">
        {starred.length === 0 ? (
          empty
        ) : view === "list" ? (
          <FileCollection items={starred} view="list" columns={["location", "modified", "owner"]} sort={sort} onSort={setSort} />
        ) : (
          <div className="px-3 pb-6">
            {folders.length > 0 && (
              <div className="px-3 pt-1">
                <SectionHeader title="Folders" subtitle={pluralize(folders.length, "folder")} />
              </div>
            )}
            {folders.length > 0 && <FileCollection items={folders} view="grid" compact />}
            {docs.length > 0 && (
              <div className="px-3 pt-4">
                <SectionHeader title="Files" subtitle={pluralize(docs.length, "file")} />
              </div>
            )}
            {docs.length > 0 && <FileCollection items={docs} view="grid" compact />}
          </div>
        )}
      </div>
    </div>
  );
}

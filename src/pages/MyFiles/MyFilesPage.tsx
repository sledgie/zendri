import { FilePlus2, FolderOpen, SearchX, Upload, FolderPlus } from "lucide-react";
import { useMemo, useState } from "react";
import { useApp } from "../../state/AppContext";
import { ExplorerToolbar } from "../../components/file-explorer/ExplorerToolbar";
import { NavBar } from "../../components/file-explorer/NavBar";
import { FileCollection } from "../../components/file-explorer/FileCollection";
import { useExplorerKeys } from "../../components/file-explorer/useExplorerKeys";
import { EmptyState } from "../../components/shared/EmptyState";
import { Button } from "../../components/shared/Button";
import { FileSkeleton } from "../../components/shared/Skeletons";
import { useFakeLoading } from "../../hooks/useFakeLoading";
import { memberName } from "../../data/members";
import { sortFiles } from "../../utils/format";

export default function MyFilesPage() {
  const app = useApp();
  const { files, loc, sort, setSort, viewMode } = app;
  const [filter, setFilter] = useState("");
  const loading = useFakeLoading(loc.folderId, 300);

  const items = useMemo(() => {
    const inFolder = files.filter((f) => f.parentId === loc.folderId);
    const filtered = filter ? inFolder.filter((f) => f.name.toLowerCase().includes(filter.toLowerCase())) : inFolder;
    return sortFiles(filtered, sort, files, memberName);
  }, [files, loc.folderId, sort, filter]);

  const ids = useMemo(() => items.map((i) => i.id), [items]);
  useExplorerKeys(ids);

  const empty = filter ? (
    <EmptyState icon={SearchX} title={`No matches for “${filter}”`} description="Try a different name, or clear the filter to see everything in this folder." action={<Button onClick={() => setFilter("")}>Clear filter</Button>} />
  ) : (
    <EmptyState
      icon={FolderOpen}
      title="This folder is empty"
      description="Drag files here, upload something new, or create a folder to start organizing."
      action={
        <>
          <Button variant="primary" icon={Upload} onClick={() => app.openDialog({ type: "upload" })}>Upload files</Button>
          <Button icon={FolderPlus} onClick={() => app.openDialog({ type: "newFolder" })}>New folder</Button>
          <Button icon={FilePlus2} onClick={() => app.createFile("docx")}>New document</Button>
        </>
      }
    />
  );

  return (
    <div className="flex h-full min-w-0 flex-col bg-surface">
      <ExplorerToolbar visibleIds={ids} />
      <NavBar filter={filter} setFilter={setFilter} />
      <div className="min-h-0 flex-1 overflow-auto">
        {loading ? (
          <FileSkeleton view={viewMode} />
        ) : (
          <FileCollection items={items} view={viewMode} sort={sort} onSort={setSort} backgroundMenu acceptUploads empty={empty} />
        )}
      </div>
    </div>
  );
}

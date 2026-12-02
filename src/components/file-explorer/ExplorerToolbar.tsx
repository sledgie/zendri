import {
  ArrowDownUp,
  ChevronDown,
  ClipboardPaste,
  Copy,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  FolderPlus,
  Info,
  LayoutGrid,
  List,
  MoreHorizontal,
  PanelRight,
  Pencil,
  Plus,
  RefreshCw,
  Share2,
  SquareCheck,
  Trash2,
  Upload,
  Images,
  FolderInput,
  type LucideIcon,
} from "lucide-react";
import type { ButtonHTMLAttributes } from "react";
import { useApp } from "../../state/AppContext";
import { cn } from "../../utils/cn";
import { MenuList } from "../menus/MenuList";
import { sortEntries } from "../menus/menuBuilders";
import { Popover } from "../shared/Popover";
import { IconButton } from "../shared/Button";
import { Segmented } from "../shared/Controls";

function Cmd({ icon: Icon, label, caret, className, ...rest }: { icon: LucideIcon; label: string; caret?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...rest}
      title={label}
      className={cn(
        "focus-ring flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-ink transition-all duration-150 hover:bg-sunken/70 active:scale-[.97] disabled:pointer-events-none disabled:opacity-40",
        className
      )}
    >
      <Icon size={16} className="text-brand" />
      <span className="hidden xl:inline">{label}</span>
      {caret && <ChevronDown size={12} className="text-ink-3" />}
    </button>
  );
}

const Sep = () => <span className="mx-1 h-5 w-px shrink-0 bg-line-strong/70" />;

export function DetailsToggle() {
  const { detailsOpen, setDetailsOpen } = useApp();
  return <IconButton icon={PanelRight} label={detailsOpen ? "Hide details pane" : "Show details pane"} active={detailsOpen} onClick={() => setDetailsOpen(!detailsOpen)} />;
}

export function ExplorerToolbar({ visibleIds }: { visibleIds: string[] }) {
  const app = useApp();
  const { selection, viewMode, setViewMode, sort, setSort, clipboard } = app;
  const single = selection.length === 1;
  const any = selection.length > 0;

  return (
    <div className="flex h-12 shrink-0 items-center gap-0.5 overflow-x-auto border-b border-line bg-surface px-3">
      <Popover
        trigger={({ toggle, open }) => (
          <button
            onClick={toggle}
            className={cn("focus-ring flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-brand pr-2 pl-3 text-[13px] font-semibold text-white shadow-card transition-all hover:bg-brand-strong active:scale-[.97]", open && "bg-brand-strong")}
          >
            <Plus size={16} strokeWidth={2.4} /> New <ChevronDown size={13} className="opacity-80" />
          </button>
        )}
      >
        {({ close }) => (
          <MenuList
            onClose={close}
            items={[
              { label: "Folder", icon: FolderPlus, onSelect: () => app.openDialog({ type: "newFolder" }) },
              "divider",
              { label: "Document", icon: FileText, onSelect: () => app.createFile("docx") },
              { label: "Spreadsheet", icon: FileSpreadsheet, onSelect: () => app.createFile("xlsx") },
              { label: "Text file", icon: FilePlus2, onSelect: () => app.createFile("txt") },
              "divider",
              { label: "Upload files…", icon: Upload, onSelect: () => app.openDialog({ type: "upload" }) },
              { label: "Import from Google Photos…", icon: Images, onSelect: () => app.openDialog({ type: "googleImport" }) },
            ]}
          />
        )}
      </Popover>
      <Sep />
      <Cmd icon={FolderPlus} label="New folder" onClick={() => app.openDialog({ type: "newFolder" })} />
      <Cmd icon={Upload} label="Upload" onClick={() => app.openDialog({ type: "upload" })} />
      <Cmd icon={Share2} label="Share" disabled={!single} onClick={() => app.openDialog({ type: "share", id: selection[0] })} />
      <Sep />
      <IconButton icon={Copy} label="Copy" disabled={!any} onClick={() => app.copyToClipboard(selection, "copy")} />
      <IconButton icon={ClipboardPaste} label="Paste" disabled={!clipboard} onClick={() => app.paste()} />
      <IconButton icon={FolderInput} label="Move to…" disabled={!any} onClick={() => app.openDialog({ type: "move", ids: selection })} />
      <IconButton icon={Pencil} label="Rename" disabled={!single} onClick={() => app.openDialog({ type: "rename", id: selection[0] })} />
      <IconButton icon={Trash2} label="Delete" tone="danger" disabled={!any} onClick={() => app.openDialog({ type: "delete", ids: selection })} />
      <Sep />
      <Popover
        trigger={({ toggle }) => <Cmd icon={ArrowDownUp} label="Sort" caret onClick={toggle} />}
      >
        {({ close }) => <MenuList onClose={close} items={sortEntries(sort, setSort)} />}
      </Popover>

      <div className="ml-auto flex shrink-0 items-center gap-1.5 pl-3">
        <Segmented
          value={viewMode}
          onChange={setViewMode}
          size="sm"
          options={[
            { value: "grid", icon: LayoutGrid, title: "Grid view" },
            { value: "list", icon: List, title: "List view" },
          ]}
        />
        <Popover align="right" trigger={({ toggle }) => <IconButton icon={MoreHorizontal} label="More options" onClick={toggle} />}>
          {({ close }) => (
            <MenuList
              onClose={close}
              items={[
                { label: "Select all", icon: SquareCheck, shortcut: "Ctrl+A", onSelect: () => app.setSelection(visibleIds) },
                { label: "Invert selection", icon: SquareCheck, onSelect: () => app.setSelection(visibleIds.filter((i) => !selection.includes(i))) },
                { label: "Select none", icon: SquareCheck, onSelect: () => app.setSelection([]) },
                "divider",
                { label: "Refresh", icon: RefreshCw, shortcut: "F5", onSelect: () => app.toast("Everything is up to date", "info") },
                { label: "Show details pane", icon: Info, checked: app.detailsOpen, onSelect: () => app.setDetailsOpen(!app.detailsOpen) },
                "divider",
                { label: "Folder properties", icon: Info, disabled: !app.currentFolderId, onSelect: () => app.currentFolderId && app.openDialog({ type: "properties", id: app.currentFolderId }) },
              ]}
            />
          )}
        </Popover>
        <DetailsToggle />
      </div>
    </div>
  );
}

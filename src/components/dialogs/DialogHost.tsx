import { Component, lazy, Suspense, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { useApp } from "../../state/AppContext";
import { ConfirmDialog, DeleteDialog, NewFolderDialog, RenameDialog } from "./SimpleDialogs";
import { ShareDialog } from "./ShareDialog";
import { MoveToDialog } from "./MoveToDialog";
import { PropertiesDialog } from "./PropertiesDialog";
import { UploadDialog } from "./UploadDialog";
import { GoogleImportDialog } from "./GoogleImportDialog";
import { PreviewDialog } from "./PreviewDialog";

// The PDF editor (and its PDF libraries) only loads when someone edits a PDF.
const PdfEditor = lazy(() => import("../../pdf-editor/SpaceEditor"));

/** If the editor fails to load (e.g. an old tab after an update) or crashes, show that instead of a blank app. */
class EditorBoundary extends Component<{ onClose: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center gap-3 bg-app p-6 text-center text-ink">
        <p className="max-w-sm text-[14px]">Couldn't open the PDF editor. Reload the page and try again.</p>
        <button className="focus-ring h-9 rounded-lg border border-line-strong bg-surface px-4 text-[13.5px] hover:bg-subtle" onClick={this.props.onClose}>
          Close
        </button>
      </div>
    );
  }
}

function EditorLoading() {
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center gap-2 bg-app text-ink-2">
      <Loader2 size={18} className="spin" /> Opening the PDF editor…
    </div>
  );
}

export function DialogHost() {
  const { dialog, closeDialog } = useApp();
  if (!dialog) return null;
  switch (dialog.type) {
    case "newFolder":
      return <NewFolderDialog />;
    case "rename":
      return <RenameDialog id={dialog.id} />;
    case "share":
      return <ShareDialog key={dialog.id} id={dialog.id} />;
    case "move":
      return <MoveToDialog ids={dialog.ids} />;
    case "delete":
      return <DeleteDialog ids={dialog.ids} />;
    case "properties":
      return <PropertiesDialog key={dialog.id} id={dialog.id} />;
    case "upload":
      return <UploadDialog initial={dialog.initial} />;
    case "googleImport":
      return <GoogleImportDialog />;
    case "preview":
      return <PreviewDialog id={dialog.id} />;
    case "editPdf":
      return (
        <EditorBoundary key={dialog.id} onClose={closeDialog}>
          <Suspense fallback={<EditorLoading />}>
            <PdfEditor id={dialog.id} />
          </Suspense>
        </EditorBoundary>
      );
    case "confirm":
      return <ConfirmDialog {...dialog} />;
  }
}

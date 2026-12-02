import { useApp } from "../../state/AppContext";
import { ConfirmDialog, DeleteDialog, NewFolderDialog, RenameDialog } from "./SimpleDialogs";
import { ShareDialog } from "./ShareDialog";
import { MoveToDialog } from "./MoveToDialog";
import { PropertiesDialog } from "./PropertiesDialog";
import { UploadDialog } from "./UploadDialog";
import { GoogleImportDialog } from "./GoogleImportDialog";
import { PreviewDialog } from "./PreviewDialog";

export function DialogHost() {
  const { dialog } = useApp();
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
    case "confirm":
      return <ConfirmDialog {...dialog} />;
  }
}

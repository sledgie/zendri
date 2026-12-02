import { Info } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useApp } from "../../state/AppContext";
import { Modal } from "../shared/Modal";
import { Button } from "../shared/Button";
import { Avatar } from "../shared/Avatar";
import { Segmented } from "../shared/Controls";
import { FileIcon } from "../file-cards/FileIcon";
import { memberById } from "../../data/members";
import { descendantsOf, formatBytes, formatModified, KIND_LABEL, pathString, pluralize } from "../../utils/format";

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[110px_1fr] gap-3 border-b border-line/70 py-2 text-[13px] last:border-0">
      <span className="text-ink-3">{label}</span>
      <span className="min-w-0 font-medium break-words text-ink">{children}</span>
    </div>
  );
}

export function PropertiesDialog({ id }: { id: string }) {
  const app = useApp();
  const { files } = app;
  const file = app.getFile(id);
  const [tab, setTab] = useState<"general" | "sharing">("general");
  if (!file) return null;
  const isFolder = file.kind === "folder";
  const desc = isFolder ? descendantsOf(files, id) : [];
  const size = isFolder ? desc.reduce((a, f) => a + f.size, 0) : file.size;

  return (
    <Modal
      title="Properties"
      subtitle={file.name}
      icon={Info}
      onClose={app.closeDialog}
      width={460}
      footer={<Button variant="primary" onClick={app.closeDialog}>Close</Button>}
    >
      <div className="mb-3 flex items-center gap-4 pt-1">
        <FileIcon kind={file.kind} size={56} shared={isFolder && file.shares.length > 0} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold text-ink">{file.name}</p>
          <p className="text-[13px] text-ink-2">{KIND_LABEL[file.kind]}</p>
        </div>
      </div>
      <div className="mb-3">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "general", label: "General" },
            { value: "sharing", label: "Sharing" },
          ]}
        />
      </div>
      {tab === "general" ? (
        <div className="anim-fade rounded-xl border border-line px-3.5">
          <Line label="Type">{KIND_LABEL[file.kind]}</Line>
          <Line label="Location">{pathString(files, file.parentId)}</Line>
          <Line label="Size">
            {formatBytes(size)} {size > 1024 && <span className="font-normal text-ink-3">({size.toLocaleString()} bytes)</span>}
          </Line>
          {isFolder && <Line label="Contains">{pluralize(desc.filter((d) => d.kind !== "folder").length, "file")}, {pluralize(desc.filter((d) => d.kind === "folder").length, "folder")}</Line>}
          <Line label="Owner">
            <span className="flex items-center gap-2"><Avatar id={file.ownerId} size={20} />{memberById(file.ownerId).fullName}</span>
          </Line>
          <Line label="Created">{formatModified(file.created)}</Line>
          <Line label="Modified">{formatModified(file.modified)}</Line>
          <Line label="Favorite">{file.starred ? "Yes" : "No"}</Line>
        </div>
      ) : (
        <div className="anim-fade rounded-xl border border-line px-3.5 py-1">
          <Line label="Status">{file.shares.length ? `Shared with ${pluralize(file.shares.length, "person", "people")}` : "Private"}</Line>
          {file.shares.map((s) => (
            <Line key={s.memberId} label={s.role === "edit" ? "Can edit" : "Can view"}>
              <span className="flex items-center gap-2"><Avatar id={s.memberId} size={20} />{memberById(s.memberId).fullName}</span>
            </Line>
          ))}
          <Line label="Public link">{file.link?.enabled ? "On · anyone with the link" : "Off"}</Line>
          <div className="py-3">
            <Button size="sm" onClick={() => app.openDialog({ type: "share", id })}>Manage sharing…</Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

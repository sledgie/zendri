import { Copy, Minus, Square, X } from "lucide-react";
import { useApp } from "../../state/AppContext";
import { Logo } from "../shared/Logo";
import { SearchBox } from "./SearchBox";
import { AccountAvatarMenu, HelpPopover, NotificationsPopover } from "../menus/HeaderMenus";
import { cn } from "../../utils/cn";

function WinBtn({ children, label, onClick, danger }: { children: React.ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cn("flex h-12 w-[46px] items-center justify-center text-ink-2 transition-colors", danger ? "hover:bg-[#e81123] hover:text-white" : "hover:bg-sunken")}
    >
      {children}
    </button>
  );
}

export function TitleBar() {
  const { windowState, setWindowState, navigate } = useApp();
  const maxed = windowState === "max";
  return (
    <header
      className={cn("flex h-12 shrink-0 items-center bg-chrome pl-4", windowState === "normal" && "rounded-t-xl")}
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest("input,button")) return;
        setWindowState(maxed ? "normal" : "max");
      }}
    >
      <button onClick={() => navigate({ page: "home" })} className="focus-ring w-[232px] shrink-0 rounded-lg text-left max-lg:w-auto" aria-label="Zendri Space home">
        <Logo />
      </button>
      <div className="flex min-w-0 flex-1 justify-center px-4">
        <SearchBox />
      </div>
      <div className="flex shrink-0 items-center gap-0.5 pr-3">
        <NotificationsPopover />
        <HelpPopover />
        <AccountAvatarMenu />
      </div>
      <div className="flex shrink-0 items-stretch">
        <WinBtn label="Minimize" onClick={() => setWindowState("min")}>
          <Minus size={16} />
        </WinBtn>
        <WinBtn label={maxed ? "Restore" : "Maximize"} onClick={() => setWindowState(maxed ? "normal" : "max")}>
          {maxed ? <Copy size={13} className="-scale-x-100" /> : <Square size={13} />}
        </WinBtn>
        <WinBtn label="Close" danger onClick={() => setWindowState("closed")}>
          <X size={17} />
        </WinBtn>
      </div>
    </header>
  );
}

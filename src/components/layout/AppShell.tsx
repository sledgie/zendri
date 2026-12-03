import { useEffect } from "react";
import { Power } from "lucide-react";
import { useApp } from "../../state/AppContext";
import { useFamily } from "../../state/FamilyContext";
import { TitleBar } from "./TitleBar";
import { StatusBar } from "./StatusBar";
import { Sidebar } from "../navigation/Sidebar";
import { DetailsPanel } from "../file-explorer/DetailsPanel";
import { ContextMenu } from "../menus/ContextMenu";
import { DialogHost } from "../dialogs/DialogHost";
import { Toasts } from "../shared/Toasts";
import { LogoMark } from "../shared/Logo";
import { Button } from "../shared/Button";
import { cn } from "../../utils/cn";
import HomePage from "../../pages/Home/HomePage";
import MyFilesPage from "../../pages/MyFiles/MyFilesPage";
import SharedPage from "../../pages/Shared/SharedPage";
import PhotosPage from "../../pages/Photos/PhotosPage";
import RecentPage from "../../pages/Recent/RecentPage";
import FavoritesPage from "../../pages/Favorites/FavoritesPage";
import RecycleBinPage from "../../pages/RecycleBin/RecycleBinPage";
import SettingsPage from "../../pages/Settings/SettingsPage";
import SearchPage from "../../pages/Search/SearchPage";
import MemberPage from "../../pages/Member/MemberPage";

const DETAIL_PAGES = ["files", "favorites", "recent", "member"];

export function AppShell() {
  const app = useApp();
  useFamily(); // subscribe: member names/avatars are read through memberById() below
  const { loc, windowState, setWindowState, detailsOpen } = app;

  useEffect(() => {
    const prevent = (e: MouseEvent) => e.preventDefault();
    // keep the browser's own menu out of the app chrome (items and empty areas open Zendri Space menus)
    window.addEventListener("contextmenu", prevent);
    return () => window.removeEventListener("contextmenu", prevent);
  }, []);

  const desktop = (
    <div className="fixed inset-0 -z-0 bg-gradient-to-br from-[#7aa7ff] via-[#a78bfa] to-[#f9a8d4] dark:from-[#101a38] dark:via-[#1d1b45] dark:to-[#2b1733]">
      <div className="absolute -top-24 -left-24 h-[420px] w-[420px] rounded-full bg-white/25 blur-3xl" />
      <div className="absolute right-0 bottom-0 h-[380px] w-[380px] rounded-full bg-sky-200/30 blur-3xl" />
    </div>
  );

  if (windowState === "closed") {
    return (
      <>
        {desktop}
        <div className="anim-fade fixed inset-0 flex items-center justify-center">
          <div className="flex flex-col items-center rounded-3xl bg-white/20 px-10 py-9 text-center text-white shadow-pop backdrop-blur-xl">
            <LogoMark size={56} />
            <h1 className="mt-4 text-lg font-bold tracking-[0.16em] uppercase">Zendri Space</h1>
            <p className="mt-1 text-sm text-white/80">The app was closed. Your files are safe in the family cloud.</p>
            <Button variant="secondary" size="lg" icon={Power} className="mt-5" onClick={() => setWindowState("max")}>
              Reopen Zendri Space
            </Button>
          </div>
        </div>
      </>
    );
  }

  const showDetails = detailsOpen && DETAIL_PAGES.includes(loc.page);

  return (
    <>
      {desktop}
      {windowState === "min" && (
        <div className="fixed inset-x-0 bottom-0 z-10 flex h-12 items-center justify-center bg-white/25 backdrop-blur-xl">
          <button onClick={() => setWindowState("max")} className="flex h-10 items-center gap-2 rounded-lg bg-white/30 px-4 text-sm font-medium text-white transition-colors hover:bg-white/45" aria-label="Restore Zendri Space">
            <LogoMark size={20} /> Zendri Space
          </button>
        </div>
      )}
      <div
        className={cn(
          "fixed flex flex-col overflow-hidden bg-app text-ink transition-all duration-300 ease-out",
          windowState === "max" && "inset-0",
          windowState === "normal" && "inset-3 rounded-xl shadow-window sm:inset-6 lg:inset-x-[6vw] lg:inset-y-6",
          windowState === "min" && "pointer-events-none inset-x-[20vw] bottom-0 top-[100vh] scale-50 opacity-0"
        )}
      >
        <TitleBar />
        <div className="relative flex min-h-0 flex-1">
          <Sidebar />
          <div className={cn("min-w-0 flex-1 transition-[margin]", "max-lg:ml-[64px]", "lg:ml-0")}>
            <div className="relative flex h-full overflow-hidden rounded-tl-xl border-t border-l border-line bg-surface">
              <main key={loc.page + (loc.memberId ?? "")} className="anim-fade h-full min-w-0 flex-1 overflow-hidden">
                <PageSwitch />
              </main>
              {showDetails && <DetailsPanel />}
            </div>
          </div>
        </div>
        <StatusBar />
      </div>
      <ContextMenu />
      <DialogHost />
      <Toasts />
    </>
  );
}

function PageSwitch() {
  const { loc } = useApp();
  switch (loc.page) {
    case "home":
      return <HomePage />;
    case "files":
      return <MyFilesPage />;
    case "shared":
      return <SharedPage />;
    case "photos":
      return <PhotosPage />;
    case "recent":
      return <RecentPage />;
    case "favorites":
      return <FavoritesPage />;
    case "trash":
      return <RecycleBinPage />;
    case "settings":
      return <SettingsPage />;
    case "search":
      return <SearchPage />;
    case "member":
      return <MemberPage />;
  }
}

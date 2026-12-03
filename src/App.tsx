import { useEffect } from "react";
import { AppProvider, useApp } from "./state/AppContext";
import { agentConfigured, ensureFamilyFolder, googleImportProgress } from "./lib/agent";
import { activeImports, untrackImport, updateImport, useActiveImportCount } from "./lib/imports";
import { toFileItem, type DbFile } from "./lib/files";
import { supabase } from "./lib/supabase";
import { useFamily } from "./state/FamilyContext";
import { AuthProvider, useAuth } from "./state/AuthContext";
import { FamilyProvider } from "./state/FamilyContext";
import { AppShell } from "./components/layout/AppShell";
import { LogoMark } from "./components/shared/Logo";
import AuthPage from "./pages/Auth/AuthPage";
import FamilySetupPage from "./pages/Auth/FamilySetupPage";
import { AuthLayout } from "./pages/Auth/AuthLayout";
import { Button } from "./components/shared/Button";

export default function App() {
  // AppProvider sits outside the gate so the light/dark theme also applies to the sign-in screens.
  return (
    <AppProvider>
      <AuthProvider>
        <AuthGate />
      </AuthProvider>
    </AppProvider>
  );
}

function AuthGate() {
  const { loading, session, profile, profileError, signOut } = useAuth();
  if (loading) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-app">
        <div className="animate-pulse">
          <LogoMark size={48} />
        </div>
      </div>
    );
  }
  if (!session) return <AuthPage />;
  if (profileError) {
    return (
      <AuthLayout title="Couldn't load your account" subtitle={profileError}>
        <div className="flex gap-2">
          <Button variant="primary" className="flex-1" onClick={() => window.location.reload()}>
            Try again
          </Button>
          <Button variant="secondary" className="flex-1" onClick={() => void signOut()}>
            Sign out
          </Button>
        </div>
      </AuthLayout>
    );
  }
  if (!profile?.family_id) return <FamilySetupPage />;
  return (
    <FamilyProvider>
      <FamilyFolderSync />
      <FilesLoader />
      <ImportWatcher />
      <AppShell />
    </FamilyProvider>
  );
}

/**
 * Keeps the file list in sync with Supabase: loads it once, then applies live changes
 * (uploads from a phone, another member's edits) and reloads whenever the tab comes back
 * into view or the connection returns, in case a live update was missed.
 */
/**
 * Keeps checking Google Photos imports while Zendri Space is open (each check also gives the
 * home PC a fresh sign-in token so it can keep storing files), and announces when one ends.
 */
function ImportWatcher() {
  const { toast, refreshFiles } = useApp();
  const { reloadStorage } = useFamily();
  const count = useActiveImportCount();
  useEffect(() => {
    if (!count) return;
    let stopped = false;
    const tick = async () => {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) return;
      for (const id of activeImports()) {
        try {
          const p = await googleImportProgress(token, id);
          updateImport(id, p);
          if (p.finished) {
            reloadStorage();
            void refreshFiles().catch(() => {});
            const parts = [`${p.imported} copied`, p.skipped && `${p.skipped} already there`, p.failed.length && `${p.failed.length} failed`].filter(Boolean).join(", ");
            toast(p.error ? `Google Photos import stopped (${parts}): ${p.error}` : `Google Photos import finished: ${parts}`, p.error || p.failed.length ? "error" : "success");
          }
        } catch (e) {
          // 404: the PC restarted or the job is long gone; stop watching it.
          if (e instanceof Error && /not found/i.test(e.message)) untrackImport(id);
        }
      }
    };
    const timer = setInterval(() => !stopped && void tick(), 2000);
    void tick();
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [count, toast, refreshFiles, reloadStorage]);
  return null;
}

function FilesLoader() {
  const { profile } = useAuth();
  const { refreshFiles, syncFiles, toast } = useApp();
  const { reloadStorage } = useFamily();
  const familyId = profile?.family_id;

  useEffect(() => {
    if (!familyId) return;
    let cancelled = false;
    let storageTimer: ReturnType<typeof setTimeout> | undefined;
    let trashTimer: ReturnType<typeof setTimeout> | undefined;
    const refreshStorageSoon = () => {
      clearTimeout(storageTimer);
      storageTimer = setTimeout(reloadStorage, 1500);
    };
    // Deletes/restores elsewhere change the Recycle Bin too: reload it (and the list) shortly after.
    const refreshAllSoon = () => {
      clearTimeout(trashTimer);
      trashTimer = setTimeout(() => !cancelled && void refreshFiles().catch(() => {}), 800);
    };

    const reload = (initial = false) =>
      refreshFiles()
        .catch((e) => {
          console.error("Loading files failed", e);
          if (!cancelled && initial) toast("Couldn't load your files. Try reloading the page.", "error");
        });
    void reload(true);

    const channel = supabase
      .channel(`files:${familyId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "files", filter: `family_id=eq.${familyId}` }, (change) => {
        if (change.eventType === "DELETE") {
          syncFiles({ removeIds: [(change.old as { id: string }).id] });
        } else {
          const row = change.new as DbFile;
          if (row.deleted_at) syncFiles({ removeIds: [row.id] });
          else syncFiles({ upsert: [toFileItem(row)] });
        }
        // Deletes and restores also change the Recycle Bin, which live updates don't cover
        // (they don't say what a row looked like before), so reload shortly after any change.
        if (change.eventType !== "INSERT") refreshAllSoon();
        refreshStorageSoon();
      })
      .subscribe();

    const onVisible = () => document.visibilityState === "visible" && void reload();
    const onOnline = () => void reload();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    return () => {
      cancelled = true;
      clearTimeout(storageTimer);
      clearTimeout(trashTimer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
      void supabase.removeChannel(channel);
    };
  }, [familyId, refreshFiles, syncFiles, toast, reloadStorage]);

  return null;
}

/** Asks the agent to create the family's folder on the drive (no-op if it already exists). */
function FamilyFolderSync() {
  const { session, profile } = useAuth();
  const { toast } = useApp();
  const familyId = profile?.family_id;
  const token = session?.access_token;

  useEffect(() => {
    if (!agentConfigured || !familyId || !token) return;
    ensureFamilyFolder(token)
      .then((r) => r.created && toast(`Family folder "${r.folder}" created`, "success"))
      .catch((e) => {
        console.error("Agent: ensure family folder failed", e);
        toast("Couldn't reach the Zendri Space drive. Your family folder will be created once it's back.", "error");
      });
    // Run once per family per page load, not on every token refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [familyId]);

  return null;
}

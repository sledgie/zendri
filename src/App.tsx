import { useEffect } from "react";
import { AppProvider, useApp } from "./state/AppContext";
import { agentConfigured, ensureFamilyFolder } from "./lib/agent";
import { loadFiles } from "./lib/files";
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
      <AppShell />
    </FamilyProvider>
  );
}

/** Loads the signed-in user's files from Supabase into the app. */
function FilesLoader() {
  const { profile } = useAuth();
  const { replaceFiles, toast } = useApp();
  const familyId = profile?.family_id;

  useEffect(() => {
    if (!familyId) return;
    let cancelled = false;
    loadFiles()
      .then((files) => !cancelled && replaceFiles(files))
      .catch((e) => {
        console.error("Loading files failed", e);
        if (!cancelled) toast("Couldn't load your files. Try reloading the page.", "error");
      });
    return () => {
      cancelled = true;
    };
  }, [familyId, replaceFiles, toast]);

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
        toast("Couldn't reach the HOMEROOM drive. Your family folder will be created once it's back.", "error");
      });
    // Run once per family per page load, not on every token refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [familyId]);

  return null;
}

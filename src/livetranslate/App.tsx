import { AppProvider } from "./state/AppContext";
import { AuthProvider } from "./state/AuthContext";
import { BackendProvider } from "./state/BackendContext";
import { SessionProvider } from "./state/SessionContext";
import { AppShell } from "./components/shell/AppShell";

/**
 * Live Translate — Family Cloud Server.
 * Runs in the Electron desktop app and, for remote family devices, in any browser.
 * Opens directly into the workspace. There is no landing page.
 */
export default function App() {
  return (
    <AuthProvider>
      <BackendProvider>
        <AppProvider>
          <SessionProvider>
            <AppShell />
          </SessionProvider>
        </AppProvider>
      </BackendProvider>
    </AuthProvider>
  );
}

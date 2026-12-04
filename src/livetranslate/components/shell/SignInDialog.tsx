import { useState, type FormEvent } from "react";
import { LogIn } from "lucide-react";
import { useAuth } from "../../state/AuthContext";
import { useApp } from "../../state/AppContext";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/primitives";

/** Sign in with the same family account used for the Family Cloud (Zendri Space). */
export function SignInDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const auth = useAuth();
  const { toast } = useApp();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await auth.signIn(email.trim(), password);
      setPassword("");
      toast("Signed in", "success");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed");
    } finally {
      setBusy(false);
    }
  };

  const field = "h-9 w-full rounded-lg border border-stroke bg-well px-3 text-[13px] text-ink outline-none focus:border-accent/60";
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Sign in to the Family Cloud"
      subtitle="Use your Zendri Space family account. Your translation sessions, history and bookmarks are kept per person."
      width="max-w-md"
      icon={
        <span className="flex size-8 items-center justify-center rounded-lg bg-accent/14 text-accent">
          <LogIn className="size-4" />
        </span>
      }
    >
      {!auth.available ? (
        <p className="text-[12.5px] text-ink-2">This build has no Family Cloud connection settings, so sign-in is unavailable. Local videos and the browser still work.</p>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <label className="block space-y-1">
            <span className="text-[12px] font-medium text-ink-2">Email</span>
            <input className={field} type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="block space-y-1">
            <span className="text-[12px] font-medium text-ink-2">Password</span>
            <input className={field} type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          {error && <p className="rounded-lg bg-danger/10 px-3 py-2 text-[12px] text-danger">{error}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="ghost" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" loading={busy}>
              Sign in
            </Button>
          </div>
        </form>
      )}
    </Modal>
  );
}

import { useState, type FormEvent } from "react";
import { Home } from "lucide-react";
import { useAuth } from "../../state/AuthContext";
import { Button } from "../../components/shared/Button";
import { AuthLayout, Field, FormError } from "./AuthLayout";
import { errorMessage } from "../../utils/errorMessage";

/** Shown to a signed-in user who doesn't belong to a family yet. */
export default function FamilySetupPage() {
  const { profile, createFamily, signOut } = useAuth();
  const lastName = profile?.full_name.trim().split(/\s+/).slice(1).pop();
  const [name, setName] = useState(lastName ? `The ${lastName} Family` : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await createFamily(name.trim());
    } catch (err) {
      setError(errorMessage(err, "Couldn't create the family. Please try again."));
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="Set up your family" subtitle="Give your family cloud a name. You can invite members later.">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Family name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="The Morgan Family" />
        <FormError message={error} />
        <Button type="submit" variant="primary" size="lg" icon={Home} className="w-full" disabled={busy || !name.trim()}>
          {busy ? "Creating…" : "Create family"}
        </Button>
      </form>
      <p className="mt-5 text-center text-[13px] text-ink-2">
        Wrong account?{" "}
        <button type="button" onClick={() => void signOut()} className="focus-ring rounded font-medium text-brand hover:underline">
          Sign out
        </button>
      </p>
    </AuthLayout>
  );
}

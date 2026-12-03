import { useState, type FormEvent } from "react";
import { LogIn, MailCheck, UserPlus } from "lucide-react";
import { useAuth } from "../../state/AuthContext";
import { Button } from "../../components/shared/Button";
import { AuthLayout, Field, FormError } from "./AuthLayout";
import { errorMessage } from "../../utils/errorMessage";

type Mode = "signin" | "signup";

export default function AuthPage() {
  const { signIn, signUp } = useAuth();
  const [mode, setMode] = useState<Mode>("signin");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmSentTo, setConfirmSentTo] = useState<string | null>(null);

  const switchMode = (m: Mode) => {
    setMode(m);
    setError(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "signin") {
        await signIn(email.trim(), password);
      } else {
        const needsConfirm = await signUp(email.trim(), password, fullName.trim());
        if (needsConfirm) setConfirmSentTo(email.trim());
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (confirmSentTo) {
    return (
      <AuthLayout title="Check your email" subtitle={`We sent a confirmation link to ${confirmSentTo}.`}>
        <div className="flex flex-col items-center gap-4 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-soft text-brand-ink">
            <MailCheck size={22} />
          </span>
          <p className="text-[13.5px] text-ink-2">Open the link to activate your account, then sign in here.</p>
          <Button
            variant="secondary"
            className="w-full"
            onClick={() => {
              setConfirmSentTo(null);
              switchMode("signin");
            }}
          >
            Back to sign in
          </Button>
        </div>
      </AuthLayout>
    );
  }

  const signingUp = mode === "signup";
  return (
    <AuthLayout
      title={signingUp ? "Create your account" : "Welcome back"}
      subtitle={signingUp ? "Join your family's cloud." : "Sign in to your family's cloud."}
    >
      <form onSubmit={submit} className="space-y-4">
        {signingUp && (
          <Field label="Full name" autoComplete="name" required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Alex Morgan" />
        )}
        <Field label="Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        <Field
          label="Password"
          type="password"
          autoComplete={signingUp ? "new-password" : "current-password"}
          required
          minLength={signingUp ? 8 : undefined}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={signingUp ? "At least 8 characters" : ""}
        />
        <FormError message={error} />
        {signingUp && (
          <p className="text-[12px] leading-relaxed text-ink-3">
            By creating an account, you agree to the{" "}
            <a href="../terms.html" target="_blank" rel="noopener" className="font-medium text-brand hover:underline">Terms of Service</a> and{" "}
            <a href="../privacy.html" target="_blank" rel="noopener" className="font-medium text-brand hover:underline">Privacy Policy</a>.
          </p>
        )}
        <Button type="submit" variant="primary" size="lg" icon={signingUp ? UserPlus : LogIn} className="w-full" disabled={busy}>
          {busy ? "Please wait…" : signingUp ? "Create account" : "Sign in"}
        </Button>
      </form>
      <p className="mt-5 text-center text-[13px] text-ink-2">
        {signingUp ? "Already have an account? " : "New to Zendri Space? "}
        <button type="button" onClick={() => switchMode(signingUp ? "signin" : "signup")} className="focus-ring rounded font-medium text-brand hover:underline">
          {signingUp ? "Sign in" : "Create an account"}
        </button>
      </p>
    </AuthLayout>
  );
}

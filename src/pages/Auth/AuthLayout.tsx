import type { InputHTMLAttributes, ReactNode } from "react";
import { LogoMark } from "../../components/shared/Logo";
import { cn } from "../../utils/cn";

/** Full-screen backdrop + centered card shared by the sign-in and family-setup screens. */
export function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="fixed inset-0 overflow-y-auto bg-gradient-to-br from-[#7aa7ff] via-[#a78bfa] to-[#f9a8d4] dark:from-[#101a38] dark:via-[#1d1b45] dark:to-[#2b1733]">
      <div className="pointer-events-none absolute -top-24 -left-24 h-[420px] w-[420px] rounded-full bg-white/25 blur-3xl" />
      <div className="pointer-events-none absolute right-0 bottom-0 h-[380px] w-[380px] rounded-full bg-sky-200/30 blur-3xl" />
      <div className="relative flex min-h-full items-center justify-center p-4">
        <div className="anim-fade w-full max-w-[400px] rounded-2xl bg-surface p-7 text-ink shadow-pop sm:p-8">
          <div className="mb-6 flex flex-col items-center text-center">
            <LogoMark size={44} />
            <p className="mt-3 text-[12px] font-bold tracking-[0.16em] text-ink-2 uppercase">Zendri Space</p>
            <h1 className="mt-3 text-xl font-semibold">{title}</h1>
            <p className="mt-1 text-[13.5px] text-ink-2">{subtitle}</p>
          </div>
          {children}
        </div>
      </div>
      <p className="relative pb-5 text-center text-[12.5px] text-white/90">
        <a href="../terms.html" target="_blank" rel="noopener" className="hover:underline">Terms of Service</a>
        <span className="mx-2">·</span>
        <a href="../privacy.html" target="_blank" rel="noopener" className="hover:underline">Privacy Policy</a>
      </p>
    </div>
  );
}

export function Field({ label, className, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-1.5 block text-[12.5px] font-medium text-ink-2">{label}</span>
      <input
        {...rest}
        className="focus-ring h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-[14px] text-ink shadow-card transition-colors placeholder:text-ink-3 hover:border-ink-3"
      />
    </label>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-[13px] text-danger">
      {message}
    </p>
  );
}

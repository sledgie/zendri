export function LogoMark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <defs>
        <linearGradient id="hr-logo" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: "var(--c-brand)" }} />
          <stop offset="1" style={{ stopColor: "var(--c-brand-strong)" }} />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="url(#hr-logo)" />
      <path d="M7.5 15.4 16 8l8.5 7.4V23a1.8 1.8 0 0 1-1.8 1.8H9.3A1.8 1.8 0 0 1 7.5 23z" fill="#fff" />
      <path d="M16 20.6c-1.7-1.1-2.9-2-2.9-3.2a1.6 1.6 0 0 1 2.9-.9 1.6 1.6 0 0 1 2.9.9c0 1.2-1.2 2.100-2.9 3.200z" style={{ fill: "var(--c-brand)" }} />
    </svg>
  );
}

export function Logo({ compact }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark />
      {!compact && <span className="text-[13px] font-bold tracking-[0.14em] text-ink uppercase">Zendri Space</span>}
    </div>
  );
}

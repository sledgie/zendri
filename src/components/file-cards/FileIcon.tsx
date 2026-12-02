import type { FileKind } from "../../types";
import { useId } from "react";

interface Props {
  kind: FileKind;
  size?: number;
  shared?: boolean;
  className?: string;
}

const LABELS: Partial<Record<FileKind, { text: string; color: string }>> = {
  pdf: { text: "PDF", color: "#e5484d" },
  xlsx: { text: "XLS", color: "#1f9d55" },
  docx: { text: "DOC", color: "#2f6fed" },
  pptx: { text: "PPT", color: "#ee7d25" },
  txt: { text: "TXT", color: "#667386" },
  zip: { text: "ZIP", color: "#8b5cf6" },
};

export function FileIcon({ kind, size = 40, shared, className }: Props) {
  const uid = useId().replace(/:/g, "");
  const common = { width: size, height: size, viewBox: "0 0 48 48", className, "aria-hidden": true } as const;

  if (kind === "folder") {
    return (
      <svg {...common}>
        <defs>
          <linearGradient id={`fo-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffd86b" />
            <stop offset="1" stopColor="#f6b02f" />
          </linearGradient>
        </defs>
        <path d="M4 12.5A4.5 4.5 0 0 1 8.500 8h9.300a4.500 4.500 0 0 1 3.100 1.250L23.600 12H39.500a4.500 4.500 0 0 1 4.500 4.500V19H4z" fill="#e69a22" />
        <rect x="6" y="14" width="36" height="8" rx="2" fill="#fff" opacity=".85" />
        <rect x="4" y="17" width="40" height="23" rx="4.500" fill={`url(#fo-${uid})`} />
        <path d="M4 21.500h40" stroke="#fff" strokeOpacity=".35" strokeWidth="1.200" />
        {shared && (
          <g>
            <circle cx="38" cy="36" r="8" fill="#fff" />
            <circle cx="38" cy="36" r="6.600" style={{ fill: "var(--c-brand)" }} />
            <circle cx="36.300" cy="34.200" r="1.500" fill="#fff" />
            <circle cx="39.800" cy="34.700" r="1.200" fill="#fff" opacity=".85" />
            <path d="M33.800 39c.3-1.600 1.300-2.400 2.500-2.400s2.200.8 2.500 2.400z" fill="#fff" />
            <path d="M39.200 38.900c.1-1 .6-1.700 1.400-1.800.9-.1 1.600.5 1.800 1.800z" fill="#fff" opacity=".85" />
          </g>
        )}
      </svg>
    );
  }

  if (kind === "image") {
    return (
      <svg {...common}>
        <defs>
          <linearGradient id={`im-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#8fd3ff" />
            <stop offset="1" stopColor="#d8f1ff" />
          </linearGradient>
        </defs>
        <rect x="5" y="7" width="38" height="34" rx="5" fill="#fff" stroke="#d3dae6" />
        <rect x="8" y="10" width="32" height="28" rx="3" fill={`url(#im-${uid})`} />
        <circle cx="31" cy="18" r="3.500" fill="#ffd25e" />
        <path d="M8 34l9-10 7 7 5-5 11 10v2a3 3 0 0 1-3 3H11a3 3 0 0 1-3-3z" fill="#3fb59a" />
        <path d="M22 38l8-9 10 9z" fill="#2a9a85" opacity=".9" />
      </svg>
    );
  }

  if (kind === "video") {
    return (
      <svg {...common}>
        <rect x="5" y="9" width="38" height="30" rx="5" fill="#2a2f4a" />
        <rect x="8" y="12" width="32" height="24" rx="3" fill="#4b3fb3" />
        <circle cx="24" cy="24" r="8" fill="#fff" opacity=".95" />
        <path d="M21.800 20.500v7l6.200-3.500z" fill="#4b3fb3" />
        <circle cx="10" cy="14" r="1" fill="#fff" opacity=".6" />
        <circle cx="14" cy="14" r="1" fill="#fff" opacity=".6" />
      </svg>
    );
  }

  const label = LABELS[kind] ?? LABELS.txt!;
  return (
    <svg {...common}>
      <path d="M11 4h18.500L40 14.500V41a3 3 0 0 1-3 3H11a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z" fill="#fff" stroke="#d3dae6" />
      <path d="M29.500 4v8.500a2 2 0 0 0 2 2H40z" fill="#e6ebf4" stroke="#d3dae6" strokeLinejoin="round" />
      {kind === "xlsx" && (
        <g stroke={label.color} strokeOpacity=".55" strokeWidth="1" fill="none">
          <rect x="13.500" y="17" width="21" height="11" rx="1.200" fill={label.color} fillOpacity=".08" />
          <path d="M13.500 22.500h21M20.500 17v11M27.500 17v11" />
        </g>
      )}
      {(kind === "docx" || kind === "txt") && (
        <g stroke={label.color} strokeOpacity=".45" strokeWidth="1.600" strokeLinecap="round">
          <path d="M14 19h20M14 23.500h20M14 28h13" />
        </g>
      )}
      {kind === "pdf" && (
        <g stroke={label.color} strokeOpacity=".5" strokeWidth="1.600" strokeLinecap="round">
          <path d="M14 18.500h20M14 23h13" />
          <path d="M30 27c-3 0-4-4-2-6 1.500-1 2.500 4 5 4.500" fill="none" strokeWidth="1.200" />
        </g>
      )}
      {kind === "pptx" && (
        <g>
          <rect x="13.500" y="17" width="21" height="11" rx="1.500" fill={label.color} fillOpacity=".12" stroke={label.color} strokeOpacity=".5" />
          <circle cx="20" cy="22.500" r="3.200" fill={label.color} fillOpacity=".5" />
          <path d="M26 20.500h6M26 24.500h4" stroke={label.color} strokeOpacity=".5" strokeWidth="1.400" strokeLinecap="round" />
        </g>
      )}
      {kind === "zip" && (
        <g fill={label.color} fillOpacity=".5">
          <rect x="22.500" y="5" width="3" height="3" />
          <rect x="22.500" y="10" width="3" height="3" />
          <rect x="22.500" y="15" width="3" height="3" />
          <rect x="22.500" y="20" width="3" height="3" />
          <rect x="21" y="25" width="6" height="5" rx="1.500" />
        </g>
      )}
      <rect x="4" y="30" width="26" height="12" rx="3" fill={label.color} />
      <text x="17" y="39" textAnchor="middle" fontSize="8" fontWeight="800" fill="#fff" fontFamily="Inter, Segoe UI, sans-serif" letterSpacing=".3">
        {label.text}
      </text>
    </svg>
  );
}

import type { ReactNode } from 'react';

type IconProps = { className?: string };

function Stroke({ className, children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className ?? 'icon'}
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

export function IconBack({ className }: IconProps) {
  return (
    <Stroke className={className}>
      <path d="M14.5 5.5 8 12l6.5 6.5" strokeWidth="1.8" />
    </Stroke>
  );
}

export function IconTrash({ className }: IconProps) {
  return (
    <Stroke className={className}>
      <path d="M5 7h14M9.5 7V5.8A1.3 1.3 0 0 1 10.8 4.5h2.4a1.3 1.3 0 0 1 1.3 1.3V7M7.2 7l.7 11.1a1.5 1.5 0 0 0 1.5 1.4h5.2a1.5 1.5 0 0 0 1.5-1.4L17.8 7M10.3 10.5v5.5M13.7 10.5v5.5" />
    </Stroke>
  );
}

export function IconBookmark({ filled, className }: IconProps & { filled: boolean }) {
  return (
    <Stroke className={className}>
      <path
        d="M7.2 4.5h9.6a1.2 1.2 0 0 1 1.2 1.2v14L12 16l-6 3.7v-14a1.2 1.2 0 0 1 1.2-1.2z"
        fill={filled ? 'currentColor' : 'none'}
      />
    </Stroke>
  );
}

export function IconMarks({ className }: IconProps) {
  return (
    <Stroke className={className}>
      <path d="M10 7h9M10 12h9M10 17h6" />
      <path d="M4.6 5.2h2.8v4.2L6 8.4 4.6 9.4z" fill="currentColor" strokeWidth="1.2" />
      <path d="M5.2 12h.01M5.2 17h.01" strokeWidth="2.2" />
    </Stroke>
  );
}

export function IconPlus({ className }: IconProps) {
  return (
    <Stroke className={className}>
      <path d="M12 5.5v13M5.5 12h13" strokeWidth="1.8" />
    </Stroke>
  );
}

export function IconMinus({ className }: IconProps) {
  return (
    <Stroke className={className}>
      <path d="M5.5 12h13" strokeWidth="1.8" />
    </Stroke>
  );
}

export function IconArrowRight({ className }: IconProps) {
  return (
    <Stroke className={className}>
      <path d="M5 12h13.5M13 6.5l5.5 5.5-5.5 5.5" />
    </Stroke>
  );
}

export function IconBookOpen({ className }: IconProps) {
  return (
    <Stroke className={className}>
      <path d="M12 6.6C10.2 5.3 7.6 4.8 4.2 5.1v12.6c3.4-.3 6 .2 7.8 1.6 1.8-1.4 4.4-1.9 7.8-1.6V5.1c-3.4-.3-6 .2-7.8 1.5zM12 6.6v12.7" />
    </Stroke>
  );
}

export function IconAlert({ className }: IconProps) {
  return (
    <Stroke className={className}>
      <circle cx="12" cy="12" r="8.2" />
      <path d="M12 7.8v5" strokeWidth="1.8" />
      <path d="M12 16.2h.01" strokeWidth="2.4" />
    </Stroke>
  );
}

export function IconExpand({ className }: IconProps) {
  return (
    <Stroke className={className}>
      <path d="M8.5 4.5H4.5v4M15.5 4.5h4v4M8.5 19.5H4.5v-4M15.5 19.5h4v-4" />
    </Stroke>
  );
}

export function IconCompress({ className }: IconProps) {
  return (
    <Stroke className={className}>
      <path d="M4.5 8.5h4v-4M19.5 8.5h-4v-4M4.5 15.5h4v4M19.5 15.5h-4v4" />
    </Stroke>
  );
}

export function IconSpacing({ className }: IconProps) {
  return (
    <Stroke className={className}>
      <path d="M5 6.5h14M5 12h14M5 17.5h14" />
    </Stroke>
  );
}

/** The Leitor mark: an open book with a copper ribbon, as on the app icon. */
export function LogoMark({ className }: IconProps) {
  return (
    <svg viewBox="0 0 64 64" className={className ?? 'logo-mark'} aria-hidden="true">
      <rect width="64" height="64" rx="15" fill="#211b16" />
      <path
        d="M32 25.8c-5.6-3.2-12.4-3.9-19-2.9v24.3c6.6-1 13.4-.2 19 3 5.6-3.2 12.4-4 19-3V22.9c-6.6-1-13.4-.3-19 2.9z"
        fill="#cdb99b"
      />
      <path
        d="M32 22.6c-5.6-3.2-12.4-3.9-19-2.9V44c6.6-1 13.4-.2 19 3 5.6-3.2 12.4-4 19-3V19.7c-6.6-1-13.4-.3-19 2.9z"
        fill="#f5ecdf"
      />
      <path d="M32 22.6V47" stroke="#c9b394" strokeWidth="1.2" />
      <path d="M37.4 20.4h4.2v31l-2.1-2.3-2.1 2.3z" fill="#d68f4f" />
    </svg>
  );
}

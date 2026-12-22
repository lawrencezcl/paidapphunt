import { useState } from 'react';

const PALETTE = [
  '#2563eb',
  '#0891b2',
  '#7c3aed',
  '#db2777',
  '#ea580c',
  '#059669',
  '#d97706',
  '#4f46e5',
  '#0d9488',
  '#dc2626',
];

function colorFor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

function initialsFor(name: string): string {
  const clean = name.replace(/[^\p{L}\p{N}\s]/gu, '').trim();
  const parts = clean.split(/\s+/);
  if (parts.length >= 2 && /[A-Za-z]/.test(parts[0][0] ?? '')) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase() || 'AP';
}

interface AppIconProps {
  name: string;
  src?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AppIconProps['size']>, string> = {
  xs: 'h-7 w-7 rounded-[22%] text-[10px]',
  sm: 'h-9 w-9 rounded-[22%] text-xs',
  md: 'h-11 w-11 rounded-[22%] text-xs',
  lg: 'h-14 w-14 rounded-[22%] text-sm',
  xl: 'h-16 w-16 rounded-[22%] text-base',
};

export function AppIcon({ name, src, size = 'md', className = '' }: AppIconProps) {
  const [failed, setFailed] = useState(false);
  const sz = SIZE_CLASSES[size];

  if (!src || failed) {
    return (
      <div
        className={`flex shrink-0 items-center justify-center font-bold text-white shadow-sm select-none ${sz} ${className}`}
        style={{ background: colorFor(name) }}
        aria-hidden="true"
      >
        {initialsFor(name)}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={name}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`shrink-0 object-cover shadow-sm ring-1 ring-black/10 ${sz} ${className}`}
    />
  );
}

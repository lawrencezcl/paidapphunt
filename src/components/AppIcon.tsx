import { useState } from 'react';
import { isSafeHttpUrl } from '../lib/radar';

interface AppIconProps {
  name: string;
  iconUrl: string;
  accent: string;
  size?: 'sm' | 'md' | 'lg';
}

export function AppIcon({ name, iconUrl, accent, size = 'md' }: AppIconProps) {
  const [failed, setFailed] = useState(false);

  const dims =
    size === 'sm'
      ? 'h-9 w-9 rounded-lg text-xs'
      : size === 'lg'
        ? 'h-16 w-16 rounded-2xl text-xl'
        : 'h-10 w-10 rounded-xl text-sm';

  const words = name
    .replace(/[^a-zA-Z0-9\s]/g, '')
    .split(/\s+/)
    .filter(Boolean);
  const initials =
    words.length >= 2
      ? `${words[0][0] ?? ''}${words[1][0] ?? ''}`.toUpperCase()
      : (words[0]?.slice(0, 2) || 'AP').toUpperCase();

  if (iconUrl && isSafeHttpUrl(iconUrl) && !failed) {
    return (
      <img
        src={iconUrl}
        alt={`${name} iOS icon`}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${dims} shrink-0 object-cover border border-slate-200 dark:border-slate-800`}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${dims} shrink-0 flex items-center justify-center font-bold tracking-tight text-white select-none`}
      style={{ backgroundColor: accent || '#1D4ED8' }}
    >
      {initials}
    </div>
  );
}

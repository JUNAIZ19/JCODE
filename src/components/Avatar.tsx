import { useEffect, useState } from 'react';
import { Users } from 'lucide-react';
import { isSafeImageSrc } from '../lib/imageDataUrl';

interface AvatarProps {
  src?: string;
  name: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  isOnline?: boolean;
  hasUnread?: boolean;
  isGroup?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-7 h-7 text-[11px]',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-14 h-14 text-base',
  xl: 'w-24 h-24 text-2xl',
};

export function Avatar({
  src,
  name,
  size = 'md',
  isOnline,
  hasUnread,
  isGroup,
  className = '',
}: AvatarProps) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [src]);

  const safeSrc = isSafeImageSrc(src) ? src : undefined;

  const initials = (name || 'U')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  const dotSizeClass =
    size === 'xs' || size === 'sm'
      ? 'w-2.5 h-2.5'
      : size === 'xl'
      ? 'w-4 h-4'
      : 'w-3 h-3';

  return (
    <div className={`relative inline-flex shrink-0 ${className}`}>
      <div
        className={`${SIZE_CLASSES[size]} rounded-full overflow-hidden flex items-center justify-center font-semibold font-display bg-gradient-to-br from-[#00a884]/20 to-[#008069]/30 text-[#007a60] dark:text-[#25d366] select-none`}
      >
        {safeSrc && !imgError ? (
          <img
            src={safeSrc}
            alt={name}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover"
          />
        ) : isGroup ? (
          <Users className="w-1/2 h-1/2" />
        ) : (
          <span>{initials || 'U'}</span>
        )}
      </div>
      {hasUnread && (
        <span
          title="New message"
          aria-label="New message"
          data-unread-indicator="true"
          className={`absolute top-0 right-0 ${dotSizeClass} rounded-full bg-[#2563eb] dark:bg-[#3b82f6] ring-2 ring-white dark:ring-[#111b21]`}
        />
      )}
      {isOnline && (
        <span
          title="Online"
          aria-label="Online"
          data-online-indicator="true"
          className={`absolute bottom-0 right-0 ${dotSizeClass} rounded-full bg-[#25d366] ring-2 ring-white dark:ring-[#111b21]`}
        />
      )}
    </div>
  );
}

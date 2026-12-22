import React, { useState } from 'react';
import { getAvatarTone, getInitials } from '../lib/contactsUtils';

interface AvatarProps {
  name: string;
  photoUrl?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  expressive?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  sm: 'h-9 w-9 text-xs',
  md: 'h-11 w-11 text-sm',
  lg: 'h-14 w-14 text-lg',
  xl: 'h-20 w-20 text-2xl',
};

export const Avatar: React.FC<AvatarProps> = ({ name, photoUrl, size = 'md', expressive = false }) => {
  const [imgError, setImgError] = useState(false);
  const shape = expressive ? 'rounded-[28%]' : 'rounded-full';
  const showImage = Boolean(photoUrl) && !imgError;

  if (showImage) {
    return (
      <img
        src={photoUrl}
        alt={`Profilbild von ${name}`}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={`${SIZE_CLASSES[size]} ${shape} shrink-0 object-cover border border-[var(--m3-outline-variant)]`}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${SIZE_CLASSES[size]} ${shape} ${getAvatarTone(name)} shrink-0 flex items-center justify-center font-display font-bold select-none`}
    >
      {getInitials(name)}
    </div>
  );
};

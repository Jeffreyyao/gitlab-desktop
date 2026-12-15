import React, { useEffect, useState } from 'react';
import { getInitials } from '../utils/format';

interface UserAvatarProps {
  src?: string | null;
  name: string;
  color?: string;
  sizeClass?: string;
  textClass?: string;
  ringClass?: string;
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  src,
  name,
  color = '#fc6d26',
  sizeClass = 'h-7 w-7',
  textClass = 'text-[11px]',
  ringClass = '',
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={name}
        onError={() => setFailed(true)}
        className={`${sizeClass} shrink-0 rounded-full object-cover ${ringClass}`}
      />
    );
  }

  return (
    <div
      className={`flex ${sizeClass} shrink-0 items-center justify-center rounded-full ${textClass} font-bold text-white ${ringClass}`}
      style={{ backgroundColor: color }}
    >
      {getInitials(name)}
    </div>
  );
};

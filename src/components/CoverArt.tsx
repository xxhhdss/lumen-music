import { Music2 } from 'lucide-react';
import React from 'react';

interface CoverArtProps {
  src: string | null | undefined;
  alt: string;
  size?: number | string;
  radius?: number;
  className?: string;
  elevated?: boolean;
}

export function CoverArt({
  src,
  alt,
  size = 48,
  radius = 10,
  className = '',
  elevated = false,
}: CoverArtProps) {
  const style: React.CSSProperties = {
    width: size,
    height: size,
    borderRadius: radius,
  };

  return (
    <div
      className={`cover-art ${elevated ? 'cover-art--elevated' : ''} ${className}`}
      style={style}
    >
      {src ? (
        <img src={src} alt={alt} draggable={false} loading="lazy" />
      ) : (
        <div className="cover-art__placeholder">
          <Music2 size={typeof size === 'number' ? Math.max(18, Math.round(size * 0.4)) : 32} />
        </div>
      )}
    </div>
  );
}

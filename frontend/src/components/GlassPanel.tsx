import type { ReactNode } from 'react';

interface GlassPanelProps {
  children: ReactNode;
  variant?: 'glass' | 'solid' | 'hero';
  className?: string;
}

export function GlassPanel({
  children,
  variant = 'glass',
  className = '',
}: GlassPanelProps) {
  const baseClass =
    variant === 'hero'
      ? 'hero-bento-card'
      : variant === 'solid'
        ? 'glass-panel-solid'
        : 'glass-panel';

  return (
    <div className={`${baseClass} rounded-[22px] transition-colors duration-200 ${className}`}>
      {children}
    </div>
  );
}

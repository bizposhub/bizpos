import { useEffect, useState } from 'react';
import { UtensilsCrossed } from 'lucide-react';
import { safeImageUrl } from '../../lib/constants';

interface ProductImageProps {
  src?: string;
  alt: string;
  className?: string;
}

export function ProductImage({ src, alt, className = '' }: ProductImageProps) {
  const [failed, setFailed] = useState(false);
  const validUrl = safeImageUrl(src);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!validUrl || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#EAF4EF] to-[#DCE9E2] text-[#00704A]/70 ${className}`}
        aria-label={alt}
      >
        <UtensilsCrossed className="w-7 h-7 mb-1.5 opacity-70" />
        <span className="text-[11px] font-medium text-center px-3 line-clamp-1 opacity-80">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={validUrl}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover bg-[#EAF4EF] ${className}`}
    />
  );
}

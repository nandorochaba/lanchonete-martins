import { useState } from 'react';

interface SmartImageProps {
  src: string;
  alt: string;
  fallbackSrc?: string;
  className?: string;
  containerClassName?: string;
  eager?: boolean;
}

export function SmartImage({
  src,
  alt,
  fallbackSrc = '/images/products/hamburguer-martins-classico.webp',
  className = 'h-full w-full object-cover',
  containerClassName = '',
  eager = false,
}: SmartImageProps) {
  const [currentSrc, setCurrentSrc] = useState(src);
  const [loaded, setLoaded] = useState(false);

  // Sincroniza quando a prop src mudar
  if (currentSrc !== src && currentSrc !== fallbackSrc) {
    setCurrentSrc(src);
    setLoaded(false);
  }

  return (
    <div className={`relative overflow-hidden bg-[#161616] ${containerClassName}`}>
      {!loaded && (
        <div
          aria-hidden="true"
          className="skeleton-shimmer absolute inset-0"
        />
      )}
      <img
        src={currentSrc}
        alt={alt}
        loading={eager ? 'eager' : 'lazy'}
        decoding={eager ? 'sync' : 'async'}
        onLoad={() => setLoaded(true)}
        onError={() => {
          if (currentSrc !== fallbackSrc) {
            setCurrentSrc(fallbackSrc);
          } else {
            setLoaded(true);
          }
        }}
        className={`${className} transition-opacity duration-300 ${
          loaded ? 'opacity-100' : 'opacity-0'
        }`}
      />
    </div>
  );
}

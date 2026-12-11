import { useEffect, useState } from 'react';
import BrandMark from './BrandMark';
import TruckArtBand from './TruckArtBand';

export default function LoadingScreen({ onDone }) {
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      onDone();
      return;
    }

    const fadeTimer = setTimeout(() => setFading(true), 2200);
    const doneTimer = setTimeout(() => onDone(), 2550);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(doneTimer);
    };
  }, [onDone]);

  return (
    <div
      role="status"
      aria-label="Loading Karobar X"
      className={`fixed inset-0 z-50 flex flex-col bg-walnut bg-[radial-gradient(circle_at_center,rgba(217,164,65,0.14),transparent_60%)] text-gold-soft transition-opacity duration-300 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <TruckArtBand />

      <div className="flex-1 flex flex-col items-center justify-center px-6 text-center animate-fade-up">
        {/* Monogram Emblem */}
        <div className="relative mb-6">
          <BrandMark size="lg" />
          <span
            aria-hidden="true"
            className="absolute -inset-2 rounded-[28px] border border-gold/20 pointer-events-none"
          />
        </div>

        {/* Brand Title */}
        <h1 className="font-display text-4xl sm:text-5xl font-semibold tracking-tight text-gold-soft">
          Karobar <span className="text-gold">X</span>
        </h1>

        <p className="mt-2 text-sm sm:text-base font-medium tracking-wide text-gold-soft/80">
          Har Dukaan Ka Apna AI Manager
        </p>

        <p dir="rtl" className="mt-1 font-nastaliq text-base text-gold/85">
          ہر دکان کا اپنا منشی
        </p>

        {/* Gold Progress Bar */}
        <div className="mt-8 w-56 h-1.5 rounded-full bg-walnut-2 border border-gold/15 overflow-hidden">
          <div className="h-full w-full rounded-full bg-gold animate-load-bar" />
        </div>

        <p className="mt-3 font-mono text-[11px] tracking-wider uppercase text-gold-soft/55">
          Opening Madina General Store...
        </p>
      </div>

      <div className="pb-6 text-center text-[11px] text-gold-soft/40 font-mono">
        Powered by Amazon Bedrock · OrderPilot
      </div>
    </div>
  );
}

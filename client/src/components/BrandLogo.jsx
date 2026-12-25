import React from 'react';

export function BrandLogo({ size = 'md', showTagline = false }) {
  const iconSize = size === 'lg' ? 'h-10 w-10' : size === 'sm' ? 'h-7 w-7' : 'h-8 w-8';
  const textSize = size === 'lg' ? 'text-2xl' : size === 'sm' ? 'text-base' : 'text-lg';

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className={`relative flex ${iconSize} items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 via-emerald-500 to-teal-600 shadow-lg shadow-emerald-500/25 ring-1 ring-white/20`}
      >
        <svg viewBox="0 0 28 28" className="h-5 w-5" fill="none" aria-hidden="true">
          <circle cx="14" cy="14" r="10" stroke="#060D1A" strokeWidth="2.2" fill="#060D1A" fillOpacity="0.16" />
          <path
            d="M7.5 18.5C11 14 14.5 11 20.5 9.5"
            stroke="#060D1A"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M11.5 19.5l1.3-1.2m2.2-1.8l1.3-1.1m2.1-1.6l1.3-1"
            stroke="#ECFDF5"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          <circle cx="21" cy="7" r="2.6" fill="#EF4444" stroke="#060D1A" strokeWidth="1" />
        </svg>
      </div>
      <div className="leading-none">
        <div className={`font-black tracking-tight text-white ${textSize}`}>
          KRIK<span className="text-emerald-400">BUZZ</span>
          <span className="ml-1.5 inline-flex items-center rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300 ring-1 ring-emerald-500/30">
            Live
          </span>
        </div>
        {showTagline && (
          <p className="mt-1 text-[11px] font-medium tracking-wide text-slate-400">
            Real-Time Match Centre · AI Grounded
          </p>
        )}
      </div>
    </div>
  );
}

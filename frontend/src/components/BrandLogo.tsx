interface BrandLogoProps {
  inverted?: boolean;
  compact?: boolean;
}

export function BrandLogo({ inverted = false, compact = false }: BrandLogoProps) {
  return (
    <div className="flex items-center gap-3 select-none">
      <div
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
          inverted
            ? 'border-white/20 bg-white/10'
            : 'border-navy/10 bg-navy shadow-sm'
        }`}
      >
        <svg viewBox="0 0 32 32" className="h-5 w-5" fill="none" aria-hidden="true">
          <path
            d="M8 23V9l16 14V9"
            stroke="#FFFFFF"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M6 27h20" stroke="#B89146" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </div>
      {!compact && (
        <div className="leading-tight">
          <div
            className={`text-sm font-bold tracking-[0.12em] ${
              inverted ? 'text-white' : 'text-navy'
            }`}
          >
            NEXUS <span className={`font-normal ${inverted ? 'text-slate-300' : 'text-slate-500'}`}>VAULTPAY</span>
          </div>
          <div className={`text-[11px] font-medium ${inverted ? 'text-brass-light' : 'text-slate-500'}`}>
            Financial Core
          </div>
        </div>
      )}
    </div>
  );
}

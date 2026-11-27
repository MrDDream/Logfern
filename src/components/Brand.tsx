// Logo « Loupe-feuille » + nom « logfern », aux couleurs du thème courant.

export function LogoMark({ size = 30 }: { size?: number }) {
  const p = { stroke: 'var(--logo-1)' };
  const s = { stroke: 'var(--logo-2)' };
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 32 32" fill="none" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="13.5" cy="13.5" r="9" style={p} strokeWidth="2.4" />
      <path d="M20.2 20.2 27 27" style={p} strokeWidth="3.2" />
      <path d="M8.6 18.4C10.8 15.2 13.6 11.6 18 8.8" style={s} strokeWidth="1.7" />
      <path d="M10.6 15.6 8.4 14.2M12.6 13 10.8 11.2M14.9 10.9l-1.2-2M10.6 15.6l2.6.4M12.6 13l2.6.1M14.9 10.9l2.4-.2" style={s} strokeWidth="1.5" />
    </svg>
  );
}

export function Brand() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 'none' }}>
      <LogoMark />
      <span className="mono" style={{ fontSize: 19, fontWeight: 700, letterSpacing: '-0.02em' }}>
        <span style={{ color: 'var(--text-strong)' }}>log</span>
        <span style={{ color: 'var(--accent)' }}>fern</span>
      </span>
    </div>
  );
}

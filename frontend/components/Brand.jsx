export function BrandMark({ size = 36, className = "" }) {
  return <svg className={className} width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
    <rect x="3" y="3" width="34" height="34" rx="8" stroke="currentColor" strokeWidth="1.4" />
    <path d="M12 12h16M12 20h11M12 28h16" stroke="currentColor" strokeWidth="1.7" strokeLinecap="square" />
    <path d="M27 16v8" stroke="var(--color-lime)" strokeWidth="1.7" />
    <circle cx="20" cy="20" r="1.5" fill="var(--color-lime)" />
  </svg>;
}

export default function Brand({ compact = false, className = "" }) {
  return <span className={`brand ${className}`}>
    <BrandMark size={compact ? 30 : 36} />
    <span className="brand-type">
      <span className="brand-name">Examify</span>
      {!compact && <span className="brand-caption">ACADEMIC WORKSPACE</span>}
    </span>
  </span>;
}

export function BrandMark({ size = 36, className = "" }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
    >
      <path d="M20 2.5 35.5 11.5v17L20 37.5 4.5 28.5v-17L20 2.5Z" stroke="currentColor" strokeWidth="1.25" />
      <path d="M20 7.5 31 14v12l-11 6.5L9 26V14l11-6.5Z" stroke="currentColor" strokeOpacity=".28" strokeWidth=".8" />
      <path d="M13 12.5h14M13 20h10.5M13 27.5h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" />
      <path d="M27 17.5v5" stroke="#B99A5B" strokeWidth="1.2" />
      <circle cx="20" cy="20" r="1.5" fill="#B99A5B" />
    </svg>
  );
}

export default function Brand({ compact = false, className = "" }) {
  return (
    <span className={`brand ${className}`}>
      <BrandMark size={compact ? 30 : 36} />
      <span className="brand-type">
        <span className="brand-name">EKJAM</span>
        {!compact && <span className="brand-caption">ACADEMIC SYSTEM</span>}
      </span>
    </span>
  );
}

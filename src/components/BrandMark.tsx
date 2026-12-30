export function BrandEmblem({
  companyName,
  size = 'md',
}: {
  companyName?: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const isShree = !companyName || /shree/i.test(companyName);
  const initials = (companyName || 'Shree Car Accessories')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('') || 'SC';

  const dim =
    size === 'sm' ? 'w-8 h-8 text-xs' : size === 'lg' ? 'w-12 h-12 text-lg' : 'w-10 h-10 text-sm';

  return (
    <div
      className={`${dim} relative shrink-0 flex items-center justify-center select-none`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 64 64" className="w-full h-full drop-shadow-xs">
        <polygon
          points="19,3 45,3 61,19 61,45 45,61 19,61 3,45 3,19"
          fill="#EA580C"
          stroke="#0F172A"
          strokeWidth="3.5"
          strokeLinejoin="round"
        />
        <polygon
          points="21.5,8 42.5,8 56,21.5 56,42.5 42.5,56 21.5,56 8,42.5 8,21.5"
          fill="none"
          stroke="#FFFFFF"
          strokeOpacity="0.45"
          strokeWidth="1.5"
        />
      </svg>
      <span
        className={`absolute inset-0 flex items-center justify-center font-bold text-white leading-none ${
          isShree ? 'font-sans' : 'font-display tracking-tight'
        }`}
        style={
          size === 'lg'
            ? { fontSize: isShree ? 22 : 16 }
            : size === 'sm'
              ? { fontSize: isShree ? 14 : 11 }
              : { fontSize: isShree ? 18 : 13 }
        }
      >
        {isShree ? 'श्री' : initials}
      </span>
    </div>
  );
}

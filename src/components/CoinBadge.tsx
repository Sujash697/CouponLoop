interface CoinBadgeProps {
  amount: number;
  label?: string;
  size?: 'sm' | 'md';
  className?: string;
}

export function CoinBadge({ amount, label, size = 'md', className = '' }: CoinBadgeProps) {
  const sizeClasses = size === 'sm' ? 'text-[13px] px-2 py-0.5 gap-1' : 'text-[15px] px-2.5 py-1 gap-1.5';
  const iconSize = size === 'sm' ? 'h-4 w-4 text-[10px]' : 'h-5 w-5 text-[11px]';

  return (
    <span
      className={[
        'inline-flex items-center rounded-full border border-[#e6c96a] bg-marigold-soft font-semibold text-ink',
        sizeClasses,
        className,
      ].join(' ')}
      aria-label={`${amount} coins${label ? `, ${label}` : ''}`}
    >
      <span
        className={[
          'inline-flex items-center justify-center rounded-full bg-marigold font-bold text-[#5a3e00]',
          iconSize,
        ].join(' ')}
        aria-hidden="true"
      >
        ₹
      </span>
      <span>{amount}</span>
      {label ? <span className="font-medium text-ink-muted">{label}</span> : null}
    </span>
  );
}

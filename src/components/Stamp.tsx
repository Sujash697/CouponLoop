interface StampProps {
  /** The word shown inside the stamp, e.g. "CHECKED" */
  label: string;
  /** Small helper line shown below the stamp */
  note?: string;
  tone?: 'approved' | 'pending' | 'rejected';
  className?: string;
}

const toneClasses: Record<NonNullable<StampProps['tone']>, string> = {
  approved: 'text-success border-success',
  pending: 'text-marigold border-marigold',
  rejected: 'text-danger border-danger',
};

export function Stamp({
  label,
  note,
  tone = 'approved',
  className = '',
}: StampProps) {
  return (
    <div className={['inline-flex flex-col items-start gap-3.5 pt-2', className].join(' ')}>
      <span
        className={[
          'stamp-pop inline-block rounded-[4px] border-[3px] border-double px-2.5 py-1',
          'font-heading text-[13px] font-extrabold uppercase tracking-[0.18em]',
          'rotate-[-6deg] select-none',
          toneClasses[tone],
        ].join(' ')}
        aria-label={label}
      >
        {label}
      </span>
      {note ? <span className="text-[12px] leading-snug text-ink-muted">{note}</span> : null}
    </div>
  );
}

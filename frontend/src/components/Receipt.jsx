import ApprovalStamp from './ApprovalStamp';

function formatKarachiNow() {
  try {
    return new Intl.DateTimeFormat('en-PK', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Karachi',
    }).format(new Date());
  } catch {
    return '';
  }
}

export default function Receipt({
  title = 'Proposed Bill',
  subtitle,
  customerName,
  children,
  footer,
  stamp = false,
  className = '',
}) {
  return (
    <div
      className={`relative drop-shadow-[0_18px_40px_-24px_rgba(42,26,18,0.45)] ${className}`}
    >
      <div className="receipt-edge-top" aria-hidden="true" />
      <div className="bg-card border-x border-line px-5 py-4 font-mono relative">
        {/* Receipt Header */}
        <div className="text-center space-y-1 pb-3">
          <p className="text-[11px] font-bold tracking-widest text-ink-2 uppercase">
            Madina General Store
          </p>
          <div className="flex items-center justify-center gap-2">
            <h3 className="text-sm font-bold tracking-wider text-ink uppercase">
              {title}
            </h3>
            <span dir="rtl" className="font-nastaliq text-sm text-ink-3">
              پرچی
            </span>
          </div>
          {subtitle && <p className="text-[11px] text-ink-3">{subtitle}</p>}

          {stamp && (
            <div className="flex justify-center pt-2 pb-1">
              <ApprovalStamp />
            </div>
          )}

          <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-2">
            <span>
              Customer:{' '}
              <strong className="text-ink">{customerName || 'Not selected'}</strong>
            </span>
            <span className="text-ink-3 whitespace-nowrap">{formatKarachiNow()}</span>
          </div>
        </div>

        <div className="border-t border-dashed border-line my-2" />

        <div className="font-sans">{children}</div>

        {footer && (
          <>
            <div className="border-t border-dashed border-line my-3" />
            <div>{footer}</div>
          </>
        )}
      </div>
      <div className="receipt-edge-bottom" aria-hidden="true" />
    </div>
  );
}

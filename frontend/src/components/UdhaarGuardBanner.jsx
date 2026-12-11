import { ShieldCheck, AlertTriangle, ShieldAlert } from 'lucide-react';
import { formatPkr } from '../utils/format';

const LEVEL_META = {
  ok: {
    label: 'Within limit',
    stroke: '#15803D',
    badge: 'bg-ok-soft text-ok border-ok-line',
    card: 'border-ok-line bg-card',
    icon: ShieldCheck,
  },
  warning: {
    label: 'Near limit',
    stroke: '#B45309',
    badge: 'bg-warn-soft text-warn border-warn-line',
    card: 'border-warn-line bg-card',
    icon: AlertTriangle,
  },
  over_limit: {
    label: 'Over limit',
    stroke: '#B91C1C',
    badge: 'bg-danger-soft text-danger border-danger-line',
    card: 'border-danger-line bg-card',
    icon: ShieldAlert,
  },
};

const ARC_LEN = Math.PI * 80; // ~251.327

export default function UdhaarGuardBanner({ guard }) {
  if (!guard) return null;

  const meta = LEVEL_META[guard.level] || LEVEL_META.ok;
  const Icon = meta.icon;

  const limit = Number(guard.credit_limit_paisa) || 0;
  const after = Number(guard.balance_after_paisa) || 0;
  const before = Number(guard.balance_before_paisa) || 0;

  const afterRatio = limit <= 0 ? (after > 0 ? 1 : 0) : Math.max(0, Math.min(1, after / limit));
  const beforeRatio = limit <= 0 ? (before > 0 ? 1 : 0) : Math.max(0, Math.min(1, before / limit));
  const dashoffset = ARC_LEN * (1 - afterRatio);

  // Subtle dot marker on the arc for the previous balance
  const tickAngle = Math.PI * (1 - beforeRatio);
  const markerX = 100 + 80 * Math.cos(tickAngle);
  const markerY = 100 - 80 * Math.sin(tickAngle);

  return (
    <section className={`rounded-2xl border p-4 sm:p-5 shadow-2xs animate-fade-up space-y-4 ${meta.card}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wide text-ink-2">
          UdhaarGuard
        </span>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.badge}`}
        >
          <Icon className="w-3.5 h-3.5" />
          <span>{meta.label}</span>
        </span>
      </div>

      {/* Centered Semicircle SVG Gauge */}
      <div className="relative w-48 mx-auto">
        <svg viewBox="0 0 200 112" className="w-full h-auto" aria-hidden="true">
          <path
            d="M 20 100 A 80 80 0 0 1 180 100"
            fill="none"
            stroke="#E6DAC3"
            strokeWidth="14"
            strokeLinecap="round"
          />
          <path
            d="M 20 100 A 80 80 0 0 1 180 100"
            fill="none"
            stroke={meta.stroke}
            strokeWidth="14"
            strokeLinecap="round"
            strokeDasharray={ARC_LEN}
            strokeDashoffset={dashoffset}
            className="gauge-draw"
          />
          {before > 0 && before < limit && (
            <circle
              cx={markerX}
              cy={markerY}
              r="4"
              fill="#FFFCF5"
              stroke={meta.stroke}
              strokeWidth="2.5"
            />
          )}
        </svg>
        <div className="absolute inset-x-0 bottom-1 text-center px-1">
          <p className="font-mono text-base font-bold tabular-nums whitespace-nowrap text-ink leading-tight">
            {formatPkr(after)}
          </p>
          <p className="text-[11px] text-ink-3 tabular-nums whitespace-nowrap">
            of {formatPkr(limit)} limit
          </p>
        </div>
      </div>

      <p className="text-xs sm:text-sm text-ink text-center leading-snug">
        {guard.message}
      </p>

      <div className="grid grid-cols-3 gap-2 pt-3 border-t border-line/70 font-mono text-xs tabular-nums text-center">
        <div className="min-w-0">
          <p className="text-[10px] font-sans text-ink-3">Before</p>
          <p className="font-bold text-ink whitespace-nowrap">
            {formatPkr(guard.balance_before_paisa)}
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-[10px] font-sans text-ink-3">This order</p>
          <p className="font-bold text-ink whitespace-nowrap">
            {formatPkr(guard.order_unpaid_paisa)}
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-[10px] font-sans text-ink-3">New balance</p>
          <p className="font-bold text-ink whitespace-nowrap">
            {formatPkr(guard.balance_after_paisa)}
          </p>
        </div>
      </div>

      <p className="text-[11px] text-ink-3 text-center">
        For your guidance only — you can always approve.
      </p>
    </section>
  );
}

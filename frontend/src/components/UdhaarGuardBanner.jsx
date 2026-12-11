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

  // Tick mark position along the semicircle for balance_before
  const tickAngle = Math.PI * (1 - beforeRatio);
  const tickX1 = 100 + 70 * Math.cos(tickAngle);
  const tickY1 = 100 - 70 * Math.sin(tickAngle);
  const tickX2 = 100 + 90 * Math.cos(tickAngle);
  const tickY2 = 100 - 90 * Math.sin(tickAngle);

  return (
    <section className={`rounded-2xl border p-4 shadow-2xs animate-fade-up ${meta.card}`}>
      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        {/* Semicircle SVG Gauge */}
        <div className="relative w-44 mx-auto sm:mx-0 shrink-0">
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
            {before > 0 && (
              <line
                x1={tickX1}
                y1={tickY1}
                x2={tickX2}
                y2={tickY2}
                stroke="#1F1A14"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            )}
          </svg>
          <div className="absolute inset-x-0 bottom-1 text-center px-1">
            <p className="font-mono text-sm sm:text-base font-bold tabular-nums whitespace-nowrap text-ink leading-tight">
              {formatPkr(after)}
            </p>
            <p className="text-[10px] text-ink-3 tabular-nums whitespace-nowrap">
              of {formatPkr(limit)} limit
            </p>
          </div>
        </div>

        {/* Details Column */}
        <div className="flex-1 min-w-0 space-y-2.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.badge}`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{meta.label}</span>
            </span>
          </div>

          <p className="text-xs sm:text-sm text-ink leading-snug">{guard.message}</p>

          <div className="grid grid-cols-3 gap-2 pt-1.5 border-t border-line/70 font-mono text-[11px] sm:text-xs tabular-nums">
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
              <p className="text-[10px] font-sans text-ink-3">After</p>
              <p className="font-bold text-ink whitespace-nowrap">
                {formatPkr(guard.balance_after_paisa)}
              </p>
            </div>
          </div>

          <p className="text-[11px] text-ink-3">
            UdhaarGuard informs you. It never blocks approval.
          </p>
        </div>
      </div>
    </section>
  );
}

import { ShieldCheck, AlertTriangle, ShieldAlert } from 'lucide-react';
import { formatPkr } from '../utils/format';

const STYLES = {
  ok: {
    container: 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]',
    badge: 'bg-[#059669] text-white',
    label: 'UdhaarGuard OK',
    icon: ShieldCheck,
  },
  warning: {
    container: 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]',
    badge: 'bg-[#D97706] text-white',
    label: 'UdhaarGuard Warning',
    icon: AlertTriangle,
  },
  over_limit: {
    container: 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]',
    badge: 'bg-[#DC2626] text-white',
    label: 'Over Credit Limit',
    icon: ShieldAlert,
  },
};

export default function UdhaarGuardBanner({ guard }) {
  if (!guard) return null;
  const style = STYLES[guard.level] || STYLES.ok;
  const Icon = style.icon;

  return (
    <div className={`rounded-2xl border p-4 animate-fade-up ${style.container}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <Icon className="w-5 h-5 mt-0.5 shrink-0" />
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${style.badge}`}>
                {style.label}
              </span>
              <span className="text-xs font-medium opacity-85">
                Limit: {formatPkr(guard.credit_limit_paisa)}
              </span>
            </div>
            <p className="mt-1.5 text-sm font-medium">{guard.message}</p>
          </div>
        </div>

        <div className="flex items-center gap-4 text-xs tabular-nums">
          <div>
            <p className="opacity-75">Before</p>
            <p className="font-bold text-sm">{formatPkr(guard.balance_before_paisa)}</p>
          </div>
          <div className="h-6 w-px bg-current opacity-20" />
          <div>
            <p className="opacity-75">After</p>
            <p className="font-bold text-sm">{formatPkr(guard.balance_after_paisa)}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

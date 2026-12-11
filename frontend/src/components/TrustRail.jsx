import { Check, AlertTriangle, ShieldAlert } from 'lucide-react';

const DOT_STYLES = {
  done: 'bg-ok border-ok text-white',
  warn: 'bg-warn border-warn text-white',
  danger: 'bg-danger border-danger text-white',
  active: 'bg-brand border-brand text-white animate-pulse-ring',
  pending: 'bg-card border-line text-ink-3',
};

export default function TrustRail({ steps = [] }) {
  if (!steps.length) return null;

  return (
    <section
      aria-label="Order trust pipeline"
      className="bg-card border border-line rounded-2xl px-4 py-3.5 shadow-2xs"
    >
      <div className="overflow-x-auto">
        <ol className="flex items-start min-w-[680px] justify-between">
          {steps.map((step, idx) => {
            const status = step.status || 'pending';
            const dotCls = DOT_STYLES[status] || DOT_STYLES.pending;
            const prevDone = idx > 0 && steps[idx - 1]?.status === 'done';

            return (
              <li
                key={step.key}
                className="relative flex-1 flex flex-col items-center text-center px-1.5"
              >
                {idx > 0 && (
                  <div
                    aria-hidden="true"
                    className={`absolute top-3.5 right-1/2 w-full h-0.5 -translate-y-1/2 transition-colors duration-300 ${
                      prevDone ? 'bg-ok' : 'bg-line'
                    }`}
                  />
                )}

                <div
                  className={`relative z-10 w-7 h-7 rounded-full border-2 flex items-center justify-center text-[11px] font-bold transition-all duration-200 ${dotCls}`}
                >
                  {status === 'done' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : status === 'warn' ? (
                    <AlertTriangle className="w-3.5 h-3.5" />
                  ) : status === 'danger' ? (
                    <ShieldAlert className="w-3.5 h-3.5" />
                  ) : (
                    <span>{idx + 1}</span>
                  )}
                </div>

                <span className="mt-1.5 text-xs font-semibold text-ink leading-tight">
                  {step.label}
                </span>
                {step.urdu && (
                  <span
                    dir="rtl"
                    className="font-nastaliq text-[11px] text-ink-3"
                  >
                    {step.urdu}
                  </span>
                )}
                {step.detail && (
                  <span className="mt-0.5 text-[10px] font-medium text-ink-3">
                    {step.detail}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

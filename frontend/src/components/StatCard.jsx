const TONES = {
  brand: {
    bar: 'bg-brand',
    iconWrap: 'bg-brand-soft text-brand',
  },
  ok: {
    bar: 'bg-ok',
    iconWrap: 'bg-ok-soft text-ok',
  },
  warn: {
    bar: 'bg-warn',
    iconWrap: 'bg-warn-soft text-warn',
  },
  danger: {
    bar: 'bg-danger',
    iconWrap: 'bg-danger-soft text-danger',
  },
};

export default function StatCard({
  label,
  urdu,
  icon: Icon,
  value,
  hint,
  tone = 'brand',
}) {
  const styles = TONES[tone] || TONES.brand;

  return (
    <div className="relative overflow-hidden rounded-2xl bg-card border border-line p-5 hover:-translate-y-0.5 hover:shadow-md transition-all duration-200">
      <div className={`absolute top-0 inset-x-0 h-[3px] ${styles.bar}`} aria-hidden="true" />
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-ink-2">{label}</p>
          {urdu && (
            <p dir="rtl" className="font-nastaliq text-xs text-ink-3">
              {urdu}
            </p>
          )}
        </div>
        {Icon && (
          <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${styles.iconWrap}`}>
            <Icon className="w-4 h-4" />
          </div>
        )}
      </div>

      <div className="mt-3 font-display text-3xl font-semibold text-ink tabular-nums">
        {value}
      </div>
      {hint && <p className="mt-1 text-xs text-ink-3">{hint}</p>}
    </div>
  );
}

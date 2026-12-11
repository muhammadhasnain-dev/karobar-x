export default function PageHeader({ title, urdu, description, actions }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-ink">
            {title}
          </h2>
          {urdu && (
            <span dir="rtl" className="font-nastaliq text-lg text-ink-3">
              {urdu}
            </span>
          )}
        </div>
        {description && (
          <p className="mt-1.5 text-sm text-ink-2 max-w-2xl">{description}</p>
        )}
      </div>
      {actions && <div className="shrink-0">{actions}</div>}
    </div>
  );
}

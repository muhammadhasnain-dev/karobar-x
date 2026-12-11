import { AlertCircle, Inbox } from 'lucide-react';

export function ErrorBanner({ message, onDismiss }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="rounded-2xl border border-danger-line bg-danger-soft px-4 py-3 text-sm text-danger flex items-start justify-between gap-3 animate-fade-up"
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
        <span>{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="text-xs font-semibold underline shrink-0"
        >
          Dismiss
        </button>
      )}
    </div>
  );
}

export function LoadingSkeleton({ rows = 4 }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-14 rounded-2xl animate-shimmer border border-line"
        />
      ))}
    </div>
  );
}

export function EmptyState({ title, urdu, description, action }) {
  return (
    <div className="rounded-2xl border border-dashed border-line bg-card px-6 py-12 text-center">
      <div className="w-11 h-11 rounded-2xl bg-gold-soft flex items-center justify-center mx-auto text-walnut">
        <Inbox className="w-5 h-5" />
      </div>
      <h3 className="mt-3 text-sm font-semibold text-ink">{title}</h3>
      {urdu && (
        <p dir="rtl" className="font-nastaliq text-sm text-ink-3 mt-0.5">
          {urdu}
        </p>
      )}
      {description && (
        <p className="mt-1 text-xs text-ink-2 max-w-sm mx-auto">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

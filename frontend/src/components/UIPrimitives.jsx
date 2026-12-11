import { AlertCircle, Inbox } from 'lucide-react';

export function ErrorBanner({ message, onDismiss }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B] flex items-start justify-between gap-3 animate-fade-up"
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-[#DC2626]" />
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
    <div className="space-y-3 animate-pulse">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-14 rounded-2xl bg-[#EAE7DF] border border-[#E6E4DD]"
        />
      ))}
    </div>
  );
}

export function EmptyState({ title, description, action }) {
  return (
    <div className="rounded-2xl border border-dashed border-[#D6D3CB] bg-[#FFFFFF] px-6 py-12 text-center">
      <div className="w-11 h-11 rounded-2xl bg-[#F1EFE9] flex items-center justify-center mx-auto text-[#78716C]">
        <Inbox className="w-5 h-5" />
      </div>
      <h3 className="mt-3 text-sm font-semibold text-[#18181B]">{title}</h3>
      {description && (
        <p className="mt-1 text-xs text-[#78716C] max-w-sm mx-auto">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

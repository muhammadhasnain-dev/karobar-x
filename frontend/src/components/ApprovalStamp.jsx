export default function ApprovalStamp({ className = '' }) {
  return (
    <div
      aria-label="Approved stamp"
      className={`pointer-events-none select-none animate-stamp-in mix-blend-multiply border-2 border-ok rounded-xl p-1 bg-ok-soft/40 ${className}`}
    >
      <div className="border border-ok rounded-lg px-3.5 py-1.5 text-center text-ok">
        <p className="font-display text-sm sm:text-base font-bold tracking-widest leading-none">
          APPROVED
        </p>
        <p dir="rtl" className="font-nastaliq text-xs mt-1">
          منظور شدہ
        </p>
      </div>
    </div>
  );
}

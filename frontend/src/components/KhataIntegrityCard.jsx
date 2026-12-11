import { useEffect, useState } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Lock,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Link2,
} from 'lucide-react';
import { api } from '../api/client';
import { formatDateTime } from '../utils/format';

const GUARDRAILS = [
  {
    title: 'Shop-Owned Pricing',
    detail: 'AI never sets prices, totals, or stock levels.',
  },
  {
    title: 'Payment Verification Gate',
    detail: 'Customer payment claims stay unverified until confirmed.',
  },
  {
    title: 'UdhaarGuard Limit Check',
    detail: 'Credit utilization is evaluated before every approval.',
  },
  {
    title: 'SHA-256 Sealed Khata',
    detail: 'Every approved order and repayment is hash-chained.',
  },
];

export default function KhataIntegrityCard({ refreshKey = 0 }) {
  const [audit, setAudit] = useState(null);
  const [verifying, setVerifying] = useState(false);
  const [isSimulated, setIsSimulated] = useState(false);
  const [showChain, setShowChain] = useState(false);
  const [error, setError] = useState('');

  async function runVerification(simulateTamper = false) {
    setVerifying(true);
    setError('');
    try {
      const data = await api.verifyAuditChain(simulateTamper);
      setAudit(data);
      setIsSimulated(simulateTamper);
    } catch (err) {
      setError(err.message);
    } finally {
      setVerifying(false);
    }
  }

  useEffect(() => {
    runVerification(false);
  }, [refreshKey]);

  const isValid = audit ? audit.valid : true;

  return (
    <section
      aria-label="Sealed Khata Integrity and AI Guardrails"
      className="rounded-3xl bg-card border border-line overflow-hidden shadow-2xs"
    >
      <div className="px-5 py-4 border-b border-line flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              isValid ? 'bg-ok-soft text-ok' : 'bg-danger-soft text-danger'
            }`}
          >
            {isValid ? (
              <ShieldCheck className="w-5 h-5" strokeWidth={1.85} />
            ) : (
              <ShieldAlert className="w-5 h-5" strokeWidth={1.85} />
            )}
          </div>
          <div>
            <div className="flex flex-wrap items-baseline gap-2">
              <h3 className="font-display text-lg font-semibold text-ink leading-tight">
                Sealed Khata & AI Guardrails
              </h3>
              <span dir="rtl" className="font-nastaliq text-xs text-ink-3">
                محفوظ کھاتہ
              </span>
            </div>
            <p className="text-xs text-ink-3">
              {error
                ? error
                : audit?.message || 'Checking SHA-256 ledger integrity...'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {audit && (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                isValid
                  ? 'bg-ok-soft text-ok border-ok-line'
                  : 'bg-danger-soft text-danger border-danger-line'
              }`}
            >
              <Lock className="w-3 h-3" />
              <span>
                {isValid
                  ? `Chain Verified · ${audit.sealed_entries} sealed`
                  : `Tampered at #${audit.broken_at_id}`}
              </span>
            </span>
          )}

          <button
            type="button"
            disabled={verifying}
            onClick={() => runVerification(false)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-paper hover:bg-paper-2 px-3 py-1.5 text-xs font-semibold text-ink disabled:opacity-50 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${verifying ? 'animate-spin' : ''}`} />
            <span>
              {verifying
                ? 'Verifying...'
                : isSimulated
                ? 'Restore Live Check'
                : 'Verify Chain'}
            </span>
          </button>
        </div>
      </div>

      {/* Four Active Guardrails */}
      <div className="p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {GUARDRAILS.map((g) => (
            <div
              key={g.title}
              className="rounded-2xl border border-line bg-paper/70 p-3 space-y-1"
            >
              <div className="flex items-center gap-1.5 text-xs font-bold text-ink">
                <span className="w-2 h-2 rounded-full bg-ok shrink-0" />
                <span>{g.title}</span>
              </div>
              <p className="text-[11px] text-ink-2 leading-snug">{g.detail}</p>
            </div>
          ))}
        </div>

        {/* Collapsible Sealed Hash Chain Inspector */}
        {audit && audit.recent_entries?.length > 0 && (
          <div className="pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-mono text-[11px] text-ink-3">
                <Link2 className="w-3.5 h-3.5 text-brand" />
                <span>
                  Latest seal:{' '}
                  <strong className="text-ink">
                    {audit.head_hash ? `#${audit.head_hash.slice(0, 16)}` : '-'}
                  </strong>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {showChain && (
                  <button
                    type="button"
                    disabled={verifying}
                    onClick={() => runVerification(!isSimulated)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                      isSimulated
                        ? 'border-ok-line bg-ok-soft text-ok'
                        : 'border-danger-line bg-danger-soft text-danger hover:brightness-95'
                    }`}
                  >
                    <ShieldAlert className="w-3 h-3" />
                    <span>
                      {isSimulated
                        ? 'Restore Live Verification'
                        : 'Test Tamper Detection (+Rs 100)'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowChain((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline cursor-pointer"
                >
                  <span>{showChain ? 'Hide Sealed Chain' : 'Inspect Sealed Chain'}</span>
                  {showChain ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            {showChain && (
              <div className="mt-3 rounded-2xl border border-line bg-paper divide-y divide-line overflow-hidden animate-fade-up">
                {audit.recent_entries.map((entry) => (
                  <div key={entry.id} className="px-4 py-3.5 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-ink">
                        Entry #{entry.id} · {entry.summary}
                      </p>
                      <span className="font-mono text-[11px] text-ink-3 whitespace-nowrap">
                        {formatDateTime(entry.created_at)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                      <span className="rounded-lg bg-card border border-line px-2 py-0.5 text-ink-3">
                        Prev: {entry.prev_hash_short}…
                      </span>
                      <span className="text-brand font-bold">→</span>
                      <span className="rounded-lg bg-ok-soft border border-ok-line px-2 py-0.5 font-semibold text-ok">
                        Seal: {entry.entry_hash_short}…
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

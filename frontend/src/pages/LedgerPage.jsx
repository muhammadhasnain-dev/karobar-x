import { useEffect, useRef, useState } from 'react';
import {
  Wallet,
  MessageSquareText,
  Copy,
  Check,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
} from 'lucide-react';
import { api } from '../api/client';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '../components/UIPrimitives';
import {
  createIdempotencyKey,
  formatDateTime,
  formatPkr,
  rupeesInputToPaisa,
} from '../utils/format';

export default function LedgerPage() {
  const [customers, setCustomers] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [ledger, setLedger] = useState(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingLedger, setLoadingLedger] = useState(false);
  const [error, setError] = useState('');

  // Repayment form
  const [amountRupees, setAmountRupees] = useState('');
  const [method, setMethod] = useState('cash');
  const [reference, setReference] = useState('');
  const [allowAdvance, setAllowAdvance] = useState(false);
  const [submittingPayment, setSubmittingPayment] = useState(false);
  const [paymentSuccess, setPaymentSuccess] = useState('');
  const paymentKeyRef = useRef(null);

  // Stretch: Reminder preview
  const [reminder, setReminder] = useState(null);
  const [loadingReminder, setLoadingReminder] = useState(false);
  const [reminderTab, setReminderTab] = useState('roman_ur');
  const [copiedReminder, setCopiedReminder] = useState(false);

  async function loadCustomers(preserveSelected = true) {
    try {
      const data = await api.getCustomers();
      setCustomers(data);
      if (!preserveSelected || !selectedId) {
        const withDebt = data.find((c) => c.balance_paisa > 0) || data[0];
        if (withDebt) setSelectedId(withDebt.id);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingList(false);
    }
  }

  async function loadLedger(cid) {
    if (!cid) return;
    setLoadingLedger(true);
    setError('');
    setReminder(null);
    setPaymentSuccess('');
    paymentKeyRef.current = null;
    try {
      const data = await api.getCustomerLedger(cid);
      setLedger(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingLedger(false);
    }
  }

  useEffect(() => {
    loadCustomers(false);
  }, []);

  useEffect(() => {
    if (selectedId) loadLedger(selectedId);
  }, [selectedId]);

  async function handleRecordRepayment(e) {
    e.preventDefault();
    if (!selectedId) return;
    const paisa = rupeesInputToPaisa(amountRupees);
    if (paisa <= 0) {
      setError('Enter a repayment amount greater than Rs 0.');
      return;
    }

    setSubmittingPayment(true);
    setError('');
    setPaymentSuccess('');
    try {
      if (!paymentKeyRef.current) {
        paymentKeyRef.current = createIdempotencyKey('repay');
      }
      await api.recordPayment({
        customer_id: selectedId,
        amount_paisa: paisa,
        method,
        reference: reference.trim() || null,
        idempotency_key: paymentKeyRef.current,
        allow_advance: allowAdvance,
      });
      paymentKeyRef.current = null;
      setAmountRupees('');
      setReference('');
      setPaymentSuccess(`Verified repayment of ${formatPkr(paisa)} recorded.`);
      await Promise.all([loadCustomers(true), loadLedger(selectedId)]);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmittingPayment(false);
    }
  }

  async function handleGenerateReminder() {
    if (!selectedId) return;
    setLoadingReminder(true);
    setError('');
    try {
      const data = await api.previewReminder(selectedId);
      setReminder(data);
      setReminderTab('roman_ur');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingReminder(false);
    }
  }

  async function handleCopyReminder() {
    const text = reminderTab === 'roman_ur' ? reminder?.roman_ur : reminder?.en;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedReminder(true);
      setTimeout(() => setCopiedReminder(false), 2000);
    } catch {
      setError('Could not copy automatically. Please copy the text manually.');
    }
  }

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-[#18181B]">Udhaar Ledger</h2>
        <p className="mt-1 text-sm text-[#57534E]">
          Append-only customer credit accounts. Only verified repayments reduce balances.
        </p>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError('')} />

      {loadingList ? (
        <LoadingSkeleton rows={5} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Customer List Column */}
          <aside className="lg:col-span-5 rounded-2xl bg-[#FFFFFF] border border-[#E6E4DD] overflow-hidden shadow-xs">
            <div className="px-4 py-3 border-b border-[#EFECE6] bg-[#FAF9F6] text-xs font-bold uppercase tracking-wide text-[#57534E]">
              Customers ({customers.length})
            </div>
            <div className="divide-y divide-[#EFECE6] max-h-[600px] overflow-y-auto">
              {customers.map((c) => {
                const isSelected = c.id === selectedId;
                const pct =
                  c.credit_limit_paisa > 0
                    ? Math.round((c.balance_paisa / c.credit_limit_paisa) * 100)
                    : c.balance_paisa > 0
                    ? 100
                    : 0;
                const barCls =
                  pct > 100
                    ? 'bg-[#DC2626]'
                    : pct >= 80
                    ? 'bg-[#D97706]'
                    : 'bg-[#059669]';
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedId(c.id)}
                    className={`w-full text-left px-4 py-3.5 transition-colors ${
                      isSelected ? 'bg-[#F1EFE9]' : 'hover:bg-[#FAF9F6]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-[#18181B]">{c.name}</p>
                      <span className="text-sm font-bold tabular-nums text-[#18181B]">
                        {formatPkr(c.balance_paisa)}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-[#78716C] tabular-nums">
                      <span>{c.phone || 'No phone'}</span>
                      <span>Limit {formatPkr(c.credit_limit_paisa)}</span>
                    </div>
                    <div className="mt-2 h-1.5 rounded-full bg-[#EFECE6] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${barCls}`}
                        style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Selected Customer Detail Column */}
          <div className="lg:col-span-7 space-y-5">
            {loadingLedger ? (
              <LoadingSkeleton rows={4} />
            ) : !ledger ? (
              <EmptyState
                title="Select a customer"
                description="Choose a customer from the left to view their udhaar ledger and record repayments."
              />
            ) : (
              <>
                {/* Account Summary + Reminder Button */}
                <section className="rounded-2xl bg-[#FFFFFF] border border-[#E6E4DD] p-5 shadow-xs space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-lg font-bold text-[#18181B]">
                        {ledger.customer_name}
                      </h3>
                      <p className="text-xs text-[#78716C]">
                        {ledger.phone || 'No phone'} · Credit Limit{' '}
                        {formatPkr(ledger.credit_limit_paisa)}
                      </p>
                    </div>
                    <div className="text-right tabular-nums">
                      <p className="text-xs text-[#78716C]">Current Balance</p>
                      <p className="text-2xl font-bold text-[#18181B]">
                        {formatPkr(ledger.balance_paisa)}
                      </p>
                    </div>
                  </div>

                  {/* Stretch: Templated Reminder Draft */}
                  <div className="pt-3 border-t border-[#EFECE6] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs text-[#57534E]">
                        Need to follow up? Generate a templated reminder to copy manually.
                      </span>
                      <button
                        type="button"
                        disabled={loadingReminder}
                        onClick={handleGenerateReminder}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] hover:bg-[#F1EFE9] px-3.5 py-2 text-xs font-semibold text-[#18181B] disabled:opacity-50 transition-colors"
                      >
                        <MessageSquareText className="w-3.5 h-3.5 text-[#0F4C5C]" />
                        <span>
                          {loadingReminder ? 'Generating...' : 'Reminder Draft'}
                        </span>
                      </button>
                    </div>

                    {reminder && (
                      <div className="rounded-xl bg-[#FAF9F6] border border-[#E6E4DD] p-3.5 space-y-2.5 animate-fade-up">
                        <div className="flex items-center justify-between gap-2">
                          <div className="inline-flex rounded-lg bg-[#EAE7DF] p-0.5 text-xs font-semibold">
                            <button
                              type="button"
                              onClick={() => setReminderTab('roman_ur')}
                              className={`px-2.5 py-1 rounded-md ${
                                reminderTab === 'roman_ur'
                                  ? 'bg-[#FFFFFF] text-[#18181B]'
                                  : 'text-[#57534E]'
                              }`}
                            >
                              Roman Urdu
                            </button>
                            <button
                              type="button"
                              onClick={() => setReminderTab('en')}
                              className={`px-2.5 py-1 rounded-md ${
                                reminderTab === 'en'
                                  ? 'bg-[#FFFFFF] text-[#18181B]'
                                  : 'text-[#57534E]'
                              }`}
                            >
                              English
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={handleCopyReminder}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#18181B] text-white px-3 py-1.5 text-xs font-semibold"
                          >
                            {copiedReminder ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-[#10B981]" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        </div>
                        <p className="text-sm text-[#18181B] leading-relaxed">
                          {reminderTab === 'roman_ur' ? reminder.roman_ur : reminder.en}
                        </p>
                      </div>
                    )}
                  </div>
                </section>

                {/* Verified Repayment Form */}
                <section className="rounded-2xl bg-[#FFFFFF] border border-[#E6E4DD] p-5 shadow-xs space-y-4">
                  <div className="flex items-center gap-2">
                    <Wallet className="w-4 h-4 text-[#059669]" />
                    <h4 className="text-sm font-bold text-[#18181B]">
                      Record Verified Repayment
                    </h4>
                  </div>

                  {paymentSuccess && (
                    <div className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] px-3.5 py-2.5 text-xs font-semibold text-[#065F46] flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#059669]" />
                      <span>{paymentSuccess}</span>
                    </div>
                  )}

                  <form onSubmit={handleRecordRepayment} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#57534E] mb-1">
                          Amount (Rs)
                        </label>
                        <input
                          type="number"
                          required
                          min="1"
                          step="1"
                          placeholder="e.g. 500"
                          value={amountRupees}
                          onChange={(e) => {
                            setAmountRupees(e.target.value);
                            paymentKeyRef.current = null;
                          }}
                          className="w-full rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] px-3 py-2 text-sm font-semibold tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#57534E] mb-1">
                          Method
                        </label>
                        <select
                          value={method}
                          onChange={(e) => setMethod(e.target.value)}
                          className="w-full rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] px-3 py-2 text-sm"
                        >
                          <option value="cash">Cash</option>
                          <option value="jazzcash">JazzCash</option>
                          <option value="easypaisa">Easypaisa</option>
                          <option value="bank_transfer">Bank Transfer</option>
                          <option value="other">Other</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#57534E] mb-1">
                          Reference
                        </label>
                        <input
                          type="text"
                          placeholder="TID / Receipt"
                          value={reference}
                          onChange={(e) => setReference(e.target.value)}
                          className="w-full rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] px-3 py-2 text-sm"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <label className="inline-flex items-center gap-2 text-xs text-[#57534E] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={allowAdvance}
                          onChange={(e) => setAllowAdvance(e.target.checked)}
                          className="rounded border-[#D6D3CB]"
                        />
                        <span>Allow advance overpayment beyond current balance</span>
                      </label>

                      <button
                        type="submit"
                        disabled={submittingPayment}
                        className="rounded-xl bg-[#059669] hover:bg-[#047857] text-white px-5 py-2.5 text-xs font-bold disabled:opacity-50 transition-colors"
                      >
                        {submittingPayment ? 'Recording...' : 'Confirm Verified Repayment'}
                      </button>
                    </div>
                  </form>
                </section>

                {/* Ledger History */}
                <section className="rounded-2xl bg-[#FFFFFF] border border-[#E6E4DD] overflow-hidden shadow-xs">
                  <div className="px-5 py-3.5 border-b border-[#EFECE6] bg-[#FAF9F6] text-xs font-bold uppercase tracking-wide text-[#57534E]">
                    Transaction History ({ledger.entries.length})
                  </div>

                  {ledger.entries.length === 0 ? (
                    <div className="p-6">
                      <EmptyState
                        title="No ledger entries yet"
                        description="Approved unpaid orders and verified repayments will appear here."
                      />
                    </div>
                  ) : (
                    <div className="divide-y divide-[#EFECE6]">
                      {ledger.entries.map((entry) => {
                        const isCredit = entry.entry_type === 'credit';
                        return (
                          <div
                            key={entry.id}
                            className="px-5 py-3.5 flex items-center justify-between gap-3"
                          >
                            <div className="flex items-start gap-3">
                              <div
                                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                                  isCredit
                                    ? 'bg-[#ECFDF5] text-[#059669]'
                                    : 'bg-[#FFFBEB] text-[#D97706]'
                                }`}
                              >
                                {isCredit ? (
                                  <ArrowDownLeft className="w-4 h-4" />
                                ) : (
                                  <ArrowUpRight className="w-4 h-4" />
                                )}
                              </div>
                              <div>
                                <p className="text-sm font-medium text-[#18181B]">
                                  {entry.description}
                                </p>
                                <p className="text-xs text-[#78716C]">
                                  {formatDateTime(entry.created_at)}
                                </p>
                              </div>
                            </div>

                            <span
                              className={`text-sm font-bold tabular-nums shrink-0 ${
                                isCredit ? 'text-[#059669]' : 'text-[#92400E]'
                              }`}
                            >
                              {isCredit ? '-' : '+'}
                              {formatPkr(entry.amount_paisa)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

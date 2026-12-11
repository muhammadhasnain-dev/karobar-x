import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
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
import PageHeader from '../components/PageHeader';
import KhataIntegrityCard from '../components/KhataIntegrityCard';
import { EmptyState, ErrorBanner, LoadingSkeleton } from '../components/UIPrimitives';
import {
  createIdempotencyKey,
  formatDateTime,
  formatPkr,
  rupeesInputToPaisa,
} from '../utils/format';

export default function LedgerPage() {
  const [searchParams] = useSearchParams();
  const initialCustomerParam = Number(searchParams.get('customer')) || null;

  const [customers, setCustomers] = useState([]);
  const [selectedId, setSelectedId] = useState(initialCustomerParam);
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
        const fromParam =
          initialCustomerParam && data.find((c) => c.id === initialCustomerParam);
        const withDebt = fromParam || data.find((c) => c.balance_paisa > 0) || data[0];
        if (withDebt) setSelectedId(withDebt.id);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingList(false);
    }
  }

  async function loadLedger(cid, { preserveBanner = false } = {}) {
    if (!cid) return;
    setLoadingLedger(true);
    setError('');
    setReminder(null);
    if (!preserveBanner) {
      setPaymentSuccess('');
    }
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
      await Promise.all([
        loadCustomers(true),
        loadLedger(selectedId, { preserveBanner: true }),
      ]);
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

  const limitPct = ledger
    ? ledger.credit_limit_paisa > 0
      ? Math.round((ledger.balance_paisa / ledger.credit_limit_paisa) * 100)
      : ledger.balance_paisa > 0
      ? 100
      : 0
    : 0;
  const limitBarCls =
    limitPct > 100 ? 'bg-danger' : limitPct >= 80 ? 'bg-warn' : 'bg-ok';

  return (
    <div className="space-y-6 animate-fade-up">
      <PageHeader
        title="Udhaar Ledger"
        urdu="ادھار کھاتہ"
        description="Append-only customer credit register. Only verified repayments reduce balances."
      />

      <ErrorBanner message={error} onDismiss={() => setError('')} />

      <KhataIntegrityCard refreshKey={ledger?.entries?.length || 0} />

      {loadingList ? (
        <LoadingSkeleton rows={5} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Customer Index Tabs Column */}
          <aside className="lg:col-span-5 rounded-3xl bg-card border border-line overflow-hidden shadow-2xs">
            <div className="px-4 py-3 border-b border-line bg-paper-2 text-xs font-bold uppercase tracking-wide text-ink-2">
              Customer Index ({customers.length})
            </div>
            <div className="divide-y divide-line max-h-[620px] overflow-y-auto">
              {customers.map((c) => {
                const isSelected = c.id === selectedId;
                const pct =
                  c.credit_limit_paisa > 0
                    ? Math.round((c.balance_paisa / c.credit_limit_paisa) * 100)
                    : c.balance_paisa > 0
                    ? 100
                    : 0;
                const barCls =
                  pct > 100 ? 'bg-danger' : pct >= 80 ? 'bg-warn' : 'bg-ok';
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedId(c.id)}
                    className={`relative w-full text-left px-4 py-3.5 transition-colors ${
                      isSelected
                        ? 'bg-paper before:content-[""] before:absolute before:left-0 before:top-2 before:bottom-2 before:w-1 before:rounded-r before:bg-gold'
                        : 'hover:bg-paper/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-ink">{c.name}</p>
                      <span className="font-mono text-sm font-bold tabular-nums text-ink">
                        {formatPkr(c.balance_paisa)}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between font-mono text-[11px] text-ink-3 tabular-nums">
                      <span>{c.phone || 'No phone'}</span>
                      <span>Limit {formatPkr(c.credit_limit_paisa)}</span>
                    </div>
                    <div className="mt-2 h-1.5 rounded-full bg-paper-2 overflow-hidden">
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

          {/* Selected Customer Khata Register Column */}
          <div className="lg:col-span-7 space-y-5">
            {loadingLedger ? (
              <LoadingSkeleton rows={4} />
            ) : !ledger ? (
              <EmptyState
                title="Select a customer"
                urdu="گاہک منتخب کریں"
                description="Choose a customer from the index to view their udhaar ledger and record repayments."
              />
            ) : (
              <>
                {/* Account Summary + Limit Meter + Reminder */}
                <section className="rounded-3xl bg-card border border-line p-5 shadow-2xs space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-display text-2xl font-semibold text-ink">
                        {ledger.customer_name}
                      </h3>
                      <p className="font-mono text-xs text-ink-3 mt-0.5">
                        {ledger.phone || 'No phone'} · Limit {formatPkr(ledger.credit_limit_paisa)}
                      </p>
                    </div>
                    <div className="text-right tabular-nums">
                      <p className="text-xs text-ink-3">Current Balance</p>
                      <p className="font-display text-4xl font-semibold text-ink">
                        {formatPkr(ledger.balance_paisa)}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-mono text-ink-3 tabular-nums">
                      <span>Credit utilization</span>
                      <span>{limitPct}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-paper-2 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${limitBarCls}`}
                        style={{ width: `${Math.min(100, Math.max(0, limitPct))}%` }}
                      />
                    </div>
                  </div>

                  {/* Reminder Draft Section */}
                  <div className="pt-3 border-t border-line space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs text-ink-2">
                        Generate a templated reminder to copy manually.
                      </span>
                      <button
                        type="button"
                        disabled={loadingReminder}
                        onClick={handleGenerateReminder}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-paper hover:bg-paper-2 px-3.5 py-2 text-xs font-semibold text-ink disabled:opacity-50 transition-colors"
                      >
                        <MessageSquareText className="w-3.5 h-3.5 text-brand" />
                        <span>{loadingReminder ? 'Generating...' : 'Reminder Draft'}</span>
                      </button>
                    </div>

                    {reminder && (
                      <div className="rounded-2xl bg-wa-bg paper-grain border border-line p-4 space-y-3 animate-fade-up">
                        <div className="flex items-center justify-between gap-2">
                          <div className="inline-flex rounded-lg bg-paper-2 p-0.5 text-xs font-semibold">
                            <button
                              type="button"
                              onClick={() => setReminderTab('roman_ur')}
                              className={`px-2.5 py-1 rounded-md ${
                                reminderTab === 'roman_ur'
                                  ? 'bg-card text-ink shadow-2xs'
                                  : 'text-ink-2'
                              }`}
                            >
                              Roman Urdu
                            </button>
                            <button
                              type="button"
                              onClick={() => setReminderTab('en')}
                              className={`px-2.5 py-1 rounded-md ${
                                reminderTab === 'en'
                                  ? 'bg-card text-ink shadow-2xs'
                                  : 'text-ink-2'
                              }`}
                            >
                              English
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={handleCopyReminder}
                            className="inline-flex items-center gap-1 rounded-lg bg-walnut hover:bg-walnut-2 text-gold-soft px-3 py-1.5 text-xs font-semibold transition-colors"
                          >
                            {copiedReminder ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-gold" />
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
                        <div className="wa-bubble-out border border-ok-line/60 p-3.5 text-sm text-ink leading-relaxed shadow-2xs">
                          {reminderTab === 'roman_ur' ? reminder.roman_ur : reminder.en}
                        </div>
                        <p className="text-[11px] text-ink-3">
                          Nothing is sent automatically. Copy and paste it into WhatsApp.
                        </p>
                      </div>
                    )}
                  </div>
                </section>

                {/* Verified Repayment Form */}
                <section className="rounded-3xl bg-card border border-line p-5 shadow-2xs space-y-4">
                  <div className="flex items-center gap-2">
                    <Wallet className="w-4 h-4 text-ok" />
                    <h4 className="text-sm font-bold text-ink">Record Verified Repayment</h4>
                  </div>

                  {paymentSuccess && (
                    <div className="rounded-xl bg-ok-soft border border-ok-line px-3.5 py-2.5 text-xs font-semibold text-ok flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{paymentSuccess}</span>
                    </div>
                  )}

                  <form onSubmit={handleRecordRepayment} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-ink-2 mb-1">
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
                          className="w-full rounded-xl border border-line bg-paper px-3 py-2 font-mono text-sm font-semibold tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-ink-2 mb-1">
                          Method
                        </label>
                        <select
                          value={method}
                          onChange={(e) => setMethod(e.target.value)}
                          className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-sm"
                        >
                          <option value="cash">Cash</option>
                          <option value="jazzcash">JazzCash</option>
                          <option value="easypaisa">Easypaisa</option>
                          <option value="bank_transfer">Bank Transfer</option>
                          <option value="other">Other</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-ink-2 mb-1">
                          Reference
                        </label>
                        <input
                          type="text"
                          placeholder="TID / Receipt"
                          value={reference}
                          onChange={(e) => setReference(e.target.value)}
                          className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-sm"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <label className="inline-flex items-center gap-2 text-xs text-ink-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={allowAdvance}
                          onChange={(e) => setAllowAdvance(e.target.checked)}
                          className="rounded border-line"
                        />
                        <span>Allow advance overpayment beyond current balance</span>
                      </label>

                      <button
                        type="submit"
                        disabled={submittingPayment}
                        className="rounded-xl bg-ok hover:brightness-110 text-white px-5 py-2.5 text-xs font-bold disabled:opacity-50 transition-all"
                      >
                        {submittingPayment ? 'Recording...' : 'Confirm Verified Repayment'}
                      </button>
                    </div>
                  </form>
                </section>

                {/* Ruled Khata Register Transaction History */}
                <section className="rounded-3xl border border-line overflow-hidden shadow-2xs bg-card">
                  <div className="px-5 py-3.5 border-b border-line bg-paper-2 flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wide text-ink-2">
                      Khata Register ({ledger.entries.length})
                    </span>
                    <span dir="rtl" className="font-nastaliq text-xs text-ink-3">
                      کھاتہ اندراج
                    </span>
                  </div>

                  {ledger.entries.length === 0 ? (
                    <div className="p-6">
                      <EmptyState
                        title="No ledger entries yet"
                        urdu="کوئی اندراج نہیں"
                        description="Approved unpaid orders and verified repayments will appear here."
                      />
                    </div>
                  ) : (
                    <div className="bg-card divide-y divide-line ruled-margin">
                      {ledger.entries.map((entry) => {
                        const isCredit = entry.entry_type === 'credit';
                        return (
                          <div
                            key={entry.id}
                            className="pl-14 pr-5 py-3.5 flex items-center justify-between gap-3"
                          >
                            <div className="flex items-start gap-2.5 min-w-0">
                              <div
                                className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 mt-0.5 ${
                                  isCredit
                                    ? 'bg-ok-soft text-ok'
                                    : 'bg-warn-soft text-warn'
                                }`}
                              >
                                {isCredit ? (
                                  <ArrowDownLeft className="w-3.5 h-3.5" />
                                ) : (
                                  <ArrowUpRight className="w-3.5 h-3.5" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-ink break-words">
                                  {entry.description}
                                </p>
                                <p className="font-mono text-[11px] text-ink-3 mt-0.5">
                                  {formatDateTime(entry.created_at)}
                                </p>
                              </div>
                            </div>

                            <span
                              className={`font-mono text-sm font-bold tabular-nums shrink-0 ${
                                isCredit ? 'text-ok' : 'text-warn'
                              }`}
                            >
                              {isCredit ? '- ' : '+ '}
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

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Sparkles,
  UserPlus,
  Search,
  Send,
  CheckCircle2,
  Copy,
  Check,
  AlertTriangle,
  Plus,
  Trash2,
  HelpCircle,
  Wallet,
  RotateCcw,
} from 'lucide-react';
import { api } from '../api/client';
import ProofOfAIStrip from '../components/ProofOfAIStrip';
import UdhaarGuardBanner from '../components/UdhaarGuardBanner';
import EvidenceHighlights, { EVIDENCE_PALETTE } from '../components/EvidenceHighlights';
import { ErrorBanner, LoadingSkeleton } from '../components/UIPrimitives';
import {
  createIdempotencyKey,
  formatMilli,
  formatPkr,
  quantityToMilli,
  rupeesInputToPaisa,
} from '../utils/format';

const SAMPLE_CHIPS = [
  {
    label: 'Roman Urdu (Demo)',
    text: 'Bhai 2 kilo cheeni aur 1 kilo chawal bhej dein. 500 abhi deta hoon, baqi udhaar.',
  },
  {
    label: 'English Order',
    text: 'Please send 1.5 kg flour, 2 liter milk and 1 pack tea. Paying 400 cash, rest on credit.',
  },
  {
    label: 'Urdu Script',
    text: 'بھائی 2 کلو چینی اور 1 کلو چاول بھیج دیں، 500 ابھی دیتا ہوں باقی ادھار',
  },
  {
    label: 'Unit Mismatch',
    text: '2 dozen eggs and 1 seer sugar',
  },
  {
    label: 'Payment Claim',
    text: 'Bhai maine 1500 JazzCash bhej diya hai, ref JC-8821',
  },
];

const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'jazzcash', label: 'JazzCash' },
  { value: 'easypaisa', label: 'Easypaisa' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'other', label: 'Other' },
];

export default function CopilotPage() {
  const [products, setProducts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [loadingInit, setLoadingInit] = useState(true);
  const [error, setError] = useState('');

  // Composer & customer picker
  const [messageText, setMessageText] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [showAddCustomer, setShowAddCustomer] = useState(false);
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustLimit, setNewCustLimit] = useState('5000');
  const [savingCustomer, setSavingCustomer] = useState(false);

  // AI Parse result & editable lines
  const [processing, setProcessing] = useState(false);
  const [lastProcessedText, setLastProcessedText] = useState('');
  const [result, setResult] = useState(null);
  const [editableLines, setEditableLines] = useState([]);
  const [unresolvedItems, setUnresolvedItems] = useState([]);
  const [linesModified, setLinesModified] = useState(false);
  const [hoveredIndex, setHoveredIndex] = useState(null);

  // Clarification reply
  const [clarificationReply, setClarificationReply] = useState('');

  // Payment verification panel
  const [verifiedAmountRupees, setVerifiedAmountRupees] = useState('');
  const [verifiedMethod, setVerifiedMethod] = useState('cash');
  const [verifiedRef, setVerifiedRef] = useState('');

  // Approval state & idempotency retry tracking (Frontend Rule 5)
  const [approving, setApproving] = useState(false);
  const [approvedOrder, setApprovedOrder] = useState(null);
  const [draftTab, setDraftTab] = useState('roman_ur');
  const [copiedDraft, setCopiedDraft] = useState(false);
  const attemptRef = useRef({ orderId: null, idempotencyKey: null });

  // Standalone payment claim recording
  const [recordingClaim, setRecordingClaim] = useState(false);
  const [claimRecorded, setClaimRecorded] = useState(null);
  const claimKeyRef = useRef(null);

  useEffect(() => {
    let active = true;
    Promise.all([api.getProducts(), api.getCustomers()])
      .then(([prods, custs]) => {
        if (!active) return;
        setProducts(prods);
        setCustomers(custs);
        if (custs.length > 0) {
          const tariq = custs.find((c) => c.name === 'Tariq Mahmood') || custs[0];
          setSelectedCustomerId(String(tariq.id));
        }
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoadingInit(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.phone && c.phone.toLowerCase().includes(q))
    );
  }, [customers, customerSearch]);

  const productsById = useMemo(() => {
    const map = new Map();
    products.forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => String(c.id) === String(selectedCustomerId)) || null,
    [customers, selectedCustomerId]
  );

  async function refreshCatalogAndCustomers() {
    try {
      const [prods, custs] = await Promise.all([api.getProducts(), api.getCustomers()]);
      setProducts(prods);
      setCustomers(custs);
    } catch {
      // Non-blocking refresh
    }
  }

  async function handleProcess(textToProcess = messageText) {
    const trimmed = textToProcess.trim();
    if (!trimmed) {
      setError('Please enter or select a customer message first.');
      return;
    }
    setError('');
    setProcessing(true);
    setApprovedOrder(null);
    setClaimRecorded(null);
    attemptRef.current = { orderId: null, idempotencyKey: null };
    claimKeyRef.current = null;

    try {
      const data = await api.processMessage({
        text: trimmed,
        customer_id: selectedCustomerId ? Number(selectedCustomerId) : null,
      });
      setLastProcessedText(trimmed);
      setResult(data);
      setEditableLines(
        (data.proposed_order?.lines || []).map((line) => ({
          ...line,
          quantityInput: String(line.quantity),
        }))
      );
      setUnresolvedItems(data.unresolved_items || []);
      setLinesModified(false);
      setClarificationReply('');

      // Reset verified payment inputs (never auto-verify promised money)
      setVerifiedAmountRupees('');
      setVerifiedMethod(data.parsed?.payment?.method || 'cash');
      setVerifiedRef(data.parsed?.payment?.reference || '');
    } catch (err) {
      setError(err.message);
    } finally {
      setProcessing(false);
    }
  }

  async function handleClarificationSubmit(e) {
    e.preventDefault();
    if (!clarificationReply.trim()) return;
    const combined = `${lastProcessedText}\nCustomer clarification: ${clarificationReply.trim()}`;
    setMessageText(combined);
    await handleProcess(combined);
  }

  async function handleAddCustomer(e) {
    e.preventDefault();
    if (!newCustName.trim()) return;
    setSavingCustomer(true);
    setError('');
    try {
      const created = await api.createCustomer({
        name: newCustName.trim(),
        phone: newCustPhone.trim() || null,
        credit_limit_paisa: rupeesInputToPaisa(newCustLimit || '0'),
      });
      setCustomers((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
      setSelectedCustomerId(String(created.id));
      setNewCustName('');
      setNewCustPhone('');
      setNewCustLimit('5000');
      setShowAddCustomer(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingCustomer(false);
    }
  }

  function handleLineProductChange(idx, newProductId) {
    const prod = productsById.get(Number(newProductId));
    if (!prod) return;
    setEditableLines((prev) =>
      prev.map((line, i) => {
        if (i !== idx) return line;
        const qtyMilli = quantityToMilli(line.quantityInput);
        return {
          ...line,
          product_id: prod.id,
          product_name: prod.name,
          variant: prod.variant,
          unit: prod.unit,
          unit_price_paisa: prod.price_paisa,
          line_total_paisa: null, // Backend will recompute
          stock_milli: prod.stock_milli,
          stock_ok: prod.stock_milli >= qtyMilli,
          match_confidence: 1.0,
        };
      })
    );
    setLinesModified(true);
    attemptRef.current = { orderId: null, idempotencyKey: null };
  }

  function handleLineQtyChange(idx, val) {
    setEditableLines((prev) =>
      prev.map((line, i) => {
        if (i !== idx) return line;
        const qtyMilli = quantityToMilli(val);
        const prod = productsById.get(line.product_id);
        const stockMilli = prod ? prod.stock_milli : line.stock_milli;
        return {
          ...line,
          quantityInput: val,
          quantity_milli: qtyMilli,
          line_total_paisa: null, // Backend will recompute
          stock_ok: qtyMilli > 0 && stockMilli >= qtyMilli,
        };
      })
    );
    setLinesModified(true);
    attemptRef.current = { orderId: null, idempotencyKey: null };
  }

  function handleRemoveLine(idx) {
    setEditableLines((prev) => prev.filter((_, i) => i !== idx));
    setLinesModified(true);
    attemptRef.current = { orderId: null, idempotencyKey: null };
  }

  function handleAddBlankLine() {
    const firstInStock = products.find((p) => p.stock_milli > 0) || products[0];
    if (!firstInStock) return;
    setEditableLines((prev) => [
      ...prev,
      {
        product_id: firstInStock.id,
        product_name: firstInStock.name,
        variant: firstInStock.variant,
        quantity: 1,
        quantityInput: '1',
        quantity_milli: 1000,
        unit: firstInStock.unit,
        unit_price_paisa: firstInStock.price_paisa,
        line_total_paisa: null,
        stock_milli: firstInStock.stock_milli,
        stock_ok: firstInStock.stock_milli >= 1000,
        match_confidence: 1.0,
        source_text: '',
      },
    ]);
    setLinesModified(true);
    attemptRef.current = { orderId: null, idempotencyKey: null };
  }

  function handleResolveCandidate(unresolvedIdx, candidate) {
    const unresolved = unresolvedItems[unresolvedIdx];
    const prod = productsById.get(candidate.product_id);
    const defaultQty = unresolved.quantity && unresolved.quantity > 0 ? unresolved.quantity : 1;
    const qtyMilli = quantityToMilli(defaultQty);

    setEditableLines((prev) => [
      ...prev,
      {
        product_id: candidate.product_id,
        product_name: candidate.product_name,
        variant: candidate.variant,
        quantity: defaultQty,
        quantityInput: String(defaultQty),
        quantity_milli: qtyMilli,
        unit: candidate.unit,
        unit_price_paisa: candidate.price_paisa,
        line_total_paisa: null,
        stock_milli: prod ? prod.stock_milli : candidate.stock_milli,
        stock_ok: (prod ? prod.stock_milli : candidate.stock_milli) >= qtyMilli,
        match_confidence: candidate.score,
        source_text: unresolved.source_text,
      },
    ]);
    setUnresolvedItems((prev) => prev.filter((_, i) => i !== unresolvedIdx));
    setLinesModified(true);
    attemptRef.current = { orderId: null, idempotencyKey: null };
  }

  async function handleApproveOrder() {
    if (!selectedCustomerId) {
      setError('Please select a customer before approving the order.');
      return;
    }
    if (editableLines.length === 0) {
      setError('Add at least one order item before approving.');
      return;
    }
    const invalidLine = editableLines.find((l) => quantityToMilli(l.quantityInput) <= 0);
    if (invalidLine) {
      setError(`Enter a valid quantity greater than 0 for ${invalidLine.product_name}.`);
      return;
    }

    setError('');
    setApproving(true);

    try {
      // Reuse idempotency key on retry for this approval attempt
      if (!attemptRef.current.idempotencyKey) {
        attemptRef.current.idempotencyKey = createIdempotencyKey('approve');
      }

      // Create pending_approval order if not already created for this attempt
      let orderId = attemptRef.current.orderId;
      if (!orderId) {
        const created = await api.createOrder({
          customer_id: Number(selectedCustomerId),
          lines: editableLines.map((l) => ({
            product_id: l.product_id,
            quantity_milli: quantityToMilli(l.quantityInput),
            source_text: l.source_text || null,
          })),
          promised_payment_paisa: result?.proposed_order?.promised_payment_paisa ?? null,
          notes: lastProcessedText ? `Message: ${lastProcessedText.slice(0, 240)}` : null,
        });
        orderId = created.id;
        attemptRef.current.orderId = orderId;
      }

      // Only verified payment fields are sent to /approve
      const verifiedPaisa = rupeesInputToPaisa(verifiedAmountRupees);
      const approvePayload =
        verifiedPaisa > 0
          ? {
              verified_payment: {
                amount_paisa: verifiedPaisa,
                method: verifiedMethod,
                reference: verifiedRef.trim() || null,
                idempotency_key: attemptRef.current.idempotencyKey,
              },
            }
          : {};

      const approved = await api.approveOrder(orderId, approvePayload);
      setApprovedOrder(approved);
      setDraftTab('roman_ur');
      attemptRef.current = { orderId: null, idempotencyKey: null };
      await refreshCatalogAndCustomers();
    } catch (err) {
      setError(err.message);
    } finally {
      setApproving(false);
    }
  }

  async function handleRecordPaymentClaim() {
    if (!selectedCustomerId) {
      setError('Select a customer to record this verified payment.');
      return;
    }
    const verifiedPaisa = rupeesInputToPaisa(verifiedAmountRupees);
    if (verifiedPaisa <= 0) {
      setError('Enter the verified received amount in rupees.');
      return;
    }
    setError('');
    setRecordingClaim(true);
    try {
      if (!claimKeyRef.current) {
        claimKeyRef.current = createIdempotencyKey('repay');
      }
      const recorded = await api.recordPayment({
        customer_id: Number(selectedCustomerId),
        amount_paisa: verifiedPaisa,
        method: verifiedMethod,
        reference: verifiedRef.trim() || null,
        idempotency_key: claimKeyRef.current,
        allow_advance: false,
      });
      setClaimRecorded(recorded);
      claimKeyRef.current = null;
      await refreshCatalogAndCustomers();
    } catch (err) {
      setError(err.message);
    } finally {
      setRecordingClaim(false);
    }
  }

  async function handleCopyDraft() {
    const text =
      draftTab === 'roman_ur'
        ? approvedOrder?.confirmation_draft?.roman_ur
        : approvedOrder?.confirmation_draft?.en;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedDraft(true);
      setTimeout(() => setCopiedDraft(false), 2000);
    } catch {
      setError('Could not copy automatically. Please select and copy the text manually.');
    }
  }

  function handleResetCopilot() {
    setMessageText('');
    setLastProcessedText('');
    setResult(null);
    setEditableLines([]);
    setUnresolvedItems([]);
    setApprovedOrder(null);
    setClaimRecorded(null);
    setVerifiedAmountRupees('');
    setVerifiedRef('');
    setError('');
    attemptRef.current = { orderId: null, idempotencyKey: null };
  }

  if (loadingInit) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-56 rounded-lg bg-[#EAE7DF] animate-pulse" />
        <LoadingSkeleton rows={4} />
      </div>
    );
  }

  const promisedPaisa = result?.proposed_order?.promised_payment_paisa ?? null;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#18181B]">
            AI Order Copilot
          </h2>
          <p className="mt-1 text-sm text-[#57534E]">
            Paste a customer message in Roman Urdu, Urdu, or English. Review every line and verify payment before approving.
          </p>
        </div>
        {result && (
          <button
            type="button"
            onClick={handleResetCopilot}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6E4DD] bg-[#FFFFFF] px-3 py-2 text-xs font-semibold text-[#44403C] hover:bg-[#F1EFE9] transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>New Message</span>
          </button>
        )}
      </div>

      <ErrorBanner message={error} onDismiss={() => setError('')} />

      {/* 1. Composer + Customer Picker Card */}
      <section className="rounded-2xl bg-[#FFFFFF] border border-[#E6E4DD] p-4 sm:p-5 shadow-xs space-y-4">
        {/* Customer Picker Row */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex-1 min-w-0">
            <label className="block text-xs font-semibold text-[#57534E] mb-1.5">
              Customer Account
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative sm:w-44">
                <Search className="w-3.5 h-3.5 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  placeholder="Filter customer..."
                  className="w-full rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] pl-8 pr-3 py-2 text-xs text-[#18181B] focus:outline-none focus:border-[#0F4C5C]"
                />
              </div>
              <select
                value={selectedCustomerId}
                onChange={(e) => setSelectedCustomerId(e.target.value)}
                className="flex-1 rounded-xl border border-[#E6E4DD] bg-[#FFFFFF] px-3 py-2 text-sm font-medium text-[#18181B] focus:outline-none focus:border-[#0F4C5C]"
              >
                <option value="">Select customer...</option>
                {filteredCustomers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} — Udhaar: {formatPkr(c.balance_paisa)} / Limit {formatPkr(c.credit_limit_paisa)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="sm:self-end">
            <button
              type="button"
              onClick={() => setShowAddCustomer((v) => !v)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] px-3.5 py-2 text-xs font-semibold text-[#18181B] hover:bg-[#F1EFE9] transition-colors"
            >
              <UserPlus className="w-3.5 h-3.5 text-[#0F4C5C]" />
              <span>Add New Customer</span>
            </button>
          </div>
        </div>

        {/* Inline Add Customer Form */}
        {showAddCustomer && (
          <form
            onSubmit={handleAddCustomer}
            className="rounded-xl bg-[#FAF9F6] border border-[#E6E4DD] p-3.5 grid grid-cols-1 sm:grid-cols-4 gap-3 animate-fade-up"
          >
            <input
              type="text"
              required
              placeholder="Customer name"
              value={newCustName}
              onChange={(e) => setNewCustName(e.target.value)}
              className="rounded-lg border border-[#E6E4DD] bg-[#FFFFFF] px-3 py-2 text-sm"
            />
            <input
              type="text"
              placeholder="Phone (e.g. 0300-0000199)"
              value={newCustPhone}
              onChange={(e) => setNewCustPhone(e.target.value)}
              className="rounded-lg border border-[#E6E4DD] bg-[#FFFFFF] px-3 py-2 text-sm"
            />
            <input
              type="number"
              min="0"
              step="100"
              placeholder="Credit limit (Rs)"
              value={newCustLimit}
              onChange={(e) => setNewCustLimit(e.target.value)}
              className="rounded-lg border border-[#E6E4DD] bg-[#FFFFFF] px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={savingCustomer}
              className="rounded-lg bg-[#0F4C5C] text-white px-4 py-2 text-sm font-semibold hover:bg-[#0B3B47] disabled:opacity-50 transition-colors"
            >
              {savingCustomer ? 'Saving...' : 'Save Customer'}
            </button>
          </form>
        )}

        {/* Sample Chips */}
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#78716C] mb-2">
            Quick Sample Messages
          </p>
          <div className="flex flex-wrap gap-2">
            {SAMPLE_CHIPS.map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={() => setMessageText(chip.text)}
                className="rounded-full border border-[#E6E4DD] bg-[#FAF9F6] hover:bg-[#F1EFE9] hover:border-[#D6D3CB] px-3 py-1.5 text-xs font-medium text-[#44403C] transition-all active:scale-[0.98]"
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>

        {/* Message Textarea (dir="auto" for RTL Urdu support) */}
        <div>
          <label
            htmlFor="customer-message"
            className="block text-xs font-semibold text-[#57534E] mb-1.5"
          >
            Customer Message
          </label>
          <textarea
            id="customer-message"
            dir="auto"
            rows={3}
            value={messageText}
            onChange={(e) => setMessageText(e.target.value)}
            placeholder="Paste WhatsApp message here (Roman Urdu, Urdu script, or English)..."
            className="font-urdu w-full rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] px-4 py-3 text-base text-[#18181B] placeholder:text-[#A8A29E] focus:outline-none focus:bg-[#FFFFFF] focus:border-[#0F4C5C] transition-colors resize-y"
          />
        </div>

        {/* Process Action Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-[#78716C]">
            Stateless preview: nothing is saved until you click Approve.
          </div>
          <button
            type="button"
            disabled={processing || !messageText.trim()}
            onClick={() => handleProcess()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#18181B] hover:bg-[#27272A] text-[#FAF8F5] px-5 py-2.5 text-sm font-semibold shadow-xs disabled:opacity-50 transition-all cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            <span>{processing ? 'Parsing Message...' : 'Analyze Message'}</span>
          </button>
        </div>

        {/* 2. Proof-of-AI Strip directly under composer */}
        {result?.parsed?.meta && (
          <div className="pt-2 border-t border-[#EFECE6] flex flex-wrap items-center justify-between gap-2">
            <ProofOfAIStrip meta={result.parsed.meta} />
            <span className="text-xs text-[#78716C]">
              Intent: <strong className="text-[#18181B]">{result.parsed.intent}</strong> · Language:{' '}
              <strong className="text-[#18181B]">{result.parsed.language}</strong>
            </span>
          </div>
        )}
      </section>

      {/* 3. Clarification Card */}
      {result?.clarification?.needed && (
        <section className="rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] p-4 space-y-3 animate-fade-up">
          <div className="flex items-start gap-2.5 text-[#92400E]">
            <HelpCircle className="w-5 h-5 shrink-0 mt-0.5 text-[#D97706]" />
            <div>
              <h3 className="text-sm font-bold">Clarification Needed</h3>
              <p dir="auto" className="font-urdu text-sm mt-0.5">
                {result.clarification.question}
              </p>
            </div>
          </div>
          <form onSubmit={handleClarificationSubmit} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              dir="auto"
              value={clarificationReply}
              onChange={(e) => setClarificationReply(e.target.value)}
              placeholder="Type the customer's clarification (e.g. 24 pieces eggs, 2 kg sugar)..."
              className="flex-1 rounded-xl border border-[#FCD34D] bg-[#FFFFFF] px-3.5 py-2 text-sm text-[#18181B] focus:outline-none focus:border-[#D97706]"
            />
            <button
              type="submit"
              disabled={processing || !clarificationReply.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#D97706] hover:bg-[#B45309] text-white px-4 py-2 text-sm font-semibold disabled:opacity-50 transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Re-run with Answer</span>
            </button>
          </form>
        </section>
      )}

      {/* 4. Order Flow (Evidence Highlights + Unresolved + Editable Lines + Guard + Payment + Approve) */}
      {result?.parsed?.intent === 'create_order' && !approvedOrder && (
        <div className="space-y-5 animate-fade-up">
          {/* Evidence Highlights */}
          <EvidenceHighlights
            originalText={lastProcessedText}
            lines={editableLines}
            hoveredIndex={hoveredIndex}
            onHoverIndex={setHoveredIndex}
          />

          {/* Unresolved Items (Amber rows with closest candidates) */}
          {unresolvedItems.length > 0 && (
            <section className="rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] p-4 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-[#92400E]">
                <AlertTriangle className="w-4 h-4 text-[#D97706]" />
                <span>Items Needing Your Selection ({unresolvedItems.length})</span>
              </div>
              <div className="space-y-2.5">
                {unresolvedItems.map((item, idx) => (
                  <div
                    key={`${item.product_name}-${idx}`}
                    className="rounded-xl bg-[#FFFFFF] border border-[#FDE68A] p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-sm font-semibold text-[#18181B]">
                          {item.source_text || item.product_name}
                        </span>
                        <span className="ml-2 rounded-md bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-semibold text-[#92400E]">
                          {item.reason.replace('_', ' ')}
                        </span>
                      </div>
                    </div>
                    <p className="text-xs text-[#78716C]">{item.message}</p>
                    {item.candidates?.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {item.candidates.map((cand) => (
                          <button
                            key={cand.product_id}
                            type="button"
                            onClick={() => handleResolveCandidate(idx, cand)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E6E4DD] bg-[#FAF9F6] hover:bg-[#ECFDF5] hover:border-[#6EE7B7] px-3 py-1.5 text-xs font-medium text-[#18181B] transition-colors"
                          >
                            <Plus className="w-3 h-3 text-[#059669]" />
                            <span>
                              {cand.product_name} ({cand.unit}) — {formatPkr(cand.price_paisa)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Editable Line Items Table */}
          <section className="rounded-2xl bg-[#FFFFFF] border border-[#E6E4DD] overflow-hidden shadow-xs">
            <div className="px-4 py-3.5 border-b border-[#EFECE6] flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#18181B]">
                Proposed Order Items ({editableLines.length})
              </h3>
              <button
                type="button"
                onClick={handleAddBlankLine}
                className="inline-flex items-center gap-1 rounded-lg border border-[#E6E4DD] bg-[#FAF9F6] hover:bg-[#F1EFE9] px-2.5 py-1.5 text-xs font-semibold text-[#18181B] transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Item</span>
              </button>
            </div>

            {editableLines.length === 0 ? (
              <div className="p-6 text-center text-sm text-[#78716C]">
                No matched items yet. Pick a candidate above or click Add Item.
              </div>
            ) : (
              <div className="divide-y divide-[#EFECE6]">
                {editableLines.map((line, idx) => {
                  const color = EVIDENCE_PALETTE[idx % EVIDENCE_PALETTE.length];
                  const isHovered = hoveredIndex === idx;
                  return (
                    <div
                      key={`${line.product_id}-${idx}`}
                      onMouseEnter={() => setHoveredIndex(idx)}
                      onMouseLeave={() => setHoveredIndex(null)}
                      className={`p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-center transition-colors ${
                        isHovered ? 'bg-[#FAF9F6]' : 'bg-[#FFFFFF]'
                      }`}
                    >
                      {/* Product selector + color dot */}
                      <div className="md:col-span-5 flex items-center gap-2.5">
                        <span
                          className={`w-2.5 h-2.5 rounded-full shrink-0 ${color.dot}`}
                          title={line.source_text || 'Added manually'}
                        />
                        <div className="flex-1 min-w-0">
                          <select
                            value={line.product_id}
                            onChange={(e) => handleLineProductChange(idx, e.target.value)}
                            className="w-full rounded-lg border border-[#E6E4DD] bg-[#FAF9F6] px-2.5 py-1.5 text-sm font-semibold text-[#18181B] focus:outline-none focus:border-[#0F4C5C]"
                          >
                            {products.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                                {p.variant ? ` (${p.variant})` : ''} — {formatPkr(p.price_paisa)}/{p.unit}
                              </option>
                            ))}
                          </select>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[#78716C]">
                            <span>Match {Math.round((line.match_confidence || 1) * 100)}%</span>
                            {line.source_text && (
                              <span className="truncate max-w-[200px]">
                                Source: &ldquo;{line.source_text}&rdquo;
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Quantity + unit */}
                      <div className="md:col-span-2 flex items-center gap-1.5">
                        <input
                          type="number"
                          step="0.25"
                          min="0.001"
                          value={line.quantityInput}
                          onChange={(e) => handleLineQtyChange(idx, e.target.value)}
                          className="w-20 rounded-lg border border-[#E6E4DD] bg-[#FFFFFF] px-2.5 py-1.5 text-sm font-semibold tabular-nums text-[#18181B] focus:outline-none focus:border-[#0F4C5C]"
                        />
                        <span className="text-xs font-medium text-[#57534E]">{line.unit}</span>
                      </div>

                      {/* Unit Price & Line Total (backend numbers only) */}
                      <div className="md:col-span-3 flex items-center justify-between md:justify-end gap-4 tabular-nums">
                        <div className="text-xs text-[#78716C]">
                          {formatPkr(line.unit_price_paisa)}/{line.unit}
                        </div>
                        <div className="text-sm font-bold text-[#18181B]">
                          {line.line_total_paisa !== null
                            ? formatPkr(line.line_total_paisa)
                            : 'On approve'}
                        </div>
                      </div>

                      {/* Stock Badge & Remove */}
                      <div className="md:col-span-2 flex items-center justify-between md:justify-end gap-2">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            line.stock_ok
                              ? 'bg-[#ECFDF5] text-[#065F46] border border-[#A7F3D0]'
                              : 'bg-[#FEF2F2] text-[#991B1B] border border-[#FECACA]'
                          }`}
                        >
                          {line.stock_ok
                            ? `Stock ${formatMilli(line.stock_milli)}`
                            : `Only ${formatMilli(line.stock_milli)}`}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveLine(idx)}
                          className="p-1.5 rounded-lg text-[#78716C] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition-colors"
                          aria-label="Remove item"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Backend Total Footer */}
            <div className="px-4 py-3.5 bg-[#FAF9F6] border-t border-[#EFECE6] flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#57534E]">
                {linesModified
                  ? 'Lines edited — exact total will be calculated by the server on approval.'
                  : 'Server-calculated order total'}
              </span>
              <span className="text-lg font-bold tabular-nums text-[#18181B]">
                {linesModified
                  ? 'Calculated on approval'
                  : formatPkr(result.proposed_order?.total_paisa || 0)}
              </span>
            </div>
          </section>

          {/* 5. UdhaarGuard Banner */}
          {result.guard && <UdhaarGuardBanner guard={result.guard} />}

          {/* 6. Payment Verification Panel */}
          <section className="rounded-2xl bg-[#FFFFFF] border border-[#E6E4DD] p-4 sm:p-5 space-y-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wallet className="w-4 h-4 text-[#0F4C5C]" />
                <h3 className="text-sm font-bold text-[#18181B]">Payment Verification</h3>
              </div>
              {promisedPaisa !== null && (
                <div className="inline-flex items-center gap-2 rounded-full bg-[#FFFBEB] border border-[#FDE68A] px-3 py-1 text-xs font-semibold text-[#92400E]">
                  <span>Promised (Unverified): {formatPkr(promisedPaisa)}</span>
                  <button
                    type="button"
                    onClick={() => setVerifiedAmountRupees(String(promisedPaisa / 100))}
                    className="underline hover:text-[#78350F]"
                  >
                    Use as verified
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#57534E] mb-1">
                  Received and Verified (Rs)
                </label>
                <input
                  type="number"
                  min="0"
                  step="1"
                  placeholder="0 if full udhaar"
                  value={verifiedAmountRupees}
                  onChange={(e) => setVerifiedAmountRupees(e.target.value)}
                  className="w-full rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] px-3.5 py-2.5 text-sm font-semibold tabular-nums text-[#18181B] focus:outline-none focus:bg-[#FFFFFF] focus:border-[#059669]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#57534E] mb-1">
                  Payment Method
                </label>
                <select
                  value={verifiedMethod}
                  onChange={(e) => setVerifiedMethod(e.target.value)}
                  className="w-full rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] px-3.5 py-2.5 text-sm font-medium text-[#18181B] focus:outline-none focus:bg-[#FFFFFF] focus:border-[#059669]"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#57534E] mb-1">
                  Reference (Optional)
                </label>
                <input
                  type="text"
                  placeholder="Receipt or TID"
                  value={verifiedRef}
                  onChange={(e) => setVerifiedRef(e.target.value)}
                  className="w-full rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] px-3.5 py-2.5 text-sm text-[#18181B] focus:outline-none focus:bg-[#FFFFFF] focus:border-[#059669]"
                />
              </div>
            </div>

            <p className="text-xs text-[#78716C]">
              Promised money is not counted until you confirm it. Only the verified amount above is recorded on approval.
            </p>

            {/* 7. Approve Button */}
            <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-[#EFECE6]">
              <div className="text-xs text-[#57534E]">
                Customer:{' '}
                <strong className="text-[#18181B]">
                  {selectedCustomer ? selectedCustomer.name : 'None selected'}
                </strong>
              </div>
              <button
                type="button"
                disabled={approving || editableLines.length === 0 || !selectedCustomerId}
                onClick={handleApproveOrder}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#059669] hover:bg-[#047857] text-white px-6 py-3 text-sm font-bold shadow-xs disabled:opacity-50 transition-all cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{approving ? 'Approving Order...' : 'Approve Order & Update Ledger'}</span>
              </button>
            </div>
          </section>
        </div>
      )}

      {/* 8. Approved Order + Confirmation Draft (Roman Urdu / English Copy-only) */}
      {approvedOrder && (
        <section className="rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] p-5 space-y-4 animate-fade-up">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-[#065F46]">
              <CheckCircle2 className="w-6 h-6 text-[#059669]" />
              <div>
                <h3 className="text-base font-bold">
                  Order #{approvedOrder.id} Approved
                </h3>
                <p className="text-xs opacity-85">
                  Stock deducted and udhaar ledger updated for {approvedOrder.customer_name}.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-4 text-xs tabular-nums text-[#065F46]">
              <div>
                <p className="opacity-75">Total</p>
                <p className="text-sm font-bold">{formatPkr(approvedOrder.total_paisa)}</p>
              </div>
              <div>
                <p className="opacity-75">Verified Paid</p>
                <p className="text-sm font-bold">{formatPkr(approvedOrder.verified_paid_paisa)}</p>
              </div>
              <div>
                <p className="opacity-75">Added to Udhaar</p>
                <p className="text-sm font-bold">{formatPkr(approvedOrder.unpaid_paisa)}</p>
              </div>
            </div>
          </div>

          {approvedOrder.confirmation_draft && (
            <div className="rounded-xl bg-[#FFFFFF] border border-[#A7F3D0] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex rounded-lg bg-[#F1EFE9] p-1 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setDraftTab('roman_ur')}
                    className={`px-3 py-1 rounded-md transition-colors ${
                      draftTab === 'roman_ur'
                        ? 'bg-[#FFFFFF] text-[#18181B] shadow-2xs'
                        : 'text-[#57534E]'
                    }`}
                  >
                    Roman Urdu
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraftTab('en')}
                    className={`px-3 py-1 rounded-md transition-colors ${
                      draftTab === 'en'
                        ? 'bg-[#FFFFFF] text-[#18181B] shadow-2xs'
                        : 'text-[#57534E]'
                    }`}
                  >
                    English
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleCopyDraft}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white px-3.5 py-1.5 text-xs font-semibold transition-colors"
                >
                  {copiedDraft ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#10B981]" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Draft</span>
                    </>
                  )}
                </button>
              </div>

              <p className="text-sm text-[#18181B] leading-relaxed bg-[#FAF9F6] rounded-lg p-3 border border-[#EFECE6]">
                {draftTab === 'roman_ur'
                  ? approvedOrder.confirmation_draft.roman_ur
                  : approvedOrder.confirmation_draft.en}
              </p>
              <p className="text-[11px] text-[#78716C]">
                Nothing is sent automatically. Copy this templated confirmation to reply on WhatsApp.
              </p>
            </div>
          )}
        </section>
      )}

      {/* Payment Claim Intent Handler */}
      {result?.parsed?.intent === 'record_payment' && (
        <section className="rounded-2xl bg-[#FFFFFF] border border-[#FDE68A] p-5 space-y-4 animate-fade-up">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="rounded-full bg-[#FFFBEB] border border-[#FDE68A] px-2.5 py-0.5 text-[11px] font-semibold text-[#92400E]">
                Customer Payment Claim (Unverified)
              </span>
              <h3 className="mt-1.5 text-base font-bold text-[#18181B]">
                Verify Received Repayment
              </h3>
            </div>
            {result.parsed.payment?.claimed_amount && (
              <button
                type="button"
                onClick={() =>
                  setVerifiedAmountRupees(String(result.parsed.payment.claimed_amount))
                }
                className="text-xs font-semibold text-[#0F4C5C] underline"
              >
                Use claimed Rs {result.parsed.payment.claimed_amount}
              </button>
            )}
          </div>

          <p className="text-xs text-[#57534E]">
            Message source: &ldquo;{result.parsed.payment?.source_text}&rdquo;
          </p>

          {claimRecorded ? (
            <div className="rounded-xl bg-[#ECFDF5] border border-[#A7F3D0] p-4 text-sm font-semibold text-[#065F46] flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-[#059669]" />
              <span>
                Verified payment of {formatPkr(claimRecorded.amount_paisa)} recorded via{' '}
                {claimRecorded.method}.
              </span>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
              <div>
                <label className="block text-xs font-semibold text-[#57534E] mb-1">
                  Verified Amount (Rs)
                </label>
                <input
                  type="number"
                  min="1"
                  value={verifiedAmountRupees}
                  onChange={(e) => setVerifiedAmountRupees(e.target.value)}
                  className="w-full rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] px-3 py-2 text-sm font-semibold"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#57534E] mb-1">Method</label>
                <select
                  value={verifiedMethod}
                  onChange={(e) => setVerifiedMethod(e.target.value)}
                  className="w-full rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] px-3 py-2 text-sm"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#57534E] mb-1">
                  Reference
                </label>
                <input
                  type="text"
                  value={verifiedRef}
                  onChange={(e) => setVerifiedRef(e.target.value)}
                  className="w-full rounded-xl border border-[#E6E4DD] bg-[#FAF9F6] px-3 py-2 text-sm"
                />
              </div>
              <button
                type="button"
                disabled={recordingClaim || !selectedCustomerId}
                onClick={handleRecordPaymentClaim}
                className="rounded-xl bg-[#059669] hover:bg-[#047857] text-white px-4 py-2.5 text-sm font-bold disabled:opacity-50 transition-colors"
              >
                {recordingClaim ? 'Recording...' : 'Confirm Payment'}
              </button>
            </div>
          )}
        </section>
      )}

      {/* Stretch: Business Query Result Display */}
      {result?.parsed?.intent === 'query_business' && result.query_result && (
        <section className="rounded-2xl bg-[#FFFFFF] border border-[#E6E4DD] p-5 space-y-3 animate-fade-up">
          <h3 className="text-sm font-bold text-[#18181B]">
            Business Query Result ({result.query_result.query_type.replaceAll('_', ' ')})
          </h3>
          <pre className="rounded-xl bg-[#FAF9F6] border border-[#EFECE6] p-3.5 text-xs overflow-x-auto text-[#44403C]">
            {JSON.stringify(result.query_result, null, 2)}
          </pre>
        </section>
      )}
    </div>
  );
}

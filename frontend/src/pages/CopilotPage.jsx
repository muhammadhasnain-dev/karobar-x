import { useEffect, useMemo, useRef, useState } from 'react';
import {
  UserPlus,
  Search,
  X,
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
  MessageSquare,
  Lock,
  ReceiptText,
} from 'lucide-react';
import { api } from '../api/client';
import PageHeader from '../components/PageHeader';
import TrustRail from '../components/TrustRail';
import MessageBubble, { EVIDENCE_PALETTE } from '../components/MessageBubble';
import OrderPilotBrief from '../components/OrderPilotBrief';
import VoiceInputButton from '../components/VoiceInputButton';
import Receipt from '../components/Receipt';
import CountUp from '../components/CountUp';
import UdhaarGuardBanner from '../components/UdhaarGuardBanner';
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
    lang: 'Roman Urdu',
    label: 'Roman Urdu Order',
    text: 'Bhai 2 kilo cheeni aur 1 kilo chawal bhej dein. 500 abhi deta hoon, baqi udhaar.',
  },
  {
    lang: 'English',
    label: 'English Order',
    text: 'Please send 1.5 kg flour, 2 liter milk and 1 pack tea. Paying 400 cash, rest on credit.',
  },
  {
    lang: 'Urdu',
    label: 'Urdu Script',
    text: 'بھائی 2 کلو چینی اور 1 کلو چاول بھیج دیں، 500 ابھی دیتا ہوں باقی ادھار',
  },
  {
    lang: 'Clarify',
    label: 'Unit Mismatch',
    text: '2 dozen eggs and 1 seer sugar',
  },
  {
    lang: 'Payment',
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
  const textareaRef = useRef(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextHeight = Math.min(el.scrollHeight, 240);
    el.style.height = `${nextHeight}px`;
    el.style.overflowY = el.scrollHeight > 240 ? 'auto' : 'hidden';
  }, [messageText]);

  useEffect(() => {
    let active = true;
    Promise.all([api.getProducts(), api.getCustomers()])
      .then(([prods, custs]) => {
        if (!active) return;
        setProducts(prods);
        setCustomers(custs);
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

  const promisedPaisa = result?.proposed_order?.promised_payment_paisa ?? null;

  const trustSteps = useMemo(() => {
    const intent = result?.parsed?.intent;
    const isOrderIntent = !result || intent === 'create_order';

    const step1 = {
      key: 'message',
      label: 'Message',
      urdu: 'پیغام',
      status: lastProcessedText ? 'done' : messageText.trim() ? 'active' : 'pending',
    };

    let step2Status = 'pending';
    let step2Detail;
    if (processing) {
      step2Status = 'active';
    } else if (result?.parsed?.meta) {
      step2Status = 'done';
      step2Detail = result.parsed.meta.ai_mode === 'bedrock' ? 'Bedrock' : 'Local';
    }
    const step2 = {
      key: 'ai',
      label: 'AI Parsed',
      urdu: 'AI تجزیہ',
      status: step2Status,
      detail: step2Detail,
    };

    if (!isOrderIntent) {
      return [
        step1,
        step2,
        { key: 'priced', label: 'Priced by Shop', urdu: 'قیمت', status: 'pending' },
        { key: 'guard', label: 'UdhaarGuard', urdu: 'ادھار چیک', status: 'pending' },
        { key: 'payment', label: 'Payment', urdu: 'ادائیگی', status: 'pending' },
        { key: 'approved', label: 'Owner Approved', urdu: 'منظوری', status: 'pending' },
        { key: 'ledger', label: 'Ledger Updated', urdu: 'کھاتہ', status: 'pending' },
      ];
    }

    const hasStockIssue = editableLines.some((l) => !l.stock_ok);
    let step3Status = 'pending';
    let step3Detail;
    if (unresolvedItems.length > 0) {
      step3Status = 'warn';
      step3Detail = `${unresolvedItems.length} to review`;
    } else if (hasStockIssue) {
      step3Status = 'warn';
      step3Detail = 'Stock alert';
    } else if (editableLines.length > 0) {
      step3Status = 'done';
    }

    const guardLevel = result?.guard?.level;
    const step4Status = !result?.guard
      ? 'pending'
      : guardLevel === 'over_limit'
      ? 'danger'
      : guardLevel === 'warning'
      ? 'warn'
      : 'done';

    const verifiedPaisa = rupeesInputToPaisa(verifiedAmountRupees);
    let step5Status = 'pending';
    let step5Detail;
    if (approvedOrder) {
      step5Status = 'done';
      step5Detail = approvedOrder.verified_paid_paisa > 0 ? 'Verified' : 'Udhaar';
    } else if (verifiedPaisa > 0) {
      step5Status = 'done';
      step5Detail = 'Verified';
    } else if (promisedPaisa !== null && promisedPaisa > 0) {
      step5Status = 'active';
      step5Detail = 'Verify claim';
    } else if (result) {
      step5Detail = 'Full udhaar';
    }

    const step6Status = approvedOrder ? 'done' : approving ? 'active' : 'pending';
    const step7Status = approvedOrder ? 'done' : 'pending';

    return [
      step1,
      step2,
      {
        key: 'priced',
        label: 'Priced by Shop',
        urdu: 'قیمت',
        status: step3Status,
        detail: step3Detail,
      },
      { key: 'guard', label: 'UdhaarGuard', urdu: 'ادھار چیک', status: step4Status },
      {
        key: 'payment',
        label: 'Payment',
        urdu: 'ادائیگی',
        status: step5Status,
        detail: step5Detail,
      },
      { key: 'approved', label: 'Owner Approved', urdu: 'منظوری', status: step6Status },
      { key: 'ledger', label: 'Ledger Updated', urdu: 'کھاتہ', status: step7Status },
    ];
  }, [
    lastProcessedText,
    messageText,
    processing,
    result,
    unresolvedItems.length,
    editableLines.length,
    verifiedAmountRupees,
    promisedPaisa,
    approvedOrder,
    approving,
  ]);

  if (loadingInit) {
    return (
      <div className="space-y-6">
        <div className="h-10 w-64 rounded-xl animate-shimmer border border-line" />
        <LoadingSkeleton rows={4} />
      </div>
    );
  }

  const isOrderIntent = result?.parsed?.intent === 'create_order';

  return (
    <div className="space-y-6">
      <PageHeader
        title="OrderPilot"
        urdu="آپ کا AI منشی"
        description="Paste a customer message in Roman Urdu, Urdu or English. Check the evidence, verify payment and approve in three taps."
        actions={
          result && (
            <button
              type="button"
              onClick={handleResetCopilot}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-card px-3.5 py-2 text-xs font-semibold text-ink hover:bg-paper-2 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>New Message</span>
            </button>
          )
        }
      />

      <TrustRail steps={trustSteps} />

      <ErrorBanner message={error} onDismiss={() => setError('')} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Composer, MessageBubble, Clarification, Unresolved, Claims */}
        <div className="lg:col-span-7 space-y-5">
          {/* 1. Composer + Customer Picker Card */}
          <section className="rounded-3xl bg-card border border-line p-5 shadow-2xs space-y-4">
            {/* Customer Picker */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-ink-2">
                  Customer Account
                </label>
                <button
                  type="button"
                  onClick={() => setShowAddCustomer((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-paper px-3 py-1.5 text-xs font-semibold text-ink hover:bg-paper-2 transition-colors cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5 text-brand" />
                  <span>Add New Customer</span>
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative sm:w-48 shrink-0 flex items-center">
                  <Search className="w-3.5 h-3.5 text-ink-3 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="Filter customer"
                    className="w-full rounded-xl border border-line bg-paper pl-8 pr-7 py-2 text-xs text-ink placeholder:text-ink-3 focus:outline-none focus:bg-card focus:border-brand"
                  />
                  {customerSearch && (
                    <button
                      type="button"
                      onClick={() => setCustomerSearch('')}
                      aria-label="Clear customer filter"
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-ink-3 hover:text-ink cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <select
                  value={selectedCustomerId}
                  onChange={(e) => setSelectedCustomerId(e.target.value)}
                  className="flex-1 min-w-0 rounded-xl border border-line bg-card px-3 py-2 text-sm font-semibold text-ink focus:outline-none focus:border-brand"
                >
                  <option value="">
                    {customerSearch.trim()
                      ? filteredCustomers.length > 0
                        ? `Select customer (${filteredCustomers.length} match${
                            filteredCustomers.length === 1 ? '' : 'es'
                          })`
                        : 'No matching customers'
                      : 'Select customer'}
                  </option>
                  {filteredCustomers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} — Udhaar: {formatPkr(c.balance_paisa)} / Limit{' '}
                      {formatPkr(c.credit_limit_paisa)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Inline Add Customer Form */}
            {showAddCustomer && (
              <form
                onSubmit={handleAddCustomer}
                className="rounded-2xl bg-paper border border-line p-3.5 grid grid-cols-1 sm:grid-cols-4 gap-3 animate-fade-up"
              >
                <input
                  type="text"
                  required
                  placeholder="Customer name"
                  value={newCustName}
                  onChange={(e) => setNewCustName(e.target.value)}
                  className="rounded-xl border border-line bg-card px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  placeholder="Phone (e.g. 0300-0000199)"
                  value={newCustPhone}
                  onChange={(e) => setNewCustPhone(e.target.value)}
                  className="rounded-xl border border-line bg-card px-3 py-2 text-sm"
                />
                <input
                  type="number"
                  min="0"
                  step="100"
                  placeholder="Credit limit (Rs)"
                  value={newCustLimit}
                  onChange={(e) => setNewCustLimit(e.target.value)}
                  className="rounded-xl border border-line bg-card px-3 py-2 text-sm font-mono"
                />
                <button
                  type="submit"
                  disabled={savingCustomer}
                  className="rounded-xl bg-brand hover:bg-brand-dark text-white px-4 py-2 text-sm font-semibold disabled:opacity-50 transition-colors"
                >
                  {savingCustomer ? 'Saving...' : 'Save Customer'}
                </button>
              </form>
            )}

            {/* Sample Chips */}
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-3 mb-2">
                Quick Sample Messages
              </p>
              <div className="flex flex-wrap gap-2">
                {SAMPLE_CHIPS.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={() => setMessageText(chip.text)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-line bg-paper hover:bg-paper-2 px-3 py-1.5 text-xs font-medium text-ink transition-all active:scale-[0.98]"
                  >
                    <MessageSquare className="w-3 h-3 text-brand" />
                    <span>{chip.label}</span>
                    <span className="rounded-full bg-card border border-line px-1.5 py-0.2 text-[10px] font-semibold text-ink-3">
                      {chip.lang}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Message Textarea */}
            <div>
              <label
                htmlFor="customer-message"
                className="block text-xs font-semibold text-ink-2 mb-1.5"
              >
                Customer Message
              </label>
              <textarea
                ref={textareaRef}
                id="customer-message"
                dir="auto"
                rows={2}
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !processing && messageText.trim()) {
                    e.preventDefault();
                    handleProcess();
                  }
                }}
                placeholder="Paste WhatsApp message here (Roman Urdu, Urdu script, or English)"
                className="font-urdu w-full min-h-[76px] rounded-2xl border border-line bg-paper px-4 py-3 text-base text-ink placeholder:text-ink-3 focus:outline-none focus:bg-card focus:border-brand transition-colors resize-none overflow-hidden"
              />
            </div>

            {/* Process Action Row */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <VoiceInputButton
                disabled={processing}
                onError={(msg) => setError(msg)}
                onTranscript={(spoken) =>
                  setMessageText((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken))
                }
              />
              <div className="flex items-center gap-3">
                <span className="hidden sm:inline text-[11px] font-mono text-ink-3">
                  Ctrl + Enter
                </span>
                <button
                  type="button"
                  disabled={processing || !messageText.trim()}
                  onClick={() => handleProcess()}
                  className="inline-flex items-center justify-center rounded-xl bg-brand hover:bg-brand-dark text-white px-5 py-2.5 text-sm font-semibold shadow-xs disabled:opacity-50 transition-all cursor-pointer"
                >
                  <span>{processing ? 'Analyzing...' : 'Analyze Message'}</span>
                </button>
              </div>
            </div>
          </section>

          {/* 2. WhatsApp MessageBubble with Scan Sweep & Evidence Highlights */}
          {(processing || result) && (
            <MessageBubble
              text={processing ? messageText : lastProcessedText}
              lines={editableLines}
              unresolved={unresolvedItems}
              hoveredIndex={hoveredIndex}
              onHoverIndex={setHoveredIndex}
              scanning={processing}
              meta={processing ? null : result?.parsed?.meta}
            />
          )}

          {/* 2b. Proactive OrderPilot Brief (findings, missing/unverified flags, next steps) */}
          {!processing && result && (
            <OrderPilotBrief
              result={result}
              selectedCustomer={selectedCustomer}
              editableLines={editableLines}
              unresolvedItems={unresolvedItems}
              linesModified={linesModified}
              verifiedAmountRupees={verifiedAmountRupees}
              approvedOrder={approvedOrder}
              claimRecorded={claimRecorded}
              onUsePromisedAsVerified={
                promisedPaisa !== null && promisedPaisa > 0
                  ? () => setVerifiedAmountRupees(String(promisedPaisa / 100))
                  : null
              }
              onUseClaimedAsVerified={
                result?.parsed?.payment?.claimed_amount
                  ? () => setVerifiedAmountRupees(String(result.parsed.payment.claimed_amount))
                  : null
              }
            />
          )}

          {/* 3. Clarification Card */}
          {result?.clarification?.needed && (
            <section className="rounded-2xl border border-warn-line bg-warn-soft p-4 space-y-3 animate-fade-up">
              <div className="flex items-start gap-2.5 text-warn">
                <HelpCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-sm font-bold">Clarification Needed</h3>
                  <p dir="auto" className="font-urdu text-sm mt-0.5 text-ink">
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
                  placeholder="Type the customer's clarification (e.g. 24 pieces eggs, 2 kg sugar)"
                  className="flex-1 rounded-xl border border-warn-line bg-card px-3.5 py-2 text-sm text-ink focus:outline-none focus:border-warn"
                />
                <button
                  type="submit"
                  disabled={processing || !clarificationReply.trim()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-warn hover:brightness-110 text-white px-4 py-2 text-sm font-semibold disabled:opacity-50 transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Re-run with Answer</span>
                </button>
              </form>
            </section>
          )}

          {/* 4. Unresolved Items */}
          {isOrderIntent && !approvedOrder && unresolvedItems.length > 0 && (
            <section className="rounded-2xl border border-warn-line bg-warn-soft p-4 space-y-3 animate-fade-up">
              <div className="flex items-center gap-2 text-sm font-bold text-warn">
                <AlertTriangle className="w-4 h-4" />
                <span>Items Needing Your Selection ({unresolvedItems.length})</span>
              </div>
              <div className="space-y-2.5">
                {unresolvedItems.map((item, idx) => (
                  <div
                    key={`${item.product_name}-${idx}`}
                    className="rounded-xl bg-card border border-warn-line p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-sm font-semibold text-ink">
                          {item.source_text || item.product_name}
                        </span>
                        <span className="ml-2 rounded-md bg-warn-soft border border-warn-line px-2 py-0.5 text-[11px] font-semibold text-warn">
                          {item.reason.replace('_', ' ')}
                        </span>
                      </div>
                    </div>
                    <p className="text-xs text-ink-2">{item.message}</p>
                    {item.candidates?.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {item.candidates.map((cand) => (
                          <button
                            key={cand.product_id}
                            type="button"
                            onClick={() => handleResolveCandidate(idx, cand)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-paper hover:bg-ok-soft hover:border-ok-line px-3 py-1.5 text-xs font-medium text-ink transition-colors"
                          >
                            <Plus className="w-3 h-3 text-ok" />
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

          {/* Payment Claim Intent Handler */}
          {result?.parsed?.intent === 'record_payment' && (
            <section className="rounded-2xl bg-card border border-warn-line p-5 space-y-4 animate-fade-up">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="rounded-full bg-warn-soft border border-warn-line px-2.5 py-0.5 text-[11px] font-semibold text-warn">
                    Customer Payment Claim (Unverified)
                  </span>
                  <h3 className="mt-1.5 text-base font-bold text-ink">
                    Verify Received Repayment
                  </h3>
                </div>
                {result.parsed.payment?.claimed_amount && (
                  <button
                    type="button"
                    onClick={() =>
                      setVerifiedAmountRupees(String(result.parsed.payment.claimed_amount))
                    }
                    className="text-xs font-semibold text-brand underline"
                  >
                    Use claimed Rs {result.parsed.payment.claimed_amount}
                  </button>
                )}
              </div>

              <p className="text-xs text-ink-2">
                Message source: &ldquo;{result.parsed.payment?.source_text}&rdquo;
              </p>

              {claimRecorded ? (
                <div className="rounded-xl bg-ok-soft border border-ok-line p-4 text-sm font-semibold text-ok flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5" />
                  <span>
                    Verified payment of {formatPkr(claimRecorded.amount_paisa)} recorded via{' '}
                    {claimRecorded.method}.
                  </span>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                  <div>
                    <label className="block text-xs font-semibold text-ink-2 mb-1">
                      Verified Amount (Rs)
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={verifiedAmountRupees}
                      onChange={(e) => setVerifiedAmountRupees(e.target.value)}
                      className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-sm font-mono font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink-2 mb-1">Method</label>
                    <select
                      value={verifiedMethod}
                      onChange={(e) => setVerifiedMethod(e.target.value)}
                      className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-sm"
                    >
                      {PAYMENT_METHODS.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-ink-2 mb-1">
                      Reference
                    </label>
                    <input
                      type="text"
                      value={verifiedRef}
                      onChange={(e) => setVerifiedRef(e.target.value)}
                      className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-sm"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={recordingClaim || !selectedCustomerId}
                    onClick={handleRecordPaymentClaim}
                    className="rounded-xl bg-ok hover:brightness-110 text-white px-4 py-2.5 text-sm font-bold disabled:opacity-50 transition-colors"
                  >
                    {recordingClaim ? 'Recording...' : 'Confirm Payment'}
                  </button>
                </div>
              )}
            </section>
          )}

          {/* Stretch: Business Query Result Display */}
          {result?.parsed?.intent === 'query_business' && result.query_result && (
            <section className="rounded-2xl bg-card border border-line p-5 space-y-3 animate-fade-up">
              <h3 className="text-sm font-bold text-ink">
                Business Query Result ({result.query_result.query_type.replaceAll('_', ' ')})
              </h3>
              <pre className="rounded-xl bg-paper border border-line p-3.5 font-mono text-xs overflow-x-auto text-ink-2">
                {JSON.stringify(result.query_result, null, 2)}
              </pre>
            </section>
          )}
        </div>

        {/* Right Column: Sticky Parchi Receipt, UdhaarGuard Gauge, Payment & Approve */}
        <div className="lg:col-span-5 lg:sticky lg:top-12 self-start space-y-5">
          {isOrderIntent ? (
            !approvedOrder ? (
              <>
                <Receipt
                  title="Proposed Bill"
                  customerName={selectedCustomer?.name}
                  footer={
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold tracking-wider uppercase text-ink-2">
                          Total
                        </span>
                        <span className="font-mono text-xl font-bold tabular-nums text-ink">
                          {linesModified ? (
                            <span className="text-sm">Calculated on approval</span>
                          ) : (
                            <CountUp value={result.proposed_order?.total_paisa || 0} />
                          )}
                        </span>
                      </div>
                      <p className="font-sans flex items-center gap-1.5 text-[11px] text-ink-3">
                        <Lock className="w-3 h-3 text-ok shrink-0" />
                        <span>
                          Prices and stock come from your shop records, not from AI.
                        </span>
                      </p>
                    </div>
                  }
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-ink-2">
                      Items ({editableLines.length})
                    </span>
                    <button
                      type="button"
                      onClick={handleAddBlankLine}
                      className="inline-flex items-center gap-1 rounded-lg border border-line bg-paper hover:bg-paper-2 px-2.5 py-1 text-xs font-semibold text-ink transition-colors"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Add Item</span>
                    </button>
                  </div>

                  {editableLines.length === 0 ? (
                    <div className="py-6 text-center text-xs text-ink-3">
                      No matched items yet. Pick a candidate or click Add Item.
                    </div>
                  ) : (
                    <div className="divide-y divide-dashed divide-line">
                      {editableLines.map((line, idx) => {
                        const color = EVIDENCE_PALETTE[idx % EVIDENCE_PALETTE.length];
                        const isHovered = hoveredIndex === idx;
                        return (
                          <div
                            key={`${line.product_id}-${idx}`}
                            onMouseEnter={() => setHoveredIndex(idx)}
                            onMouseLeave={() => setHoveredIndex(null)}
                            className={`py-3 space-y-2 rounded-lg transition-colors ${
                              isHovered ? 'bg-paper/70 px-2 -mx-2' : ''
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <span
                                className={`w-2.5 h-2.5 rounded-full shrink-0 ${color.dot}`}
                                title={line.source_text || 'Added manually'}
                              />
                              <select
                                value={line.product_id}
                                onChange={(e) => handleLineProductChange(idx, e.target.value)}
                                className="flex-1 min-w-0 rounded-lg border border-line bg-paper px-2.5 py-1.5 text-xs font-semibold text-ink focus:outline-none focus:border-brand"
                              >
                                {products.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.name}
                                    {p.variant ? ` (${p.variant})` : ''} — {formatPkr(p.price_paisa)}/
                                    {p.unit}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 pl-4">
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="number"
                                  step="0.25"
                                  min="0.001"
                                  value={line.quantityInput}
                                  onChange={(e) => handleLineQtyChange(idx, e.target.value)}
                                  className="w-16 rounded-lg border border-line bg-paper px-2 py-1 font-mono text-xs font-bold tabular-nums text-ink focus:outline-none focus:border-brand"
                                />
                                <span className="text-xs text-ink-2">{line.unit}</span>
                                <span className="font-mono text-[11px] text-ink-3">
                                  @ {formatPkr(line.unit_price_paisa)}
                                </span>
                              </div>

                              <div className="flex items-center gap-2">
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold border ${
                                    line.stock_ok
                                      ? 'bg-ok-soft text-ok border-ok-line'
                                      : 'bg-danger-soft text-danger border-danger-line'
                                  }`}
                                >
                                  {line.stock_ok
                                    ? `Stock ${formatMilli(line.stock_milli)}`
                                    : `Only ${formatMilli(line.stock_milli)}`}
                                </span>

                                <span className="font-mono text-sm font-bold tabular-nums text-ink">
                                  {line.line_total_paisa !== null
                                    ? formatPkr(line.line_total_paisa)
                                    : 'On approve'}
                                </span>

                                <button
                                  type="button"
                                  onClick={() => handleRemoveLine(idx)}
                                  className="p-1 rounded-md text-ink-3 hover:text-danger hover:bg-danger-soft transition-colors"
                                  aria-label="Remove item"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Receipt>

                {result.guard && <UdhaarGuardBanner guard={result.guard} />}

                {/* Payment Verification Card */}
                <section className="rounded-2xl bg-card border border-line p-4 sm:p-5 space-y-3.5 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Wallet className="w-4 h-4 text-brand" />
                      <h3 className="text-sm font-bold text-ink">Payment Verification</h3>
                    </div>
                    {promisedPaisa !== null && (
                      <div className="inline-flex items-center gap-2 rounded-full bg-warn-soft border border-warn-line px-3 py-1 text-xs font-semibold text-warn">
                        <span>Promised (Unverified): {formatPkr(promisedPaisa)}</span>
                        <button
                          type="button"
                          onClick={() => setVerifiedAmountRupees(String(promisedPaisa / 100))}
                          className="underline hover:opacity-80"
                        >
                          Use as verified
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Promised vs. Verified Payment Delta Callout */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-xl border border-warn-line bg-warn-soft/70 p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-warn">
                        Promised (Unverified)
                      </p>
                      <p className="mt-0.5 font-mono text-base font-bold tabular-nums whitespace-nowrap text-ink">
                        {formatPkr(promisedPaisa || 0)}
                      </p>
                      <p className="mt-0.5 text-[10px] text-ink-2">
                        Customer claim · Not credited
                      </p>
                    </div>
                    <div className="rounded-xl border border-ok-line bg-ok-soft/70 p-3">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-ok">
                        Verified Received
                      </p>
                      <p className="mt-0.5 font-mono text-base font-bold tabular-nums whitespace-nowrap text-ink">
                        {formatPkr(rupeesInputToPaisa(verifiedAmountRupees))}
                      </p>
                      <p className="mt-0.5 text-[10px] text-ink-2">
                        Owner confirmed · Counts on approve
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-ink-2 mb-1">
                        Verified Received (Rs)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        placeholder="0 if udhaar"
                        value={verifiedAmountRupees}
                        onChange={(e) => setVerifiedAmountRupees(e.target.value)}
                        className="w-full rounded-xl border border-line bg-paper px-3 py-2 font-mono text-sm font-semibold tabular-nums text-ink focus:outline-none focus:bg-card focus:border-ok"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-ink-2 mb-1">
                        Method
                      </label>
                      <select
                        value={verifiedMethod}
                        onChange={(e) => setVerifiedMethod(e.target.value)}
                        className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-sm font-medium text-ink focus:outline-none focus:bg-card focus:border-ok"
                      >
                        {PAYMENT_METHODS.map((m) => (
                          <option key={m.value} value={m.value}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-ink-2 mb-1">
                        Reference
                      </label>
                      <input
                        type="text"
                        placeholder="Receipt or TID"
                        value={verifiedRef}
                        onChange={(e) => setVerifiedRef(e.target.value)}
                        className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-sm text-ink focus:outline-none focus:bg-card focus:border-ok"
                      />
                    </div>
                  </div>

                  <p className="text-xs text-ink-3">
                    Promised money is not counted until you confirm it.
                  </p>
                </section>

                {/* Primary Approve CTA */}
                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={approving || editableLines.length === 0 || !selectedCustomerId}
                    onClick={handleApproveOrder}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-ok hover:brightness-110 text-white py-4 px-6 text-base font-bold shadow-sm disabled:opacity-50 transition-all cursor-pointer"
                  >
                    <CheckCircle2 className="w-5 h-5" />
                    <span>{approving ? 'Approving...' : 'Approve Order & Update Ledger'}</span>
                  </button>
                  <p className="text-center text-xs text-ink-2">
                    Customer:{' '}
                    <strong className="text-ink">
                      {selectedCustomer ? selectedCustomer.name : 'None selected'}
                    </strong>
                  </p>
                </div>
              </>
            ) : (
              /* Approved State: Stamped Receipt + Outgoing WhatsApp Confirmation Draft */
              <div className="space-y-5 animate-fade-up">
                <Receipt
                  title={`Order #${approvedOrder.id}`}
                  customerName={approvedOrder.customer_name}
                  stamp
                  footer={
                    <div className="space-y-1.5 font-mono text-xs tabular-nums">
                      <div className="flex justify-between">
                        <span className="text-ink-2">Total</span>
                        <span className="font-bold text-ink">
                          {formatPkr(approvedOrder.total_paisa)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-ink-2">Verified paid</span>
                        <span className="font-bold text-ok">
                          {formatPkr(approvedOrder.verified_paid_paisa)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-ink-2">Added to udhaar</span>
                        <span className="font-bold text-warn">
                          {formatPkr(approvedOrder.unpaid_paisa)}
                        </span>
                      </div>
                    </div>
                  }
                >
                  <div className="divide-y divide-dashed divide-line text-xs">
                    {approvedOrder.items.map((item) => (
                      <div key={item.id} className="py-2 flex items-center justify-between gap-2">
                        <div>
                          <p className="font-semibold text-ink">{item.product_name}</p>
                          <p className="font-mono text-[11px] text-ink-3">
                            {formatMilli(item.quantity_milli)} {item.unit}
                          </p>
                        </div>
                        <span className="font-mono font-bold tabular-nums text-ink">
                          {formatPkr(item.line_total_paisa)}
                        </span>
                      </div>
                    ))}
                  </div>
                </Receipt>

                {approvedOrder.confirmation_draft && (
                  <section className="rounded-3xl border border-line bg-wa-bg paper-grain p-5 space-y-4">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-ink">
                          Copyable Customer Receipt Draft
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-2 font-mono text-[11px] tabular-nums">
                        <span className="rounded-lg bg-card border border-line px-2 py-0.5 text-ink whitespace-nowrap">
                          Total {formatPkr(approvedOrder.total_paisa)}
                        </span>
                        <span className="rounded-lg bg-ok-soft border border-ok-line px-2 py-0.5 text-ok whitespace-nowrap">
                          Verified {formatPkr(approvedOrder.verified_paid_paisa)}
                        </span>
                        <span className="rounded-lg bg-warn-soft border border-warn-line px-2 py-0.5 text-warn whitespace-nowrap">
                          Udhaar +{formatPkr(approvedOrder.unpaid_paisa)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="inline-flex rounded-lg bg-paper-2 p-0.5 text-xs font-semibold">
                          <button
                            type="button"
                            onClick={() => setDraftTab('roman_ur')}
                            className={`px-3 py-1 rounded-md transition-colors cursor-pointer ${
                              draftTab === 'roman_ur' ? 'bg-card text-ink shadow-2xs' : 'text-ink-2'
                            }`}
                          >
                            Roman Urdu
                          </button>
                          <button
                            type="button"
                            onClick={() => setDraftTab('en')}
                            className={`px-3 py-1 rounded-md transition-colors cursor-pointer ${
                              draftTab === 'en' ? 'bg-card text-ink shadow-2xs' : 'text-ink-2'
                            }`}
                          >
                            English
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={handleCopyDraft}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-walnut hover:bg-walnut-2 text-gold-soft px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
                        >
                          {copiedDraft ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-gold" />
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
                    </div>

                    <div className="wa-bubble-out border border-ok-line/60 p-4 text-[13px] text-ink leading-6 whitespace-pre-line shadow-2xs">
                      {draftTab === 'roman_ur'
                        ? approvedOrder.confirmation_draft.roman_ur
                        : approvedOrder.confirmation_draft.en}
                    </div>

                    <p className="text-[11px] text-ink-3">
                      Nothing is sent automatically. Copy and paste it into WhatsApp.
                    </p>
                  </section>
                )}
              </div>
            )
          ) : (
            /* Empty / Placeholder Receipt State */
            <div className="rounded-3xl border border-dashed border-line bg-card/60 p-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-paper-2 border border-line flex items-center justify-center mx-auto text-ink-3">
                <ReceiptText className="w-5 h-5" />
              </div>
              <div>
                <p className="font-display text-base font-semibold text-ink">
                  Your bill will appear here
                </p>
                <p className="mt-1 text-xs text-ink-3">
                  Select a sample chip or paste a customer message and click Analyze Message.
                </p>
              </div>
              <div className="space-y-2 pt-2 opacity-60" aria-hidden="true">
                <div className="h-3 rounded-full bg-paper-2 w-3/4 mx-auto" />
                <div className="h-3 rounded-full bg-paper-2 w-1/2 mx-auto" />
                <div className="h-3 rounded-full bg-paper-2 w-2/3 mx-auto" />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

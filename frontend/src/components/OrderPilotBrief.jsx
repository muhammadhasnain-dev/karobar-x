import {
  ClipboardCheck,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ShieldAlert,
  Info,
} from 'lucide-react';
import { formatPkr, rupeesInputToPaisa } from '../utils/format';

const INTENT_LABELS = {
  create_order: 'New Order',
  record_payment: 'Payment Claim',
  query_business: 'Shop Query',
  unclear: 'Needs Details',
};

/**
 * Natural, shopkeeper-friendly OrderPilot summary card.
 * Highlights what was understood, flags anything missing or unconfirmed,
 * and suggests a clear next step in plain language.
 * Uses backend-provided numbers only.
 */
export default function OrderPilotBrief({
  result,
  selectedCustomer,
  editableLines = [],
  unresolvedItems = [],
  linesModified = false,
  verifiedAmountRupees = '',
  approvedOrder = null,
  claimRecorded = null,
  onUsePromisedAsVerified,
  onUseClaimedAsVerified,
}) {
  if (!result?.parsed) return null;

  const { parsed, proposed_order: proposedOrder, guard, clarification } = result;
  const intent = parsed.intent;

  const findings = [];
  const flags = [];
  let nextAction = '';
  let quickAction = null;

  if (approvedOrder) {
    findings.push(
      `Order #${approvedOrder.id} is saved for ${approvedOrder.customer_name} — ${formatPkr(
        approvedOrder.total_paisa
      )} total, ${formatPkr(approvedOrder.verified_paid_paisa)} received, and ${formatPkr(
        approvedOrder.unpaid_paisa
      )} added to udhaar.`
    );
    nextAction =
      'Copy the receipt draft on the right to share on WhatsApp, or start a new message.';
  } else if (intent === 'create_order') {
    const lineCount = editableLines.length;
    const customerLabel = selectedCustomer ? selectedCustomer.name : 'this customer';

    if (lineCount > 0) {
      const totalPhrase = linesModified
        ? 'total updates when you approve'
        : `${formatPkr(proposedOrder?.total_paisa || 0)} from your shop rates`;
      findings.push(
        `Ready to bill ${lineCount} item${
          lineCount === 1 ? '' : 's'
        } for ${customerLabel} — ${totalPhrase}.`
      );
    } else {
      findings.push(
        'This looks like an order, though none of the items matched your shop list yet.'
      );
    }

    if (!selectedCustomer) {
      flags.push({
        tone: 'warn',
        text: 'Pick a customer above so we can check their udhaar limit before approving.',
      });
    }

    if (unresolvedItems.length > 0) {
      const unitMismatchCount = unresolvedItems.filter((u) => u.reason === 'unit_mismatch').length;
      flags.push({
        tone: 'warn',
        text:
          unitMismatchCount > 0
            ? `${unresolvedItems.length} item${
                unresolvedItems.length === 1 ? '' : 's'
              } used a different unit. Pick the right shop item or confirm the unit below.`
            : `${unresolvedItems.length} item${
                unresolvedItems.length === 1 ? '' : 's'
              } could not be matched clearly. Choose from the suggestions below.`,
      });
    }

    const lowStockLines = editableLines.filter((l) => !l.stock_ok);
    if (lowStockLines.length > 0) {
      flags.push({
        tone: 'danger',
        text: `Not enough stock for ${lowStockLines
          .map((l) => l.product_name)
          .join(', ')}. Lower the quantity or restock before approving.`,
      });
    }

    const promisedPaisa = proposedOrder?.promised_payment_paisa ?? null;
    const verifiedPaisa = rupeesInputToPaisa(verifiedAmountRupees);
    if (promisedPaisa !== null && promisedPaisa > 0 && verifiedPaisa === 0) {
      flags.push({
        tone: 'warn',
        text: `The customer mentioned paying ${formatPkr(
          promisedPaisa
        )}. Double-check you received it before counting it.`,
      });
      if (onUsePromisedAsVerified) {
        quickAction = {
          label: `Count ${formatPkr(promisedPaisa)} as received`,
          onClick: onUsePromisedAsVerified,
        };
      }
    } else if (verifiedPaisa > 0) {
      findings.push(
        `${formatPkr(verifiedPaisa)} marked as received and ready to record.`
      );
    }

    if (guard?.level === 'over_limit') {
      flags.push({
        tone: 'danger',
        text: `This order takes the balance to ${formatPkr(
          guard.balance_after_paisa
        )}, above the ${formatPkr(
          guard.credit_limit_paisa
        )} limit. Consider asking for partial cash.`,
      });
    } else if (guard?.level === 'warning') {
      flags.push({
        tone: 'warn',
        text: `Balance is getting close to the ${formatPkr(
          guard.credit_limit_paisa
        )} udhaar limit.`,
      });
    }

    if (clarification?.needed) {
      nextAction =
        'Enter the customer’s confirmed quantity or unit below and re-run.';
    } else if (unresolvedItems.length > 0) {
      nextAction =
        'Select the matching products below to add them to the bill.';
    } else if (lowStockLines.length > 0) {
      nextAction =
        'Adjust the low-stock item quantities in the bill before approving.';
    } else if (!selectedCustomer) {
      nextAction = 'Select a customer account at the top to approve this order.';
    } else if (promisedPaisa !== null && promisedPaisa > 0 && verifiedPaisa === 0) {
      nextAction = `Check if you received the ${formatPkr(
        promisedPaisa
      )}, then tap Approve Order.`;
    } else {
      nextAction = 'Review the bill on the right and tap Approve Order when ready.';
    }
  } else if (intent === 'record_payment') {
    const pay = parsed.payment;
    if (claimRecorded) {
      findings.push(
        `Recorded ${formatPkr(claimRecorded.amount_paisa)} via ${
          claimRecorded.method
        } and updated the customer’s khata.`
      );
      nextAction = 'Check Udhaar Ledger to see the new balance, or start a new message.';
    } else {
      findings.push(
        `Customer says they sent${
          pay?.claimed_amount ? ` Rs ${pay.claimed_amount}` : ' a payment'
        }${pay?.method ? ` via ${pay.method}` : ''}${
          pay?.reference ? ` (Ref ${pay.reference})` : ''
        }.`
      );
      flags.push({
        tone: 'warn',
        text: 'Nothing is credited yet. Check your cash or JazzCash/Easypaisa SMS before confirming.',
      });
      if (!selectedCustomer) {
        flags.push({
          tone: 'warn',
          text: 'Select the customer above so this repayment goes to the right account.',
        });
      }
      if (pay?.claimed_amount && onUseClaimedAsVerified && !verifiedAmountRupees) {
        quickAction = {
          label: `Fill in Rs ${pay.claimed_amount}`,
          onClick: onUseClaimedAsVerified,
        };
      }
      nextAction = 'Enter the amount you received and tap Confirm Payment.';
    }
  } else if (intent === 'query_business') {
    findings.push('Pulled live numbers from your shop records below.');
    nextAction = 'Review the result below, or paste a customer order message.';
  } else {
    findings.push('Could not spot a clear order or payment in this message.');
    flags.push({
      tone: 'warn',
      text: 'Nothing was saved. Item names and quantities (like 2 kilo cheeni) are needed to draft a bill.',
    });
    nextAction = 'Ask the customer for item names and quantities, or type their reply below.';
  }

  return (
    <section
      aria-label="OrderPilot summary"
      className="rounded-3xl bg-card border border-line p-4 sm:p-5 shadow-2xs space-y-3 animate-fade-up"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-brand-soft text-brand flex items-center justify-center shrink-0">
            <ClipboardCheck className="w-4 h-4" strokeWidth={1.85} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-ink leading-tight">OrderPilot Summary</h3>
            <p className="text-[11px] text-ink-3">Quick check before you approve</p>
          </div>
        </div>

        <span className="rounded-full border border-line bg-paper px-2.5 py-0.5 text-[11px] font-semibold text-ink-2">
          {approvedOrder ? 'Approved' : INTENT_LABELS[intent] || 'Order'}
        </span>
      </div>

      {/* Findings */}
      <div className="space-y-1.5">
        {findings.map((text, idx) => (
          <div key={idx} className="flex items-start gap-2 text-xs sm:text-sm text-ink">
            <CheckCircle2 className="w-4 h-4 text-ok shrink-0 mt-0.5" strokeWidth={1.85} />
            <span>{text}</span>
          </div>
        ))}
      </div>

      {/* Flags / Attention Items */}
      {flags.length > 0 && (
        <div className="space-y-1.5 pt-0.5">
          {flags.map((flag, idx) => {
            const isDanger = flag.tone === 'danger';
            return (
              <div
                key={idx}
                className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
                  isDanger
                    ? 'border-danger-line bg-danger-soft text-danger'
                    : 'border-warn-line bg-warn-soft text-warn'
                }`}
              >
                {isDanger ? (
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.85} />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.85} />
                )}
                <span>{flag.text}</span>
              </div>
            );
          })}
        </div>
      )}

      {/* Recommended Next Action */}
      <div className="pt-2.5 border-t border-line/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-start gap-2 text-xs text-ink-2">
          <Info className="w-3.5 h-3.5 text-brand shrink-0 mt-0.5" strokeWidth={2} />
          <span>
            <strong className="text-ink">Next:</strong> {nextAction}
          </span>
        </div>

        {quickAction && (
          <button
            type="button"
            onClick={quickAction.onClick}
            className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-brand-soft hover:bg-brand text-brand hover:text-white px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
          >
            <span>{quickAction.label}</span>
            <ArrowRight className="w-3.5 h-3.5" strokeWidth={2} />
          </button>
        )}
      </div>
    </section>
  );
}

import {
  ClipboardCheck,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ShieldAlert,
  Info,
} from 'lucide-react';
import { formatPkr, rupeesInputToPaisa } from '../utils/format';

/**
 * Proactive, value-focused OrderPilot assistant summary.
 * Dynamically synthesizes key findings, missing/unverified flags, and concrete
 * next actions whenever new input, customer context, or verification state updates.
 * Uses backend-provided numbers only (zero client-side price/total arithmetic).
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
  const engineLabel =
    parsed.meta?.ai_mode === 'bedrock' ? 'Amazon Bedrock' : 'Local fallback';

  const findings = [];
  const flags = [];
  let nextAction = '';
  let quickAction = null;

  if (approvedOrder) {
    findings.push(
      `Order #${approvedOrder.id} is approved for ${approvedOrder.customer_name}. Total bill is ${formatPkr(
        approvedOrder.total_paisa
      )}, with ${formatPkr(approvedOrder.verified_paid_paisa)} verified paid and ${formatPkr(
        approvedOrder.unpaid_paisa
      )} posted to udhaar.`
    );
    nextAction =
      'Copy the templated Roman Urdu or English confirmation draft on the right and paste it into WhatsApp, or click New Message for the next customer.';
  } else if (intent === 'create_order') {
    const lineCount = editableLines.length;
    const customerLabel = selectedCustomer ? selectedCustomer.name : 'no selected customer';

    if (lineCount > 0) {
      const totalPhrase = linesModified
        ? 'total will be recalculated on approval'
        : `server-priced at ${formatPkr(proposedOrder?.total_paisa || 0)}`;
      findings.push(
        `Matched ${lineCount} catalog item${lineCount === 1 ? '' : 's'} for ${customerLabel} (${totalPhrase}) via ${engineLabel}.`
      );
    } else {
      findings.push(
        `Detected an order request in ${parsed.language}, but no items are matched to catalog products yet.`
      );
    }

    if (!selectedCustomer) {
      flags.push({
        tone: 'warn',
        text: 'No customer account selected. Choose a customer above to evaluate UdhaarGuard and unlock approval.',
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
              } flagged (${unitMismatchCount} unit mismatch). Confirm the right shop unit or pick a candidate below.`
            : `${unresolvedItems.length} item${
                unresolvedItems.length === 1 ? '' : 's'
              } could not be matched confidently. Select from the closest catalog candidates below.`,
      });
    }

    const lowStockLines = editableLines.filter((l) => !l.stock_ok);
    if (lowStockLines.length > 0) {
      flags.push({
        tone: 'danger',
        text: `${lowStockLines.length} item${
          lowStockLines.length === 1 ? '' : 's'
        } exceed available stock (${lowStockLines
          .map((l) => l.product_name)
          .join(', ')}). Reduce quantity or restock before approving.`,
      });
    }

    const promisedPaisa = proposedOrder?.promised_payment_paisa ?? null;
    const verifiedPaisa = rupeesInputToPaisa(verifiedAmountRupees);
    if (promisedPaisa !== null && promisedPaisa > 0 && verifiedPaisa === 0) {
      flags.push({
        tone: 'warn',
        text: `Customer promised ${formatPkr(
          promisedPaisa
        )}, which stays unverified until you confirm receipt.`,
      });
      if (onUsePromisedAsVerified) {
        quickAction = {
          label: `Apply promised ${formatPkr(promisedPaisa)} as verified`,
          onClick: onUsePromisedAsVerified,
        };
      }
    } else if (verifiedPaisa > 0) {
      findings.push(
        `Verified payment of ${formatPkr(verifiedPaisa)} is ready to be recorded on approval.`
      );
    }

    if (guard?.level === 'over_limit') {
      flags.push({
        tone: 'danger',
        text: `UdhaarGuard flagged an over-limit balance (${formatPkr(
          guard.balance_after_paisa
        )} vs ${formatPkr(guard.credit_limit_paisa)} limit). Consider requesting partial cash before approving.`,
      });
    } else if (guard?.level === 'warning') {
      flags.push({
        tone: 'warn',
        text: `Customer is approaching their ${formatPkr(
          guard.credit_limit_paisa
        )} credit limit. Confirm repayment terms before approving.`,
      });
    }

    if (clarification?.needed) {
      nextAction =
        'Reply in the Clarification card below with the customer’s confirmed quantity or unit, then click Re-run with Answer.';
    } else if (unresolvedItems.length > 0) {
      nextAction =
        'Pick the matching product candidates below so all ordered items are added to the bill.';
    } else if (lowStockLines.length > 0) {
      nextAction =
        'Adjust the highlighted item quantities in the bill preview so they fit available stock before approving.';
    } else if (!selectedCustomer) {
      nextAction = 'Select or add a customer account at the top to enable order approval.';
    } else if (promisedPaisa !== null && promisedPaisa > 0 && verifiedPaisa === 0) {
      nextAction =
        'Confirm whether you received the promised amount in the Payment Verification panel, then click Approve Order & Update Ledger.';
    } else {
      nextAction =
        'Review the highlighted evidence and receipt lines, then click Approve Order & Update Ledger.';
    }
  } else if (intent === 'record_payment') {
    const pay = parsed.payment;
    if (claimRecorded) {
      findings.push(
        `Verified repayment of ${formatPkr(claimRecorded.amount_paisa)} via ${
          claimRecorded.method
        } has been posted to the customer's ledger.`
      );
      nextAction =
        'Open Udhaar Ledger to view the updated balance, or click New Message to process another customer.';
    } else {
      findings.push(
        `Detected an unverified payment claim${
          pay?.claimed_amount ? ` of Rs ${pay.claimed_amount}` : ''
        }${pay?.method ? ` via ${pay.method}` : ''}${
          pay?.reference ? ` (Ref: ${pay.reference})` : ''
        }.`
      );
      flags.push({
        tone: 'warn',
        text: 'Customer payment claims never update the khata automatically. Check your cash drawer or JazzCash/Easypaisa SMS first.',
      });
      if (!selectedCustomer) {
        flags.push({
          tone: 'warn',
          text: 'Select the customer account above so this repayment credits the right ledger.',
        });
      }
      if (pay?.claimed_amount && onUseClaimedAsVerified && !verifiedAmountRupees) {
        quickAction = {
          label: `Prefill claimed Rs ${pay.claimed_amount}`,
          onClick: onUseClaimedAsVerified,
        };
      }
      nextAction =
        'Enter the verified amount you actually received, confirm the method and reference, and click Confirm Payment.';
    }
  } else if (intent === 'query_business') {
    findings.push(
      `Executed read-only shop query (${(result.query_result?.query_type || 'business_query').replaceAll(
        '_',
        ' '
      )}) directly against your database.`
    );
    nextAction =
      'Review the query result below, or paste a customer order message to create a new bill.';
  } else {
    findings.push(
      'OrderPilot could not identify a clear order, payment claim, or shop query in this message.'
    );
    flags.push({
      tone: 'warn',
      text: 'No database changes were made. Specific item names and quantities (for example, 2 kilo cheeni) are needed to draft a bill.',
    });
    nextAction =
      'Ask the customer to confirm the item names and quantities, or enter their reply in the Clarification box below.';
  }

  return (
    <section
      aria-label="OrderPilot analysis brief"
      className="rounded-3xl bg-card border border-line p-4 sm:p-5 shadow-2xs space-y-3 animate-fade-up"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-brand-soft text-brand flex items-center justify-center shrink-0">
            <ClipboardCheck className="w-4 h-4" strokeWidth={1.85} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-ink leading-tight">OrderPilot Brief</h3>
            <p className="text-[11px] text-ink-3">
              Key findings, verification checks, and recommended next step
            </p>
          </div>
        </div>

        <span className="rounded-full border border-line bg-paper px-2.5 py-0.5 text-[11px] font-semibold text-ink-2">
          {approvedOrder ? 'Completed' : intent.replace('_', ' ')}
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
        <div className="space-y-1.5 pt-1">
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
            <strong className="text-ink">Next step:</strong> {nextAction}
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

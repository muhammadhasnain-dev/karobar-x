import { Check, AlertTriangle, Cpu } from 'lucide-react';

/**
 * Proof-of-AI strip reading from either parsed.meta (Copilot) or /health ai (Dashboard).
 */
export default function ProofOfAIStrip({ meta, healthAi, className = '' }) {
  if (!meta && !healthAi) return null;

  const isBedrock = meta ? meta.ai_mode === 'bedrock' : healthAi?.mode === 'bedrock';
  const modelId = meta ? meta.model_id : healthAi?.model_id;
  const latencyMs = meta?.latency_ms;
  const fallbackReason =
    meta?.fallback_reason ||
    (!healthAi?.configured ? 'Bedrock keys not configured' : 'Fallback active');

  if (isBedrock) {
    return (
      <div
        className={`inline-flex flex-wrap items-center gap-2 rounded-full border border-ok-line bg-ok-soft px-3.5 py-1.5 text-xs font-semibold text-ok ${className}`}
      >
        <span className="relative flex h-2 w-2">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-ok opacity-60" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-ok" />
        </span>
        <Check className="w-3.5 h-3.5 shrink-0" />
        <span>
          Amazon Bedrock · {modelId || 'Bedrock Model'}
          {latencyMs !== undefined && latencyMs !== null ? ` · ${latencyMs} ms` : ''}
        </span>
      </div>
    );
  }

  return (
    <div
      className={`inline-flex flex-wrap items-center gap-2 rounded-full border border-warn-line bg-warn-soft px-3.5 py-1.5 text-xs font-semibold text-warn ${className}`}
    >
      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
      <Cpu className="w-3.5 h-3.5 shrink-0" />
      <span>
        Local fallback · {fallbackReason}
        {latencyMs !== undefined && latencyMs !== null ? ` · ${latencyMs} ms` : ''}
      </span>
    </div>
  );
}

import { Cpu, CheckCircle2, AlertTriangle } from 'lucide-react';

/**
 * Proof-of-AI strip reading from either parsed.meta (Copilot) or /health ai (Dashboard).
 * Green for Amazon Bedrock, Amber for Local fallback.
 */
export default function ProofOfAIStrip({ meta, healthAi, className = '' }) {
  if (!meta && !healthAi) return null;

  const isBedrock = meta ? meta.ai_mode === 'bedrock' : healthAi?.mode === 'bedrock';
  const modelId = meta ? meta.model_id : healthAi?.model_id;
  const latencyMs = meta?.latency_ms;
  const fallbackReason = meta?.fallback_reason || (!healthAi?.configured ? 'Bedrock keys not configured' : 'Fallback active');

  if (isBedrock) {
    return (
      <div
        className={`inline-flex flex-wrap items-center gap-2 rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] px-3.5 py-2 text-xs font-medium text-[#065F46] ${className}`}
      >
        <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" />
        <span className="font-semibold">
          AI: Amazon Bedrock - {modelId || 'Bedrock Model'}
          {latencyMs !== undefined && latencyMs !== null ? ` - ${latencyMs} ms` : ''}
        </span>
      </div>
    );
  }

  return (
    <div
      className={`inline-flex flex-wrap items-center gap-2 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2 text-xs font-medium text-[#92400E] ${className}`}
    >
      <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0" />
      <Cpu className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
      <span className="font-semibold">
        AI: Local fallback - {fallbackReason}
        {latencyMs !== undefined && latencyMs !== null ? ` (${latencyMs} ms)` : ''}
      </span>
    </div>
  );
}

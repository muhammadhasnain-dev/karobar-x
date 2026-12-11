import { useState } from 'react';
import { Check, Cpu, ChevronDown, ChevronUp } from 'lucide-react';

/**
 * Clean Proof-of-AI indicator with collapsible "AI Telemetry" toggle.
 * Keeps raw fallback/model strings out of primary cards while letting judges
 * inspect model ID, latency, and mode on demand.
 */
export default function ProofOfAIStrip({ meta, healthAi, className = '' }) {
  const [showTelemetry, setShowTelemetry] = useState(false);

  if (!meta && !healthAi) return null;

  const isBedrock = meta ? meta.ai_mode === 'bedrock' : healthAi?.mode === 'bedrock';
  const modelId = meta ? meta.model_id : healthAi?.model_id;
  const latencyMs = meta?.latency_ms;
  const fallbackReason =
    meta?.fallback_reason ||
    (!healthAi?.configured ? 'Bedrock keys not configured' : 'Local fallback active');

  return (
    <div className={`inline-flex flex-col items-start gap-1.5 ${className}`}>
      <div className="inline-flex flex-wrap items-center gap-2">
        {isBedrock ? (
          <div className="inline-flex items-center gap-2 rounded-full border border-ok-line bg-ok-soft px-3 py-1 text-xs font-semibold text-ok">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-ok opacity-60" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-ok" />
            </span>
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>Amazon Bedrock</span>
          </div>
        ) : (
          <div className="inline-flex items-center gap-2 rounded-full border border-line bg-paper-2 px-3 py-1 text-xs font-semibold text-ink-2">
            <Cpu className="w-3.5 h-3.5 shrink-0 text-ink-3" />
            <span>Local Parser</span>
          </div>
        )}

        <button
          type="button"
          onClick={() => setShowTelemetry((v) => !v)}
          className="inline-flex items-center gap-1 rounded-full border border-line bg-card/90 hover:bg-paper-2 px-2.5 py-1 text-[11px] font-medium text-ink-2 transition-colors cursor-pointer"
          aria-expanded={showTelemetry}
        >
          <span>AI Telemetry</span>
          {showTelemetry ? (
            <ChevronUp className="w-3 h-3" />
          ) : (
            <ChevronDown className="w-3 h-3" />
          )}
        </button>
      </div>

      {showTelemetry && (
        <div className="rounded-xl border border-line bg-card px-3 py-2 text-[11px] font-mono text-ink-2 shadow-xs space-y-0.5 animate-fade-up">
          <div>
            <span className="text-ink-3">Mode:</span>{' '}
            <strong className="text-ink">{isBedrock ? 'bedrock' : 'local_fallback'}</strong>
          </div>
          {modelId && (
            <div>
              <span className="text-ink-3">Model:</span>{' '}
              <strong className="text-ink">{modelId}</strong>
            </div>
          )}
          {latencyMs !== undefined && latencyMs !== null && (
            <div>
              <span className="text-ink-3">Latency:</span>{' '}
              <strong className="text-ink">{latencyMs} ms</strong>
            </div>
          )}
          {!isBedrock && fallbackReason && (
            <div>
              <span className="text-ink-3">Note:</span>{' '}
              <span className="text-ink-2">{fallbackReason}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

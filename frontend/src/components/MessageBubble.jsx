import ProofOfAIStrip from './ProofOfAIStrip';

export const EVIDENCE_PALETTE = [
  { bg: 'bg-[#E7ECFB]', border: 'border-[#9FB3EE]', text: 'text-[#1B318A]', dot: 'bg-[#2541B2]' },
  { bg: 'bg-[#E3F4E8]', border: 'border-[#A7DDB7]', text: 'text-[#15803D]', dot: 'bg-[#15803D]' },
  { bg: 'bg-[#FDF0DC]', border: 'border-[#F2C98A]', text: 'text-[#B45309]', dot: 'bg-[#D9A441]' },
  { bg: 'bg-[#F9E4EC]', border: 'border-[#E7A8C1]', text: 'text-[#9D174D]', dot: 'bg-[#BE185D]' },
  { bg: 'bg-[#E4F2F0]', border: 'border-[#99D2CA]', text: 'text-[#0F766E]', dot: 'bg-[#0F766E]' },
];

export default function MessageBubble({
  text,
  lines = [],
  unresolved = [],
  hoveredIndex,
  onHoverIndex,
  scanning = false,
  meta,
}) {
  if (!text) return null;

  const ranges = [];
  const lowerOriginal = text.toLowerCase();

  if (!scanning) {
    lines.forEach((line, idx) => {
      const src = (line.source_text || '').trim();
      if (!src) return;
      const start = lowerOriginal.indexOf(src.toLowerCase());
      if (start === -1) return;
      const end = start + src.length;
      const overlaps = ranges.some((r) => !(end <= r.start || start >= r.end));
      if (!overlaps) {
        ranges.push({ start, end, kind: 'matched', idx });
      }
    });

    unresolved.forEach((item, uIdx) => {
      const src = (item.source_text || '').trim();
      if (!src) return;
      const start = lowerOriginal.indexOf(src.toLowerCase());
      if (start === -1) return;
      const end = start + src.length;
      const overlaps = ranges.some((r) => !(end <= r.start || start >= r.end));
      if (!overlaps) {
        ranges.push({
          start,
          end,
          kind: 'unresolved',
          idx: uIdx,
          message: item.message,
        });
      }
    });
  }

  ranges.sort((a, b) => a.start - b.start);

  const segments = [];
  let cursor = 0;
  for (const r of ranges) {
    if (r.start > cursor) {
      segments.push({ text: text.slice(cursor, r.start), range: null });
    }
    segments.push({ text: text.slice(r.start, r.end), range: r });
    cursor = r.end;
  }
  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), range: null });
  }

  return (
    <section className="rounded-3xl border border-line bg-wa-bg paper-grain overflow-hidden animate-fade-up">
      <div className="px-4 py-3 border-b border-line/80 bg-card/85 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-ink-2">
          Customer message · WhatsApp paste
        </span>
        <ProofOfAIStrip meta={meta} />
      </div>

      <div className="p-4 sm:p-5">
        <div className="relative wa-bubble-in border border-line/80 p-4 shadow-2xs overflow-hidden max-w-2xl">
          {scanning && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 left-0 w-1/2 animate-scan"
              style={{
                background:
                  'linear-gradient(90deg, transparent, rgba(37, 65, 178, 0.18), transparent)',
              }}
            />
          )}

          <p
            dir="auto"
            className="relative font-urdu text-base text-ink leading-relaxed"
          >
            {scanning
              ? text
              : segments.map((seg, i) => {
                  if (!seg.range) {
                    return <span key={i}>{seg.text}</span>;
                  }
                  if (seg.range.kind === 'unresolved') {
                    return (
                      <mark
                        key={i}
                        title={seg.range.message}
                        style={{ animationDelay: `${seg.range.idx * 120}ms` }}
                        className="animate-highlight-in inline-block rounded px-1.5 py-0.5 mx-0.5 border-b-2 border-dashed border-warn bg-warn-soft text-warn font-medium"
                      >
                        {seg.text}
                      </mark>
                    );
                  }
                  const color = EVIDENCE_PALETTE[seg.range.idx % EVIDENCE_PALETTE.length];
                  const isHovered = hoveredIndex === seg.range.idx;
                  const isDimmed = hoveredIndex !== null && hoveredIndex !== seg.range.idx;
                  return (
                    <mark
                      key={i}
                      onMouseEnter={() => onHoverIndex && onHoverIndex(seg.range.idx)}
                      onMouseLeave={() => onHoverIndex && onHoverIndex(null)}
                      style={{ animationDelay: `${seg.range.idx * 120}ms` }}
                      className={`animate-highlight-in inline-block cursor-pointer rounded-md px-1.5 py-0.5 mx-0.5 border transition-all duration-150 ${color.bg} ${color.border} ${color.text} ${
                        isHovered ? 'ring-2 ring-brand/40 font-semibold scale-[1.02]' : ''
                      } ${isDimmed ? 'opacity-45' : 'opacity-100'}`}
                    >
                      {seg.text}
                    </mark>
                  );
                })}
          </p>

          <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-ink-3">
            {scanning ? (
              <span className="inline-flex items-center gap-2 font-medium text-brand">
                <span className="w-2 h-2 rounded-full bg-brand animate-pulse" />
                Amazon Bedrock is reading the message...
              </span>
            ) : (
              <span>Hover highlighted words to verify matched bill lines</span>
            )}
            {meta?.latency_ms !== undefined && meta?.latency_ms !== null && !scanning && (
              <span className="font-mono tabular-nums">{meta.latency_ms} ms</span>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

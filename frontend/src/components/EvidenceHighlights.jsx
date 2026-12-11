import { Eye } from 'lucide-react';

export const EVIDENCE_PALETTE = [
  { bg: 'bg-[#DBEAFE]', border: 'border-[#93C5FD]', text: 'text-[#1E3A8A]', dot: 'bg-[#2563EB]' },
  { bg: 'bg-[#D1FAE5]', border: 'border-[#6EE7B7]', text: 'text-[#065F46]', dot: 'bg-[#059669]' },
  { bg: 'bg-[#FEF3C7]', border: 'border-[#FCD34D]', text: 'text-[#92400E]', dot: 'bg-[#D97706]' },
  { bg: 'bg-[#FCE7F3]', border: 'border-[#F9A8D4]', text: 'text-[#831843]', dot: 'bg-[#DB2777]' },
  { bg: 'bg-[#E0E7FF]', border: 'border-[#A5B4FC]', text: 'text-[#312E81]', dot: 'bg-[#4F46E5]' },
];

/**
 * Splits originalText into plain segments and highlighted source_text spans.
 * Hovering a span emphasizes the corresponding line item (and vice versa).
 */
export default function EvidenceHighlights({
  originalText,
  lines,
  hoveredIndex,
  onHoverIndex,
}) {
  if (!originalText) return null;

  // Build non-overlapping highlight ranges from each line's source_text
  const ranges = [];
  const lowerOriginal = originalText.toLowerCase();

  lines.forEach((line, idx) => {
    const src = (line.source_text || '').trim();
    if (!src) return;
    const start = lowerOriginal.indexOf(src.toLowerCase());
    if (start === -1) return;
    const end = start + src.length;
    const overlaps = ranges.some((r) => !(end <= r.start || start >= r.end));
    if (!overlaps) {
      ranges.push({ start, end, idx });
    }
  });

  ranges.sort((a, b) => a.start - b.start);

  const segments = [];
  let cursor = 0;
  for (const r of ranges) {
    if (r.start > cursor) {
      segments.push({ text: originalText.slice(cursor, r.start), idx: null });
    }
    segments.push({ text: originalText.slice(r.start, r.end), idx: r.idx });
    cursor = r.end;
  }
  if (cursor < originalText.length) {
    segments.push({ text: originalText.slice(cursor), idx: null });
  }

  return (
    <div className="rounded-2xl bg-[#FFFFFF] border border-[#E6E4DD] p-4 animate-fade-up">
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#57534E]">
          <Eye className="w-3.5 h-3.5 text-[#0F4C5C]" />
          <span>Evidence Highlights</span>
        </div>
        <span className="text-[11px] text-[#78716C]">
          Hover any item to check the exact words extracted by AI
        </span>
      </div>

      <p
        dir="auto"
        className="font-urdu text-base leading-relaxed text-[#18181B] bg-[#FAF9F6] rounded-xl p-3.5 border border-[#EFECE6]"
      >
        {segments.map((seg, i) => {
          if (seg.idx === null) {
            return <span key={i}>{seg.text}</span>;
          }
          const color = EVIDENCE_PALETTE[seg.idx % EVIDENCE_PALETTE.length];
          const isHovered = hoveredIndex === seg.idx;
          const isDimmed = hoveredIndex !== null && hoveredIndex !== seg.idx;
          return (
            <mark
              key={i}
              onMouseEnter={() => onHoverIndex(seg.idx)}
              onMouseLeave={() => onHoverIndex(null)}
              className={`cursor-pointer rounded-md px-1.5 py-0.5 mx-0.5 border transition-all duration-150 ${color.bg} ${color.border} ${color.text} ${
                isHovered ? 'ring-2 ring-[#18181B]/30 font-semibold scale-[1.02]' : ''
              } ${isDimmed ? 'opacity-45' : 'opacity-100'}`}
            >
              {seg.text}
            </mark>
          );
        })}
      </p>
    </div>
  );
}

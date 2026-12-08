// Typographic book covers for the dashboard, BookManagementDialog & co.
// Five treatments, all CSS, no image assets. Lora serif for titles.
// Treatment + palette are derived deterministically from book.id,
// so the same book always gets the same cover.

import React from 'react';

export type CoverTreatment = 'modern' | 'penguin' | 'striped' | 'initial' | 'gradient';

export interface CoverBook {
  id: string;
  title: string;
  author?: string;
  treatment?: CoverTreatment;
  palette?: number;
}

interface BookCoverProps {
  book: CoverBook;
  className?: string;
}

// [bg, accent, text, label]
const COVER_PALETTES: ReadonlyArray<readonly [string, string, string, string]> = [
  ['#8b5cf6', '#3eddc8', '#fdfbf7', 'rgba(253,251,247,.7)'],   // violet
  ['#1a534e', '#3eddc8', '#edfcf9', 'rgba(237,252,249,.7)'],   // deep mint
  ['#ff8c42', '#1a534e', '#1a1815', 'rgba(26,24,21,.6)'],      // orange
  ['#f5f2eb', '#8b5cf6', '#262626', 'rgba(38,38,38,.55)'],     // cream
  ['#06b6d4', '#fdfbf7', '#fdfbf7', 'rgba(253,251,247,.7)'],   // cyan
  ['#7c3aed', '#ff8c42', '#fdfbf7', 'rgba(253,251,247,.7)'],   // deep violet
  ['#1a1815', '#3eddc8', '#fdfbf7', 'rgba(253,251,247,.55)'],  // ink
];

const TREATMENT_CYCLE: CoverTreatment[] = ['modern', 'penguin', 'striped', 'initial'];

// Stable hash: same id ⇒ same treatment & palette
function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function resolveTreatment(book: CoverBook): CoverTreatment {
  if (book.treatment) return book.treatment;
  return TREATMENT_CYCLE[hashString(book.id) % TREATMENT_CYCLE.length];
}

function resolvePalette(book: CoverBook): number {
  if (typeof book.palette === 'number') return book.palette;
  return hashString(book.id + '|p') % COVER_PALETTES.length;
}

// Treatment 1 — Modern Publisher (centered serif title, small ornament)
function CoverModern({ title, author, palette }: { title: string; author?: string; palette: number }) {
  const [bg, accent, text, label] = COVER_PALETTES[palette % COVER_PALETTES.length];
  return (
    <div style={{ position: 'absolute', inset: 0, background: bg, borderRadius: 4, padding: '14% 12% 12%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', boxShadow: '0 8px 24px -8px rgba(0,0,0,.25), inset 0 0 0 1px rgba(255,255,255,.05)', overflow: 'hidden' }}>
      <div style={{ fontFamily: 'Inter, sans-serif', fontSize: 8, fontWeight: 700, letterSpacing: '0.25em', color: label, textTransform: 'uppercase' }}>&nbsp;</div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: '6%' }}>
        <div style={{ width: 24, height: 1, background: accent, opacity: 0.8 }} />
        <div style={{ fontFamily: 'Lora, serif', fontWeight: 500, fontSize: 'clamp(13px, 3.2cqw, 28px)', lineHeight: 1.1, color: text, letterSpacing: '-0.01em', textWrap: 'balance' as React.CSSProperties['textWrap'] }}>{title}</div>
        <div style={{ width: 24, height: 1, background: accent, opacity: 0.8 }} />
      </div>
      {author && (
        <div style={{ fontFamily: 'Lora, serif', fontStyle: 'italic', fontSize: 'clamp(8px, 1.5cqw, 12px)', color: label, textAlign: 'center' }}>{author}</div>
      )}
    </div>
  );
}

// Treatment 2 — Two-tone horizontal split (Penguin-ish)
function CoverPenguin({ title, author, palette }: { title: string; author?: string; palette: number }) {
  const [bg, accent, text, label] = COVER_PALETTES[palette % COVER_PALETTES.length];
  return (
    <div style={{ position: 'absolute', inset: 0, background: bg, borderRadius: 4, display: 'flex', flexDirection: 'column', boxShadow: '0 8px 24px -8px rgba(0,0,0,.25), inset 0 0 0 1px rgba(255,255,255,.05)', overflow: 'hidden' }}>
      <div style={{ flex: '0 0 22%', background: accent }} />
      <div style={{ flex: 1, padding: '10% 12%', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: '8%' }}>
        <div style={{ fontFamily: 'Lora, serif', fontWeight: 500, fontSize: 'clamp(13px, 3.2cqw, 28px)', lineHeight: 1.1, color: text, letterSpacing: '-0.01em', textWrap: 'balance' as React.CSSProperties['textWrap'] }}>{title}</div>
        {author && (
          <div style={{ fontFamily: 'Inter, sans-serif', fontSize: 'clamp(7px, 1.2cqw, 10px)', fontWeight: 600, letterSpacing: '0.18em', textTransform: 'uppercase', color: label }}>{author}</div>
        )}
      </div>
      <div style={{ flex: '0 0 8%', background: accent }} />
    </div>
  );
}

// Treatment 3 — Striped + framed title (linen feel)
function CoverStriped({ title, author, palette }: { title: string; author?: string; palette: number }) {
  const [bg, accent, text, label] = COVER_PALETTES[palette % COVER_PALETTES.length];
  const stripe = `repeating-linear-gradient(-45deg, transparent 0 14px, ${accent}1f 14px 15px)`;
  return (
    <div style={{ position: 'absolute', inset: 0, background: bg, backgroundImage: stripe, borderRadius: 4, padding: '8%', boxShadow: '0 8px 24px -8px rgba(0,0,0,.25), inset 0 0 0 1px rgba(255,255,255,.05)', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: '14%', border: `1px solid ${accent}80`, borderRadius: 2 }} />
      <div style={{ position: 'absolute', inset: '20% 16%', display: 'flex', flexDirection: 'column', justifyContent: 'center', textAlign: 'center', gap: '8%' }}>
        <div style={{ fontFamily: 'Lora, serif', fontWeight: 500, fontStyle: 'italic', fontSize: 'clamp(13px, 3cqw, 24px)', lineHeight: 1.05, color: text, letterSpacing: '-0.01em', textWrap: 'balance' as React.CSSProperties['textWrap'] }}>{title}</div>
        {author && (
          <div style={{ fontFamily: 'Lora, serif', fontSize: 'clamp(8px, 1.4cqw, 11px)', color: label }}>{author}</div>
        )}
      </div>
    </div>
  );
}

// Treatment 4 — Big initial (one huge serif letter)
function CoverInitial({ title, author, palette }: { title: string; author?: string; palette: number }) {
  const [bg, accent, text, label] = COVER_PALETTES[palette % COVER_PALETTES.length];
  const initial = (title || '?').trim().charAt(0).toUpperCase();
  return (
    <div style={{ position: 'absolute', inset: 0, background: bg, borderRadius: 4, padding: '8% 10%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', boxShadow: '0 8px 24px -8px rgba(0,0,0,.25), inset 0 0 0 1px rgba(255,255,255,.05)', overflow: 'hidden' }}>
      <div style={{ fontFamily: 'Inter, sans-serif', fontSize: 'clamp(7px, 1.2cqw, 9px)', fontWeight: 700, letterSpacing: '0.25em', color: label }}>&nbsp;</div>
      <div style={{ fontFamily: 'Lora, serif', fontWeight: 500, fontStyle: 'italic', fontSize: 'clamp(50px, 18cqw, 200px)', lineHeight: 0.85, color: accent, letterSpacing: '-0.04em' }}>{initial}</div>
      <div>
        <div style={{ fontFamily: 'Lora, serif', fontWeight: 500, fontSize: 'clamp(11px, 2.4cqw, 18px)', lineHeight: 1.1, color: text, letterSpacing: '-0.01em', marginBottom: '4%', textWrap: 'balance' as React.CSSProperties['textWrap'] }}>{title}</div>
        {author && (
          <div style={{ fontFamily: 'Lora, serif', fontStyle: 'italic', fontSize: 'clamp(7px, 1.3cqw, 11px)', color: label }}>{author}</div>
        )}
      </div>
    </div>
  );
}

// Treatment 5 — Diagonal gradient
function CoverGradient({ title, author, palette }: { title: string; author?: string; palette: number }) {
  const [from, to] = COVER_PALETTES[palette % COVER_PALETTES.length];
  return (
    <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(135deg, ${from}, ${to})`, borderRadius: 4, padding: '12% 10%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', boxShadow: '0 8px 24px -8px rgba(0,0,0,.25), inset 0 0 0 1px rgba(255,255,255,.05)', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', top: '-30%', right: '-25%', width: '70%', height: '70%', borderRadius: '50%', background: 'rgba(255,255,255,.12)', filter: 'blur(2px)' }} />
      <div style={{ position: 'absolute', bottom: '-40%', left: '-30%', width: '90%', height: '80%', borderRadius: '50%', background: 'rgba(0,0,0,.12)', filter: 'blur(2px)' }} />
      <div style={{ position: 'relative', zIndex: 1 }}>
        <div style={{ fontFamily: 'Lora, serif', fontWeight: 500, fontSize: 'clamp(13px, 3.2cqw, 26px)', lineHeight: 1.05, color: '#fdfbf7', letterSpacing: '-0.02em', marginBottom: '6%', textWrap: 'balance' as React.CSSProperties['textWrap'] }}>{title}</div>
        {author && (
          <div style={{ fontFamily: 'Lora, serif', fontStyle: 'italic', fontSize: 'clamp(8px, 1.4cqw, 11px)', color: 'rgba(253,251,247,.85)' }}>{author}</div>
        )}
      </div>
    </div>
  );
}

const TREATMENT_MAP: Record<CoverTreatment, React.FC<{ title: string; author?: string; palette: number }>> = {
  modern: CoverModern,
  penguin: CoverPenguin,
  striped: CoverStriped,
  initial: CoverInitial,
  gradient: CoverGradient,
};

export function BookCover({ book, className }: BookCoverProps) {
  const treatment = resolveTreatment(book);
  const palette = resolvePalette(book);
  const Treatment = TREATMENT_MAP[treatment];
  return (
    <div className={className} style={{ position: 'relative', width: '100%', height: '100%', containerType: 'inline-size' }}>
      <Treatment title={book.title} author={book.author} palette={palette} />
    </div>
  );
}

export { COVER_PALETTES };

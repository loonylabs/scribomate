'use client';

/**
 * CharacterDataHierarchyTooltip — in-context documentation for the R40
 * 4-level character-data model.
 *
 * Shown in the CharactersCard info-icon so the user can check at a glance
 * where each field lives and who reads it, without leaving the export studio.
 *
 * @since R40 phase 8
 */

import React from 'react';

function Layer({ label, path, note }: { label: string; path: string; note: string }) {
  return (
    <li className="flex items-start gap-1.5">
      <span className="font-mono text-violet-500 dark:text-violet-400 w-5 flex-shrink-0">{label}</span>
      <span className="flex-1">
        <code className="text-text-primary">{path}</code>
        <span className="text-text-muted ml-1">— {note}</span>
      </span>
    </li>
  );
}

type Presence = 'yes' | 'override' | 'canonical' | 'render' | 'variant-def' | 'reserved' | 'via-traits' | 'no';

const PRESENCE_GLYPH: Record<Presence, string> = {
  yes: '✓',
  override: '✓',
  canonical: '✓',
  render: '✓',
  'variant-def': '✓',
  reserved: '✓*',
  'via-traits': '(via)',
  no: '—',
};

const PRESENCE_CLASS: Record<Presence, string> = {
  yes: 'text-emerald-500',
  override: 'text-emerald-500',
  canonical: 'text-emerald-500',
  render: 'text-emerald-500',
  'variant-def': 'text-emerald-500',
  reserved: 'text-amber-500',
  'via-traits': 'text-text-muted italic',
  no: 'text-text-muted',
};

function Cell({ presence }: { presence: Presence }) {
  return (
    <td className={`text-center ${PRESENCE_CLASS[presence]}`}>
      {PRESENCE_GLYPH[presence]}
    </td>
  );
}

interface FieldRow {
  key: string;
  l1: Presence;
  l2: Presence;
  l3: Presence;
  l4: Presence;
  note: string;
}

const IDENTITY_ROWS: FieldRow[] = [
  { key: 'name', l1: 'canonical', l2: 'no', l3: 'no', l4: 'no', note: 'World-only, rename via WorldEditor' },
  { key: 'gender', l1: 'yes', l2: 'override', l3: 'no', l4: 'no', note: 'Identity — wirkt buchweit' },
  { key: 'species', l1: 'yes', l2: 'override', l3: 'no', l4: 'no', note: 'Identity' },
  { key: 'description', l1: 'yes', l2: 'override', l3: 'no', l4: 'no', note: 'Identity' },
  { key: 'isProtagonist', l1: 'yes', l2: 'override', l3: 'no', l4: 'no', note: 'Identity' },
  { key: 'role', l1: 'yes', l2: 'override', l3: 'no', l4: 'no', note: 'Identity' },
  { key: 'traits[]', l1: 'yes', l2: 'override', l3: 'no', l4: 'no', note: 'Tag-Liste (strukturiert)' },
  { key: 'personality', l1: 'via-traits', l2: 'override', l3: 'no', l4: 'no', note: 'Prose — nicht variant-scoped' },
];

const APPEARANCE_ROWS: FieldRow[] = [
  { key: 'age', l1: 'yes', l2: 'override', l3: 'override', l4: 'no', note: 'Appearance — variant-scopable' },
  { key: 'appearance', l1: 'yes', l2: 'override', l3: 'override', l4: 'no', note: 'Physical features' },
  { key: 'clothing', l1: 'yes', l2: 'override', l3: 'override', l4: 'no', note: 'What they wear' },
  { key: 'distinctiveFeatures', l1: 'yes', l2: 'override', l3: 'override', l4: 'no', note: 'Marks, accessories' },
  { key: 'bodyType', l1: 'yes', l2: 'override', l3: 'override', l4: 'no', note: 'Build / stature' },
  { key: 'heightCategory', l1: 'yes', l2: 'override', l3: 'override', l4: 'no', note: 'Relative height bucket' },
  { key: 'visualDescriptionPrompt', l1: 'yes', l2: 'override', l3: 'override', l4: 'no', note: 'Prose TTI seed (book-lang)' },
];

const VARIANT_DEF_ROWS: FieldRow[] = [
  { key: 'id / name', l1: 'no', l2: 'no', l3: 'variant-def', l4: 'no', note: 'Variant identity' },
  { key: 'voiceOverride', l1: 'no', l2: 'no', l3: 'reserved', l4: 'no', note: 'R41 — reserviert, wird noch nicht gelesen' },
];

const RENDER_ROWS: FieldRow[] = [
  { key: 'image', l1: 'no', l2: 'no', l3: 'no', l4: 'render', note: 'Cached TTI-Output' },
  { key: 'visualDescription (cache)', l1: 'no', l2: 'no', l3: 'no', l4: 'render', note: 'LLM-optimized, read-only' },
  { key: 'optimizedPrompt', l1: 'no', l2: 'no', l3: 'no', l4: 'render', note: 'Cached für Regen' },
  { key: 'detailsReviewed', l1: 'no', l2: 'no', l3: 'no', l4: 'render', note: 'UI-Flag pro Variant-Render' },
  { key: 'referenceImagePath', l1: 'no', l2: 'no', l3: 'no', l4: 'render', note: 'Identity-Ref für Continuity' },
];

function Table({ title, rows }: { title: string; rows: FieldRow[] }) {
  return (
    <div className="space-y-0.5">
      <div className="text-[9px] font-semibold uppercase tracking-wider text-text-secondary">{title}</div>
      <table className="w-full border-collapse">
        <thead>
          <tr className="text-text-muted">
            <th className="text-left pr-2 font-normal">Feld</th>
            <th className="w-6 text-center font-normal">L1</th>
            <th className="w-6 text-center font-normal">L2</th>
            <th className="w-6 text-center font-normal">L3</th>
            <th className="w-6 text-center font-normal">L4</th>
            <th className="text-left pl-2 font-normal">Notiz</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="align-top">
              <td className="pr-2">
                <code className="text-text-primary">{r.key}</code>
              </td>
              <Cell presence={r.l1} />
              <Cell presence={r.l2} />
              <Cell presence={r.l3} />
              <Cell presence={r.l4} />
              <td className="pl-2 text-text-muted">{r.note}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const CONSUMERS: Array<{ who: string; reads: string; ignores: string }> = [
  { who: 'TTI Character-Image', reads: 'L1 + L2 + L3 (details merged) + variant.visualDescriptionPrompt + L4 cached prompt', ignores: '—' },
  { who: 'TTI Section-Image', reads: 'Aktiven Render als Identity-Ref (variantRenders[activeVariantId] oder defaultRender)', ignores: 'L3 details beim Prompt' },
  { who: 'TTS Voice-Cast', reads: 'L1 + L2 (gender-Pool-Filter, age/persona als Cast-Prompt-Hint)', ignores: 'L3, L4' },
  { who: 'TTS Dialog-Synth (MV V2)', reads: 'book_data.voiceAssignments[characterId] für alle Segmente', ignores: 'L3 (R41: voiceOverride)' },
  { who: 'Section-Writer / Agent', reads: 'L1 + L2 (narrative char-context)', ignores: 'L3, L4' },
  { who: 'SEO / Thumbnail', reads: 'L1 + L2 (name, description)', ignores: 'L3, L4' },
  { who: 'Rename-Entity-Flow', reads: 'L1 (name change wirkt world-wide)', ignores: '—' },
];

export function CharacterDataHierarchyTooltip() {
  return (
    <div className="space-y-2.5 text-text-secondary" style={{ fontSize: '10px', lineHeight: 1.35 }}>
      <div>
        <div className="font-semibold text-text-primary mb-1">4 Daten-Ebenen</div>
        <ul className="space-y-0.5">
          <Layer label="L1" path="cnt_entities.data" note="WORLD-global" />
          <Layer label="L2" path="cnt_book_entities.overrides" note="BOOK-scope (überschreibt L1)" />
          <Layer label="L3" path="cnt_book_entities.variants[i].details" note="VARIANT-scope (überschreibt L2)" />
          <Layer label="L4" path="book_data.illustration.characters[i].{defaultRender|variantRenders[id]}" note="Rendering-Artefakte (konsumiert Merge)" />
        </ul>
      </div>

      <Table title="Identity (kein Variant-Scope)" rows={IDENTITY_ROWS} />
      <Table title="Appearance (variant-scopable)" rows={APPEARANCE_ROWS} />
      <Table title="Variant-Definition" rows={VARIANT_DEF_ROWS} />
      <Table title="Rendering-Artefakte (read-only für User)" rows={RENDER_ROWS} />

      <div className="space-y-0.5">
        <div className="text-[9px] font-semibold uppercase tracking-wider text-text-secondary">Wer liest was</div>
        <table className="w-full border-collapse">
          <thead>
            <tr className="text-text-muted">
              <th className="text-left pr-2 font-normal">Consumer</th>
              <th className="text-left pr-2 font-normal">Liest</th>
              <th className="text-left font-normal">Ignoriert</th>
            </tr>
          </thead>
          <tbody>
            {CONSUMERS.map((c) => (
              <tr key={c.who} className="align-top">
                <td className="pr-2 text-text-primary">{c.who}</td>
                <td className="pr-2 text-text-muted">{c.reads}</td>
                <td className="text-text-muted">{c.ignores}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="text-[9px] text-text-muted italic pt-1 border-t border-border">
        Modal-Edit-Routing: ohne aktive Variante → L2; mit aktiver Variante → L3 (für Appearance-Fields) bzw. L2 (für Identity/personality). World-global Edits via WorldEditor-Link im Metadata-Modal.
      </div>
    </div>
  );
}

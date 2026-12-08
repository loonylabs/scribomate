// @vitest-environment jsdom
/**
 * The AI transparency notice in the Export Studio (Art. 50 AI Act).
 *
 * A short, visible notice in the export flow that the content is made with AI.
 *
 * The Export Studio navigation is where every output type meets — PDF, EPUB,
 * audio, illustration, video — in both Simple and Advanced mode and on both
 * surfaces (desktop panel, mobile sheet). One notice there reaches anyone who
 * exports anything, which is why it lives in the navigation rather than in each
 * of the eight detail views.
 *
 * The assertions pin the exact sentence (via the component's fallback): a
 * rewording should be a deliberate change that touches this test, not a
 * drive-by edit.
 */

import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    // Mirrors i18next's (key, fallback) signature: the component passes the
    // German sentence as the fallback, so a missing key still shows it.
    t: (_key: string, fallback?: string) => fallback ?? _key,
  }),
}));

const mockStudio = { enableIllustrations: true, simpleMode: true };
vi.mock('@/components/shared/ExportStudio/ExportStudioContext', () => ({
  useExportStudio: () => mockStudio,
}));

vi.mock('@/lib/hooks/useUserRole', () => ({
  useUserRole: () => ({ isAdmin: false }),
}));

// The cards themselves pull in the whole studio; only the notice is under test.
const stub = (label: string) => ({ default: () => <div>{label}</div> });
vi.mock('@/components/shared/ExportStudio/navigation/SettingsCard', () => ({ SettingsCard: () => <div /> }));
vi.mock('@/components/shared/ExportStudio/navigation/PDFCard', () => ({ PDFCard: () => <div /> }));
vi.mock('@/components/shared/ExportStudio/navigation/CharactersCard', () => ({ CharactersCard: () => <div /> }));
vi.mock('@/components/shared/ExportStudio/navigation/ChaptersCard', () => ({ ChaptersCard: () => <div /> }));
vi.mock('@/components/shared/ExportStudio/navigation/BookAudioCard', () => ({ BookAudioCard: () => <div /> }));
vi.mock('@/components/shared/ExportStudio/navigation/VideoCard', () => ({ VideoCard: () => <div /> }));
vi.mock('@/components/shared/ExportStudio/navigation/TranslationCard', () => ({ TranslationCard: () => <div /> }));
vi.mock('@/components/shared/ExportStudio/navigation/EPUBCard', () => ({ EPUBCard: () => <div /> }));
vi.mock('@/components/shared/ExportStudio/navigation/SimpleModeToggle', () => ({ SimpleModeToggle: () => <div /> }));
vi.mock('@/components/shared/ExportStudio/navigation/IllustratedBookLiteCard', () => ({ IllustratedBookLiteCard: () => <div /> }));
vi.mock('@/components/shared/ExportStudio/navigation/AdventureCard', () => ({ AdventureCard: () => <div /> }));

const { ExportNavigation } = await import('@/components/shared/ExportStudio/navigation/ExportNavigation');

const SENTENCE = /^Texte, Bilder, Audio und Video aus Scribomate entstehen mit Hilfe von KI\.$/;

describe('Export Studio — AI transparency notice', () => {
  it('carries the disclosure sentence in Simple mode', () => {
    mockStudio.simpleMode = true;
    render(<ExportNavigation />);

    expect(screen.getByText(SENTENCE)).toBeInTheDocument();
  });

  it('carries it in Advanced mode too', () => {
    mockStudio.simpleMode = false;
    render(<ExportNavigation />);

    expect(screen.getByText(SENTENCE)).toBeInTheDocument();
  });

  it('carries it on the mobile sheet surface', () => {
    // The sheet renders the same component with the toggle hidden and Simple
    // forced. It is a second entry point to every export, so it needs the
    // notice as much as the panel does.
    mockStudio.simpleMode = false;
    render(<ExportNavigation hideToggle forceSimpleMode />);

    expect(screen.getByText(SENTENCE)).toBeInTheDocument();
  });

  it('names Scribomate as the source of the content', () => {
    mockStudio.simpleMode = true;
    render(<ExportNavigation />);

    expect(screen.getByText(/aus Scribomate/i)).toBeInTheDocument();
  });

  it('the German locale carries the same sentence as the fallback, the English one its translation', async () => {
    // The mock above renders the fallback; this keeps the shipped locale strings
    // from drifting away from it.
    const de = (await import('../../../../public/locales/de/export-studio.json')).default as {
      exportStudio: { aiDisclosure: string };
    };
    const en = (await import('../../../../public/locales/en/export-studio.json')).default as {
      exportStudio: { aiDisclosure: string };
    };
    expect(de.exportStudio.aiDisclosure).toMatch(SENTENCE);
    expect(en.exportStudio.aiDisclosure).toMatch(/from Scribomate .*with the help of AI/i);
  });
});

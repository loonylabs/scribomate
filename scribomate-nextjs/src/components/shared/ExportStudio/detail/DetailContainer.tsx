/**
 * DetailContainer Component
 *
 * Container that renders the appropriate detail view based on activeView.
 */

'use client';

import React from 'react';
import { useExportStudio } from '../ExportStudioContext';
import { ChapterDetail } from './ChapterDetail';
import { CharacterDetail } from './CharacterDetail';
import { BookAudioDetail } from './BookAudioDetail';
import { PDFDetail } from './PDFDetail';
import { VideoDetail } from './VideoDetail';
import { TranslationDetail } from './TranslationDetail';
import { EPUBDetail } from './EPUBDetail';
import { IllustratedBookLiteDetail } from './IllustratedBookLiteDetail';
import { AdventureDetail } from './AdventureDetail';

export function DetailContainer() {
  const { activeView, enableIllustrations } = useExportStudio();

  switch (activeView) {
    case 'chapters':
      return <ChapterDetail />;
    case 'characters':
      return enableIllustrations ? <CharacterDetail /> : <ChapterDetail />;
    case 'book-audio':
      return <BookAudioDetail />;
    case 'pdf':
      return <PDFDetail />;
    case 'epub':
      return <EPUBDetail />;
    case 'video':
      return <VideoDetail />;
    case 'translation':
      return <TranslationDetail />;
    case 'illustrated-book-lite':
      return <IllustratedBookLiteDetail />;
    case 'adventure':
      return <AdventureDetail />;
    default:
      return <ChapterDetail />;
  }
}

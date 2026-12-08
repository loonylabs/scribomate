/**
 * TextOnlyTemplate — Centered text, no image area.
 * Used for text-heavy pages or narrative sections without illustrations.
 */

import React from 'react';
import type { TemplateProps } from './index';
import { OverflowDetector } from './OverflowDetector';

export function TextOnlyTemplate({ page, isEditing, onTextChange }: TemplateProps) {
  return (
    <OverflowDetector className="h-full bg-white flex flex-col justify-start p-8 text-justify">
      {page.title && (
        <h2 className="text-lg font-bold mb-3 text-gray-900 leading-tight text-center">{page.title}</h2>
      )}
      {isEditing ? (
        <textarea
          value={page.text}
          onChange={(e) => onTextChange?.(e.target.value)}
          className="w-full flex-1 resize-none border-none outline-none text-sm leading-relaxed text-gray-800 bg-transparent text-justify"
          placeholder="Enter page text..."
        />
      ) : (
        <p className="text-sm leading-relaxed text-gray-800 whitespace-pre-wrap">{page.text}</p>
      )}
    </OverflowDetector>
  );
}

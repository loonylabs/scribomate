/**
 * parseMarkdownBold — render a string with **bold** segments as <strong>.
 *
 * Shared by JudyMessage (tips/tours) and JudyFaqView (FAQ answers) so both
 * render the same lightweight markdown without duplicating the parser.
 */
import React from 'react';

export function parseMarkdownBold(content: string): React.ReactNode[] {
  const parts = content.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={index} className="font-semibold text-text-primary">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return part;
  });
}

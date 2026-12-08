/**
 * Channel Cover Fallback
 *
 * Rendered in place of a real cover image when no cover has been uploaded.
 * Uses a channel-colored gradient with the book title as a centered overlay.
 *
 * Gradient classes are looked up in a fixed map so Tailwind's JIT can discover
 * every final class name — no safelist needed.
 *
 * @since Story ch01 channel-cover-foundation
 */

interface Props {
  bookTitle: string;
  /** Tailwind text color class from cms_channels.accent_color (e.g. "text-red-400"). */
  accentColor: string;
}

const GRADIENT_MAP: Record<string, string> = {
  red: 'from-red-400/40 via-red-500/50 to-red-600/70',
  purple: 'from-purple-400/40 via-purple-500/50 to-purple-600/70',
  amber: 'from-amber-400/40 via-amber-500/50 to-amber-600/70',
  pink: 'from-pink-400/40 via-pink-500/50 to-pink-600/70',
  blue: 'from-blue-400/40 via-blue-500/50 to-blue-600/70',
  emerald: 'from-emerald-400/40 via-emerald-500/50 to-emerald-600/70',
  indigo: 'from-indigo-400/40 via-indigo-500/50 to-indigo-600/70',
  violet: 'from-violet-400/40 via-violet-500/50 to-violet-600/70',
  gray: 'from-gray-400/40 via-gray-500/50 to-gray-600/70',
};

function gradientFromAccent(accentColor: string): string {
  const match = accentColor.match(/(?:text|bg|from|to|via)-([a-z]+)-/);
  const color = match?.[1] ?? 'gray';
  return GRADIENT_MAP[color] ?? GRADIENT_MAP.gray;
}

export function ChannelCoverFallback({ bookTitle, accentColor }: Props) {
  const gradient = gradientFromAccent(accentColor);

  return (
    <div
      className={`w-full h-full bg-gradient-to-br ${gradient} flex items-center justify-center p-4`}
    >
      <h3 className="text-text-primary text-2xl font-bold text-center line-clamp-3 drop-shadow-md">
        {bookTitle}
      </h3>
    </div>
  );
}

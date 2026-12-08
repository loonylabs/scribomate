'use client';

import { useTranslation } from 'react-i18next';
import { ScreenLayout } from '@/components/layout';
import Image from 'next/image';

const WARM_BG: React.CSSProperties = {
  background: '#ebe6db',
  backgroundImage: 'radial-gradient(rgba(146,130,141,.08) 1px, transparent 1px)',
  backgroundSize: '4px 4px',
};

function WobblyUnderline() {
  return (
    <svg
      aria-hidden="true"
      style={{ position: 'absolute', left: 0, bottom: -6, width: '100%', height: 10 }}
      preserveAspectRatio="none"
      viewBox="0 0 200 10"
    >
      <path
        d="M 4 5 Q 60 1, 120 6 T 196 4"
        stroke="#3eddc8"
        strokeWidth="3"
        fill="none"
        strokeLinecap="round"
      />
    </svg>
  );
}

function LetterCard({ paragraphs, mobile = false }: { paragraphs: string[]; mobile?: boolean }) {
  const { t } = useTranslation();
  return (
    <div
      style={{
        position: 'relative',
        background: '#fdfbf7',
        padding: mobile ? '40px 28px' : '56px 64px',
        boxShadow: '0 30px 50px -20px rgba(0,0,0,.18), 0 0 0 1px rgba(201,194,181,.7)',
        transform: mobile ? undefined : 'rotate(-0.6deg)',
      }}
    >
      {!mobile && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: -14,
            left: 80,
            width: 110,
            height: 26,
            background: 'rgba(255,233,168,.85)',
            transform: 'rotate(-3deg)',
            borderLeft: '1px dashed rgba(0,0,0,.1)',
            borderRight: '1px dashed rgba(0,0,0,.1)',
          }}
        />
      )}

      <h1
        style={{
          fontFamily: 'var(--font-lora), serif',
          fontWeight: 500,
          fontSize: mobile ? 30 : 44,
          lineHeight: 1.1,
          letterSpacing: '-0.02em',
          color: '#262626',
          margin: 0,
        }}
      >
        {t('about.headline_before')}
        <span style={{ position: 'relative', display: 'inline-block' }}>
          {t('about.headline_highlight')}
          <WobblyUnderline />
        </span>
        {t('about.headline_after')}
      </h1>

      <div style={{ marginTop: 26 }}>
        {paragraphs.map((p, i) => (
          <p
            key={i}
            style={{
              fontFamily: 'var(--font-lora), serif',
              fontSize: mobile ? 15 : 16,
              lineHeight: 1.7,
              color: '#3a3530',
              margin: '0 0 14px',
            }}
          >
            {p}
          </p>
        ))}
      </div>

      <div
        style={{
          marginTop: 28,
          fontFamily: 'var(--font-lora), serif',
          fontStyle: 'italic',
          fontSize: 22,
          color: '#6d28d9',
        }}
      >
        {t('about.signature')}
      </div>
    </div>
  );
}

function PolaroidCard({ mobile = false }: { mobile?: boolean }) {
  const { t } = useTranslation();
  const photoHeight = mobile ? 220 : 280;
  const frameWidth = mobile ? 260 : 310;

  return (
    <div
      style={{
        position: 'relative',
        width: frameWidth,
        paddingTop: 10,
        ...(mobile ? { margin: '0 auto' } : {}),
      }}
    >
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: 0,
          left: '50%',
          transform: 'translateX(-50%)',
          width: 14,
          height: 14,
          borderRadius: '50%',
          background: 'radial-gradient(circle at 35% 30%, #ff8c42, #c2410c)',
          boxShadow: '0 3px 6px rgba(0,0,0,.3)',
          zIndex: 1,
        }}
      />
      <div
        style={{
          background: '#fdfbf7',
          padding: '14px 14px 0',
          paddingBottom: 52,
          boxShadow: '0 20px 40px -16px rgba(0,0,0,.25), 0 0 0 1px rgba(201,194,181,.7)',
          transform: mobile ? undefined : 'rotate(2deg)',
        }}
      >
        <div style={{ position: 'relative', width: '100%', height: photoHeight }}>
          <Image
            src="/scribomate-mark.svg"
            alt="Scribomate"
            fill
            style={{ objectFit: 'contain', objectPosition: 'center' }}
            sizes="(max-width: 1024px) 240px, 296px"
          />
        </div>
        <div
          style={{
            paddingTop: 10,
            paddingBottom: 4,
            textAlign: 'center',
            fontFamily: 'var(--font-lora), serif',
            fontStyle: 'italic',
            fontSize: 13,
            color: '#7c756a',
          }}
        >
          {t('about.photo_caption')}
        </div>
      </div>
    </div>
  );
}

function IdentityCard() {
  const { t } = useTranslation();
  return (
    <div
      style={{
        padding: '20px 22px',
        background: '#fdfbf7',
        border: '1px dashed #c9c2b5',
        borderRadius: 10,
        width: '100%',
        maxWidth: 340,
        margin: '0 auto',
      }}
    >
      <div
        style={{
          fontFamily: 'var(--font-inter), sans-serif',
          fontSize: 10,
          fontWeight: 700,
          letterSpacing: '.22em',
          color: '#92828d',
        }}
      >
        {t('about.sender_label')}
      </div>
      <div
        style={{
          marginTop: 8,
          fontFamily: 'var(--font-lora), serif',
          fontWeight: 500,
          fontSize: 20,
          color: '#262626',
        }}
      >
        [Name / Firma]
      </div>
      <div
        style={{
          marginTop: 2,
          fontFamily: 'var(--font-inter), sans-serif',
          fontSize: 13,
          color: '#7c756a',
        }}
      >
        {t('about.city')}
      </div>
      <div style={{ marginTop: 10 }}>
        <a
          href="mailto:contact@example.com"
          style={{
            fontFamily: 'var(--font-inter), sans-serif',
            fontSize: 13,
            color: '#6d28d9',
            textDecoration: 'none',
            borderBottom: '1px dotted #6d28d9',
          }}
        >
          contact@example.com
        </a>
      </div>
      <div
        style={{
          marginTop: 16,
          paddingTop: 14,
          borderTop: '1px dashed #c9c2b5',
          display: 'flex',
          gap: 18,
          fontFamily: 'var(--font-inter), sans-serif',
          fontSize: 13,
          color: '#92828d',
        }}
      >
        <a
          href="https://github.com/your-account"
          target="_blank"
          rel="noopener noreferrer"
          style={{ color: '#92828d', textDecoration: 'none', borderBottom: '1px solid rgba(146,130,141,.3)' }}
        >
          GitHub
        </a>
      </div>
    </div>
  );
}

export function AboutClient() {
  const { t } = useTranslation();
  const paragraphs = [t('about.body_1'), t('about.body_2'), t('about.body_3')];

  return (
    <ScreenLayout>
      <div className="relative min-h-full pt-4 pb-0 px-6 lg:py-16 lg:px-8" style={WARM_BG}>
        {/* Dateline — desktop only */}
        <div
          className="absolute top-8 right-10 hidden lg:block"
          style={{
            fontFamily: 'var(--font-inter), sans-serif',
            fontSize: 11,
            fontWeight: 600,
            letterSpacing: '.2em',
            color: '#92828d',
          }}
        >
          {t('about.dateline')}
        </div>

        <div className="max-w-5xl mx-auto pt-0 lg:pt-6">
          {/* Desktop: two columns */}
          <div
            className="hidden lg:grid gap-16 items-start"
            style={{ gridTemplateColumns: '1fr 340px' }}
          >
            <LetterCard paragraphs={paragraphs} />
            <div className="flex flex-col gap-8 pt-4">
              <PolaroidCard />
              <IdentityCard />
            </div>
          </div>

          {/* Mobile: stacked */}
          <div className="lg:hidden flex flex-col items-center gap-8 pb-8">
            <PolaroidCard mobile />
            <LetterCard paragraphs={paragraphs} mobile />
            <IdentityCard />
          </div>
        </div>
      </div>
    </ScreenLayout>
  );
}

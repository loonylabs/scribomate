import { ImageResponse } from 'next/og'

export const runtime = 'edge'
export const alt = 'Scribomate – Die Geschichte, die nur für dein Kind gemacht wurde'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

async function loadGoogleFont(family: string, weight: number): Promise<ArrayBuffer> {
  const css = await fetch(
    `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}:wght@${weight}&display=swap`,
    { headers: { 'User-Agent': 'Mozilla/5.0 (compatible)' } }
  ).then(r => r.text())

  const match = css.match(/src: url\(([^)]+)\)/)
  if (!match?.[1]) throw new Error(`Font not found: ${family} ${weight}`)
  return fetch(match[1]).then(r => r.arrayBuffer())
}

export default async function OGImage() {
  const [loraData, interData] = await Promise.all([
    loadGoogleFont('Lora', 600),
    loadGoogleFont('Inter', 500),
  ])

  return new ImageResponse(
    (
      <div
        style={{
          width: 1200,
          height: 630,
          background: '#f0ebe0',
          display: 'flex',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        {/* Violet orb — top left */}
        <div style={{
          position: 'absolute',
          width: 520, height: 520,
          borderRadius: 9999,
          background: 'radial-gradient(circle, rgba(167,139,250,0.55) 0%, rgba(167,139,250,0) 70%)',
          top: -180, left: -160,
          display: 'flex',
        }} />

        {/* Mint orb — bottom right */}
        <div style={{
          position: 'absolute',
          width: 480, height: 480,
          borderRadius: 9999,
          background: 'radial-gradient(circle, rgba(62,221,200,0.45) 0%, rgba(62,221,200,0) 70%)',
          bottom: -200, right: -140,
          display: 'flex',
        }} />

        {/* Orange orb — middle right */}
        <div style={{
          position: 'absolute',
          width: 300, height: 300,
          borderRadius: 9999,
          background: 'radial-gradient(circle, rgba(255,140,66,0.32) 0%, rgba(255,140,66,0) 75%)',
          top: 200, right: 200,
          display: 'flex',
        }} />

        {/* Content */}
        <div style={{
          position: 'absolute',
          top: 0, right: 0, bottom: 0, left: 0,
          padding: '72px 80px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
        }}>
          {/* Logo lockup — synced with src/app/icon.svg + public/scribomate-mark.svg */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <svg width="40" height="40" viewBox="0 0 32 32" fill="none">
              <path d="M4 8C4 8 6 7 10 7C14 7 16 8 16 8V26C16 26 14 25 10 25C6 25 4 26 4 26V8Z" fill="#7c3aed" />
              <path d="M28 8C28 8 26 7 22 7C18 7 16 8 16 8V26C16 26 18 25 22 25C26 25 28 26 28 26V8Z" fill="#a78bfa" />
              <path d="M16 8.1L16 25.6" stroke="#5b21b6" strokeWidth="0.8" strokeLinecap="round" />
              <path d="M25 3L25.9 6.2L29 7L25.9 7.8L25 11L24.1 7.8L21 7L24.1 6.2Z" fill="#3eddc8" />
            </svg>
            <span style={{ fontFamily: 'Lora', fontWeight: 600, fontSize: 28, color: '#8b5cf6' }}>
              Scribomate
            </span>
          </div>

          {/* Headline + feature dots */}
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span style={{
                display: 'flex',
                fontFamily: 'Lora', fontWeight: 600, fontSize: 84,
                lineHeight: 1.05, letterSpacing: '-0.02em', color: '#262626',
              }}>
                Dein Kind.
              </span>
              <span style={{
                display: 'flex',
                fontFamily: 'Lora', fontWeight: 600, fontSize: 84,
                lineHeight: 1.05, letterSpacing: '-0.02em', color: '#262626',
              }}>
                Dein Abenteuer.
              </span>
              <span style={{
                display: 'flex',
                fontFamily: 'Lora', fontWeight: 600, fontSize: 84,
                lineHeight: 1.05, letterSpacing: '-0.02em',
                background: 'linear-gradient(90deg, #8b5cf6 0%, #ff8c42 100%)',
                backgroundClip: 'text',
                WebkitBackgroundClip: 'text',
                color: 'transparent',
              }}>
                Deine Geschichte.
              </span>
            </div>

            <div style={{
              marginTop: 32,
              display: 'flex',
              alignItems: 'center',
              gap: 24,
              fontFamily: 'Inter',
              fontWeight: 500,
              fontSize: 18,
              letterSpacing: '0.06em',
            }}>
              <span style={{ color: '#8b5cf6', display: 'flex' }}>● Text</span>
              <span style={{ color: '#3eddc8', display: 'flex' }}>● Illustration</span>
              <span style={{ color: '#ff8c42', display: 'flex' }}>● Audio</span>
            </div>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: 'Lora', data: loraData, weight: 600, style: 'normal' },
        { name: 'Inter', data: interData, weight: 500, style: 'normal' },
      ],
    }
  )
}

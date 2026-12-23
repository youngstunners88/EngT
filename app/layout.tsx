import type { Metadata, Viewport } from 'next'
import { GeistSans } from 'geist/font/sans'
import { GeistMono } from 'geist/font/mono'
import { Analytics } from '@vercel/analytics/next'
import './globals.css'

export const metadata: Metadata = {
  title: 'EngT — Letter Tetris',
  description: 'Learn English vocabulary by spelling words with falling letter blocks. An adaptive coach brings back the words you miss.',
  applicationName: 'EngT',
  // Rendered from one SVG master (public/icon.svg); see claude-pack/creative-tools/CONTEXT.md.
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/icons/icon-32.png', sizes: '32x32', type: 'image/png' },
    ],
    apple: '/icons/apple-touch-icon.png',
  },
  appleWebApp: { capable: true, title: 'EngT', statusBarStyle: 'black' },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Lets the phone shell pad for the home indicator with env(safe-area-inset-bottom).
  viewportFit: 'cover',
  themeColor: '#0f172a',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en">
      <head>
        {/* dangerouslySetInnerHTML avoids a hydration mismatch: React escapes quotes in text children on the server only. */}
        <style
          dangerouslySetInnerHTML={{
            __html: `html { font-family: ${GeistSans.style.fontFamily}; --font-sans: ${GeistSans.variable}; --font-mono: ${GeistMono.variable}; }`,
          }}
        />
      </head>
      <body>
        {children}
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}

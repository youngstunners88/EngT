import type { Metadata } from 'next'
import { GeistSans } from 'geist/font/sans'
import { GeistMono } from 'geist/font/mono'
import { Analytics } from '@vercel/analytics/next'
import './globals.css'

export const metadata: Metadata = {
  title: 'English Blox — Speak to Survive',
  description: 'Learn English vocabulary by spelling words with falling letter blocks. An adaptive coach brings back the words you miss.',
  icons: {
    icon: [
      {
        url: '/icon-light-32x32.png',
        media: '(prefers-color-scheme: light)',
      },
      {
        url: '/icon-dark-32x32.png',
        media: '(prefers-color-scheme: dark)',
      },
      {
        url: '/icon.svg',
        type: 'image/svg+xml',
      },
    ],
    apple: '/apple-icon.png',
  },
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
        {/* No analytics in the static (itch) build: the page promises no tracking (children). */}
        {process.env.NODE_ENV === 'production' && process.env.NEXT_PUBLIC_STATIC !== '1' && <Analytics />}
      </body>
    </html>
  )
}

import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import './globals.css'

const title = 'Skylight'
const description = 'Lie back on the grass and watch the sky.'
const site = new URL('https://www.skylight.sh')

// The share image comes from `opengraph-image.jpg` beside this file, and the share video, the same
// evening drifting by in a seamless loop, from `public/og-video.mp4` (both `scripts/video.mjs`'s
// moment, 18.3 in the ember mood). Link previews need absolute URLs: the base resolves the image's,
// but not the video's. Icons are listed here because the favicon follows the device theme: crops
// of the renderer's own sky, day on light tabs and dusk on dark.
export const metadata: Metadata = {
  metadataBase: site,
  title,
  description,
  icons: {
    icon: (['light', 'dark'] as const).flatMap((scheme) =>
      [32, 192].map((size) => ({
        url: `/icon-${scheme}-${size}.png`,
        sizes: `${size}x${size}`,
        type: 'image/png',
        media: `(prefers-color-scheme: ${scheme})`,
      })),
    ),
    apple: '/apple-icon.png',
  },
  // Added to the home screen, the sky runs edge to edge under a see-through status bar.
  appleWebApp: { capable: true, title, statusBarStyle: 'black-translucent' },
  openGraph: {
    title,
    description,
    type: 'website',
    videos: [{ url: new URL('/og-video.mp4', site), type: 'video/mp4', width: 1200, height: 630 }],
  },
  twitter: { card: 'summary_large_image', title, description },
}

// `viewportFit: 'cover'` lets the page draw under the notch, Dynamic Island and home indicator
// rather than inside the safe area. No theme colour: a solid one paints Safari's bars over the sky.
export const viewport: Viewport = {
  viewportFit: 'cover',
  colorScheme: 'light dark',
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}

import type { Metadata } from 'next'
import { Inter, Fraunces, Amiri } from 'next/font/google'
import './globals.css'
import { Toaster } from '@/components/ui/toaster'
import { AuthProvider } from '@/contexts/AuthContext'
import { Header } from '@/components/Header'
import { Providers } from '@/components/Providers'
import { VerifyEmailBanner } from '@/components/VerifyEmailBanner'

const sans = Inter({ subsets: ['latin'], variable: '--font-sans', display: 'swap' })
const display = Fraunces({
  subsets: ['latin'],
  variable: '--font-display',
  axes: ['SOFT', 'opsz'],
  display: 'swap',
})
const arabic = Amiri({ subsets: ['arabic'], weight: ['400', '700'], variable: '--font-arabic', display: 'swap' })

export const metadata: Metadata = {
  title: 'TaalimX · Qur\'an and Arabic teachers for your children',
  description: "Book vetted, interviewed Qur'an and Arabic teachers for your children. Classes online or at home, pay after each class.",
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" className={`${sans.variable} ${display.variable} ${arabic.variable}`}>
      <body className="min-h-screen">
        <AuthProvider>
          <Providers>
            <Header />
            <VerifyEmailBanner />
            <main>
              {children}
            </main>
            <Toaster />
          </Providers>
        </AuthProvider>
      </body>
    </html>
  )
}

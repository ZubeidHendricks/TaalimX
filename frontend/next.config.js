const { ANDROID_APK_URL, IOS_URL } = require('./src/lib/apps')

/** @type {import('next').NextConfig} */
const nextConfig = {
  env: {
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000'
  },
  images: {
    domains: ['localhost'],
  },
  // Stable links to the current app builds (safe to share, print or put in a QR code)
  async redirects() {
    return [
      { source: '/download/android', destination: ANDROID_APK_URL, permanent: false },
      { source: '/download/ios', destination: IOS_URL || '/download', permanent: false },
    ]
  },
}

module.exports = nextConfig

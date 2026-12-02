// Where the mobile apps are downloaded from. Used by next.config.js (redirects for
// the stable /download/android and /download/ios links) and by the /download page.
// To ship a new Android build: upload the APK to the taalimx-downloads Blob store
// and update ANDROID_APK_URL and ANDROID_VERSION.

const ANDROID_VERSION = '0.1.1'
const ANDROID_APK_URL =
  'https://ughurz9no4vjeaqp.public.blob.vercel-storage.com/android/TaalimX-0.1.1-6YaiBgc1rjn743kqmCP6yifBhKtiIn.apk'

// TestFlight public link (https://testflight.apple.com/join/...) or, after release,
// the App Store URL. Null shows "coming soon" on the download page.
const IOS_URL = 'https://testflight.apple.com/join/Bnmwa6P8'

module.exports = { ANDROID_VERSION, ANDROID_APK_URL, IOS_URL }

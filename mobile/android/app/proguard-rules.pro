# kotlinx.serialization
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.**
-keepclassmembers @kotlinx.serialization.Serializable class za.co.taalimx.app.** {
    *** Companion;
    kotlinx.serialization.KSerializer serializer(...);
}
# Retrofit
-keepattributes Signature, Exceptions
-keep,allowobfuscation interface za.co.taalimx.app.data.api.TaalimXApi
# LiveKit / WebRTC
-keep class livekit.** { *; }
-keep class io.livekit.** { *; }
-keep class org.webrtc.** { *; }

# Tink (security-crypto) references compile-time-only Error Prone annotations
-dontwarn com.google.errorprone.annotations.**

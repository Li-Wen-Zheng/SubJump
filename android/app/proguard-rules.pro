# Keep GeckoView JNI & runtime delegates intact under R8
-keep class org.mozilla.gecko.** { *; }
-keep class org.mozilla.geckoview.** { *; }
-dontwarn org.mozilla.gecko.**
-dontwarn org.mozilla.geckoview.**

# OkHttp optional platform classes
-dontwarn okhttp3.**
-dontwarn okio.**

# React Native
-keep class com.facebook.react.** { *; }
-keep class com.facebook.hermes.** { *; }
-keep class com.facebook.jni.** { *; }

# SQLite
-keep class org.pgsqlite.** { *; }

# Notifee
-keep class io.invertase.notifee.** { *; }

# App classes
-keep class com.cryptosignalapp.** { *; }

# Keep JS bridge
-keepclassmembers class * {
    @com.facebook.react.uimanager.annotations.ReactProp <methods>;
}

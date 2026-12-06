# Add project specific ProGuard rules here.
-keepattributes SourceFile,LineNumberTable
-keep class com.getcapacitor.** { *; }
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class app.secondbrain.notes.QuickNoteWidgetProvider { *; }
-keep class app.secondbrain.notes.MainActivity { *; }

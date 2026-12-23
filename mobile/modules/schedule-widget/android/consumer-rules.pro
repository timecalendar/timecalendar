# Glance draws the widget through WorkManager, which creates its InputMerger by
# reflection. WorkManager 2.7.1 (from Glance 1.2.0) keeps the class but not its
# constructor, and AGP 9 no longer implies it: the widget then stays on its
# loading icon in minified builds, without a crash. WorkManager 2.10.0 and later
# ship this rule themselves.
-keep class * extends androidx.work.InputMerger { <init>(); }

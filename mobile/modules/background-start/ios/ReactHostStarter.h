#import <Expo/RCTAppDelegateUmbrella.h>
#import <React/RCTBundleManager.h>

NS_ASSUME_NONNULL_BEGIN
/// The two things that Swift cannot ask from React Native. The type of `reactHost` is
/// hidden from it. And a release build has no developer menu configuration, but the
/// method declares that it always gets one: from Swift, that nil would stop the app.
@interface ReactHostStarter : NSObject
+ (BOOL)hasHostInFactory:(RCTReactNativeFactory *)factory NS_SWIFT_NAME(hasHost(in:));
+ (void)startHostInFactory:(RCTReactNativeFactory *)factory
                    bundle:(RCTBundleConfiguration *)bundle NS_SWIFT_NAME(startHost(in:bundle:));
@end
NS_ASSUME_NONNULL_END

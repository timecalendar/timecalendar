#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN
@interface LegacyPreferenceReader : NSObject
+ (NSDictionary<NSString *, id> *)readKey:(NSString *)key NS_SWIFT_NAME(read(key:));
/// UIApplication.isProtectedDataAvailable, read on the main thread. False before
/// the first unlock, when Documents/ and NSUserDefaults are still encrypted.
+ (BOOL)isProtectedDataAvailable;
@end
NS_ASSUME_NONNULL_END

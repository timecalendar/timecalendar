#import "LegacyPreferenceReader.h"
#import <UIKit/UIKit.h>

@implementation LegacyPreferenceReader
+ (NSDictionary<NSString *, id> *)readKey:(NSString *)key {
  // Swift cannot catch NSException; isolate each platform read at this boundary.
  @try {
    id object = [[NSUserDefaults standardUserDefaults] objectForKey:key];
    return object ? @{ @"object": object } : @{};
  } @catch (NSException *exception) {
    return @{ @"state": @"read_failed" };
  }
}

+ (BOOL)isProtectedDataAvailable {
  if ([NSThread isMainThread]) {
    return [UIApplication sharedApplication].isProtectedDataAvailable;
  }
  __block BOOL available = NO;
  dispatch_sync(dispatch_get_main_queue(), ^{
    available = [UIApplication sharedApplication].isProtectedDataAvailable;
  });
  return available;
}
@end

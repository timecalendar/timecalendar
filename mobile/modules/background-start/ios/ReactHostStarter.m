#import "ReactHostStarter.h"

@implementation ReactHostStarter

+ (BOOL)hasHostInFactory:(RCTReactNativeFactory *)factory
{
  return factory.rootViewFactory.reactHost != nil;
}

+ (void)startHostInFactory:(RCTReactNativeFactory *)factory bundle:(RCTBundleConfiguration *)bundle
{
  [factory.rootViewFactory initializeReactHostWithLaunchOptions:nil
                                            bundleConfiguration:bundle
                                           devMenuConfiguration:factory.devMenuConfiguration];
}

@end

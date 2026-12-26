# Proof only, after the prebuild: the window waits until the student opens the app,
# as when iOS starts the app in the background without connecting a scene.
import glob
p = glob.glob("mobile/ios/*/SceneDelegate.swift")[0]
s = open(p).read()
a = "  // Extension point for config plugins.\n"
assert s.count(a) == 1
s = s.replace(a, a + """  private var held: (UIScene, UISceneSession, UIScene.ConnectionOptions)?

  override func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
    let hold = UserDefaults.standard.bool(forKey: "proof-hold")
    NSLog("PROOF scene connects, hold=%d state=%ld", hold ? 1 : 0, UIApplication.shared.applicationState.rawValue)
    if hold {
      held = (scene, session, options)
    } else {
      super.scene(scene, willConnectTo: session, options: options)
    }
  }

  override func sceneWillEnterForeground(_ scene: UIScene) {
    if let (scene, session, options) = held {
      held = nil
      NSLog("PROOF held window connects")
      super.scene(scene, willConnectTo: session, options: options)
    }
    super.sceneWillEnterForeground(scene)
  }
""")
s = s.replace("internal import Expo\n", "internal import Expo\nimport UIKit\n", 1)
open(p, "w").write(s)

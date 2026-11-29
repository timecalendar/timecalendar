// Mock react-native-gesture-handler's native module (including v3
// installUIRuntimeBindings) before Reanimated and component tests load.
import "react-native-gesture-handler/jestSetup"

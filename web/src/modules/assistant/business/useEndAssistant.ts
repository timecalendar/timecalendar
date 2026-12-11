import { useNavigate } from "@tanstack/react-router"
import { postNativeMessage } from "@/modules/shared/helpers/post-native-message"

/** Tells the app the assistant is over; it closes the WebView on `/assistants/end`. */
export const useEndAssistant = () => {
  const navigate = useNavigate()
  return () => {
    postNativeMessage({ name: "assistantEnded" })
    void navigate({ to: "/assistants/end" })
  }
}

import { useState } from "react"
import { useTranslation } from "react-i18next"
import { ActionSheetIOS, Alert, Platform } from "react-native"

import {
  type BackendEnvironment,
  getAllowedBackendEnvironments,
} from "@/config/backend-environment"
import { haptics } from "@/design"
import {
  getBackendEnvironmentCapability,
  switchBackendEnvironment,
  useEffectiveBackendEnvironment,
} from "@/features/environment/data"

export type EnvironmentSelector = ReturnType<typeof useEnvironmentSelector>

export function useEnvironmentSelector() {
  const { t } = useTranslation()
  const capability = getBackendEnvironmentCapability()
  const current = useEffectiveBackendEnvironment()
  const [switching, setSwitching] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const allowed = getAllowedBackendEnvironments(capability)

  const startSwitch = (target: BackendEnvironment) => {
    setSwitching(true)
    void switchBackendEnvironment(target).catch(() => {
      setSwitching(false)
    })
  }

  // The switch wipes local data, so it always asks once more: an action
  // sheet with a destructive button on iOS, an M3 alert dialog on Android.
  const confirm = (target: BackendEnvironment) => {
    if (target === current || switching) return
    const title = t("environment.confirm.title")
    const message = t("environment.confirm.body", {
      environment: t(`environment.choice.${target}`),
    })
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title,
          message,
          options: [
            t("environment.confirm.confirm"),
            t("environment.confirm.cancel"),
          ],
          destructiveButtonIndex: 0,
          cancelButtonIndex: 1,
        },
        (index) => {
          if (index === 0) startSwitch(target)
        },
      )
      return
    }
    Alert.alert(title, message, [
      { text: t("environment.confirm.cancel"), style: "cancel" },
      {
        text: t("environment.confirm.confirm"),
        style: "destructive",
        onPress: () => startSwitch(target),
      },
    ])
  }

  // iOS: a native action sheet lists the environments, the active one marked
  // and disabled. Android: an M3 radio dialog (EnvironmentSelectorDialog),
  // since its Alert keeps only three buttons.
  const choose = () => {
    if (switching) return
    if (Platform.OS === "android") {
      setPickerOpen(true)
      return
    }
    const currentIndex = allowed.indexOf(current)
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: t("environment.selector.title"),
        message: t("environment.selector.body"),
        options: [
          ...allowed.map((environment) =>
            environment === current
              ? t("environment.selector.current", {
                  environment: t(`environment.choice.${environment}`),
                })
              : t(`environment.choice.${environment}`),
          ),
          t("environment.confirm.cancel"),
        ],
        cancelButtonIndex: allowed.length,
        ...(currentIndex >= 0 ? { disabledButtonIndices: [currentIndex] } : {}),
      },
      (index) => {
        const target = allowed[index]
        if (target === undefined || target === current) return
        haptics.selection()
        confirm(target)
      },
    )
  }

  const select = (target: BackendEnvironment) => {
    setPickerOpen(false)
    if (target !== current) haptics.selection()
    confirm(target)
  }

  const dismiss = () => setPickerOpen(false)

  return {
    capability,
    current,
    allowed,
    switching,
    pickerOpen,
    choose,
    select,
    dismiss,
  }
}

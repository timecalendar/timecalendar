import {
  Button as FilledButton,
  CircularProgressIndicator,
  Icon as MaterialIcon,
  IconButton,
  Text as MaterialText,
} from "@expo/ui/jetpack-compose"
import { testID } from "@expo/ui/jetpack-compose/modifiers"
import { Stack } from "expo-router"
import { ActivityIndicator, Platform } from "react-native"

import { composeSemantics } from "@/components/chrome/compose-semantics"
import {
  AndroidHeaderBar,
  AndroidHeaderMenu,
  type HeaderMenu,
  renderIosHeaderMenu,
} from "@/components/chrome/header-toolbar"
import { materialSymbolSource } from "@/components/chrome/native-icons"
import { useTheme } from "@/theme"

// The header of a modal editor opened with sheetRoute({ android: "modal" })
// (decision 2A): Cancel on the leading side, Save on the trailing side, an
// optional `•••` menu beside Save.
//
//   iOS      <Stack.Toolbar> bar items: an `xmark` Cancel and a `checkmark`
//            Save with `variant="prominent"` (the iOS 26 confirm button) tinted
//            with the AA brand fill `primaryStrong`. While `loading`, Save is a
//            spinner. `dismissDisabled` turns the swipe-to-dismiss gesture off
//            (`gestureEnabled: false`) so a half-saved form cannot slide away.
//   Android  The M3 full-screen dialog bar: a close `IconButton` as
//            `headerLeft`, a filled Save button (a progress indicator while
//            `loading`) as `headerRight`, in a <SeededComposeHost>. Not
//            <Stack.Toolbar.Button>, see header-toolbar.tsx.

export type SheetHeaderAction = {
  label: string
  onPress: () => void
  disabled?: boolean | undefined
}

export type SheetHeaderProps = {
  cancel: SheetHeaderAction
  save?: SheetHeaderAction | undefined
  loading?: boolean | undefined
  dismissDisabled?: boolean | undefined
  menu?: HeaderMenu | undefined
  testID: string
}

export function SheetHeader(props: SheetHeaderProps) {
  return Platform.OS === "ios" ? (
    <IosSheetHeader {...props} />
  ) : (
    <AndroidSheetHeader {...props} />
  )
}

function IosSheetHeader({
  cancel,
  save,
  loading = false,
  dismissDisabled = false,
  menu,
}: SheetHeaderProps) {
  const theme = useTheme()
  return (
    <>
      <Stack.Screen options={{ gestureEnabled: !dismissDisabled }} />
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.Button
          icon="xmark"
          accessibilityLabel={cancel.label}
          disabled={cancel.disabled === true}
          onPress={cancel.onPress}
        />
      </Stack.Toolbar>
      {save || menu ? (
        <Stack.Toolbar placement="right">
          {menu ? renderIosHeaderMenu(menu) : null}
          {save && loading ? (
            <Stack.Toolbar.View hidesSharedBackground>
              <ActivityIndicator accessibilityLabel={save.label} />
            </Stack.Toolbar.View>
          ) : null}
          {save && !loading ? (
            <Stack.Toolbar.Button
              icon="checkmark"
              variant="prominent"
              tintColor={theme.primaryStrong}
              accessibilityLabel={save.label}
              disabled={save.disabled === true}
              onPress={save.onPress}
            />
          ) : null}
        </Stack.Toolbar>
      ) : null}
    </>
  )
}

function AndroidSheetHeader({
  cancel,
  save,
  loading = false,
  menu,
  testID: id,
}: SheetHeaderProps) {
  return (
    <Stack.Screen
      options={{
        headerBackVisible: false,
        headerLeft: () => (
          <AndroidHeaderBar>
            <AndroidCancel cancel={cancel} testID={`${id}-cancel`} />
          </AndroidHeaderBar>
        ),
        headerRight: () =>
          save || menu ? (
            <AndroidHeaderBar>
              {save ? (
                <AndroidSave
                  save={save}
                  loading={loading}
                  testID={`${id}-save`}
                />
              ) : null}
              {menu ? <AndroidHeaderMenu menu={menu} /> : null}
            </AndroidHeaderBar>
          ) : null,
      }}
    />
  )
}

export function AndroidCancel({
  cancel,
  testID: id,
}: {
  cancel: SheetHeaderAction
  testID: string
}) {
  const theme = useTheme()
  return (
    <IconButton
      enabled={cancel.disabled !== true}
      onClick={cancel.onPress}
      colors={{ contentColor: theme.text }}
      modifiers={[testID(id)]}
    >
      <MaterialIcon
        source={materialSymbolSource("close")}
        contentDescription={cancel.label}
        size={24}
      />
    </IconButton>
  )
}

export function AndroidSave({
  save,
  loading,
  testID: id,
}: {
  save: SheetHeaderAction
  loading: boolean
  testID: string
}) {
  const theme = useTheme()
  if (loading) {
    return (
      <CircularProgressIndicator
        color={theme.primaryStrong}
        modifiers={[
          testID(`${id}-progress`),
          composeSemantics({ contentDescription: save.label }),
        ]}
      />
    )
  }
  return (
    <FilledButton
      enabled={save.disabled !== true}
      onClick={save.onPress}
      colors={{
        containerColor: theme.primaryStrong,
        contentColor: theme.onPrimary,
      }}
      modifiers={[testID(id)]}
    >
      <MaterialText maxLines={1} style={{ typography: "labelLarge" }}>
        {save.label}
      </MaterialText>
    </FilledButton>
  )
}

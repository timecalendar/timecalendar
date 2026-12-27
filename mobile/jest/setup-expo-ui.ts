// Mock @expo/ui's native module for the whole suite: its universal controls
// bridge to SwiftUI / Jetpack Compose and have no off-device JS, so importing
// the Settings screen (which reaches @expo/ui through the chrome wrapper) would
// otherwise throw under Jest — exactly the setup-firebase / setup-splash /
// setup-storage situation. Registered globally here; mock at the native seam,
// not the screen, so the proof test exercises the real screen → chrome wrapper →
// A1 hook path (mirrors the "mock at the customFetch seam" posture).
//
// The mock reproduces the real universal API SHAPE so the wiring is genuinely
// exercised:
//  - Host renders its children (a plain pass-through, matching the real universal
//    web/RN fallback that renders a plain View).
//  - Picker carries its testID and renders each <Picker.Item> child as a
//    pressable element (testID `${picker testID}-item-${value}`, accessible by
//    role/label) whose press invokes the picker's onValueChange(value). The
//    currently-selected item is marked accessibilityState.selected so a test can
//    assert the control reflects the current preference.
//  - Picker.Item is a render marker re-attached as Picker.Item.
//
// The factory is deliberately plain JS (no TS type annotations / type refs): a
// jest.mock factory may not reference out-of-scope variables, and the babel
// jest-hoist plugin flags TS type identifiers used inside it before they are
// stripped — so types live at the consuming call site, not here. react /
// react-native are require()d lazily inside the closure for the same reason.
jest.mock("@expo/ui", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require("react")
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Pressable, Text, View } = require("react-native")

  function Host(props: { children?: unknown }) {
    return React.createElement(View, null, props.children)
  }

  // Data-only marker; never rendered directly — Picker reads its props.
  function Item() {
    return null
  }

  function Picker(props: {
    testID?: string
    selectedValue: string | number
    onValueChange: (value: string | number) => void
    children?: unknown
  }) {
    const { testID, selectedValue, onValueChange, children } = props
    const items = React.Children.toArray(children).filter(
      (
        child: unknown,
      ): child is { props: { label: string; value: string | number } } =>
        React.isValidElement(child),
    )

    return React.createElement(
      View,
      { testID },
      items.map(
        (item: { props: { label: string; value: string | number } }) => {
          const { label, value } = item.props
          return React.createElement(
            Pressable,
            {
              key: String(value),
              testID: `${testID ?? "picker"}-item-${String(value)}`,
              accessibilityRole: "button",
              accessibilityLabel: label,
              accessibilityState: { selected: value === selectedValue },
              onPress: () => onValueChange(value),
            },
            React.createElement(Text, null, label),
          )
        },
      ),
    )
  }

  return { Host, Picker: Object.assign(Picker, { Item }) }
})

// The DateTimePicker is @expo/ui's OWN native date/time control (the
// `@expo/ui/community/datetime-picker` subpath, ADR 012) — SwiftUI/Compose, no
// off-device JS, so it must be mocked too. The existing jest.mock("@expo/ui")
// above does NOT cover subpaths, so mock the subpath module explicitly. The mock
// renders the received value's ISO string and a pressable that fires
// onValueChange(changeEvent, picked), matching the real prop shape (value, mode,
// onValueChange, testID). It follows the native contract it stands in for: the
// event is built from the picked Date as @expo/ui's buildChangeEvent does; the
// Android date picker (mode "date" or "datetime") confirms the local day
// 5 January 2030 at the value's time of day, as @expo/ui does, a day no fixture
// opens on so every pick is observable; every other picker confirms
// 2030-01-02T03:04Z.
jest.mock("@expo/ui/community/datetime-picker", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require("react")
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Platform, Pressable, Text } = require("react-native")

  const FIXED_DATE = new Date("2030-01-02T03:04:00.000Z")
  const onPickedDay = (value: Date) => {
    const date = new Date(value)
    date.setFullYear(2030, 0, 5)
    return date
  }

  function DateTimePicker(props: {
    testID?: string
    value: Date
    mode?: "date" | "time" | "datetime"
    disabled?: boolean
    onValueChange?: (event: unknown, date: Date) => void
  }) {
    const { testID, value, disabled, onValueChange, ...rest } = props
    const picked =
      Platform.OS === "android" && props.mode !== "time"
        ? onPickedDay(value)
        : FIXED_DATE
    return React.createElement(
      Pressable,
      {
        ...rest,
        testID,
        accessibilityRole: "adjustable",
        accessibilityState: { disabled: disabled ?? false },
        disabled,
        onPress: () =>
          onValueChange?.(
            {
              nativeEvent: {
                timestamp: picked.getTime(),
                utcOffset: -picked.getTimezoneOffset(),
              },
            },
            picked,
          ),
      },
      React.createElement(Text, null, value.toISOString()),
    )
  }

  return { __esModule: true, default: DateTimePicker, DateTimePicker }
})

jest.mock("@expo/ui/community/menu", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require("react")
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Platform, Pressable, Text, View } = require("react-native")

  type MockMenuAction = {
    id?: string
    title: string
    state?: string
    attributes?: { disabled?: boolean; destructive?: boolean }
    subactions?: MockMenuAction[]
  }
  // Inline sections and submenus render their leaves flat: a test presses the
  // actions, not the native grouping.
  const leaves = (actions: MockMenuAction[]): MockMenuAction[] =>
    actions.flatMap((action) =>
      action.subactions && action.subactions.length > 0
        ? leaves(action.subactions)
        : [action],
    )

  const MenuView = React.forwardRef(function MenuView(
    props: {
      actions: MockMenuAction[]
      shouldOpenOnLongPress?: boolean
      style?: unknown
      testID?: string
      children?: unknown
      onPressAction?: (event: { nativeEvent: { event: string } }) => void
    },
    ref: unknown,
  ) {
    const [expanded, setExpanded] = React.useState(false)
    React.useImperativeHandle(ref, () => ({ show: () => setExpanded(true) }))
    // iOS: the children are the label of a SwiftUI Menu, itself the button.
    // Android: the children sit in an accessible={false} Pressable that opens
    // the menu on press; the children carry their own role.
    // A long-press menu (iOS ContextMenu / Android onLongPress) is no button:
    // the trigger keeps its children's own role and opens on a long press.
    const trigger = React.createElement(
      Pressable,
      props.shouldOpenOnLongPress === true
        ? {
            accessible: false,
            focusable: false,
            onLongPress: () => setExpanded(true),
          }
        : Platform.OS === "ios"
          ? { accessibilityRole: "button", onPress: () => setExpanded(true) }
          : {
              accessible: false,
              focusable: false,
              onPress: () => setExpanded(true),
            },
      props.children,
    )
    return React.createElement(
      View,
      { testID: props.testID, style: props.style },
      trigger,
      expanded &&
        leaves(props.actions).map((action) =>
          React.createElement(
            Pressable,
            {
              key: action.id ?? action.title,
              testID: `menu-action-${action.id ?? action.title}`,
              accessibilityRole: "button",
              accessibilityLabel: action.title,
              accessibilityState: {
                disabled: action.attributes?.disabled ?? false,
                selected: action.state === "on",
              },
              disabled: action.attributes?.disabled,
              onPress: () => {
                props.onPressAction?.({
                  nativeEvent: { event: action.id ?? action.title },
                })
                setExpanded(false)
              },
            },
            React.createElement(Text, null, action.title),
          ),
        ),
    )
  })

  return { __esModule: true, default: MenuView, MenuView }
})

jest.mock("@expo/ui/swift-ui/modifiers", () => {
  const modifier = (type: string, value?: unknown) => ({ $type: type, value })
  return {
    accessibilityIdentifier: (value: string) =>
      modifier("accessibilityIdentifier", value),
    accessibilityLabel: (value: string) =>
      modifier("accessibilityLabel", value),
    accessibilityHint: (value: string) => modifier("accessibilityHint", value),
    accessibilityValue: (value: string) =>
      modifier("accessibilityValue", value),
    accessibilityHidden: (value = true) =>
      modifier("accessibilityHidden", value),
    accessibilityAddTraits: (value: string[]) =>
      modifier("accessibilityAddTraits", value),
    multilineTextAlignment: (value: string) =>
      modifier("multilineTextAlignment", value),
    background: (color: unknown, shape?: unknown) =>
      modifier("background", { color, shape }),
    contentShape: (shape: unknown) => modifier("contentShape", shape),
    layoutPriority: (value: number) => modifier("layoutPriority", value),
    shapes: {
      capsule: () => ({ shape: "capsule" }),
      rectangle: () => ({ shape: "rectangle" }),
      roundedRectangle: (params: object) => ({
        shape: "roundedRectangle",
        ...params,
      }),
    },
    tint: (value: unknown) => modifier("tint", value),
    datePickerStyle: (value: string) => modifier("datePickerStyle", value),
    pickerStyle: (value: string) => modifier("pickerStyle", value),
    tag: (value: string | number) => modifier("tag", value),
    environment: (key: string, value: string) =>
      modifier("environment", { key, value }),
    labelsHidden: () => modifier("labelsHidden"),
    keyboardType: (value: string) => modifier("keyboardType", value),
    textInputAutocapitalization: (value: string) =>
      modifier("textInputAutocapitalization", value),
    autocorrectionDisabled: (value = true) =>
      modifier("autocorrectionDisabled", value),
    submitLabel: (value: string) => modifier("submitLabel", value),
    buttonStyle: (value: string) => modifier("buttonStyle", value),
    disabled: (value = true) => modifier("disabled", value),
    font: (value: unknown) => modifier("font", value),
    foregroundStyle: (value: unknown) => modifier("foregroundStyle", value),
    frame: (value: unknown) => modifier("frame", value),
    lineLimit: (value?: number) => modifier("lineLimit", value),
    minimumScaleFactor: (value: number) =>
      modifier("minimumScaleFactor", value),
    listRowBackground: (value: unknown) => modifier("listRowBackground", value),
    listRowInsets: (value: unknown) => modifier("listRowInsets", value),
    padding: (value: unknown) => modifier("padding", value),
    textFieldStyle: (value: string) => modifier("textFieldStyle", value),
    presentationDetents: (value: unknown) =>
      modifier("presentationDetents", value),
    presentationDragIndicator: (value: string) =>
      modifier("presentationDragIndicator", value),
    interactiveDismissDisabled: (value = true) =>
      modifier("interactiveDismissDisabled", value),
    scrollContentBackground: (value: string) =>
      modifier("scrollContentBackground", value),
    onSubmit: (handler: () => void) => modifier("onSubmit", handler),
  }
})

// SwiftUI applies an identifier set on a container (Form, Section, Group,
// stacks, BottomSheet) to every child and replaces theirs, so every container
// mock throws when it receives a testID or an accessibilityIdentifier modifier,
// and Host throws for the modifier (its testID lands on the UIKit view). This
// catches the identifiers lint L12 cannot follow, such as spread props.
jest.mock("@expo/ui/swift-ui", () => {
  const React = jest.requireActual("react")

  const {
    Pressable,
    Text: NativeText,
    TextInput,
    View,
  } = jest.requireActual("react-native")

  const modifierValue = (
    modifiers: { $type: string; value: unknown }[] | undefined,
    type: string,
  ) => modifiers?.find((modifier) => modifier.$type === type)?.value

  function assertNoContainerIdentifier(
    name: string,
    props: { testID?: unknown; modifiers?: { $type: string }[] },
    { testIDAllowed = false } = {},
  ) {
    const hasModifier = props.modifiers?.some(
      (modifier) => modifier.$type === "accessibilityIdentifier",
    )
    if (hasModifier || (!testIDAllowed && props.testID !== undefined)) {
      throw new Error(
        `SwiftUI ${name} received an accessibility identifier; it cascades onto every child (lint-format.md → L12)`,
      )
    }
  }

  function useNativeState(initialValue: unknown) {
    const state = React.useRef({
      value: initialValue,
      get() {
        return this.value
      },
      set(value: unknown) {
        this.value = value
      },
      onChange: null,
    })
    return state.current
  }

  function Host({
    children,
    ...props
  }: {
    children?: unknown
    modifiers?: { $type: string }[]
  }) {
    assertNoContainerIdentifier("Host", props, { testIDAllowed: true })
    return React.createElement(
      View,
      { testID: "swiftui-host", ...props },
      children,
    )
  }
  function stack(name: string, fixedTestID?: string) {
    return function Stack({
      children,
      ...props
    }: {
      children?: unknown
      testID?: string
      modifiers?: { $type: string }[]
    }) {
      assertNoContainerIdentifier(name, props)
      return React.createElement(
        View,
        fixedTestID ? { ...props, testID: fixedTestID } : props,
        children,
      )
    }
  }
  const VStack = stack("VStack", "swiftui-vstack")
  const HStack = stack("HStack")
  function Text({
    children,
    modifiers,
    ...props
  }: {
    children?: unknown
    modifiers?: { $type: string; value: unknown }[]
  }) {
    return React.createElement(
      NativeText,
      {
        ...props,
        testID: modifierValue(modifiers, "accessibilityIdentifier"),
        foreground: modifierValue(modifiers, "foregroundStyle"),
        textAlign: modifierValue(modifiers, "multilineTextAlignment"),
        frame: modifierValue(modifiers, "frame"),
        accessibilityLabel: modifierValue(modifiers, "accessibilityLabel"),
        ...(modifierValue(modifiers, "accessibilityValue") !== undefined
          ? {
              accessibilityValue: {
                text: modifierValue(modifiers, "accessibilityValue"),
              },
            }
          : {}),
        accessibilityElementsHidden:
          modifierValue(modifiers, "accessibilityHidden") === true || undefined,
        ...((
          (modifierValue(modifiers, "accessibilityAddTraits") as
            | string[]
            | undefined) ?? []
        ).includes("isHeader")
          ? { accessibilityRole: "header" }
          : {}),
        numberOfLines: modifierValue(modifiers, "lineLimit"),
        minimumFontScale: modifierValue(modifiers, "minimumScaleFactor"),
      },
      children,
    )
  }
  function TextField(props: {
    testID?: string
    text: { get: () => string; set: (value: string) => void }
    placeholder?: string
    onTextChange?: (value: string) => void
    modifiers?: { $type: string; value: unknown }[]
  }) {
    const [value, setValue] = React.useState(props.text.get())
    const isDisabled = modifierValue(props.modifiers, "disabled") === true
    return React.createElement(TextInput, {
      testID:
        props.testID ??
        modifierValue(props.modifiers, "accessibilityIdentifier"),
      value,
      placeholder: props.placeholder,
      editable: !isDisabled,
      accessibilityLabel: modifierValue(props.modifiers, "accessibilityLabel"),
      keyboardType: modifierValue(props.modifiers, "keyboardType"),
      returnKeyType: modifierValue(props.modifiers, "submitLabel"),
      autoCapitalize:
        modifierValue(props.modifiers, "textInputAutocapitalization") ===
        "never"
          ? "none"
          : undefined,
      autoCorrect:
        modifierValue(props.modifiers, "autocorrectionDisabled") === true
          ? false
          : undefined,
      onSubmitEditing: modifierValue(props.modifiers, "onSubmit"),
      onChangeText: (nextValue: string) => {
        props.text.set(nextValue)
        setValue(nextValue)
        props.onTextChange?.(nextValue)
      },
    })
  }
  Object.assign(TextField, { Placeholder: stack("TextField.Placeholder") })
  function Button(props: {
    testID?: string
    label?: string
    children?: unknown
    onPress?: () => void
    modifiers?: { $type: string; value: unknown }[]
  }) {
    const isDisabled = modifierValue(props.modifiers, "disabled") === true
    return React.createElement(
      Pressable,
      {
        testID:
          props.testID ??
          modifierValue(props.modifiers, "accessibilityIdentifier"),
        accessibilityRole: "button",
        accessibilityLabel:
          modifierValue(props.modifiers, "accessibilityLabel") ?? props.label,
        accessibilityHint: modifierValue(props.modifiers, "accessibilityHint"),
        accessibilityValue: {
          text: modifierValue(props.modifiers, "accessibilityValue"),
        },
        accessibilityState: {
          disabled: isDisabled,
          selected: Boolean(
            modifierValue(props.modifiers, "accessibilityValue"),
          ),
        },
        disabled: isDisabled,
        onPress: props.onPress,
      },
      props.children ?? React.createElement(NativeText, null, props.label),
    )
  }
  function Form({
    children,
    ...props
  }: {
    children?: unknown
    testID?: string
    modifiers?: { $type: string; value: unknown }[]
  }) {
    assertNoContainerIdentifier("Form", props)
    return React.createElement(
      View,
      {
        testID: "swiftui-form-scroll-owner",
        tint: modifierValue(props.modifiers, "tint"),
      },
      children,
    )
  }
  function Section(props: {
    title?: string
    footer?: unknown
    children?: unknown
    testID?: string
    modifiers?: { $type: string; value: unknown }[]
  }) {
    assertNoContainerIdentifier("Section", props)
    return React.createElement(
      View,
      null,
      props.title ? React.createElement(NativeText, null, props.title) : null,
      props.children,
      props.footer ?? null,
    )
  }
  function LabeledContent(props: {
    label?: unknown
    children?: unknown
    modifiers?: { $type: string; value: unknown }[]
  }) {
    return React.createElement(
      View,
      {
        testID: modifierValue(props.modifiers, "accessibilityIdentifier"),
        accessibilityLabel:
          modifierValue(props.modifiers, "accessibilityLabel") ??
          (typeof props.label === "string" ? props.label : undefined),
        accessibilityValue: {
          text: modifierValue(props.modifiers, "accessibilityValue"),
        },
      },
      typeof props.label === "string"
        ? React.createElement(NativeText, null, props.label)
        : props.label,
      props.children,
    )
  }
  // A menu that is closed has no items, and an item closes it.
  const CloseMenu = React.createContext(null)
  function Menu(props: {
    label: unknown
    children?: unknown
    modifiers?: { $type: string; value: unknown }[]
  }) {
    const [isOpen, setOpen] = React.useState(false)
    return React.createElement(
      View,
      null,
      React.createElement(
        Pressable,
        {
          testID: modifierValue(props.modifiers, "accessibilityIdentifier"),
          accessibilityRole: "button",
          accessibilityLabel: modifierValue(
            props.modifiers,
            "accessibilityLabel",
          ),
          accessibilityValue: {
            text: modifierValue(props.modifiers, "accessibilityValue"),
          },
          onPress: () => setOpen(true),
        },
        typeof props.label === "string"
          ? React.createElement(NativeText, null, props.label)
          : props.label,
      ),
      isOpen
        ? React.createElement(
            CloseMenu.Provider,
            { value: () => setOpen(false) },
            props.children,
          )
        : null,
    )
  }
  function Divider() {
    return React.createElement(View, { testID: "swiftui-divider" })
  }
  function Toggle(props: {
    label?: string
    children?: unknown
    isOn?: boolean
    onIsOnChange?: (value: boolean) => void
    modifiers?: { $type: string; value: unknown }[]
  }) {
    const closeMenu = React.useContext(CloseMenu)
    return React.createElement(
      Pressable,
      {
        testID: modifierValue(props.modifiers, "accessibilityIdentifier"),
        accessibilityRole: "switch",
        accessibilityLabel: props.label,
        accessibilityState: { checked: props.isOn },
        onPress: () => {
          closeMenu?.()
          props.onIsOnChange?.(!props.isOn)
        },
        onValueChange: props.onIsOnChange,
      },
      props.children ?? React.createElement(NativeText, null, props.label),
    )
  }
  // A Picker whose options are `Text` children carrying a `tag` modifier. The
  // segmented style (UISegmentedControl) exposes each segment as a button
  // with the selected trait; the hidden label names the whole control.
  function Picker(props: {
    label?: unknown
    selection?: unknown
    onSelectionChange?: (value: unknown) => void
    children?: unknown
    modifiers?: { $type: string; value: unknown }[]
    testID?: string
  }) {
    const options = React.Children.toArray(props.children).filter(
      (child: unknown) => React.isValidElement(child),
    ) as {
      key: string
      props: {
        children?: unknown
        modifiers?: { $type: string; value: unknown }[]
      }
    }[]
    return React.createElement(
      View,
      {
        testID: props.testID,
        pickerStyle: modifierValue(props.modifiers, "pickerStyle"),
        accessibilityLabel:
          typeof props.label === "string" ? props.label : undefined,
      },
      options.map((option) => {
        const value = modifierValue(option.props.modifiers, "tag")
        return React.createElement(
          Pressable,
          {
            key: option.key,
            testID: modifierValue(
              option.props.modifiers,
              "accessibilityIdentifier",
            ),
            accessibilityRole: "button",
            accessibilityState: { selected: value === props.selection },
            onPress: () => props.onSelectionChange?.(value),
          },
          React.createElement(NativeText, null, option.props.children),
        )
      }),
    )
  }
  function DatePicker(props: {
    title?: string
    selection?: Date
    range?: unknown
    displayedComponents?: string[]
    onDateChange?: (date: Date) => void
    testID?: string
    modifiers?: { $type: string; value: unknown }[]
  }) {
    const disabled = modifierValue(props.modifiers, "disabled") as
      | boolean
      | undefined
    return React.createElement(
      Pressable,
      {
        testID: props.testID,
        accessibilityRole: "adjustable",
        accessibilityLabel: props.title,
        accessibilityState: { disabled: disabled ?? false },
        disabled,
        title: props.title,
        range: props.range,
        displayedComponents: props.displayedComponents,
        modifiers: props.modifiers,
        onPress: () =>
          props.onDateChange?.(new Date("2030-01-02T03:04:00.000Z")),
      },
      React.createElement(NativeText, null, props.selection?.toISOString()),
    )
  }
  function Image(props: {
    systemName?: string
    color?: unknown
    modifiers?: { $type: string; value: unknown }[]
  }) {
    return React.createElement(View, {
      testID: `swiftui-image-${props.systemName}`,
      color: props.color,
      modifiers: props.modifiers,
    })
  }
  function BottomSheet(props: {
    isPresented: boolean
    onIsPresentedChange: (value: boolean) => void
    children?: unknown
    testID?: string
    modifiers?: { $type: string }[]
  }) {
    assertNoContainerIdentifier("BottomSheet", props)
    if (!props.isPresented) return null
    return React.createElement(
      View,
      {
        testID: "swiftui-bottom-sheet",
        onIsPresentedChange: props.onIsPresentedChange,
      },
      props.children,
    )
  }
  function Group(props: {
    children?: unknown
    testID?: string
    modifiers?: { $type: string; value: unknown }[]
  }) {
    assertNoContainerIdentifier("Group", props)
    return React.createElement(
      View,
      { testID: "swiftui-group", modifiers: props.modifiers },
      props.children,
    )
  }
  function ProgressView(props: object) {
    return React.createElement(View, props)
  }
  function RNHostView({ children }: { children?: unknown }) {
    return React.createElement(View, { testID: "swiftui-rn-host" }, children)
  }
  function Spacer(props: object) {
    return React.createElement(View, props)
  }
  // An adjustable element: increment/decrement accessibility actions step the
  // value within [min, max] and call onValueChange, as SwiftUI's Stepper does.
  function Stepper(props: {
    label: string
    value?: number
    min?: number
    max?: number
    step?: number
    onValueChange: (value: number) => void
    modifiers?: { $type: string; value: unknown }[]
  }) {
    const value = props.value ?? 0
    const step = props.step ?? 1
    const clamp = (next: number) =>
      Math.min(props.max ?? Infinity, Math.max(props.min ?? -Infinity, next))
    return React.createElement(
      View,
      {
        testID: modifierValue(props.modifiers, "accessibilityIdentifier"),
        accessible: true,
        accessibilityRole: "adjustable",
        // SwiftUI reads the label and the modifier one after the other, as seen on iPhone.
        accessibilityLabel: [
          props.label,
          modifierValue(props.modifiers, "accessibilityLabel"),
        ]
          .filter(Boolean)
          .join(", "),
        accessibilityValue: {
          now: value,
          min: props.min,
          max: props.max,
          text: modifierValue(props.modifiers, "accessibilityValue"),
        },
        accessibilityActions: [{ name: "increment" }, { name: "decrement" }],
        onAccessibilityAction: (event: {
          nativeEvent: { actionName: string }
        }) =>
          props.onValueChange(
            clamp(
              event.nativeEvent.actionName === "increment"
                ? value + step
                : value - step,
            ),
          ),
      },
      React.createElement(NativeText, null, props.label),
    )
  }

  return {
    Stepper,
    BottomSheet,
    Button,
    DatePicker,
    Divider,
    Form,
    Group,
    HStack,
    Host,
    Image,
    LabeledContent,
    Menu,
    Picker,
    ProgressView,
    RNHostView,
    Spacer,
    Section,
    Text,
    TextField,
    Toggle,
    useNativeState,
    VStack,
  }
})

jest.mock("@expo/ui/jetpack-compose/modifiers", () => {
  const modifier = (type: string, value?: unknown) => ({ $type: type, value })
  return {
    align: (value: string) => modifier("align", value),
    background: (color: unknown) => modifier("background", color),
    clickable: (handler: () => void) => modifier("clickable", handler),
    clip: (shape: unknown) => modifier("clip", shape),
    defaultMinSize: (value: unknown) => modifier("defaultMinSize", value),
    padding: (start: number, top: number, end: number, bottom: number) =>
      modifier("padding", { start, top, end, bottom }),
    selectableGroup: () => modifier("selectableGroup"),
    Shapes: {
      RoundedCorner: (params: unknown) => ({ type: "roundedCorner", params }),
    },
    fillMaxWidth: (value = 1) => modifier("fillMaxWidth", value),
    horizontalScroll: () => modifier("horizontalScroll"),
    fillMaxSize: (value = 1) => modifier("fillMaxSize", value),
    imePadding: () => modifier("imePadding"),
    onSizeChanged: (handler: unknown) => modifier("onSizeChanged", handler),
    offset: (x: number, y: number) => modifier("offset", { x, y }),
    selectable: (selected: boolean, handler: () => void, role?: string) =>
      modifier("selectable", { selected, handler, role }),
    semantics: (value: unknown) => modifier("semantics", value),
    size: (width: number, height: number) =>
      modifier("size", { width, height }),
    testID: (value: string) => modifier("testID", value),
    toggleable: (value: boolean, handler: () => void) =>
      modifier("toggleable", { value, handler }),
    verticalScroll: () => modifier("verticalScroll"),
    weight: (value: number) => modifier("weight", value),
    width: (value: number) => modifier("width", value),
  }
})

jest.mock("@expo/ui/jetpack-compose", () => {
  const React = jest.requireActual("react")

  const {
    Pressable,
    Text: NativeText,
    TextInput,
    View,
  } = jest.requireActual("react-native")

  const testID = (modifiers: { $type: string; value: unknown }[] | undefined) =>
    modifiers?.find((modifier) => modifier.$type === "testID")?.value

  function useNativeState(initialValue: unknown) {
    const state = React.useRef({
      value: initialValue,
      get() {
        return this.value
      },
      set(value: unknown) {
        this.value = value
        this.fields.forEach((show: (value: unknown) => void) => show(value))
      },
      onChange: null,
      // The fields on screen that show this state. Compose redraws them by itself.
      fields: new Set(),
    })
    return state.current
  }
  // The roles that a host overrides, which its children read back.
  const ColorOverrides = React.createContext(undefined)
  function Host({
    children,
    modifiers,
    ...props
  }: {
    children?: unknown
    colorOverrides?: Record<string, string>
    modifiers?: { $type: string; value: unknown }[]
  }) {
    return React.createElement(
      ColorOverrides.Provider,
      { value: props.colorOverrides },
      React.createElement(
        View,
        { ...props, testID: testID(modifiers) ?? "compose-host" },
        children,
      ),
    )
  }
  function Slot({ children }: { children?: unknown }) {
    return React.createElement(React.Fragment, null, children)
  }
  function AlertDialog(props: {
    children?: unknown
    modifiers?: { $type: string; value: unknown }[]
    properties?: unknown
    onDismissRequest?: () => void
  }) {
    return React.createElement(
      View,
      {
        testID: testID(props.modifiers),
        modifierTypes: props.modifiers?.map((modifier) => modifier.$type),
        properties: props.properties,
        padding: modifierOf(props.modifiers, "padding"),
        margin: props.modifiers?.find(
          (modifier) => modifier.$type === "timecalendarOuterMargin",
        ),
        onDismissRequest: props.onDismissRequest,
      },
      props.children,
    )
  }
  Object.assign(AlertDialog, {
    Title: Slot,
    Text: Slot,
    ConfirmButton: Slot,
    DismissButton: Slot,
    Icon: Slot,
  })
  function TextFieldLabel({ children }: { children?: unknown }) {
    return React.createElement(React.Fragment, null, children)
  }
  const textOf = (node: unknown): string => {
    if (typeof node === "string") return node
    if (Array.isArray(node)) return node.map(textOf).join("")
    return React.isValidElement(node)
      ? textOf((node as { props: { children?: unknown } }).props.children)
      : ""
  }
  // Compose announces the Label slot as the field's name.
  const fieldLabel = (children: unknown) =>
    textOf(
      React.Children.toArray(children).filter(
        (child: unknown) =>
          React.isValidElement(child) &&
          (child as { type: unknown }).type === TextFieldLabel,
      ),
    ) || undefined
  function OutlinedTextField(props: {
    ref?: unknown
    value: {
      get: () => string
      set: (value: string) => void
      fields: Set<(value: string) => void>
    }
    colors?: unknown
    textSelectionColors?: unknown
    enabled?: boolean
    onValueChange?: (value: string) => void
    onFocusChanged?: (focused: boolean) => void
    modifiers?: { $type: string; value: unknown }[]
    children?: unknown
    keyboardOptions?: {
      keyboardType?: string
      imeAction?: string
      capitalization?: string
      autoCorrectEnabled?: boolean
    }
    keyboardActions?: { onDone?: (value: string) => void }
    isError?: boolean
  }) {
    const [value, setValue] = React.useState(props.value.get())
    const [selection, setSelection] = React.useState(undefined)
    // Compose keeps a caret inside the text, and one that nobody moved where it was.
    const inText = (place: number) => Math.min(place, value.length)
    const caretAfter = (text: string) =>
      setSelection({ start: text.length, end: text.length })
    const { fields } = props.value
    React.useEffect(() => {
      fields.add(setValue)
      return () => {
        fields.delete(setValue)
      }
    }, [fields])
    const { onFocusChanged } = props
    React.useImperativeHandle(props.ref, () => ({
      blur: async () => onFocusChanged?.(false),
      setText: async (text: string) => {
        props.value.set(text)
        caretAfter(text)
      },
      setSelection: async (start: number, end: number) =>
        setSelection({ start, end }),
    }))
    const semantics = modifierOf(props.modifiers, "semantics") as
      | { contentDescription?: string }
      | undefined
    return React.createElement(
      View,
      null,
      React.createElement(TextInput, {
        testID: testID(props.modifiers),
        value,
        // A description set on the field takes the place of its label.
        accessibilityLabel:
          semantics?.contentDescription ?? fieldLabel(props.children),
        colors: props.colors,
        textSelectionColors: props.textSelectionColors,
        selection: selection && {
          start: inText(selection.start),
          end: inText(selection.end),
        },
        width: modifierOf(props.modifiers, "width"),
        onFocus: () => onFocusChanged?.(true),
        onBlur: () => onFocusChanged?.(false),
        editable: props.enabled,
        keyboardType: props.keyboardOptions?.keyboardType,
        returnKeyType: props.keyboardOptions?.imeAction,
        autoCapitalize: props.keyboardOptions?.capitalization,
        autoCorrect: props.keyboardOptions?.autoCorrectEnabled,
        accessibilityState: { invalid: props.isError },
        onSubmitEditing: () =>
          props.keyboardActions?.onDone?.(props.value.get()),
        onChangeText: (nextValue: string) => {
          props.value.set(nextValue)
          setValue(nextValue)
          caretAfter(nextValue)
          props.onValueChange?.(nextValue)
        },
      }),
      props.children,
    )
  }
  Object.assign(OutlinedTextField, {
    Label: TextFieldLabel,
    Placeholder: Slot,
    LeadingIcon: Slot,
    TrailingIcon: Slot,
    Prefix: Slot,
    Suffix: Slot,
    SupportingText: Slot,
  })
  // An M3 button merges its descendants into one node, so a child label's
  // semantics description becomes the button's name.
  const mergedDescription = (children: unknown) =>
    React.Children.toArray(children)
      .map(
        (child: unknown) =>
          (
            (
              child as {
                props?: {
                  modifiers?: {
                    $type: string
                    contentDescription?: string
                  }[]
                }
              }
            ).props?.modifiers ?? []
          ).find((modifier) => modifier.$type === "timecalendarSemantics")
            ?.contentDescription,
      )
      .find((description: unknown) => typeof description === "string")
  function TextButton(props: {
    children?: unknown
    enabled?: boolean
    onClick?: () => void
    colors?: unknown
    modifiers?: { $type: string; value: unknown }[]
  }) {
    return React.createElement(
      Pressable,
      {
        testID: testID(props.modifiers),
        accessibilityRole: "button",
        accessibilityLabel: mergedDescription(props.children),
        accessibilityState: { disabled: props.enabled === false },
        disabled: props.enabled === false,
        colors: props.colors,
        minSize: modifierOf(props.modifiers, "defaultMinSize"),
        onPress: props.onClick,
      },
      props.children,
    )
  }
  // M3 IconButton is a Role.Button node; its name is the Icon's description.
  function IconButton(props: {
    children?: unknown
    enabled?: boolean
    onClick?: () => void
    colors?: unknown
    modifiers?: { $type: string; value: unknown }[]
  }) {
    return React.createElement(
      Pressable,
      {
        testID: testID(props.modifiers),
        accessibilityRole: "button",
        accessibilityState: { disabled: props.enabled === false },
        disabled: props.enabled === false,
        colors: props.colors,
        size: modifierOf(props.modifiers, "size"),
        onPress: props.onClick,
      },
      props.children,
    )
  }
  // M3 names no toggle button by itself: it is a Role.Checkbox node, and its name is
  // the description of its content.
  function FilledIconToggleButton(props: {
    children?: unknown
    checked: boolean
    onCheckedChange?: (checked: boolean) => void
    colors?: unknown
    modifiers?: { $type: string; value: unknown }[]
  }) {
    return React.createElement(
      Pressable,
      {
        testID: testID(props.modifiers),
        accessibilityRole: "checkbox",
        accessibilityLabel: mergedDescription(props.children),
        accessibilityState: { checked: props.checked },
        colors: props.colors,
        size: modifierOf(props.modifiers, "size"),
        onPress: () => props.onCheckedChange?.(!props.checked),
      },
      props.children,
    )
  }
  const Button = TextButton
  const OutlinedButton = TextButton
  const Shape = { RoundedCorner: () => null }
  // The anchored M3 menu: the trigger always renders, the items only while
  // `expanded`, mirroring the Compose popup.
  function DropdownMenu(props: {
    children?: unknown
    expanded?: boolean
    onDismissRequest?: () => void
    modifiers?: { $type: string; value: unknown }[]
  }) {
    const parts = React.Children.toArray(props.children) as {
      type?: { tag?: string }
      props: { children?: unknown }
    }[]
    const trigger = parts.filter((part) => part.type?.tag === "Trigger")
    const items = parts.filter((part) => part.type?.tag === "Items")
    return React.createElement(
      View,
      {
        testID: testID(props.modifiers),
        expanded: props.expanded === true,
        onDismissRequest: props.onDismissRequest,
      },
      trigger.map((part) => part.props.children),
      props.expanded ? items.map((part) => part.props.children) : null,
    )
  }
  function MenuTrigger({ children }: { children?: unknown }) {
    return React.createElement(React.Fragment, null, children)
  }
  MenuTrigger.tag = "Trigger"
  function MenuItems({ children }: { children?: unknown }) {
    return React.createElement(React.Fragment, null, children)
  }
  MenuItems.tag = "Items"
  Object.assign(DropdownMenu, {
    Trigger: MenuTrigger,
    Items: MenuItems,
    Preview: Slot,
  })
  function DropdownMenuItem(props: {
    children?: unknown
    enabled?: boolean
    onClick?: () => void
    elementColors?: unknown
    modifiers?: { $type: string; value: unknown }[]
  }) {
    return React.createElement(
      Pressable,
      {
        testID: testID(props.modifiers),
        accessibilityRole: "menuitem",
        accessibilityState: { disabled: props.enabled === false },
        disabled: props.enabled === false,
        elementColors: props.elementColors,
        onPress: props.onClick,
      },
      props.children,
    )
  }
  Object.assign(DropdownMenuItem, {
    Text: Slot,
    LeadingIcon: Slot,
    TrailingIcon: Slot,
    SupportingText: Slot,
  })
  function HorizontalDivider(props: {
    color?: string
    modifiers?: { $type: string; value: unknown }[]
  }) {
    return React.createElement(View, {
      testID: testID(props.modifiers) ?? "compose-divider",
      color: props.color,
    })
  }
  function LazyColumn(props: { children?: unknown; contentPadding?: unknown }) {
    return React.createElement(
      View,
      {
        testID: "compose-lazy-column-scroll-owner",
        contentPadding: props.contentPadding,
      },
      props.children,
    )
  }
  const modifierOf = (
    modifiers: { $type: string; value: unknown }[] | undefined,
    type: string,
  ) => modifiers?.find((modifier) => modifier.$type === type)?.value
  function selectableProps(
    modifiers: { $type: string; value: unknown }[] | undefined,
  ) {
    const click = modifierOf(modifiers, "clickable") as (() => void) | undefined
    const selectable = modifierOf(modifiers, "selectable") as
      | { selected: boolean; handler: () => void; role?: string }
      | undefined
    const toggleable = modifierOf(modifiers, "toggleable") as
      | { value: boolean; handler: () => void }
      | undefined
    // A bare Compose clickable exposes no role to TalkBack, so only selectable,
    // toggleable and the app's semantics modifier project one.
    const semantics = modifiers?.find(
      (modifier) => modifier.$type === "timecalendarSemantics",
    ) as { contentDescription?: string; role?: string } | undefined
    return {
      testID: testID(modifiers),
      // A selectable without a role is a bare "selected" node for TalkBack.
      accessibilityRole: selectable
        ? selectable.role === "radioButton"
          ? "radio"
          : (selectable.role ?? semantics?.role)
        : toggleable
          ? "switch"
          : semantics?.role,
      accessibilityLabel: semantics?.contentDescription,
      accessibilityState: {
        selected: selectable?.selected,
        checked: selectable?.selected ?? toggleable?.value,
      },
      onPress: click ?? selectable?.handler ?? toggleable?.handler,
      shape: modifierOf(modifiers, "clip"),
      padding: modifierOf(modifiers, "padding"),
    }
  }
  // A Compose node without a click/select/toggle modifier is not a control,
  // so it renders as a plain View rather than an activatable Pressable.
  const hostFor = (onPress: unknown) => (onPress ? Pressable : View)
  function Row(props: {
    children?: unknown
    verticalAlignment?: string
    horizontalArrangement?: unknown
    modifiers?: { $type: string; value: unknown }[]
  }) {
    const semantics = selectableProps(props.modifiers)
    return React.createElement(
      hostFor(semantics.onPress),
      {
        ...semantics,
        minSize: modifierOf(props.modifiers, "defaultMinSize"),
        background: modifierOf(props.modifiers, "background"),
        verticalAlignment: props.verticalAlignment,
        horizontalArrangement: props.horizontalArrangement,
      },
      props.children,
    )
  }
  function Icon(props: {
    source: unknown
    tint?: unknown
    contentDescription?: string
    modifiers?: { $type: string; value: unknown }[]
  }) {
    return React.createElement(View, {
      testID: "compose-icon",
      source: props.source,
      tint: props.tint,
      offset: modifierOf(props.modifiers, "offset"),
      accessibilityLabel: props.contentDescription,
    })
  }
  function FloatingActionButton(props: {
    children?: unknown
    onClick?: () => void
    modifiers?: { $type: string; value: unknown }[]
  }) {
    return React.createElement(
      Pressable,
      {
        testID: testID(props.modifiers),
        accessibilityRole: "button",
        onPress: props.onClick,
      },
      props.children,
    )
  }
  Object.assign(FloatingActionButton, { Icon: Slot })
  // The extended FAB merges its icon and text slots into one button node,
  // named by the visible text.
  function ExtendedFloatingActionButton(props: {
    children?: unknown
    onClick?: () => void
    modifiers?: { $type: string; value: unknown }[]
  }) {
    return React.createElement(
      Pressable,
      {
        testID: testID(props.modifiers),
        accessibilityRole: "button",
        extended: true,
        onPress: props.onClick,
      },
      props.children,
    )
  }
  Object.assign(ExtendedFloatingActionButton, { Icon: Slot, Text: Slot })
  function Badge(props: { children?: unknown }) {
    return React.createElement(
      View,
      { testID: "compose-badge" },
      props.children,
    )
  }
  const palette = {
    primary: "#primary",
    onSurface: "#onSurface",
    onSurfaceVariant: "#onSurfaceVariant",
    onSecondaryContainer: "#onSecondaryContainer",
    surfaceContainer: "#surfaceContainer",
    outlineVariant: "#outlineVariant",
    error: "#error",
    errorContainer: "#errorContainer",
    onErrorContainer: "#onErrorContainer",
  }
  function useMaterialColors() {
    return { ...palette, ...React.useContext(ColorOverrides) }
  }
  const getMaterialColors = jest.fn(() => palette)
  function ListItem(props: {
    children?: unknown
    colors?: unknown
    modifiers?: { $type: string; value: unknown }[]
  }) {
    const semantics = selectableProps(props.modifiers)
    return React.createElement(
      hostFor(semantics.onPress),
      {
        ...semantics,
        colors: props.colors,
        modifierTypes: props.modifiers?.map((modifier) => modifier.$type),
      },
      props.children,
    )
  }
  Object.assign(ListItem, {
    HeadlineContent: Slot,
    OverlineContent: Slot,
    SupportingContent: Slot,
    LeadingContent: Slot,
    TrailingContent: Slot,
  })
  function RadioButton(props: { selected: boolean; onClick?: () => void }) {
    return React.createElement(hostFor(props.onClick), {
      accessibilityRole: props.onClick ? "radio" : undefined,
      accessibilityState: { selected: props.selected, checked: props.selected },
      onPress: props.onClick,
    })
  }
  function Switch(props: {
    value: boolean
    onCheckedChange?: (value: boolean) => void
    modifiers?: { $type: string; value: unknown }[]
  }) {
    const onNativeCheckedChange = (value: boolean) =>
      props.onCheckedChange?.(value)
    // The native Switch always passes Compose a non-null onCheckedChange, so it
    // is its own toggle node even inside a toggleable row.
    return React.createElement(Pressable, {
      testID: testID(props.modifiers),
      accessibilityRole: "switch",
      accessibilityState: { checked: props.value },
      onPress: () => onNativeCheckedChange(!props.value),
      onValueChange: onNativeCheckedChange,
    })
  }
  function Column(props: {
    children?: unknown
    modifiers?: { $type: string; value: unknown }[]
  }) {
    return React.createElement(
      View,
      {
        testID: testID(props.modifiers),
        modifierTypes: props.modifiers?.map((modifier) => modifier.$type),
        onSizeChanged: modifierOf(props.modifiers, "onSizeChanged"),
      },
      props.children,
    )
  }
  function Box(props: { children?: unknown }) {
    return React.createElement(View, null, props.children)
  }
  function Text(props: {
    children?: unknown
    color?: string
    maxLines?: number
    style?: { typography?: string }
    modifiers?: { $type: string; value: unknown }[]
  }) {
    const semantics = props.modifiers?.find(
      (modifier) => modifier.$type === "timecalendarSemantics",
    ) as { contentDescription?: string; heading?: boolean } | undefined
    return React.createElement(
      NativeText,
      {
        testID: testID(props.modifiers),
        color: props.color,
        maxLines: props.maxLines,
        typography: props.style?.typography,
        ...(semantics?.heading ? { accessibilityRole: "header" } : {}),
        ...(semantics?.contentDescription
          ? { accessibilityLabel: semantics.contentDescription }
          : {}),
      },
      props.children,
    )
  }
  function RNHostView({ children }: { children?: unknown }) {
    return React.createElement(View, { testID: "compose-rn-host" }, children)
  }
  // M3 FilterChip: a toggleable node (Role.Checkbox) whose name is its label
  // slot and whose checked state is `selected`.
  function FilterChip(props: {
    children?: unknown
    selected: boolean
    onClick?: () => void
    modifiers?: { $type: string; value: unknown }[]
  }) {
    return React.createElement(
      Pressable,
      {
        testID: testID(props.modifiers),
        accessibilityRole: "checkbox",
        accessibilityState: { checked: props.selected },
        onPress: props.onClick,
      },
      props.children,
    )
  }
  FilterChip.Label = Slot
  FilterChip.LeadingIcon = Slot
  // M3 single-choice segmented buttons: the row is a selectable group and
  // each SegmentedButton a Role.RadioButton node named by its label slot.
  function SingleChoiceSegmentedButtonRow(props: {
    children?: unknown
    modifiers?: { $type: string; value: unknown }[]
  }) {
    return React.createElement(
      View,
      {
        testID: testID(props.modifiers),
        modifierTypes: props.modifiers?.map((modifier) => modifier.$type),
      },
      props.children,
    )
  }
  function SegmentedButton(props: {
    children?: unknown
    selected?: boolean
    onClick?: () => void
    modifiers?: { $type: string; value: unknown }[]
  }) {
    return React.createElement(
      Pressable,
      {
        testID: testID(props.modifiers),
        accessibilityRole: "radio",
        accessibilityState: { selected: props.selected === true },
        onPress: props.onClick,
      },
      props.children,
    )
  }
  SegmentedButton.Label = Slot
  function CircularProgressIndicator(props: {
    modifiers?: { $type: string; value: unknown }[]
  }) {
    return React.createElement(View, { testID: testID(props.modifiers) })
  }

  return {
    AlertDialog,
    Badge,
    Box,
    Button,
    CircularProgressIndicator,
    Column,
    DropdownMenu,
    DropdownMenuItem,
    ExtendedFloatingActionButton,
    FilledIconToggleButton,
    FilterChip,
    FloatingActionButton,
    HorizontalDivider,
    getMaterialColors,
    Host,
    Icon,
    IconButton,
    LazyColumn,
    ListItem,
    OutlinedButton,
    OutlinedTextField,
    RadioButton,
    RNHostView,
    Row,
    SegmentedButton,
    Shape,
    SingleChoiceSegmentedButtonRow,
    Switch,
    Text,
    TextButton,
    useMaterialColors,
    useNativeState,
  }
})

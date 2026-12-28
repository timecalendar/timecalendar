import { type Href, router } from "expo-router"
import type { SFSymbol } from "expo-symbols"
import { type ReactElement, type ReactNode, useContext } from "react"
import {
  Platform,
  Pressable,
  type StyleProp,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from "react-native"

import { useListPalette } from "@/components/chrome"
import type { ButtonLayoutStyle } from "@/design/button/button"
import { Icon, type MaterialGlyph } from "@/design/icon/icon"
import {
  groupedShape,
  hasDividerBelow,
  useRowGeometry,
} from "@/design/list/grouped-shape"
import {
  highlightSegments,
  type ListRowTextRange,
} from "@/design/list/highlight-segments"
import {
  ListPlainContext,
  type ListRowPosition,
  ListRowPositionContext,
} from "@/design/list/list-row-position"
import { joinRowName } from "@/design/list/row-name"
import { Separator } from "@/design/list/separator"
import { useSwipeAccessibilityActions } from "@/design/swipe/swipe-actions-context"
import { ThemedText } from "@/design/text/themed-text"
import { useColorScheme } from "@/hooks/use-color-scheme"
import {
  ChevronMaxFontScale,
  IconSize,
  IconTileGlyph,
  type IconTileTone,
  IconTileTones,
  ListGeometry,
  Spacing,
  StateOpacity,
  useDestructiveTextColor,
  useIsAccessibilityTextSize,
  useLineLimit,
  useTheme,
} from "@/theme"

export type ListRowLeading =
  | {
      icon: {
        ios: SFSymbol
        android: MaterialGlyph
        /** The iPhone tile, in the colors of the Settings list. Pink without it. */
        tone?: IconTileTone | undefined
      }
    }
  | { element: ReactElement; width: number }

export type ListRowOverline = {
  text: string
  tone: "positive" | "informational" | "destructive"
}

export type ListRowLayoutStyle = ButtonLayoutStyle

export type { ListRowTextRange }

// Search matches to emphasize in the row's own text (the brand wash: the
// `onPrimarySoft` label on the `primarySoft` fill). Visual only: the spoken
// name is the plain text.
export type ListRowHighlights = {
  label?: readonly ListRowTextRange[] | undefined
  subtitle?: readonly ListRowTextRange[] | undefined
  /** One entry per `details` line, by index. */
  details?: readonly (readonly ListRowTextRange[] | undefined)[] | undefined
}

type ListRowBase = {
  label: string
  subtitle?: string | undefined
  details?: readonly string[] | undefined
  overline?: ListRowOverline | undefined
  value?: string | undefined
  leading?: ListRowLeading | undefined
  /** Deletes or loses something: the label takes the red of such an action. */
  destructive?: boolean | undefined
  /** Does something here, where a row says or opens something: the label is pink. */
  action?: boolean | undefined
  // A withdrawn item (a cancelled event): the label is struck through and
  // muted to the secondary color so it reads as void at a glance.
  struck?: boolean | undefined
  highlights?: ListRowHighlights | undefined
  accessibilityLabel?: string | undefined
  testID: string
  position?: ListRowPosition | undefined
  style?: StyleProp<ListRowLayoutStyle>
}

type ListRowTrailingState =
  | {
      selected?: boolean | undefined
      trailing?: "chevron" | undefined
      expanded?: never
    }
  | { expanded: boolean; selected?: never; trailing?: never }

type ListRowAction = {
  hint?: string | undefined
  disabled?: boolean | undefined
} & ListRowTrailingState &
  ({ onPress: () => void; href?: never } | { href: Href; onPress?: never })

type ListRowStatic = {
  onPress?: never
  href?: never
  hint?: never
  selected?: never
  expanded?: never
  disabled?: never
  trailing?: ReactElement | undefined
}

export type ListRowProps = ListRowBase & (ListRowAction | ListRowStatic)

/** At the normal text size. See `useLineLimit`. */
const LINES = { label: 8, supporting: 8, value: 4, overline: 2 } as const
const UNBREAKABLE_WORD_MIN_SCALE = 0.5

function leadingWidth(leading: ListRowLeading | undefined): number | undefined {
  if (!leading) return undefined
  if ("element" in leading) return leading.width
  return Platform.OS === "ios"
    ? ListGeometry.ios.leadingIconTile
    : ListGeometry.android.leadingIcon
}

function LeadingSlot({
  leading,
  width,
  stacked,
}: {
  leading: ListRowLeading
  width: number
  stacked: boolean
}) {
  const palette = useListPalette()
  const scheme = useColorScheme() === "dark" ? "dark" : "light"
  const ios = Platform.OS === "ios"
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.leading,
        { width, alignSelf: stacked ? "flex-start" : "center" },
      ]}
    >
      {"element" in leading ? (
        leading.element
      ) : ios ? (
        <View
          style={[
            styles.iconTile,
            {
              width: ListGeometry.ios.leadingIconTile,
              height: ListGeometry.ios.leadingIconTile,
              backgroundColor:
                IconTileTones[scheme][leading.icon.tone ?? "brand"],
            },
          ]}
        >
          <Icon
            ios={leading.icon.ios}
            size={ListGeometry.ios.leadingIconTileGlyph}
            color={IconTileGlyph}
            iosWeight="medium"
            scaling="fixed"
          />
        </View>
      ) : (
        <Icon
          android={leading.icon.android}
          size={ListGeometry.android.leadingIcon}
          color={palette.textSecondary}
          scaling="fixed"
        />
      )}
    </View>
  )
}

function trailingGap(): number {
  return Platform.OS === "ios"
    ? ListGeometry.ios.trailingGap
    : ListGeometry.android.trailingGap
}

function SelectedCheck({ testID }: { testID: string }) {
  const theme = useTheme()
  return (
    <Icon
      ios="checkmark"
      android="check"
      size={
        Platform.OS === "ios"
          ? IconSize.medium
          : ListGeometry.android.leadingIcon
      }
      iosWeight="semibold"
      color={theme.primary}
      scaling="text"
      maxFontSizeMultiplier={ChevronMaxFontScale}
      testID={testID}
    />
  )
}

type Glyph = { ios: SFSymbol; android?: MaterialGlyph }

const navigationGlyph: Glyph = { ios: "chevron.forward" }

function disclosureGlyph(expanded: boolean): Glyph {
  return expanded
    ? { ios: "chevron.down", android: "expand_less" }
    : { ios: "chevron.forward", android: "expand_more" }
}

function DisclosureChevron({
  glyph,
  testID,
}: {
  glyph: Glyph
  testID: string
}) {
  const theme = useTheme()
  return (
    <Icon
      ios={glyph.ios}
      {...(glyph.android === undefined ? {} : { android: glyph.android })}
      size={
        Platform.OS === "ios"
          ? IconSize.small
          : ListGeometry.android.leadingIcon
      }
      iosWeight="semibold"
      color={theme.textTertiary}
      scaling="text"
      maxFontSizeMultiplier={ChevronMaxFontScale}
      testID={testID}
    />
  )
}

type RowModel = {
  interactive: boolean
  disabled: boolean
  selected: boolean
  expanded: boolean | undefined
  accessibilityState: {
    selected?: boolean
    expanded?: boolean
    disabled: boolean
  }
  stacked: boolean
  centered: boolean
  accessory: ReactElement | null
  name: string
  textColor: string
  secondaryColor: string
  leadingBox: number | undefined
}

/** Its place in the card, and whether the list draws no card at all. */
type RowPlace = { position: ListRowPosition | undefined; plain: boolean }

/**
 * On iPhone the words of an action that is alone in its card are centered, whether
 * it deletes or not, as in the lists of the system. They keep their place at the
 * left as soon as the card has another row, or the row shows anything else than its
 * label: a symbol, a second line, a value, a state or a page that it opens.
 * NativeListRow follows the same rule.
 */
function isLoneAction(props: ListRowProps, { position, plain }: RowPlace) {
  return (
    Platform.OS === "ios" &&
    position === "single" &&
    !plain &&
    props.onPress !== undefined &&
    [
      props.leading,
      props.overline,
      props.subtitle,
      props.details,
      props.value,
      props.selected,
      props.expanded,
      props.trailing,
    ].every((part) => part === undefined)
  )
}

function useRowModel(props: ListRowProps, place: RowPlace): RowModel {
  const grouped = place.position !== undefined
  const theme = useTheme()
  const palette = useListPalette()
  const accessibilitySize = useIsAccessibilityTextSize()
  const interactive = props.onPress !== undefined || props.href !== undefined
  const selected = interactive && props.selected === true
  const disabled = interactive && props.disabled === true
  const expanded = interactive ? props.expanded : undefined
  const accessory =
    props.trailing && props.trailing !== "chevron" ? props.trailing : null
  return {
    interactive,
    disabled,
    selected,
    expanded,
    accessibilityState:
      expanded === undefined ? { selected, disabled } : { expanded, disabled },
    stacked:
      accessibilitySize &&
      (Boolean(props.value) || selected || accessory !== null),
    centered: isLoneAction(props, place),
    accessory,
    name:
      props.accessibilityLabel ??
      joinRowName([
        props.overline?.text,
        props.label,
        props.subtitle,
        ...(props.details ?? []),
      ]),
    textColor: grouped ? palette.text : theme.text,
    secondaryColor: grouped ? palette.textSecondary : theme.textSecondary,
    leadingBox: leadingWidth(props.leading),
  }
}

function RowLabel({ row, model }: { row: ListRowProps; model: RowModel }) {
  const theme = useTheme()
  const destructiveColor = useDestructiveTextColor()
  // `actionText` is too weak for words on the card of a dark sheet.
  const actionColor = row.action ? theme.onPrimarySoft : model.textColor
  const accessibilitySize = useIsAccessibilityTextSize()
  const lines = useLineLimit(LINES.label)
  const unbreakable = accessibilitySize && !/\s/.test(row.label.trim())
  return (
    <ThemedText
      {...(unbreakable
        ? {
            numberOfLines: 1,
            adjustsFontSizeToFit: true,
            minimumFontScale: UNBREAKABLE_WORD_MIN_SCALE,
          }
        : { numberOfLines: lines })}
      style={
        row.struck
          ? { color: model.secondaryColor, textDecorationLine: "line-through" }
          : [
              { color: row.destructive ? destructiveColor : actionColor },
              model.centered && styles.centered,
            ]
      }
    >
      <HighlightedText
        text={row.label}
        ranges={row.struck ? undefined : row.highlights?.label}
      />
    </ThemedText>
  )
}

function HighlightedText({
  text,
  ranges,
}: {
  text: string
  ranges: readonly ListRowTextRange[] | undefined
}) {
  const theme = useTheme()
  if (ranges === undefined || ranges.length === 0) return text
  return highlightSegments(text, ranges).map((segment) =>
    segment.highlighted ? (
      <Text
        key={segment.start}
        testID="list-row-highlight"
        style={{
          color: theme.onPrimarySoft,
          backgroundColor: theme.primarySoft,
        }}
      >
        {segment.text}
      </Text>
    ) : (
      segment.text
    ),
  )
}

type SupportingLine = {
  line: string | undefined
  ranges: readonly ListRowTextRange[] | undefined
}

function keyedLines(lines: readonly SupportingLine[]) {
  const seen = new Map<string, number>()
  return lines.flatMap(({ line, ranges }) => {
    if (!line) return []
    const occurrence = (seen.get(line) ?? 0) + 1
    seen.set(line, occurrence)
    return [{ key: `${line}#${occurrence}`, line, ranges }]
  })
}

function RowText({
  row,
  model,
  stackedTrailing,
}: {
  row: ListRowProps
  model: RowModel
  stackedTrailing: ReactNode
}) {
  const swipeActions = useSwipeAccessibilityActions()
  const overlineLines = useLineLimit(LINES.overline)
  const supportingLines = useLineLimit(LINES.supporting)
  const supporting = keyedLines([
    { line: row.subtitle, ranges: row.highlights?.subtitle },
    ...(row.details ?? []).map((line, index) => ({
      line,
      ranges: row.highlights?.details?.[index],
    })),
  ])
  const stackedAccessory = model.stacked ? model.accessory : null
  const text = (
    <View
      style={stackedAccessory ? styles.stackedText : styles.text}
      {...(model.interactive
        ? {}
        : {
            accessible: true,
            accessibilityLabel: model.name,
            ...swipeActions,
            ...(row.value ? { accessibilityValue: { text: row.value } } : {}),
          })}
    >
      {row.overline ? (
        <ThemedText
          type="label"
          themeColor={row.overline.tone}
          numberOfLines={overlineLines}
        >
          {row.overline.text}
        </ThemedText>
      ) : null}
      <RowLabel row={row} model={model} />
      {supporting.map(({ key, line, ranges }) => (
        <ThemedText
          key={key}
          type="callout"
          numberOfLines={supportingLines}
          style={{ color: model.secondaryColor }}
        >
          <HighlightedText text={line} ranges={ranges} />
        </ThemedText>
      ))}
      {model.stacked && stackedTrailing ? (
        <View style={styles.stackedTrailing}>{stackedTrailing}</View>
      ) : null}
    </View>
  )
  if (!stackedAccessory) return text
  // The accessory sits beside the accessible text element, not inside it,
  // so an interactive accessory stays its own focusable element.
  return (
    <View style={styles.text}>
      {text}
      <View style={styles.stackedAccessory}>{stackedAccessory}</View>
    </View>
  )
}

function TrailingValue({
  interactive,
  spaced,
  children,
}: {
  interactive: boolean
  spaced: boolean
  children: ReactNode
}) {
  const style = [
    styles.trailingValue,
    spaced ? { marginEnd: trailingGap() } : null,
  ]
  if (interactive) return <View style={style}>{children}</View>
  // A static row's text column already carries the value as its
  // accessibilityValue, so the visible trailing copy is hidden.
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={style}
    >
      {children}
    </View>
  )
}

function RowValue({ value, model }: { value: string; model: RowModel }) {
  const lines = useLineLimit(LINES.value)
  return (
    <ThemedText
      numberOfLines={lines}
      style={[
        styles.value,
        model.stacked ? null : styles.valueText,
        { color: model.secondaryColor },
      ]}
    >
      {value}
    </ThemedText>
  )
}

function InlineTrailing({
  model,
  value,
  check,
  chevron,
}: {
  model: RowModel
  value: ReactNode
  check: ReactNode
  chevron: boolean
}) {
  return (
    <>
      {value ? (
        <TrailingValue
          interactive={model.interactive}
          spaced={check !== null || chevron}
        >
          {value}
        </TrailingValue>
      ) : null}
      {check}
    </>
  )
}

function trailingDisclosure(
  row: ListRowProps,
  model: RowModel,
): { glyph: Glyph; testID: string } | null {
  if (model.expanded !== undefined) {
    return {
      glyph: disclosureGlyph(model.expanded),
      testID: `${row.testID}-disclosure`,
    }
  }
  if (row.trailing === "chevron" && Platform.OS === "ios") {
    return { glyph: navigationGlyph, testID: `${row.testID}-chevron` }
  }
  return null
}

function RowContent({ row, model }: { row: ListRowProps; model: RowModel }) {
  const value = row.value ? <RowValue value={row.value} model={model} /> : null
  const check = model.selected ? (
    <SelectedCheck testID={`${row.testID}-check`} />
  ) : null
  const disclosure = trailingDisclosure(row, model)
  return (
    <>
      {row.leading && model.leadingBox !== undefined ? (
        <LeadingSlot
          leading={row.leading}
          width={model.leadingBox}
          stacked={model.stacked}
        />
      ) : null}
      <RowText
        row={row}
        model={model}
        stackedTrailing={
          value || check ? (
            <>
              {value}
              {check}
            </>
          ) : null
        }
      />
      {model.stacked ? null : (
        <InlineTrailing
          model={model}
          value={value}
          check={check}
          chevron={disclosure !== null}
        />
      )}
      {disclosure ? <DisclosureChevron {...disclosure} /> : null}
      {model.accessory && !model.stacked ? (
        <View style={styles.accessory}>{model.accessory}</View>
      ) : null}
    </>
  )
}

export function RowSeparator({
  testID,
  position,
  leadingBox,
}: {
  testID: string
  position: ListRowPosition | undefined
  leadingBox: number | undefined
}) {
  if (!hasDividerBelow(position)) return null
  return (
    <View style={styles.separator}>
      <ListRowSeparator
        testID={`${testID}-separator`}
        leadingWidth={leadingBox}
      />
    </View>
  )
}

function activate(row: ListRowProps) {
  if (row.href !== undefined) router.push(row.href)
  else row.onPress?.()
}

export function ListRow(props: ListRowProps) {
  const theme = useTheme()
  const palette = useListPalette()
  const contextPosition = useContext(ListRowPositionContext)
  const position = contextPosition ?? props.position
  const plain = useContext(ListPlainContext)
  const model = useRowModel(props, { position, plain })
  const swipeActions = useSwipeAccessibilityActions()
  const ios = Platform.OS === "ios"
  const geometry = useRowGeometry()
  const contentStyle: ViewStyle = {
    minHeight: geometry.rowMinHeight,
    paddingVertical: geometry.rowPaddingVertical,
    paddingHorizontal: ListGeometry.rowPaddingHorizontal,
  }
  const { disabled } = model

  return (
    <View
      style={StyleSheet.flatten([
        styles.container,
        position
          ? { backgroundColor: plain ? palette.canvas : palette.surface }
          : null,
        position && !plain ? groupedShape(position, geometry.surface) : null,
        props.style,
      ])}
    >
      {model.interactive ? (
        <Pressable
          testID={props.testID}
          accessibilityRole="button"
          accessibilityLabel={model.name}
          {...(props.value
            ? { accessibilityValue: { text: props.value } }
            : {})}
          {...(props.hint ? { accessibilityHint: props.hint } : {})}
          accessibilityState={model.accessibilityState}
          {...swipeActions}
          disabled={disabled}
          onPress={() => activate(props)}
          android_ripple={
            ios || disabled
              ? undefined
              : { color: theme.ripple, foreground: true }
          }
          style={({ pressed }) =>
            StyleSheet.flatten([
              styles.content,
              contentStyle,
              disabled ? { opacity: StateOpacity.disabled } : null,
              ios && pressed && !disabled
                ? { backgroundColor: palette.pressed }
                : null,
            ])
          }
        >
          <RowContent row={props} model={model} />
        </Pressable>
      ) : (
        <View testID={props.testID} style={[styles.content, contentStyle]}>
          <RowContent row={props} model={model} />
        </View>
      )}
      <RowSeparator
        testID={props.testID}
        position={position}
        leadingBox={model.leadingBox}
      />
    </View>
  )
}

export function ListRowSeparator({
  leadingWidth,
  testID,
}: {
  leadingWidth?: number | undefined
  testID?: string | undefined
}) {
  const palette = useListPalette()
  const { dividerInsetEnd } = useRowGeometry()
  return (
    <Separator
      inset={leadingWidth === undefined ? "leading" : { leadingWidth }}
      color={palette.divider}
      insetEnd={dividerInsetEnd}
      testID={testID}
    />
  )
}

const styles = StyleSheet.create({
  container: { width: "100%", overflow: "hidden" },
  content: { flexDirection: "row", alignItems: "center" },
  leading: { marginEnd: ListGeometry.leadingGap, alignItems: "center" },
  iconTile: {
    borderRadius: ListGeometry.ios.leadingIconTileRadius,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
  },
  text: { flex: 1, gap: Spacing.half },
  centered: { textAlign: "center" },
  value: { flexShrink: 1 },
  valueText: { textAlign: "right" },
  trailingValue: { flexShrink: 1, marginStart: Spacing.two, maxWidth: "45%" },
  stackedTrailing: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
  },
  stackedText: { gap: Spacing.half },
  accessory: { marginStart: Spacing.two },
  stackedAccessory: { alignSelf: "flex-start", marginTop: Spacing.one },
  separator: { position: "absolute", start: 0, end: 0, bottom: 0 },
})

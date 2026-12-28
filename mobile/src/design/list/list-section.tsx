import {
  Children,
  isValidElement,
  type PropsWithChildren,
  type ReactElement,
} from "react"
import { Platform, type StyleProp, StyleSheet, View } from "react-native"

import { useListPalette } from "@/components/chrome"
import type { ButtonLayoutStyle } from "@/design/button/button"
import {
  listRowPosition,
  ListRowPositionContext,
} from "@/design/list/list-row-position"
import { joinRowName } from "@/design/list/row-name"
import { ThemedText } from "@/design/text/themed-text"
import { ListGeometry, PageRhythm, useLineLimit } from "@/theme"

/**
 * Each row is a direct child. A fragment counts as one row: the rows inside would
 * share one place in the card, and two actions would each be centered as if alone.
 */
export type ListSectionProps = PropsWithChildren<{
  title?: string | undefined
  /**
   * A text, or an element when one text is not enough: a sentence with a strong
   * part, a second line. The section places the element where it writes a text;
   * the element brings its own words, in the footnote size.
   */
  footer?: string | ReactElement | undefined
  testID?: string | undefined
  style?: StyleProp<ButtonLayoutStyle>
}>

export function ListSection({
  title,
  footer,
  testID,
  style,
  children,
}: ListSectionProps) {
  const footerTestID = testID ? `${testID}-footer` : undefined
  const rows = Children.toArray(children).filter(
    (child): child is ReactElement => isValidElement(child),
  )
  return (
    <View testID={testID} style={[styles.section, style]}>
      {title ? (
        <ListSectionHeader
          title={title}
          testID={testID ? `${testID}-title` : undefined}
        />
      ) : null}
      <View>
        {rows.map((row, index) => (
          <ListRowPositionContext.Provider
            key={row.key}
            value={listRowPosition(index, rows.length)}
          >
            {row}
          </ListRowPositionContext.Provider>
        ))}
      </View>
      {isValidElement(footer) ? (
        <View testID={footerTestID} style={styles.footer}>
          {footer}
        </View>
      ) : footer ? (
        <ListSectionFooter text={footer} testID={footerTestID} />
      ) : null}
    </View>
  )
}

export type ListSectionFooterProps = {
  text: string
  testID?: string | undefined
}

// The footnote under a card. ListSection draws it from `footer`; a SectionList
// draws it from renderSectionFooter so its footers match.
export function ListSectionFooter({ text, testID }: ListSectionFooterProps) {
  const lines = useLineLimit(8)
  return (
    <ThemedText
      type="footnote"
      tone="secondary"
      numberOfLines={lines}
      style={styles.footer}
      {...(testID ? { testID } : {})}
    >
      {text}
    </ThemedText>
  )
}

export type ListSectionHeaderProps = {
  title: string
  detail?: string | undefined
  accessibilityLabel?: string | undefined
  // Set it when the title sits below other content in the same scroll, such as
  // a card, an earlier section or a notice. The title then opens with the
  // section gap, so it groups with its own card below and not with the card
  // above. Leave it off for a list's first title, and inside ListSection,
  // whose sections already end with that gap.
  separated?: boolean | undefined
  // For a sticky header: it paints the page canvas, so the rows scrolling
  // beneath it never show through. The separated gap is padding for the
  // same reason.
  pinned?: boolean | undefined
  testID?: string | undefined
  style?: StyleProp<ButtonLayoutStyle>
}

export function ListSectionHeader({
  title,
  detail,
  accessibilityLabel,
  separated = false,
  pinned = false,
  testID,
  style,
}: ListSectionHeaderProps) {
  const palette = useListPalette()
  const lines = useLineLimit(4)
  const ios = Platform.OS === "ios"
  const titleType = ios ? "footnote" : "label"
  const titleTone = ios ? "secondary" : "action"
  const inset = [
    ios ? styles.iosTitle : styles.androidTitle,
    separated && styles.separated,
    pinned && { backgroundColor: palette.canvas },
  ]
  if (!detail) {
    return (
      <ThemedText
        accessibilityRole="header"
        accessibilityLabel={accessibilityLabel}
        type={titleType}
        tone={titleTone}
        numberOfLines={lines}
        style={[inset, style]}
        testID={testID}
      >
        {title}
      </ThemedText>
    )
  }
  return (
    <View
      accessible
      accessibilityRole="header"
      accessibilityLabel={accessibilityLabel ?? joinRowName([title, detail])}
      testID={testID}
      style={[inset, style]}
    >
      <ThemedText type={titleType} tone={titleTone} numberOfLines={lines}>
        {title}
      </ThemedText>
      <ThemedText type="footnote" tone="secondary" numberOfLines={lines}>
        {detail}
      </ThemedText>
    </View>
  )
}

const styles = StyleSheet.create({
  section: { marginBottom: PageRhythm.sectionGap },
  iosTitle: {
    paddingHorizontal: ListGeometry.rowPaddingHorizontal,
    paddingBottom: PageRhythm.sectionHeaderGap.ios,
  },
  androidTitle: {
    paddingHorizontal: ListGeometry.rowPaddingHorizontal,
    paddingBottom: PageRhythm.sectionHeaderGap.default,
  },
  separated: { paddingTop: PageRhythm.sectionGap },
  footer: {
    paddingHorizontal: ListGeometry.rowPaddingHorizontal,
    paddingTop: PageRhythm.sectionFooterGap,
  },
})

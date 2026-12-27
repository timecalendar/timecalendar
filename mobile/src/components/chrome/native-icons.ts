import type { SFSymbol } from "expo-symbols"
import type { ImageSourcePropType } from "react-native"

import type { IconTileTone } from "@/theme"

const materialSymbols = {
  add: require("@/assets/icons/material/add.xml") as ImageSourcePropType,
  arrow_back:
    require("@/assets/icons/material/arrow_back.xml") as ImageSourcePropType,
  calendar_month:
    require("@/assets/icons/material/calendar_month.xml") as ImageSourcePropType,
  check: require("@/assets/icons/material/check.xml") as ImageSourcePropType,
  check_circle:
    require("@/assets/icons/material/check_circle.xml") as ImageSourcePropType,
  chevron_right:
    require("@/assets/icons/material/chevron_right.xml") as ImageSourcePropType,
  close: require("@/assets/icons/material/close.xml") as ImageSourcePropType,
  delete: require("@/assets/icons/material/delete.xml") as ImageSourcePropType,
  developer_mode:
    require("@/assets/icons/material/developer_mode.xml") as ImageSourcePropType,
  dns: require("@/assets/icons/material/dns.xml") as ImageSourcePropType,
  download:
    require("@/assets/icons/material/download.xml") as ImageSourcePropType,
  edit: require("@/assets/icons/material/edit.xml") as ImageSourcePropType,
  event_note:
    require("@/assets/icons/material/event_note.xml") as ImageSourcePropType,
  feedback:
    require("@/assets/icons/material/feedback.xml") as ImageSourcePropType,
  filter_list:
    require("@/assets/icons/material/filter_list.xml") as ImageSourcePropType,
  grid_view:
    require("@/assets/icons/material/grid_view.xml") as ImageSourcePropType,
  history:
    require("@/assets/icons/material/history.xml") as ImageSourcePropType,
  info: require("@/assets/icons/material/info.xml") as ImageSourcePropType,
  mail: require("@/assets/icons/material/mail.xml") as ImageSourcePropType,
  more_vert:
    require("@/assets/icons/material/more_vert.xml") as ImageSourcePropType,
  notifications:
    require("@/assets/icons/material/notifications.xml") as ImageSourcePropType,
  open_in_new:
    require("@/assets/icons/material/open_in_new.xml") as ImageSourcePropType,
  palette:
    require("@/assets/icons/material/palette.xml") as ImageSourcePropType,
  person: require("@/assets/icons/material/person.xml") as ImageSourcePropType,
  privacy_tip:
    require("@/assets/icons/material/privacy_tip.xml") as ImageSourcePropType,
  public: require("@/assets/icons/material/public.xml") as ImageSourcePropType,
  remove: require("@/assets/icons/material/remove.xml") as ImageSourcePropType,
  search: require("@/assets/icons/material/search.xml") as ImageSourcePropType,
  share: require("@/assets/icons/material/share.xml") as ImageSourcePropType,
  today: require("@/assets/icons/material/today.xml") as ImageSourcePropType,
  view_week:
    require("@/assets/icons/material/view_week.xml") as ImageSourcePropType,
  visibility:
    require("@/assets/icons/material/visibility.xml") as ImageSourcePropType,
  visibility_off:
    require("@/assets/icons/material/visibility_off.xml") as ImageSourcePropType,
} as const

export type NativeMaterialSymbol = keyof typeof materialSymbols

export type NativeIcon = {
  ios: SFSymbol
  android: NativeMaterialSymbol
  /** iOS icon-tile tone (Settings-style); defaults to brand. Android ignores it. */
  tone?: IconTileTone
}

export function materialSymbolSource(
  name: NativeMaterialSymbol,
): ImageSourcePropType {
  return materialSymbols[name]
}

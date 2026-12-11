import AddRounded from "@mui/icons-material/AddRounded"
import CalendarMonthOutlined from "@mui/icons-material/CalendarMonthOutlined"
import CheckRounded from "@mui/icons-material/CheckRounded"
import ChevronLeftRounded from "@mui/icons-material/ChevronLeftRounded"
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded"
import HomeOutlined from "@mui/icons-material/HomeOutlined"
import MoreHorizRounded from "@mui/icons-material/MoreHorizRounded"
import NotificationsNoneRounded from "@mui/icons-material/NotificationsNoneRounded"
import PlaceOutlined from "@mui/icons-material/PlaceOutlined"
import ScheduleRounded from "@mui/icons-material/ScheduleRounded"
import SettingsOutlined from "@mui/icons-material/SettingsOutlined"
import TuneRounded from "@mui/icons-material/TuneRounded"
import AutoAwesomeRounded from "@mui/icons-material/AutoAwesomeRounded"
import type { SvgIconComponent } from "@mui/icons-material"

// The mockup was drawn with Lucide's `size` / `strokeWidth` API; these adapt
// MUI's icons to it (a heavier stroke becomes the active colour weight).
type MockIconProps = { size: number; strokeWidth?: number }
const mockIcon = (Icon: SvgIconComponent) =>
  function MockIcon({ size, strokeWidth = 2 }: MockIconProps) {
    return (
      <Icon
        aria-hidden
        sx={{ fontSize: size, opacity: strokeWidth > 2 ? 1 : 0.86 }}
      />
    )
  }

export const Bell = mockIcon(NotificationsNoneRounded)
export const CalendarDays = mockIcon(CalendarMonthOutlined)
export const Check = mockIcon(CheckRounded)
export const ChevronLeft = mockIcon(ChevronLeftRounded)
export const ChevronRight = mockIcon(ChevronRightRounded)
export const Clock3 = mockIcon(ScheduleRounded)
export const Home = mockIcon(HomeOutlined)
export const MapPin = mockIcon(PlaceOutlined)
export const MoreHorizontal = mockIcon(MoreHorizRounded)
export const Plus = mockIcon(AddRounded)
export const Settings = mockIcon(SettingsOutlined)
export const SlidersHorizontal = mockIcon(TuneRounded)
export const Sparkles = mockIcon(AutoAwesomeRounded)

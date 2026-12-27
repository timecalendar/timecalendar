import Box from "@mui/material/Box"
import Button from "@mui/material/Button"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import { useColorScheme, useTheme } from "@mui/material/styles"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { contrastRatio } from "../color/contrast"
import { resolveEventAppearance } from "../color/eventAppearance"
import { designTokens } from "../tokens"
import type { ColorRamp, Scheme, SchemeColors } from "../tokens/types"

const useScheme = (): Scheme => {
  const { colorScheme } = useColorScheme()
  return colorScheme === "dark" ? "dark" : "light"
}

const useSchemeColors = (): SchemeColors => designTokens.color[useScheme()]

const isHex = (value: string) => /^#[0-9a-f]{6}$/i.test(value)

const Swatch = ({
  name,
  value,
  on,
}: {
  name: string
  value: string
  on?: string
}) => (
  <Stack direction="row" spacing={3} sx={{ alignItems: "center", minWidth: 0 }}>
    <Box
      sx={{
        width: 40,
        height: 40,
        flexShrink: 0,
        borderRadius: "8px",
        backgroundColor: value,
        border: 1,
        borderColor: "divider",
      }}
    />
    <Box sx={{ minWidth: 0 }}>
      <Typography variant="label" component="p">
        {name}
      </Typography>
      <Typography
        variant="code"
        component="p"
        sx={{ color: "text.secondary", overflowWrap: "anywhere" }}
      >
        {value}
        {on && isHex(value) && (
          <Box component="span" sx={{ display: "block" }}>
            {contrastRatio(value, on).toFixed(2)}:1 on surface
          </Box>
        )}
      </Typography>
    </Box>
  </Stack>
)

const Group = ({
  title,
  values,
  on,
}: {
  title: string
  values: Record<string, string>
  on?: string
}) => (
  <Stack spacing={3}>
    <Typography variant="h3" component="h2">
      {title}
    </Typography>
    <Box
      sx={{
        display: "grid",
        gap: 4,
        gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
      }}
    >
      {Object.entries(values).map(([name, value]) => (
        <Swatch key={name} name={name} value={value} on={on} />
      ))}
    </Box>
  </Stack>
)

const RampRow = ({ name, ramp }: { name: string; ramp: ColorRamp }) => (
  <Box
    sx={{
      px: 3,
      py: 2,
      borderRadius: "10px",
      backgroundColor: ramp.bg,
      color: ramp.fg,
      border: `1px solid ${ramp.border}`,
    }}
  >
    <Typography variant="label" component="p">
      {name}
    </Typography>
    <Typography variant="code" component="p">
      {ramp.fg} on {ramp.bg}: {contrastRatio(ramp.fg, ramp.bg).toFixed(2)}:1
    </Typography>
  </Box>
)

const Colors = () => {
  const colors = useSchemeColors()
  return (
    <Stack spacing={8}>
      <Group title="Background" values={colors.bg} />
      <Group title="Foreground" values={colors.fg} on={colors.bg.surface} />
      <Group title="Border" values={colors.border} />
      <Group title="Accent" values={colors.accent} on={colors.bg.surface} />
      <Group title="Calendar" values={colors.calendar} />
      <Stack spacing={3}>
        <Typography variant="h3" component="h2">
          Feedback
        </Typography>
        <Box
          sx={{
            display: "grid",
            gap: 3,
            gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
          }}
        >
          {Object.entries(colors.feedback).map(([name, ramp]) => (
            <RampRow key={name} name={`feedback.${name}`} ramp={ramp} />
          ))}
        </Box>
      </Stack>
    </Stack>
  )
}

const typeVariants = [
  "display",
  "h1",
  "h2",
  "h3",
  "title",
  "body1",
  "body2",
  "label",
  "caption",
  "code",
] as const

const TypographyScale = () => {
  const theme = useTheme()
  return (
    <Stack spacing={5}>
      {typeVariants.map((variant) => {
        const style = theme.typography[variant]
        return (
          <Stack key={variant} spacing={1}>
            <Typography
              variant="code"
              component="p"
              sx={{ color: "text.secondary" }}
            >
              {variant}: {String(style.fontSize)} / {String(style.lineHeight)},{" "}
              {String(style.fontWeight)},{" "}
              {String(style.fontFamily).split(",")[0]}
            </Typography>
            <Typography variant={variant} component="p">
              Consultez votre emploi du temps universitaire
            </Typography>
          </Stack>
        )
      })}
    </Stack>
  )
}

const eventColors = {
  Rose: "#E91E63",
  Red: "#F44336",
  Orange: "#FF9800",
  Yellow: "#FFEB3B",
  Lime: "#8BC34A",
  Green: "#4CAF50",
  Teal: "#009688",
  Cyan: "#00BCD4",
  Blue: "#2196F3",
  Indigo: "#3F51B5",
  Violet: "#673AB7",
  Purple: "#9C27B0",
  Brown: "#795548",
  Slate: "#607D8B",
}

const EventSwatches = () => {
  const scheme = useScheme()
  const canvas = designTokens.color[scheme].calendar.canvas
  return (
    <Stack spacing={4}>
      <Typography sx={{ color: "text.secondary", maxWidth: 640 }}>
        Each course colour runs through the OKLCH event appearance shared with
        the mobile app: a tinted surface, ink that clears 4.5:1 (7:1 with
        increased contrast) and a stripe that clears 3:1 on the calendar canvas.
      </Typography>
      <Box
        sx={{
          display: "grid",
          gap: 3,
          p: 4,
          borderRadius: "14px",
          backgroundColor: canvas,
          gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))",
        }}
      >
        {Object.entries(eventColors).map(([name, color]) => {
          const tile = resolveEventAppearance({
            color,
            scheme,
            increasedContrast: false,
          })
          return (
            <Box
              key={name}
              sx={{
                position: "relative",
                p: 3,
                pl: 4.5,
                borderRadius: "8px",
                border: `1px solid ${tile.border}`,
                backgroundColor: tile.surface,
                color: tile.foreground,
                "&::before": {
                  content: '""',
                  position: "absolute",
                  insetBlock: 4,
                  insetInlineStart: 4,
                  width: 3,
                  borderRadius: "8px",
                  backgroundColor: tile.accent,
                },
              }}
            >
              <Typography variant="label" component="p">
                {name} {color}
              </Typography>
              <Typography
                variant="code"
                component="p"
                sx={{ color: tile.secondaryForeground }}
              >
                ink {contrastRatio(tile.foreground, tile.surface).toFixed(1)}:1,
                stripe {contrastRatio(tile.accent, canvas).toFixed(1)}:1
              </Typography>
            </Box>
          )
        })}
      </Box>
    </Stack>
  )
}

const Shape = () => {
  const { design } = useTheme()
  return (
    <Stack direction="row" spacing={4} useFlexGap sx={{ flexWrap: "wrap" }}>
      {Object.entries(design.radius).map(([name, radius]) => (
        <Stack key={name} spacing={2} sx={{ alignItems: "center" }}>
          <Box
            sx={{
              width: 72,
              height: 72,
              borderRadius: `${radius}px`,
              backgroundColor: "accent.subtle",
              border: 1,
              borderColor: "accent.default",
            }}
          />
          <Typography variant="code" component="p">
            {name}: {radius}px
          </Typography>
        </Stack>
      ))}
    </Stack>
  )
}

const Focus = () => (
  <Stack spacing={4}>
    <Typography sx={{ color: "text.secondary" }}>
      Press Tab: every interactive element shows the same ring, only for
      keyboard focus.
    </Typography>
    <Stack direction="row" spacing={2}>
      <Button variant="contained">Démarrer</Button>
      <Button variant="outlined">Retour</Button>
      <Button>Annuler</Button>
    </Stack>
  </Stack>
)

const meta = {
  title: "Foundations/Tokens",
  parameters: { layout: "padded" },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

export const ColorTokens: Story = { name: "Color", render: () => <Colors /> }

export const TypographyTokens: Story = {
  name: "Typography",
  render: () => <TypographyScale />,
}

export const EventColorTokens: Story = {
  name: "Event colours (OKLCH)",
  render: () => <EventSwatches />,
}

export const ShapeTokens: Story = { name: "Shape", render: () => <Shape /> }

export const FocusTokens: Story = { name: "Focus", render: () => <Focus /> }

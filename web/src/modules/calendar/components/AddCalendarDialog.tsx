import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded"
import CheckRounded from "@mui/icons-material/CheckRounded"
import OpenInNewRounded from "@mui/icons-material/OpenInNewRounded"
import SearchRounded from "@mui/icons-material/SearchRounded"
import Alert from "@mui/material/Alert"
import Avatar from "@mui/material/Avatar"
import Box from "@mui/material/Box"
import Checkbox from "@mui/material/Checkbox"
import CircularProgress from "@mui/material/CircularProgress"
import IconButton from "@mui/material/IconButton"
import InputAdornment from "@mui/material/InputAdornment"
import Link from "@mui/material/Link"
import List from "@mui/material/List"
import ListItemAvatar from "@mui/material/ListItemAvatar"
import ListItemButton from "@mui/material/ListItemButton"
import ListItemText from "@mui/material/ListItemText"
import Stack from "@mui/material/Stack"
import Tab from "@mui/material/Tab"
import Tabs from "@mui/material/Tabs"
import TextField from "@mui/material/TextField"
import Typography from "@mui/material/Typography"
import { useMutation, useQuery } from "@tanstack/react-query"
import type { SchoolForList } from "@timecalendar/api-client"
import Fuse from "fuse.js"
import { useId, useMemo, useState, type FormEvent } from "react"
import { toast } from "sonner"
import { AppButton, ResponsiveSheet } from "@/design/components"
import { getSchools } from "@/modules/school/data/requests/schools"
import {
  createCalendarFn,
  findSchoolGroupsFn,
  getSchoolGroupsIcalUrlFn,
  syncCalendarsFn,
  type SchoolGroup,
} from "../data/calendarServerFns"
import { normalizeIcalUrl } from "../helpers/icalUrl"
import {
  CALENDAR_COLORS,
  extractCalendarToken,
  isCalendarLimitReached,
  MAX_CALENDARS,
  type WorkspaceStore,
} from "../store/calendarStore"
import type { SavedCalendar, SyncedCalendar } from "../types"

export type AddCalendarTab = "school" | "ical" | "shared"

export type AddCalendarDialogProps = {
  open: boolean
  onClose: () => void
  store: WorkspaceStore
  onAdded: (calendar: SavedCalendar, synced: SyncedCalendar | null) => void
  initialTab?: AddCalendarTab
  /** Prefills the shared-link tab (a `/c/<token>` link was opened). */
  initialShared?: string
}

const ASSISTANT_LABELS: Record<string, string> = {
  ade: "ADE",
  celcat: "Celcat",
  hplanning: "Hyperplanning",
}

const errorMessage = (error: unknown) =>
  error instanceof Error && error.message
    ? error.message
    : "Une erreur est survenue. Réessayez."

/** Saves a created or shared calendar and its first events in the store. */
function saveCalendar(
  store: WorkspaceStore,
  token: string,
  synced: readonly SyncedCalendar[],
  fields: {
    name?: string
    color?: string
    schoolId?: string
    schoolName?: string
  },
) {
  const result = synced.find((entry) => entry.calendar.token === token) ?? null
  const calendar = store.addCalendar({
    token,
    name: fields.name || result?.calendar.name || "Mon emploi du temps",
    color: fields.color,
    schoolId: fields.schoolId ?? result?.calendar.schoolId,
    schoolName: fields.schoolName ?? result?.calendar.schoolName,
  })
  if (result) store.applySyncResults([result], new Date().toISOString())
  return { calendar, result }
}

/** Adds a calendar from a school's groups, an iCal link or a shared link. */
export function AddCalendarDialog({
  open,
  onClose,
  store,
  onAdded,
  initialTab = "school",
  initialShared = "",
}: AddCalendarDialogProps) {
  const [tab, setTab] = useState<AddCalendarTab>(initialTab)
  const tabsId = useId()
  const limitReached = isCalendarLimitReached(store.getSnapshot())

  const done = (calendar: SavedCalendar, synced: SyncedCalendar | null) => {
    toast.success(`« ${calendar.name} » ajouté`)
    onAdded(calendar, synced)
    onClose()
  }

  return (
    <ResponsiveSheet
      open={open}
      onClose={onClose}
      title="Ajouter un calendrier"
      width={560}
    >
      {limitReached ? (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Vous avez atteint la limite de {MAX_CALENDARS} calendriers
          synchronisés. Supprimez-en un dans la barre latérale pour en ajouter
          un nouveau.
        </Alert>
      ) : (
        <>
          <Tabs
            value={tab}
            onChange={(_, value: AddCalendarTab) => setTab(value)}
            variant="fullWidth"
            aria-label="Source du calendrier"
            sx={{ mb: 4, borderBottom: 1, borderColor: "divider" }}
          >
            <Tab
              value="school"
              label="Établissement"
              id={`${tabsId}-school`}
              aria-controls={`${tabsId}-panel`}
            />
            <Tab
              value="ical"
              label="Lien iCal"
              id={`${tabsId}-ical`}
              aria-controls={`${tabsId}-panel`}
            />
            <Tab
              value="shared"
              label="Lien partagé"
              id={`${tabsId}-shared`}
              aria-controls={`${tabsId}-panel`}
            />
          </Tabs>
          <Box
            role="tabpanel"
            id={`${tabsId}-panel`}
            aria-labelledby={`${tabsId}-${tab}`}
            sx={{ minHeight: 280, pb: 2 }}
          >
            {tab === "school" && <SchoolTab store={store} onDone={done} />}
            {tab === "ical" && <IcalForm store={store} onDone={done} />}
            {tab === "shared" && (
              <SharedForm
                store={store}
                onDone={done}
                initialValue={initialShared}
              />
            )}
          </Box>
        </>
      )}
    </ResponsiveSheet>
  )
}

type DoneHandler = (
  calendar: SavedCalendar,
  synced: SyncedCalendar | null,
) => void

// ── Établissement ────────────────────────────────────────────────────────────

function SchoolTab({
  store,
  onDone,
}: {
  store: WorkspaceStore
  onDone: DoneHandler
}) {
  const [query, setQuery] = useState("")
  const [school, setSchool] = useState<SchoolForList | null>(null)
  const schools = useQuery({
    queryKey: ["schools"],
    queryFn: () => getSchools(),
    staleTime: 60 * 60_000,
    meta: { silentError: true },
  })

  const fuse = useMemo(
    () =>
      new Fuse(
        (schools.data ?? []).filter((item) => item.visible),
        { keys: ["name", "code"], threshold: 0.35, ignoreLocation: true },
      ),
    [schools.data],
  )
  const results = useMemo(() => {
    const visible = (schools.data ?? []).filter((item) => item.visible)
    const list = query.trim()
      ? fuse.search(query.trim()).map((result) => result.item)
      : [...visible].sort((a, b) => a.name.localeCompare(b.name, "fr"))
    return list.slice(0, 40)
  }, [fuse, query, schools.data])

  if (school)
    return (
      <SchoolSetup
        school={school}
        store={store}
        onBack={() => setSchool(null)}
        onDone={onDone}
      />
    )

  return (
    <Stack spacing={3}>
      <TextField
        autoFocus
        fullWidth
        placeholder="Rechercher votre université ou école"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        slotProps={{
          htmlInput: { "aria-label": "Rechercher un établissement" },
          input: {
            startAdornment: (
              <InputAdornment position="start">
                <SearchRounded fontSize="small" />
              </InputAdornment>
            ),
          },
        }}
      />
      {schools.isPending ? (
        <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
          <CircularProgress
            size={28}
            aria-label="Chargement des établissements"
          />
        </Box>
      ) : schools.isError ? (
        <Alert severity="error">
          Impossible de charger les établissements. Vous pouvez importer un lien
          iCal à la place.
        </Alert>
      ) : results.length === 0 ? (
        <Typography
          variant="body2"
          sx={{ color: "text.secondary", textAlign: "center", py: 6 }}
        >
          Aucun établissement ne correspond. Essayez l’onglet « Lien iCal ».
        </Typography>
      ) : (
        <List dense sx={{ maxHeight: 340, overflowY: "auto", mx: -2 }}>
          {results.map((item) => (
            <ListItemButton
              key={item.id}
              onClick={() => setSchool(item)}
              sx={{ borderRadius: "8px" }}
            >
              <ListItemAvatar sx={{ minWidth: 48 }}>
                <Avatar
                  src={item.imageUrl}
                  alt=""
                  variant="rounded"
                  sx={{
                    width: 32,
                    height: 32,
                    bgcolor: "bg.sunken",
                    color: "text.secondary",
                    fontSize: "0.875rem",
                  }}
                >
                  {item.name.charAt(0)}
                </Avatar>
              </ListItemAvatar>
              <ListItemText
                primary={item.name}
                secondary={ASSISTANT_LABELS[item.assistant.slug]}
                slotProps={{ primary: { sx: { fontWeight: 600 } } }}
              />
            </ListItemButton>
          ))}
        </List>
      )}
    </Stack>
  )
}

type FlatGroup = { value: string; text: string; path: string; depth: number }

const flattenGroups = (
  groups: readonly SchoolGroup[],
  depth = 0,
  parent = "",
): FlatGroup[] =>
  groups.flatMap((group) => {
    const path = parent ? `${parent} › ${group.text}` : group.text
    return group.children.length > 0
      ? flattenGroups(group.children, depth + 1, path)
      : [{ value: group.value, text: group.text, path, depth }]
  })

function SchoolSetup({
  school,
  store,
  onBack,
  onDone,
}: {
  school: SchoolForList
  store: WorkspaceStore
  onBack: () => void
  onDone: DoneHandler
}) {
  const groups = useQuery({
    queryKey: ["school-groups", school.id],
    queryFn: () => findSchoolGroupsFn({ data: { schoolId: school.id } }),
    staleTime: 10 * 60_000,
  })
  const flat = useMemo(() => flattenGroups(groups.data ?? []), [groups.data])

  return (
    <Stack spacing={4}>
      <Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
        <IconButton
          aria-label="Retour à la liste des établissements"
          onClick={onBack}
          size="small"
        >
          <ArrowBackRounded fontSize="small" />
        </IconButton>
        <Avatar
          src={school.imageUrl}
          alt=""
          variant="rounded"
          sx={{ width: 32, height: 32 }}
        >
          {school.name.charAt(0)}
        </Avatar>
        <Typography
          variant="title"
          component="h3"
          sx={{ minWidth: 0, overflowWrap: "anywhere" }}
        >
          {school.name}
        </Typography>
      </Stack>
      {groups.isPending ? (
        <Box sx={{ display: "flex", justifyContent: "center", py: 8 }}>
          <CircularProgress size={28} aria-label="Chargement des groupes" />
        </Box>
      ) : flat.length > 0 ? (
        <GroupPicker
          school={school}
          groups={flat}
          store={store}
          onDone={onDone}
        />
      ) : (
        <AssistantFallback school={school} store={store} onDone={onDone} />
      )}
    </Stack>
  )
}

function GroupPicker({
  school,
  groups,
  store,
  onDone,
}: {
  school: SchoolForList
  groups: readonly FlatGroup[]
  store: WorkspaceStore
  onDone: DoneHandler
}) {
  const [query, setQuery] = useState("")
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [name, setName] = useState("")
  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("fr")
    return (
      needle
        ? groups.filter((group) =>
            group.path.toLocaleLowerCase("fr").includes(needle),
          )
        : groups
    ).slice(0, 200)
  }, [groups, query])

  const selectedGroups = groups.filter((group) => selected.has(group.value))
  const mutation = useMutation({
    mutationFn: async () => {
      const { url } = await getSchoolGroupsIcalUrlFn({
        data: { schoolId: school.id, groups: [...selected] },
      })
      const calendarName =
        name.trim() ||
        selectedGroups
          .map((group) => group.text)
          .join(", ")
          .slice(0, 120)
      const created = await createCalendarFn({
        data: { url, name: calendarName, schoolId: school.id },
      })
      return saveCalendar(store, created.token, created.synced, {
        name: calendarName,
        schoolId: school.id,
        schoolName: school.name,
      })
    },
    onSuccess: ({ calendar, result }) => onDone(calendar, result),
  })

  const toggle = (value: string) =>
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(value)) next.delete(value)
      else next.add(value)
      return next
    })

  return (
    <Stack spacing={3}>
      <Typography variant="body2" sx={{ color: "text.secondary" }}>
        Choisissez vos groupes (formation, année, TD…).
      </Typography>
      <TextField
        size="small"
        placeholder="Filtrer les groupes"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        slotProps={{ htmlInput: { "aria-label": "Filtrer les groupes" } }}
      />
      <List
        dense
        sx={{ maxHeight: 260, overflowY: "auto", mx: -2 }}
        aria-label="Groupes"
      >
        {visible.map((group) => (
          <ListItemButton
            key={group.value}
            onClick={() => toggle(group.value)}
            role="checkbox"
            aria-checked={selected.has(group.value)}
            sx={{ borderRadius: "8px", py: 0 }}
          >
            <Checkbox
              edge="start"
              size="small"
              checked={selected.has(group.value)}
              tabIndex={-1}
              disableRipple
              slotProps={{ input: { "aria-hidden": true } }}
            />
            <ListItemText
              primary={group.text}
              secondary={group.path !== group.text ? group.path : undefined}
              slotProps={{
                secondary: {
                  sx: {
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  },
                },
              }}
            />
          </ListItemButton>
        ))}
      </List>
      <TextField
        size="small"
        label="Nom du calendrier (facultatif)"
        value={name}
        onChange={(event) => setName(event.target.value)}
        slotProps={{ htmlInput: { maxLength: 120 } }}
      />
      {mutation.isError && (
        <Alert severity="error">{errorMessage(mutation.error)}</Alert>
      )}
      <AppButton
        onClick={() => mutation.mutate()}
        disabled={selected.size === 0}
        loading={mutation.isPending}
        startIcon={<CheckRounded />}
      >
        {selected.size > 1
          ? `Importer ${selected.size} groupes`
          : "Importer ce groupe"}
      </AppButton>
    </Stack>
  )
}

function AssistantFallback({
  school,
  store,
  onDone,
}: {
  school: SchoolForList
  store: WorkspaceStore
  onDone: DoneHandler
}) {
  const tool = ASSISTANT_LABELS[school.assistant.slug]
  const assistantHref = `/assistants?${new URLSearchParams({
    schoolId: school.id,
    schoolName: school.name,
  }).toString()}`
  return (
    <Stack spacing={4}>
      <Alert severity="info" icon={false}>
        <Typography variant="body2" sx={{ fontWeight: 600, mb: 1 }}>
          {tool
            ? `Votre établissement utilise ${tool}.`
            : "Récupérez votre lien iCal."}
        </Typography>
        <Typography variant="body2">
          Exportez votre emploi du temps au format iCal avec notre assistant pas
          à pas, puis collez le lien obtenu ci-dessous.
        </Typography>
        <Link
          href={assistantHref}
          target="_blank"
          rel="noopener"
          sx={{
            display: "inline-flex",
            alignItems: "center",
            gap: 1,
            mt: 2,
            fontWeight: 650,
          }}
        >
          Ouvrir l’assistant d’export
          <OpenInNewRounded sx={{ fontSize: 16 }} aria-hidden />
        </Link>
      </Alert>
      <IcalForm store={store} onDone={onDone} school={school} />
    </Stack>
  )
}

// ── Lien iCal ────────────────────────────────────────────────────────────────

function IcalForm({
  store,
  onDone,
  school,
}: {
  store: WorkspaceStore
  onDone: DoneHandler
  school?: SchoolForList
}) {
  const [url, setUrl] = useState("")
  const [name, setName] = useState("")
  const [color, setColor] = useState<string>(CALENDAR_COLORS[0])
  const [touched, setTouched] = useState(false)
  const normalized = normalizeIcalUrl(url)
  const invalid = touched && url.trim() !== "" && !normalized

  const mutation = useMutation({
    mutationFn: async (icalUrl: string) => {
      const created = await createCalendarFn({
        data: {
          url: icalUrl,
          name: name.trim() || undefined,
          ...(school ? { schoolId: school.id } : {}),
        },
      })
      return saveCalendar(store, created.token, created.synced, {
        name: name.trim() || undefined,
        color,
        schoolId: school?.id,
        schoolName: school?.name,
      })
    },
    onSuccess: ({ calendar, result }) => onDone(calendar, result),
  })

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setTouched(true)
    if (normalized) mutation.mutate(normalized)
  }

  return (
    <Stack component="form" spacing={3} onSubmit={submit} noValidate>
      <TextField
        autoFocus={!school}
        fullWidth
        required
        label="Lien iCal (.ics)"
        placeholder="https://… ou webcal://…"
        value={url}
        onChange={(event) => setUrl(event.target.value)}
        onBlur={() => setTouched(true)}
        error={invalid}
        helperText={
          invalid
            ? "Entrez un lien commençant par https://, http:// ou webcal://"
            : "Le lien d'export iCal fourni par votre ENT."
        }
        slotProps={{
          htmlInput: {
            inputMode: "url",
            spellCheck: false,
            autoCapitalize: "none",
          },
        }}
      />
      <TextField
        fullWidth
        label="Nom du calendrier"
        placeholder="Ex. L3 Informatique"
        value={name}
        onChange={(event) => setName(event.target.value)}
        slotProps={{ htmlInput: { maxLength: 120 } }}
      />
      <ColorSwatches value={color} onChange={setColor} />
      {mutation.isError && (
        <Alert severity="error">{errorMessage(mutation.error)}</Alert>
      )}
      <AppButton
        type="submit"
        loading={mutation.isPending}
        disabled={!normalized}
      >
        Importer le calendrier
      </AppButton>
    </Stack>
  )
}

function ColorSwatches({
  value,
  onChange,
}: {
  value: string
  onChange: (color: string) => void
}) {
  const labelId = useId()
  return (
    <Box>
      <Typography id={labelId} variant="label" component="p" sx={{ mb: 1.5 }}>
        Couleur
      </Typography>
      <Stack
        direction="row"
        spacing={1.5}
        role="radiogroup"
        aria-labelledby={labelId}
      >
        {CALENDAR_COLORS.map((color, index) => (
          <Box
            key={color}
            component="button"
            type="button"
            role="radio"
            aria-checked={value === color}
            aria-label={`Couleur ${index + 1}`}
            onClick={() => onChange(color)}
            sx={(theme) => ({
              width: 28,
              height: 28,
              borderRadius: "50%",
              border: 0,
              cursor: "pointer",
              backgroundColor: color,
              boxShadow:
                value === color
                  ? `0 0 0 2px ${(theme.vars ?? theme).palette.bg.surface}, 0 0 0 4px ${color}`
                  : "none",
              "&:focus-visible": {
                outline: `2px solid ${(theme.vars ?? theme).palette.border.focus}`,
                outlineOffset: 4,
              },
            })}
          />
        ))}
      </Stack>
    </Box>
  )
}

// ── Lien partagé ─────────────────────────────────────────────────────────────

function SharedForm({
  store,
  onDone,
  initialValue,
}: {
  store: WorkspaceStore
  onDone: DoneHandler
  initialValue: string
}) {
  const [value, setValue] = useState(initialValue)
  const [touched, setTouched] = useState(initialValue !== "")
  const token = extractCalendarToken(value)
  const invalid = touched && value.trim() !== "" && !token

  const mutation = useMutation({
    mutationFn: async (calendarToken: string) => {
      const synced = await syncCalendarsFn({
        data: { tokens: [calendarToken] },
      })
      if (!synced.some((entry) => entry.calendar.token === calendarToken))
        throw new Error("Calendrier introuvable. Vérifiez le lien.")
      return saveCalendar(store, calendarToken, synced, {})
    },
    onSuccess: ({ calendar, result }) => onDone(calendar, result),
  })

  return (
    <Stack
      component="form"
      spacing={3}
      noValidate
      onSubmit={(event: FormEvent) => {
        event.preventDefault()
        setTouched(true)
        if (token) mutation.mutate(token)
      }}
    >
      <Typography variant="body2" sx={{ color: "text.secondary" }}>
        Collez le lien qu’un camarade vous a partagé (timecalendar.app/c/…) ou
        directement son code.
      </Typography>
      <TextField
        autoFocus
        fullWidth
        required
        label="Lien partagé ou code"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onBlur={() => setTouched(true)}
        error={invalid}
        helperText={invalid ? "Ce lien de partage n'est pas reconnu." : " "}
        slotProps={{ htmlInput: { spellCheck: false, autoCapitalize: "none" } }}
      />
      {mutation.isError && (
        <Alert severity="error">{errorMessage(mutation.error)}</Alert>
      )}
      <AppButton type="submit" loading={mutation.isPending} disabled={!token}>
        Ajouter ce calendrier
      </AppButton>
    </Stack>
  )
}

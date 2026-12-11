import AddCircleOutlineRounded from "@mui/icons-material/AddCircleOutlineRounded"
import CheckRounded from "@mui/icons-material/CheckRounded"
import Box from "@mui/material/Box"
import Stack from "@mui/material/Stack"
import Typography from "@mui/material/Typography"
import type { Theme } from "@mui/material/styles"
import { type ChangeEvent, type FormEvent, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { TasksCourseHeaderUI } from "./TasksCourseHeaderUI"

type TaskItem = { id: number; label: string; done: boolean }

const cardShellSx = (theme: Theme) => ({
  borderRadius: "24px",
  backgroundColor: "#FFFFFF",
  color: "#1C1B19",
  border: "1px solid",
  borderColor: (theme.vars ?? theme).palette.border.default,
  p: { xs: 2.5, sm: 3.5 },
  boxShadow:
    "0 2px 4px rgba(28, 27, 25, 0.06), 0 14px 28px -14px rgba(28, 27, 25, 0.2)",
  ...theme.applyStyles("dark", {
    backgroundColor: "#18181B",
    color: "#EDEDEC",
    borderColor: "#2D2D32",
  }),
})

const rowButtonSx = {
  appearance: "none",
  display: "flex",
  alignItems: "center",
  gap: 2,
  width: "100%",
  py: 1.5,
  px: 0.5,
  border: 0,
  background: "transparent",
  color: "inherit",
  textAlign: "start",
  cursor: "pointer",
} as const

const addInputSx = {
  flex: 1,
  border: 0,
  outline: "none",
  background: "transparent",
  color: "text.primary",
  fontFamily: "inherit",
  fontSize: "0.875rem",
  fontWeight: 600,
  "&::placeholder": { color: "accent.fg", opacity: 0.9 },
} as const

/** Interactive mobile-faithful Event + Checklist card. */
export function TasksChecklistCardUI() {
  const { t } = useTranslation("home")
  const [tasks, setTasks] = useState<TaskItem[]>(() => [
    { id: 1, label: t("features.tasks.initialTasks.one"), done: false },
    { id: 2, label: t("features.tasks.initialTasks.two"), done: true },
    { id: 3, label: t("features.tasks.initialTasks.three"), done: false },
  ])
  const [draft, setDraft] = useState("")
  const nextId = useRef(10)

  const doneCount = tasks.filter((item) => item.done).length

  const toggle = (id: number) => {
    setTasks((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, done: !item.done } : item,
      ),
    )
  }

  const addTask = (event: FormEvent) => {
    event.preventDefault()
    const trimmed = draft.trim()
    if (!trimmed || tasks.length >= 6) return
    const id = nextId.current
    nextId.current += 1
    setTasks((prev) => [...prev, { id, label: trimmed, done: false }])
    setDraft("")
  }

  return (
    <Box sx={cardShellSx}>
      <TasksCourseHeaderUI doneCount={doneCount} totalCount={tasks.length} />

      <Box
        sx={(theme) => ({
          mt: 2,
          borderRadius: "18px",
          backgroundColor: "#FBF0F2",
          px: 2,
          py: 1,
          ...theme.applyStyles("dark", { backgroundColor: "#271E22" }),
        })}
      >
        <Stack
          component="ul"
          spacing={0}
          sx={{ m: 0, p: 0, listStyle: "none" }}
        >
          {tasks.map((task, idx) => (
            <Box
              component="li"
              key={task.id}
              sx={{
                borderTop: idx === 0 ? 0 : 1,
                borderColor: "border.subtle",
              }}
            >
              <Box
                component="button"
                type="button"
                role="checkbox"
                aria-checked={task.done}
                onClick={() => toggle(task.id)}
                sx={rowButtonSx}
              >
                <Box
                  aria-hidden
                  sx={{
                    width: 22,
                    height: 22,
                    borderRadius: "50%",
                    border: "2px solid",
                    borderColor: task.done ? "accent.default" : "border.strong",
                    backgroundColor: task.done
                      ? "accent.default"
                      : "transparent",
                    color: "#FFFFFF",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                    "& > svg": { fontSize: 15 },
                  }}
                >
                  {task.done && <CheckRounded />}
                </Box>
                <Typography
                  variant="body2"
                  sx={{
                    fontWeight: 500,
                    color: task.done ? "text.secondary" : "inherit",
                    textDecoration: task.done ? "line-through" : "none",
                  }}
                >
                  {task.label}
                </Typography>
              </Box>
            </Box>
          ))}
        </Stack>

        <Box
          component="form"
          onSubmit={addTask}
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 2,
            py: 1.5,
            px: 0.5,
            borderTop: 1,
            borderColor: "border.subtle",
            color: "accent.fg",
          }}
        >
          <AddCircleOutlineRounded sx={{ fontSize: 22 }} aria-hidden />
          <Box
            component="input"
            value={draft}
            onChange={(event: ChangeEvent<HTMLInputElement>) =>
              setDraft(event.target.value)
            }
            placeholder={t("features.tasks.addPlaceholder")}
            aria-label={t("features.tasks.addLabel")}
            maxLength={48}
            disabled={tasks.length >= 6}
            sx={addInputSx}
          />
        </Box>
      </Box>
    </Box>
  )
}

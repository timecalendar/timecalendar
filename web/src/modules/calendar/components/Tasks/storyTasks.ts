import type { TaskTarget } from "../../business/tasks"
import { useWorkspaceStore, workspaceActions } from "../../store/calendarStore"
import {
  DATABASES,
  NETWORKS,
  openStoryWorkspace,
  refreshStory,
  WEB,
} from "../../testing/storyWorkspace"

const add = async (
  event: Omit<TaskTarget, "calendarId">,
  ...texts: string[]
) => {
  const target = { ...event, calendarId: "story" }
  for (const text of texts) await workspaceActions.addTask(target, text)
}

/**
 * Tasks on a past class, on the next ones, on a hidden one, on an event of the
 * student's own, and on a class that the school removed since.
 */
export async function openStoryTasks() {
  await openStoryWorkspace()
  const [monday, , wednesday] = WEB
  await add(monday!, "Relire le cours sur les formulaires")
  await add(
    wednesday!,
    "Rendre le TP 3",
    "Lire le chapitre 4\nExercices 2 et 5",
    "Préparer une question sur l’accessibilité",
  )
  await add(DATABASES, "Réviser les formes normales")
  await add(NETWORKS, "Imprimer le polycopié", "Finir le schéma du réseau")
  const saved = await workspaceActions.addPersonalEvent({
    title: "Dentiste",
    color: "#009688",
    time: {
      startsAt: new Date(2026, 11, 17, 14),
      endsAt: new Date(2026, 11, 17, 15),
    },
    location: null,
    description: null,
  })
  const own = { ...DATABASES, title: "Dentiste", personalId: saved!.value }
  await add(own, "Apporter la carte Vitale")
  const doneTexts = ["Rendre le TP 3", "Relire le cours sur les formulaires"]
  for (const { id, text } of useWorkspaceStore.getState().tasks)
    if (doneTexts.includes(text)) await workspaceActions.setTaskDone(id, true)
  await workspaceActions.hideClass(DATABASES, "occurrence")
  await refreshStory([...WEB, DATABASES], "2026-12-14T07:00:00.000Z")
}

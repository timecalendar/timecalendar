import { normalizeSubjectKey } from "@timecalendar/client-core/subjects"
import { type ComponentProps, useState } from "react"
import { useTranslation } from "react-i18next"
import { ScrollView } from "react-native"

import { headerScrollProps, RootPage } from "@/design"
import type { GalleryMeta, GalleryStory } from "@/design/gallery"
import { resolveLocale } from "@/features/calendar/data"
import type { LostExam } from "@/features/tasks-hub/data"

import { ExamsWithoutClassSection } from "./ledger-stream"

type Props = Omit<ComponentProps<typeof ExamsWithoutClassSection>, "format">

const lostExam = (title: string, start: string, end: string): LostExam => ({
  key: start,
  savedClass: {
    uid: start,
    title,
    titleKey: normalizeSubjectKey(title),
    start,
    end,
    location: null,
    calendarId: null,
    hadTwin: false,
  },
})

/** The section on its page. The button takes the exam off, as the real page does. */
function Page({ exams }: Pick<Props, "exams">) {
  const { i18n } = useTranslation()
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set())
  return (
    <RootPage surface="grouped" scrollsUnderHeader>
      {({ laneStyle }) => (
        <ScrollView
          {...headerScrollProps(true)}
          contentContainerStyle={laneStyle}
        >
          <ExamsWithoutClassSection
            exams={exams.filter(({ key }) => !removed.has(key))}
            onRemove={({ key }) =>
              setRemoved((keys) => new Set([...keys, key]))
            }
            format={{
              now: new Date("2026-12-14T09:00:00Z"),
              locale: resolveLocale(i18n.language),
              zone: "Europe/Paris",
              uses24HourClock: true,
            }}
          />
        </ScrollView>
      )}
    </RootPage>
  )
}

const meta: GalleryMeta<Props> = {
  id: "exams-without-class",
  title: "gallery.examsWithoutClass.title",
  component: ExamsWithoutClassSection,
  stories: ["Usual", "LongStrings"],
}

export default meta

export const Usual: GalleryStory<Props> = {
  name: "gallery.examsWithoutClass.story.usual",
  render: () => (
    <Page
      exams={[
        lostExam("Physique TD", "2026-12-17T07:30:00Z", "2026-12-17T09:30:00Z"),
      ]}
    />
  ),
}

export const LongStrings: GalleryStory<Props> = {
  name: "gallery.examsWithoutClass.story.longStrings",
  render: () => (
    <Page
      exams={[
        // A whole day, then next year.
        lostExam("Partiels", "2026-12-18T00:00:00Z", "2026-12-19T00:00:00Z"),
        lostExam(
          "Contrôle continu de microéconomie et politiques publiques européennes, groupe 12",
          "2027-01-06T08:00:00Z",
          "2027-01-06T10:00:00Z",
        ),
      ]}
    />
  ),
}

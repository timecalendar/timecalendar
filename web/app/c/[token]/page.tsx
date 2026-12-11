import type { Metadata, Viewport } from "next"
import { env } from "next-runtime-env"
import { ENV_VARS } from "@/lib/constants/env-vars"
import { PublicTimetableView } from "@/modules/public-calendar/components/PublicTimetableView.tsx"

const TITLE = "Emploi du temps partagé · TimeCalendar"
const DESCRIPTION =
  "Consultez cet emploi du temps partagé avec TimeCalendar, et ajoutez-le à votre calendrier."

// Shared timetables are private-by-link: never index them, never follow their
// links, and never leak the tokenized URL through the Referer header. The
// Open Graph tags deliberately omit `url`, so link previews never echo it.
export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: { index: false, follow: false, noimageindex: true },
  },
  referrer: "no-referrer",
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    siteName: "TimeCalendar",
    type: "website",
    images: [
      {
        url: `${env(ENV_VARS.NEXT_PUBLIC_FRONTEND_URL)}/assets/images/logo.png`,
        alt: "TimeCalendar Logo",
      },
    ],
  },
  twitter: {
    card: "summary",
    title: TITLE,
    description: DESCRIPTION,
  },
}

export const viewport: Viewport = {
  themeColor: "#e91e63",
}

type Props = {
  params: Promise<{ token: string }>
}

export default async function PublicTimetablePage({ params }: Props) {
  const { token } = await params
  return <PublicTimetableView token={token} />
}

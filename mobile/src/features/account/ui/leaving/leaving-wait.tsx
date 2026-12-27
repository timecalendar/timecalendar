import { RootPage, StatusView } from "@/design"

export function LeavingWait({
  title,
  testID,
}: {
  title: string
  testID: string
}) {
  return (
    <RootPage lane="readable" surface="grouped">
      <StatusView
        kind="loading"
        presentation="screen"
        title={title}
        testID={testID}
      />
    </RootPage>
  )
}

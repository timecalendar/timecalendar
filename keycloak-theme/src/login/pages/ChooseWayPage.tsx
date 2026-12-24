import Button from "@mui/material/Button"
import Typography from "@mui/material/Typography"
import type { PageProps } from "../KcContext"
import { PageLayout } from "../components/PageLayout"
import { PostForm } from "../components/PostForm"
import { isLinking } from "../lib/isLinking"

export const ChooseWayPage = ({
  kcContext,
  i18n,
}: PageProps<"select-authenticator.ftl">) => {
  const { auth, url } = kcContext
  const { advancedMsgStr, msgStr } = i18n

  return (
    <PageLayout
      i18n={i18n}
      title={msgStr(isLinking(url) ? "tcSelectTitle" : "tcSelectSignInTitle")}
    >
      <PostForm action={url.loginAction}>
        {auth.authenticationSelections.map((way) => (
          <Button
            key={way.authExecId}
            type="submit"
            name="authenticationExecution"
            value={way.authExecId}
            variant="outlined"
            fullWidth
            sx={{
              flexDirection: "column",
              alignItems: "flex-start",
              textAlign: "start",
              p: 4,
            }}
          >
            {advancedMsgStr(way.displayName)}
            <Typography component="span" variant="body2" color="fg.muted">
              {advancedMsgStr(way.helpText)}
            </Typography>
          </Button>
        ))}
      </PostForm>
    </PageLayout>
  )
}

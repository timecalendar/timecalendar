import OpenInNewRounded from "@mui/icons-material/OpenInNewRounded"
import Alert from "@mui/material/Alert"
import Link from "@mui/material/Link"
import Typography from "@mui/material/Typography"

/** Points to the step-by-step export assistant for the school's tool. */
export function AssistantHintUI({
  tool,
  href,
}: {
  /** The school's export tool (ADE, Celcat…), when known. */
  tool: string | undefined
  href: string
}) {
  return (
    <Alert severity="info" icon={false}>
      <Typography variant="body2" sx={{ fontWeight: 600, mb: 1 }}>
        {tool
          ? `Votre établissement utilise ${tool}.`
          : "Récupérez votre lien iCal."}
      </Typography>
      <Typography variant="body2">
        Exportez votre emploi du temps au format iCal avec notre assistant pas à
        pas, puis collez le lien obtenu ci-dessous.
      </Typography>
      <Link
        href={href}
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
  )
}

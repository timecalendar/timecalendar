import CloudDoneOutlined from "@mui/icons-material/CloudDoneOutlined"
import DeleteOutlineRounded from "@mui/icons-material/DeleteOutlineRounded"
import DevicesRounded from "@mui/icons-material/DevicesRounded"
import DnsOutlined from "@mui/icons-material/DnsOutlined"
import PolicyOutlined from "@mui/icons-material/PolicyOutlined"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { RowCard, RowItem } from "@timecalendar/design/components"

const PARTS = {
  saved: <CloudDoneOutlined />,
  own: <DevicesRounded />,
  servers: <DnsOutlined />,
  deletable: <DeleteOutlineRounded />,
}
const names = ["saved", "own", "servers", "deletable"] as const

/** What an account holds and where, for who asks. */
export function WhatIsSaved() {
  const { t } = useTranslation("account")
  const [isOpen, setIsOpen] = useState(false)
  return (
    <RowCard>
      <RowItem
        icon={<CloudDoneOutlined />}
        title={t("signIn.what")}
        expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
      />
      {isOpen &&
        names.map((name) => (
          <RowItem
            key={name}
            icon={PARTS[name]}
            title={t(`signIn.${name}Title`)}
            hint={t(`signIn.${name}`)}
          />
        ))}
      <RowItem
        icon={<PolicyOutlined />}
        title={t("signIn.privacy")}
        href="/privacy-policy"
      />
    </RowCard>
  )
}

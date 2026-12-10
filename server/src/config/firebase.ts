import { readFileSync } from "fs"
import { join } from "path"
import {
  type ServiceAccount,
  cert,
  getApps,
  initializeApp,
} from "firebase-admin/app"
import { getFirestore } from "firebase-admin/firestore"
import { getMessaging } from "firebase-admin/messaging"
import { SERVICE_ACCOUNT_KEY_PATH } from "config/constants"

const serviceAccountKey = JSON.parse(
  readFileSync(join(__dirname, "../..", SERVICE_ACCOUNT_KEY_PATH), "utf-8"),
) as ServiceAccount

if (!getApps().length) {
  initializeApp({ credential: cert(serviceAccountKey) })
}

// firebase-admin 14 removed the namespaced `admin.messaging()` /
// `admin.firestore()` API. This object keeps that call shape for the services
// and for the tests that mock this module.
const firebaseAdmin = {
  messaging: () => getMessaging(),
  firestore: () => getFirestore(),
}

export default firebaseAdmin

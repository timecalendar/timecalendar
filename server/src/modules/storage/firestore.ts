import firebaseAdmin from "config/firebase"

const getData = (
  snapshot: FirebaseFirestore.DocumentSnapshot<FirebaseFirestore.DocumentData>,
) => {
  const value: unknown = snapshot.data()?.value
  if (typeof value !== "string") return null
  try {
    return JSON.parse(value) as unknown
  } catch {
    return null
  }
}

export class AppFirestore {
  /** Subscribes `onChange` to the stored value, falling back to `defaultValue`. */
  get<T>(
    key: string,
    defaultValue: T | null = null,
    onChange?: (value: T) => unknown,
  ) {
    const dataRef = firebaseAdmin.firestore().collection("parsers").doc(key)

    dataRef.onSnapshot((snapshot) => {
      onChange && onChange((getData(snapshot) as T) ?? (defaultValue as T))
    })
  }

  async set<T>(key: string, value: T) {
    const dataRef = firebaseAdmin.firestore().collection("parsers").doc(key)
    await dataRef.set(value as FirebaseFirestore.DocumentData)
  }
}

export const appFirestore = new AppFirestore()

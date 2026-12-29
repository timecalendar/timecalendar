// This file is required for Expo/React Native SQLite migrations - https://orm.drizzle.team/quick-sqlite/expo

import m0000 from "./0000_handy_nuke.sql"
import m0001 from "./0001_loving_bug.sql"
import m0002 from "./0002_first_mauler.sql"
import m0003 from "./0003_soft_iron_fist.sql"
import m0004 from "./0004_chubby_shard.sql"
import m0005 from "./0005_misty_calypso.sql"
import m0006 from "./0006_groovy_terror.sql"
import m0007 from "./0007_aromatic_donald_blake.sql"
import m0008 from "./0008_cloud_sync.sql"
import m0009 from "./0009_restored_line.sql"
import m0010 from "./0010_repeating_events.sql"
import m0011 from "./0011_shared_classes.sql"
import m0012 from "./0012_first_download.sql"
import journal from "./meta/_journal.json"

export default {
  journal,
  migrations: {
    m0000,
    m0001,
    m0002,
    m0003,
    m0004,
    m0005,
    m0006,
    m0007,
    m0008,
    m0009,
    m0010,
    m0011,
    m0012,
  },
}

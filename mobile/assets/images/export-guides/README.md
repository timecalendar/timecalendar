# Export-guide provider schematics

The 200 × 150 (4:3) previews the export-guide provider picker leads each
timetable service with, so a student can recognise their institution's
software by sight. They are the web assistant's picker art
(`web/src/modules/assistant/assets/images/select/`), bundled here because the
export-guide catalogue ships no provider thumbnails yet. A catalogue
`thumbnail`, when one is published, takes precedence
(`src/features/export-guides/ui/provider-preview.tsx`).

| File            | Provider slug |
| --------------- | ------------- |
| `ade.png`       | `ade`         |
| `hplanning.png` | `hplanning`   |
| `celcat.png`    | `celcat`      |

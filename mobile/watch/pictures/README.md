# The pictures of the watch app

`scenes.mjs` writes made-up documents, each with the hour when the picture is taken, in French and
in English, with the usual and the largest text. `take.sh` starts the watch app once per scene and
takes its screen. `check.mjs` then refuses a picture that is missing, black, the clock face, or the
same as the one of another scene.
`ci-mobile-watch.yml` does it on the smallest and the largest watch.

- **A new scene** is a line of `scenes.mjs`. Its names, rooms and people are made up. When it must
  have the same screen as another one, add the two to `SAME_SCREEN` in `check.mjs`.
- **The app shows them** through `app/Screens/Picture.swift`, which needs the compilation condition
  `WATCH_PICTURES`. No build for a store has it: `workflows.test.ts` checks that.
- **The watch face** has its scenes in `faces.mjs`: the table of moments, then what is hard to fit.
  `FacePicture.swift` draws the line, the rectangle, the circle and the two parts of the corner in
  the app, one scene after the other without a new start. The rectangle and the circle have the
  sizes that Apple gives for each watch. The corner is flat, because only a real face curves it. The
  workflow copies this file into the app with the shapes of `widget/`.
- **On a Mac**, with a watch app built as in the workflow and installed in a simulator:

```sh
mobile/watch/pictures/take.sh <watch udid> <bundle id> <folder> fr-usual   # the names that contain it
```

`../pictures.test.ts` runs both scripts with a false simulator.

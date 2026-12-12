# Nicholas Dunzelman

[Selected work](https://dicnunz.github.io/demos/) · [Demo index and source code](demos/README.md) · [About me](https://dicnunz.github.io/)

[![A pinned barrel releases steel balls onto the rails of Cylindre.](previews/cylindre.jpg)](https://dicnunz.github.io/cylindre/)

In [Cylindre](https://github.com/dicnunz/cylindre), a pin releases a steel ball. The first collision with an instrument plays the note. Hold the third gate to hear the same score with one lane blocked.

## Run the site

The site is static. From this directory, run `python3 -m http.server 8000 --bind 127.0.0.1` and open [the demo index](http://127.0.0.1:8000/demos/).

```sh
npm ci
npm run check
npx playwright install chromium
npm run test:browser
```

The checks cover page metadata, local references, image loading, keyboard control and interactions at desktop and phone widths. GitHub Pages publishes the main branch.

## Sources

Each project has its own repository. [Source revisions](demos/sources.json) identify the snapshots here. A saved run keeps its original revision until the underlying data changes.

The stereo pair comes from [NASA/JPL-Caltech](https://github.com/dicnunz/mars-stereo/blob/main/data/NOTICE.md). See the [Golden Record data notice](https://github.com/dicnunz/golden-record/blob/main/DATA-NOTICE.md) for signal provenance and reuse. The project images come from [Cylindre](https://github.com/dicnunz/cylindre), [Import Graph](https://github.com/dicnunz/import-graph) and [Crumby coloring](https://github.com/dicnunz/crumby-coloring).

# JSZip 3.10.2 (bundled)

Copied from the published `jszip` package so the editor never depends on npm for it.

- `jszip.min.js`: the package's `dist/jszip.min.js`, unchanged.
- `jszip.min.d.ts`: the package's `index.d.ts`; the Node.js type reference is replaced with `type Buffer = Uint8Array;`.
- `LICENSE.markdown`: JSZip is dual licensed MIT or GPLv3; this project uses it under **MIT**.
- `PAKO-LICENSE`: JSZip includes pako 1.0 (MIT), whose notice must ship with it.

Both notices are also published with the app under `assets/word-contract-editor/third-party-licenses/`.
To update: replace these files from a newer `jszip` release and run the tests.

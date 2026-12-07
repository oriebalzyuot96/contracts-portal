# core/pdf

The application's own PDF engine: reading (tolerant of damaged and encrypted files), editing pages,
drawing, fonts and images, and writing full or incremental saves. Everything is TypeScript with no
third-party PDF dependency; the browser's `CompressionStream` / `DecompressionStream` do Flate.

Import from the barrel, lazily where the PDF code is not needed on first paint:

```ts
const { PdfDocument, SaveMode } = await import('src/app/core/pdf');
```

## API

| Area          | Entry points                                                                                                                                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Open and save | `PdfDocument.load(bytes, { ignoreEncryption?, password?, updateMetadata? })`, `PdfDocument.create()`, `doc.save({ mode?, useObjectStreams?, addDefaultPage?, decrypt?, dedupe?, allowBreakingSignatures?, offsets? })`         |
| Save modes    | `SaveMode.Full` (rewrite from the roots), `SaveMode.Incremental` (append after the original bytes), `SaveMode.Auto`; `doc.chooseSaveMode(n)`, `doc.canSaveIncrementally`, `doc.isSigned()`                                     |
| Pages         | `getPageCount`, `getPage(s)`, `getPageIndices`, `addPage`, `insertPage`, `removePage`, `movePage`, `copyPages(source, indices)`                                                                                                |
| Page          | `getSize/Width/Height`, `getMediaBox/CropBox/TrimBox`, `setMediaBox/CropBox/Size`, `get/setRotation`, `resources(create?)`, `drawText/Image/Line/Rectangle`, `pushOperators`, `replaceContents`                                |
| Fonts         | `embedFont(StandardFontName.X)` (AFM metrics with kerning, WinAnsi/Symbol/ZapfDingbats), `embedFont(ttfBytes, options)` (subset TrueType from `fonts/truetype`)                                                                |
| Images        | `embedPng` (all colour types and depths, Adam7, alpha as SMask; opaque files passed through with a PNG predictor), `embedJpg` (DCT pass-through, Adobe CMYK inversion)                                                         |
| Metadata      | `setTitle/Author/Subject/Keywords/Creator/Producer/CreationDate/ModificationDate/Language`, getters, `attach`                                                                                                                  |
| Security      | Standard handler RC4 40/128, AES-128, AES-256 (R2-R6) on open (user or owner password); `doc.encrypt({ ownerPassword, userPassword?, algorithm?, permissions? })`; re-encrypts on save, `decrypt: true` writes it in the clear |
| Objects       | `PdfName/Number/String/HexString/Array/Dict/Stream/Ref/Null/Bool`, `doc.context.obj/register/assign/lookup/lookupMaybe/stream/flateStream`, `decodeStream(Async)`                                                              |
| Workers       | `PdfWorkerClient` runs page count, extract, merge, rotate, remove, optimize and info in a Web Worker with transferred buffers (inline where workers are unavailable)                                                           |
| Page tools    | `pageAsForm`, `nUp` (RTL-aware), `stampText` (artifact-marked headers, footers, page numbers, watermarks), `cropPages`, `splitByPageCount`, `repairPdf`                                                                        |
| Accessibility | `StructureBuilder` (structure tree, MCIDs, ParentTree, artifacts, OBJR for annotations, /Lang, /Alt, /ActualText, /Tabs /S, MarkInfo, DisplayDocTitle), `checkAccessibility(doc)` (rule ids in `AccessibilityRule`)            |
| Linearize     | `linearize(docOrBytes, options?)` writes fast web view output with hint tables; `isLinearized`, `checkLinearization`, `readHintTables`                                                                                         |
| Imposition    | `booklet(doc, { sheet?, orientation?, binding? })` (saddle-stitch booklet, RTL binding), `bookletOrder`, `paddedPageCount`                                                                                                     |
| Split         | `splitByBookmarks(doc, { level?, frontMatterName? })` (one part per bookmark, safe unique file names), `sanitizeFileName`, `uniqueNames`                                                                                       |

Sibling folders (`fonts/truetype`, `signatures`, `content`, `interactive` and others) build on this
API and document their own entry points.

## Design

- **Lazy object table.** The cross-reference index is read once; objects are parsed on first
  lookup and cached. Object streams are inflated once at open with the native decoder; content
  streams are decoded on demand (synchronous inflate where an API cannot await).
- **Tolerant reading.** Classic tables, xref streams, hybrid files and `/Prev` chains (newest entry
  wins). A missing or wrong index is rebuilt by scanning for `n g obj`; a wrong `/Length` falls back
  to `endstream`. Repairs are listed in `doc.repairs`.
- **Writing.** Full saves walk from the trailer roots, so unreachable objects (removed pages and
  everything only they used) are dropped; removed pages are detached from bookmarks, links and
  annotations first. Object streams and a compressed xref stream by default, a classic table with
  `useObjectStreams: false`. Identical fonts, images and resources are kept once. Incremental saves
  append only objects added through the context or found different from the file (structural
  compare against a fresh parse of each object read), so the original bytes and their signatures
  stay intact. A signed file is saved incrementally unless the caller allows breaking signatures;
  content removal (`context.requireFullRewrite`) refuses incremental saves.
- **Page tree.** Read into a flat list; written back flat, or in nodes of 128 kids for big files,
  with inherited attributes moved onto the pages.
- **Copying pages.** Objects are copied once per target document (fonts and images shared across
  calls); annotations are copied per page copy; links to pages outside the copied set are cut;
  links between pages copied together are retargeted.

## Limits

`limits.ts` holds every ceiling: nesting depth, decoded bytes per stream, reference chain length,
xref sections, object numbers, page tree depth, filters per stream and copied objects. Crossing one
raises `PdfLimitError`; malformed input raises `PdfParseError`, a locked file `PdfEncryptedError`,
an unsafe save `PdfSaveError`, a type mismatch `PdfTypeError`. The fuzz tests in
`robustness.spec.ts` assert that no other error type escapes.

## Known gaps

- Object streams are inflated eagerly at open (no LRU); there is a per-stream decompression cap but
  no per-document total.
- AcroForm fields are not merged into the target's `/AcroForm` by `copyPages`, and the structure
  subtree of a copied page is not copied (its `/StructParents` is kept within one document only).
- Encrypted files that cannot be decrypted are read-only.

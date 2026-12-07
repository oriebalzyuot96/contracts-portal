# Digital Contracts OCR — team lead brief

## Code vs weights (what ships)

| Layer | External OCR runtime? | Location |
| --- | --- | --- |
| **Engine (code)** | **No** | `src/app/contract-core/ocr/` — graph reader, conv/CTC, layout, contract rules |
| **npm OCR packages** | **No** | No OCR runtime libraries in app dependencies |
| **Network at OCR time** | **No** | `OcrModelStore` loads same-origin `assets/ocr` only |
| **Weight files (`.bin`)** | **Data only** | `dc-ocr-*.bin` — static tensors; licence record in `LEGAL_APPENDIX_BASELINE.md` |

Accuracy on contract pages comes from **these tensors + first-party rules**. Replacing weights uses `ocr-models.mjs --install` after `ocr:parity` passes.

## What is a `.bin` file?

1. **Manifest** — `manifest.json` lists each slot, byte size, SHA-256, `role`, product `source`.
2. **Fetch** — browser loads `dc-ocr-*.bin` from the app bundle (optional Cache Storage cache).
3. **Integrity** — size + SHA-256 must match manifest or `OcrIntegrityError`.
4. **Parse** — `readOcrModel` reads the ONNX protobuf graph (in-house executor only).
5. **Execute** — `OcrNetwork` runs supported ops; recognizers use `dc-ocr-alphabet-*.json` for CTC decode.

Slots: `detector` (regions), `arabic` (Arabic clauses), `latin` (English/Latin).

## If a weight file is deleted or wrong

| Scenario | Effect |
| --- | --- |
| Missing `.bin` | OCR fails when that slot loads (no CDN fallback) |
| Wrong hash/size | `OcrIntegrityError` |
| Missing detector | No text regions — OCR dead for all languages |
| Missing arabic/latin only | Fails for languages that need that recognizer |
| Missing alphabet JSON | Recognizer cannot decode |
| Missing `manifest.json` | Bundle rejected at validation |

## Parity gate (first-party only)

`node scripts/ocr-parity/compare.mjs` runs weight checks, product guard, and contract OCR vitest matrix. No external OCR runtime is installed for the app.

## Release gates (before weight or engine changes)

```text
node scripts/ocr-models.mjs --check --compile
node scripts/ocr-product-guard.mjs
node scripts/ocr-parity/compare.mjs
npm run test:ocr-contract
```

Manual: sample route **ocr-cases** (`/sample/ocr-cases`).

## Compliance

- Product docs: this file, `README.md`, `BUNDLE.md`, `NOTICES.md`.
- Baseline weight licence and SHA-256: **`LEGAL_APPENDIX_BASELINE.md`** (compliance reviewers).
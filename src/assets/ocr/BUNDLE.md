# Digital Contracts OCR — baseline bundle `dc-ocr-baseline-v1`

| Slot | Weight file | Bytes | Charset file | Chars | Contract role |
| --- | --- | ---: | --- | ---: | --- |
| `detector` | `dc-ocr-detector.bin` | 4,826,518 | — | — | Page text regions |
| `arabic` | `dc-ocr-recognizer-ar.bin` | 7,998,947 | `dc-ocr-alphabet-ar.json` | 747 | Arabic clauses |
| `latin` | `dc-ocr-recognizer-en.bin` | 7,848,423 | `dc-ocr-alphabet-en.json` | 436 | Latin / English |

Authority: `manifest.json` + `weight-slots.json`.  
Runtime: `src/app/contract-core/ocr/` (`OcrModelStore`, `OcrSession`, `OcrNetwork`).

Verify:

```text
node scripts/ocr-models.mjs --check --compile
node scripts/ocr-product-guard.mjs
node scripts/ocr-parity/compare.mjs
```

Manual accuracy: sample route **ocr-cases** (`/sample/ocr-cases`).
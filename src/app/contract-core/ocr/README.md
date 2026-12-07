# Digital Contracts OCR (`contract-core/ocr`)

In-browser OCR for the **Digital Contracts** editors (PDF and Word). This tree is product code: graph execution, imaging, contract-oriented text rules, layout (columns, tables, charts), and workers.

## Architecture

```
Editors (PDF / Word)
        │
   OcrService
        │
   OcrSession ──► OcrEngine (per page)
        │              │
   OcrModelStore       ├── layout & Arabic/IBAN rules (utils/)
        │              └── OcrNetwork (engine/) ──► weight slots in src/assets/ocr/
   ocr.worker
```

| Area | Responsibility |
| --- | --- |
| `engine/` | `OcrNetwork`, `OcrEngine`, ONNX graph reader, conv/CTC ops, optional SIMD kernel |
| `utils/` | Deskew, reading order, sanitise, contract text heuristics |
| `detectors/` | Tables and chart structure |
| `services/` | Model store, queues, batches |
| `workers/` | Off-main-thread execution |

No OCR package from npm. Weights are validated against `src/assets/ocr/manifest.json` and never fetched from the network at runtime.

## Integration

- PDF: `pdf-editor/features/ocr/`
- Word: `word/core/services/ocr/`

## Quality gates

- `src/tests/contract-core/ocr/`
- Weight integrity: `node scripts/ocr-models.mjs --check --compile`
- Parity gate: `node scripts/ocr-parity/compare.mjs` (see `scripts/ocr-parity/README.md`)
- Manual golden pages: samples route **ocr-cases**

## Weight bundle

Operations, team-lead brief, and contract-specific installs: [`src/assets/ocr/README.md`](../../../assets/ocr/README.md) and [`TEAM_LEAD.md`](../../../assets/ocr/TEAM_LEAD.md).
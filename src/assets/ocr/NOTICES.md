# Digital Contracts OCR — notices index

| Topic | Location |
| --- | --- |
| Team lead brief (EN) | [`TEAM_LEAD.md`](TEAM_LEAD.md) |
| Product README (AR) | [`README.md`](README.md) |
| Bundle inventory | [`BUNDLE.md`](BUNDLE.md) |
| Slot definitions | [`weight-slots.json`](weight-slots.json) |
| Runtime integrity record | [`manifest.json`](manifest.json) |
| OCR engine (first-party code) | `src/app/contract-core/ocr/` |
| Legal appendix (baseline build) | [`LEGAL_APPENDIX_BASELINE.md`](LEGAL_APPENDIX_BASELINE.md) |

Installed contract-trained slots record `source` and `licence` per entry in `manifest.json` after `ocr-models.mjs --install`.

**Release gate:** `node scripts/ocr-parity/compare.mjs` and manual **ocr-cases** sample before weight or engine changes.
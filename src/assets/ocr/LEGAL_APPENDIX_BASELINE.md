# Legal appendix — Digital Contracts OCR baseline weights

For **compliance reviewers** of build **`dc-ocr-baseline-v1`** only.  
The **runtime** is first-party code under `src/app/contract-core/ocr`. Files listed here are **static weight tensors** shipped inside the app bundle.

## Product files and SHA-256

| File | Slot | SHA-256 |
| --- | --- | --- |
| `dc-ocr-detector.bin` | `detector` | `a431985659dc921974177a95adcfbb90fd9e51989a5e04d70d0b75f597b6e61d` |
| `dc-ocr-recognizer-ar.bin` | `arabic` | `799113ebf267fbe742deb99eb36e8d42c9ddc5291ceacf92add41b4d52a59110` |
| `dc-ocr-recognizer-en.bin` | `latin` | `b5f833dfc5d0eb71da397b4efa06ebeee9b431b690a47d6af40d77d8eabc557f` |

Charsets: `dc-ocr-alphabet-ar.json`, `dc-ocr-alphabet-en.json`.

## Baseline weight licence

Baseline tensors in this build are distributed under **Apache License 2.0** as recorded in `manifest.json`.  
Redistribution must retain this appendix and the licence conditions. Full text: https://www.apache.org/licenses/LICENSE-2.0

## Import certification record

The baseline `.bin` files in git are fixed, versioned artifacts pinned by **SHA-256** and byte size in `manifest.json`.  
The application **does not** download weights at build or runtime. Replacements are installed locally via `ocr-models.mjs --install` with updated manifest rows.
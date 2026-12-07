# حزمة التعرف الضوئي — العقود الرقمية (`assets/ocr`)

| ما | أين |
| --- | --- |
| **محرك التشغيل (كود المنتج)** | `src/app/contract-core/ocr` |
| **حزمة الأوزان (بيانات مُوزّعة مع التطبيق)** | هذا المجلد |

المنتج: **Digital Contracts OCR**. الحزمة: **`dc-ocr-baseline-v1`**.  
التشغيل داخل المتصفح فقط — أوزان من نفس أصل التطبيق، فحص بصمة SHA-256، **بدون** مكتبة OCR في npm و**بدون** شبكة عند القراءة.

## محتويات الحزمة

| النوع | الملف | فتحة | وظيفة في العقود |
| --- | --- | --- | --- |
| وزن | `dc-ocr-detector.bin` | `detector` | مناطق النص على الصفحة |
| وزن | `dc-ocr-recognizer-ar.bin` | `arabic` | نص عربي (بنود، جداول) |
| وزن | `dc-ocr-recognizer-en.bin` | `latin` | نص إنجليزي / لاتيني |
| قاموس | `dc-ocr-alphabet-ar.json` | `arabic` | حروف القارئ العربي |
| قاموس | `dc-ocr-alphabet-en.json` | `latin` | حروف القارئ الإنجليزي |
| بيان | `manifest.json` | — | الحجم، البصمة، المصدر، الأدوار |
| فتحات | `weight-slots.json` | — | تعريف المنتج للفتحات الثلاث |
| جرد | `BUNDLE.md` | — | ملخص تقني (EN) |

## ما هو ملف `.bin`؟

بيانات أوزان ثابتة يقرأها محركنا (`OcrNetwork`) — **ليس برنامجاً** ولا مكتبة خارجية. البادئة **`dc-ocr-`** = حزمة العقود الرقمية.

**مسار المعالجة:** `manifest.json` → نفس الأصل `dc-ocr-*.bin` → فحوصات الحزمة → `readOcrModel` → تشغيل الصفحة.

## صيانة الحزمة (محلي فقط)

```text
node scripts/ocr-models.mjs --check --compile
node scripts/ocr-models.mjs --install --id arabic --from <تصدير> \
  --provenance "Digital Contracts OCR" --licence Proprietary --alphabet <حروف.json>
```

## للقيادة التقنية

| موضوع | ملف |
| --- | --- |
| كود مقابل أوزان، خطوات `.bin`، حذف الملفات | [`TEAM_LEAD.md`](TEAM_LEAD.md) (EN) |
| بوابة الدقة قبل الإصدار | `node scripts/ocr-parity/compare.mjs` + مسار `/sample/ocr-cases` |

**الكود:** محركنا في `contract-core/ocr` — **بدون** حزم OCR في npm.  
**الأوزان:** بيانات `dc-ocr-*.bin` فقط؛ مصدر baseline للامتثال في `LEGAL_APPENDIX_BASELINE.md`.

## ضرورية ملفات الحزمة (لا تحذفها)

ملفات الـ `.bin` ضرورية، وبدونها الـ OCR ما بيشتغل أبداً.

- إذا حذفت **`dc-ocr-detector.bin`**: ما بيقدر يلاقي أماكن الأسطر بالصفحة، فالقراءة بتفشل من أولها.
- إذا حذفت **`dc-ocr-recognizer-ar.bin`**: ما بيقرأ عربي.
- إذا حذفت **`dc-ocr-recognizer-en.bin`**: ما بيقرأ إنجليزي ولا الأرقام والكود اللي بيعتمدوا عليه.
- ملف **`manifest.json`** وملفين الأبجدية (**`dc-ocr-alphabet-*.json`**) كمان ضروريين: الأول فيه أسماء الملفات وبصماتها، والتطبيق بيرفض ملف بصمته ما بتطابق.

**أين يُفرَض في الكود:** `OcrModelStore` يحمّل من `manifest.json` ثم يفحص الحجم وSHA-256 (`OcrIntegrityError` عند الخطأ)؛ `assertContractManifest` يشترط الفتحات الثلاث وملفات الأبجدية للقارئين — `src/app/contract-core/ocr/services/ocr-model-store.service.ts` و`ocr-weight-bundle.util.ts`.

## ماذا يحدث إذا حُذف ملف وزن؟ (ملخص)

| الحالة | النتيجة |
| --- | --- |
| حذف `dc-ocr-detector.bin` | لا اكتشاف نص — التعرف يتوقف |
| حذف `dc-ocr-recognizer-ar.bin` | لا قراءة عربي |
| حذف `dc-ocr-recognizer-en.bin` | لا قراءة إنجليزي / لاتيني وأرقام معتمدة على القارئ اللاتيني |
| حذف `dc-ocr-alphabet-*.json` | القارئ لا يفك ترميز CTC |
| بصمة أو حجم خاطئ | `OcrIntegrityError` |
| حذف `manifest.json` | رفض الحزمة بالكامل |

## إشعارات

- **`NOTICES.md`** — فهرس المنتج.  
- **`LEGAL_APPENDIX_BASELINE.md`** — ملحق قانوني لبناء baseline الحالي (مراجعو الامتثال فقط).

محرك التشغيل: `src/app/contract-core/ocr/README.md`.
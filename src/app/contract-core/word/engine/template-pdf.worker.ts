import { templateToPdf, type TemplateToPdfOptions, type TemplateValue } from './template-to-pdf';

export type TemplatePdfWorkerRequest = {
  readonly type: 'export';
  readonly id: number;
  readonly docx: Uint8Array;
  readonly values: readonly TemplateValue[];
  readonly options: TemplateToPdfOptions;
};

export type TemplatePdfWorkerResponse =
  | {
      readonly type: 'done';
      readonly id: number;
      readonly bytes: Uint8Array;
      readonly complete: boolean;
      readonly unfilled: readonly string[];
      readonly report: import('./pdf-text-export/pdf-text-export.types').TextExportReport;
    }
  | { readonly type: 'fail'; readonly id: number; readonly message: string };

addEventListener('message', async (event: MessageEvent<TemplatePdfWorkerRequest>) => {
  const msg = event.data;
  if (msg.type !== 'export') return;
  try {
    const result = await templateToPdf(msg.docx, msg.values, msg.options);
    const payload: TemplatePdfWorkerResponse = {
      type: 'done',
      id: msg.id,
      bytes: result.bytes,
      complete: result.complete,
      unfilled: result.unfilled,
      report: result.report,
    };
    postMessage(payload, { transfer: [result.bytes.buffer as ArrayBuffer] });
  } catch (err) {
    const payload: TemplatePdfWorkerResponse = {
      type: 'fail',
      id: msg.id,
      message: err instanceof Error ? err.message : String(err),
    };
    postMessage(payload);
  }
});
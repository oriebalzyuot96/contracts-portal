/// <reference lib="webworker" />
import { OcrModelStore } from '../services/ocr-model-store.service';
import { browserModelEnvironment } from '../utils/ocr-model-environment.util';
import { OcrSession } from '../services/ocr-session.service';
import { OcrCancelledError } from '../errors/ocr-cancelled.error';
import { OcrWorkerRequest } from '../types/ocr-worker-request.types';
import { OcrWorkerResponse } from '../types/ocr-worker-response.types';
import { createYield } from '../utils/ocr-yield.util';
import type { RecognizeRequest } from '../types/recognize-request.types';

const yieldToHost = createYield();
const cancelled = new Set<number>();
let session: OcrSession | null = null;
let sessionBase = '';

function reply(message: OcrWorkerResponse): void {
  postMessage(message);
}

async function recognize(request: RecognizeRequest): Promise<void> {
  if (!session || sessionBase !== request.assetBase) {
    session = new OcrSession(new OcrModelStore(request.assetBase, browserModelEnvironment()));
    sessionBase = request.assetBase;
  }
  try {
    const engine = await session.engineFor(request.options.language);
    const result = await engine.recognizePage(
      { width: request.image.width, height: request.image.height, data: new Uint8ClampedArray(request.image.pixels) },
      request.options,
      {
        isCancelled: () => cancelled.has(request.id),
        yieldToHost,
        progress: (done, total) => reply({ kind: 'progress', id: request.id, done, total }),
      }
    );
    reply({ kind: 'result', id: request.id, result });
  } catch (error) {
    reply({
      kind: 'error',
      id: request.id,
      message: error instanceof Error ? error.message : String(error),
      cancelled: error instanceof OcrCancelledError,
    });
  } finally {
    cancelled.delete(request.id);
  }
}

addEventListener('message', (event: MessageEvent<OcrWorkerRequest>) => {
  const request = event.data;
  if (request.kind === 'cancel') {
    cancelled.add(request.id);
  } else {
    void recognize(request);
  }
});

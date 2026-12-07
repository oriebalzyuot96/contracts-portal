export interface SpellDictPayload {
  type: 'ready';
  en: { aff: string; dic: string };
  ar: { aff: string; dic: string };
  contractWords: string[];
}

export interface SpellWorkerFail {
  type: 'fail';
}
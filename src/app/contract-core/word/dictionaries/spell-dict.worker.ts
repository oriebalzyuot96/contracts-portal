import { SPELL_DICT_CONTRACT_SPELL, spellDictUrl } from './spell-dict.config';
import { fetchGlossaryBundle } from './spell-dict.glossary';
import type { SpellDictPayload, SpellWorkerFail } from './spell-dict.types';

const fetchText = (url: string) => fetch(url).then(r => (r.ok ? r.text() : '')).catch(() => '');

addEventListener('message', async (e: MessageEvent<{ type: 'load'; base: string }>) => {
  if (e.data.type !== 'load') return;
  const base = e.data.base;
  try {
    const [enAff, enDic, arAff, arDic, contractWords] = await Promise.all([
      fetchText(spellDictUrl(base, SPELL_DICT_CONTRACT_SPELL.en.aff)),
      fetchText(spellDictUrl(base, SPELL_DICT_CONTRACT_SPELL.en.dic)),
      fetchText(spellDictUrl(base, SPELL_DICT_CONTRACT_SPELL.ar.aff)),
      fetchText(spellDictUrl(base, SPELL_DICT_CONTRACT_SPELL.ar.dic)),
      fetchGlossaryBundle(base, fetchText),
    ]);
    if (!enAff || !enDic || !arAff || !arDic) {
      postMessage({ type: 'fail' } satisfies SpellWorkerFail);
      return;
    }
    postMessage({
      type: 'ready',
      en: { aff: enAff, dic: enDic },
      ar: { aff: arAff, dic: arDic },
      contractWords,
    } satisfies SpellDictPayload);
  } catch {
    postMessage({ type: 'fail' } satisfies SpellWorkerFail);
  }
});
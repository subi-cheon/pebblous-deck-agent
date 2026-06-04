// pipeline.js — 비용 최적화 + 무료(로컬/파서) 우선 오케스트레이터.
//
//   [C 캐시]   입력 해시 적중 → 변환만, 모델 호출 0회
//   [파서 우선] 입력이 구조화 md 면 → 무LLM 파서로 변환(무료·오프라인)
//   [로컬 LLM] 자유 자연어면 → compose 단일 호출(기본 Ollama, 무료)
//   [코드 디자인] buildDeckIR(구조) → Deck IR → 렌더
//
// PARSER_FIRST=false 로 두면 항상 LLM 을 쓴다(자연어 재구성이 필요할 때).

const { runCompose } = require('./compose');
const { buildDeckIR } = require('./schema');
const { hashInput, cacheGet, cacheSet } = require('./cache');
const { looksStructured, parseToComposed } = require('./parser');
const { PROVIDER } = require('./llm');

const PARSER_FIRST = (process.env.PARSER_FIRST || 'true').toLowerCase() !== 'false';

/**
 * @param {string} sourceText
 * @param {(step:string, detail:string)=>void} [onProgress]
 * @returns {Promise<
 *   {status:'ok', ir:object, composed:object, usage:object|null, cached:boolean} |
 *   {status:'need_clarification', question:string}
 * >}
 */
async function runPipeline(sourceText, onProgress = () => {}) {
  const hash = hashInput(sourceText);

  // [C] 캐시 적중 — 모델/파서 호출 없이 재사용
  const hit = cacheGet(hash);
  if (hit) {
    onProgress('compose', '동일 입력입니다 — 캐시된 구성을 재사용합니다 (호출 0회 · $0)');
    return { status: 'ok', ir: buildDeckIR(hit), composed: hit, usage: null, cached: true };
  }

  let composed;
  let usage;

  if (PARSER_FIRST && looksStructured(sourceText)) {
    // [파서 우선] 구조화된 문서 → 모델 없이 변환 (무료·오프라인)
    onProgress('compose', '구조화된 문서를 감지했습니다 — 모델 없이 변환합니다 (무료·오프라인)');
    composed = parseToComposed(sourceText);
    usage = { provider: 'parser', model: '-', free: true, input_tokens: 0, output_tokens: 0 };
  } else {
    // [로컬 LLM] 자유 자연어 → 단일 호출 (기본 Ollama, 무료)
    onProgress(
      'compose',
      `${PROVIDER === 'anthropic' ? 'Claude' : '로컬 모델(Ollama)'}로 발표 구성을 생성하고 있습니다`,
    );
    const r = await runCompose(sourceText);
    composed = r.value;
    usage = r.usage;

    if (composed.needsClarification) {
      // 불완전 결과는 캐시하지 않는다
      return {
        status: 'need_clarification',
        question:
          composed.clarificationQuestion ||
          '어떤 발표자료를 만들고 싶으신지 한 문장으로 알려주시겠습니까?',
      };
    }
  }

  cacheSet(hash, composed);

  // [코드 디자인] LLM 없이 구조 → Deck IR
  const ir = buildDeckIR(composed);
  return { status: 'ok', ir, composed, usage, cached: false };
}

module.exports = { runPipeline };

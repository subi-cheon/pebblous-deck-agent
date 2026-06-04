// schema.js — 단일 LLM 호출(compose)의 출력 계약 + 코드 기반 디자인 매핑/검증.
//
// [리팩토링 A+B]
//   기존: ① 프롬프팅(Brief) → ② 기획(Outline) → ③ 디자인(Deck IR)  = LLM 3~5회
//   변경: 단일 compose 호출이 "구조 JSON"(=Composed)을 한 번에 생성  = LLM 1회
//        Composed → Deck IR 변환은 LLM 이 아니라 buildDeckIR() 코드가 수행(=디자인 단계 제거).

// ---- Composed: 단일 compose 호출의 출력 ----
//   needsClarification 이 true 면 나머지 필드는 비어 있을 수 있다(명확화 경로).
//   false 면 cover/toc/sections 를 채워 완결된 발표 구조를 제공한다.
const COMPOSE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['needsClarification'],
  properties: {
    needsClarification: { type: 'boolean' },
    clarificationQuestion: { type: 'string' },
    coverType: { type: 'string', enum: ['ir', 'report'] },
    cover: {
      type: 'object',
      additionalProperties: false,
      required: ['title'],
      properties: {
        title: { type: 'string' },
        subtitle: { type: 'string' },
        date: { type: 'string' },
        tagline: { type: 'string' }, // ir 커버 전용
        slogan: { type: 'string' }, // ir 커버 전용
      },
    },
    toc: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 7 },
    sections: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'slides'],
        properties: {
          name: { type: 'string' },
          slides: {
            type: 'array',
            minItems: 1,
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['heading', 'bullets'],
              properties: {
                heading: { type: 'string' },
                bullets: { type: 'array', items: { type: 'string' } },
                accent: { type: 'string' }, // 선택, 슬라이드당 1개
              },
            },
          },
        },
      },
    },
  },
};

/**
 * [디자인 단계 = 코드] Composed(구조 JSON) → Deck IR.
 * LLM 호출 없이 순수 코드로 변환하고, 브랜드 안전망(sanitize)을 적용한다.
 * 렌더러(pptx.js·html.js)가 색/폰트/픽셀/커버·목차·EOD 규격을 코드로 강제하므로
 * 여기서는 콘텐츠 정규화만 담당한다.
 * @param {object} c Composed
 * @returns {import('./render')} DeckIR
 */
function buildDeckIR(c) {
  const cover = c.cover || {};
  const ir = {
    coverType: c.coverType === 'ir' ? 'ir' : 'report',
    cover: {
      title: cover.title || '페블러스 발표자료',
      subtitle: cover.subtitle || '',
      date: cover.date || '',
      ...(cover.tagline ? { tagline: cover.tagline } : {}),
      ...(cover.slogan ? { slogan: cover.slogan } : {}),
    },
    toc: Array.isArray(c.toc) ? c.toc.slice() : [],
    sections: (c.sections || []).map((sec) => ({
      name: sec.name,
      slides: (sec.slides || []).map((sl) => ({
        heading: sl.heading,
        bullets: Array.isArray(sl.bullets) ? sl.bullets.slice() : [],
        accents: sl.accent ? [sl.accent] : [],
      })),
    })),
  };
  // 목차가 비었으면 섹션명에서 자동 생성(렌더러가 목차 슬라이드를 요구)
  if (!ir.toc.length) ir.toc = ir.sections.map((s) => s.name).filter(Boolean).slice(0, 7);
  return sanitize(ir);
}

/**
 * 모델이 못 지킨 경미한 브랜드 위반을 렌더 직전 코드로 강제 보정(브랜드 안전망).
 * @param {object} ir DeckIR
 */
function sanitize(ir) {
  if (!ir) return ir;
  ir.toc = (ir.toc || []).filter((t) => t && !/^목차$/.test(t.trim())).slice(0, 7);
  (ir.sections || []).forEach((sec) => {
    (sec.slides || []).forEach((sl) => {
      sl.bullets = (sl.bullets || []).map((b) => b.replace(/\*\*/g, ''));
      sl.accents = (sl.accents || []).map((a) => a.replace(/\*\*/g, '')).slice(0, 1);
    });
  });
  if (ir.cover && ir.cover.title) ir.cover.title = ir.cover.title.replace(/\*\*/g, '');
  return ir;
}

/**
 * Deck IR 이 slides.md §7/§5-A 비협상 원칙을 위반하지 않는지 코드로 검증.
 * @param {object} ir DeckIR
 * @returns {string[]} 위반 목록(빈 배열이면 통과)
 */
function validateDeckIR(ir) {
  const v = [];
  if (!ir || typeof ir !== 'object') return ['Deck IR 가 객체가 아닙니다'];
  if (!['ir', 'report'].includes(ir.coverType)) v.push('coverType 은 ir|report 여야 합니다');
  if (!ir.cover || !ir.cover.title) v.push('cover.title 이 필요합니다 (§3 메인 타이틀)');
  if (ir.coverType === 'report' && ir.cover && ir.cover.title && ir.cover.title.length > 26)
    v.push('§3 메인 타이틀은 한국어 12~22자 권장 — 26자 초과');
  if (!Array.isArray(ir.toc) || ir.toc.length < 2) v.push('목차는 2개 이상이어야 합니다 (§4)');
  if (ir.toc && ir.toc.length > 7) v.push('§4 목차 항목은 7개 이내여야 합니다');
  if (!Array.isArray(ir.sections) || !ir.sections.length) v.push('본문 섹션이 비어 있습니다');
  (ir.sections || []).forEach((sec, si) => {
    if (!sec.name) v.push(`섹션[${si}] name(키커)이 필요합니다 (§5)`);
    (sec.slides || []).forEach((sl, li) => {
      if (!sl.heading) v.push(`섹션[${si}].슬라이드[${li}] heading 이 필요합니다 (§5)`);
      if (Array.isArray(sl.accents) && sl.accents.length > 1)
        v.push(`섹션[${si}].슬라이드[${li}] 액센트는 슬라이드당 1개 권장 (§5-A-4)`);
      (sl.bullets || []).forEach((b) => {
        if (/\*\*/.test(b)) v.push(`섹션[${si}].슬라이드[${li}] 불릿에 부분 볼드(**) 금지 (§5-A-2)`);
      });
    });
  });
  return v;
}

module.exports = { COMPOSE_SCHEMA, buildDeckIR, sanitize, validateDeckIR };

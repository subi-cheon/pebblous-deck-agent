// compose.js — [리팩토링 A+B] 단일 Claude 호출.
// 기존 프롬프팅 + 기획 + 디자인(콘텐츠 부분)을 한 번의 호출로 통합한다.
// 입력(파일 추출 텍스트 + 자연어)을 받아 발표 구조 JSON(Composed)을 바로 생성.
// 디자인(시각) 단계는 LLM 이 아니라 schema.buildDeckIR() 코드가 수행한다.

const { structured } = require('./llm');
const { BRAND_RULES } = require('./brand');
const { COMPOSE_SCHEMA } = require('./schema');

const SYSTEM = `${BRAND_RULES}

[작업] 사용자 입력(첨부문서/자연어)을 읽고 발표 구조를 한 번에 설계해 emit 합니다.

판단·생성 규칙:
- coverType: 회사 자체 소개·투자유치(IR)면 "ir", 특정 주제 보고/리포트/제안이면 "report".
- cover.title: report 면 한국어 12~22자(26자 초과 금지) 한 줄. ir 이면 회사 한 줄 포지셔닝.
  ir 일 때만 cover.tagline("Pebblous Makes Data Tangible" 등)과 cover.slogan 도 채웁니다.
- cover.date: 입력에 날짜가 있으면 YYYY-MM-DD, 없으면 생략.
- toc: 본문 섹션명과 일치하는 3~6개. "목차" 같은 메타 단어 금지.
- sections: 각 섹션은 name(키커)과 1~3개 slides. 본문 합계 4~10장 권장.
  · heading: 그 슬라이드의 핵심 메시지 한 줄(5~22자).
  · bullets: 2~4개, 각 한 문장 격식체. 부분 볼드(**) 금지.
  · accent: 정말 강조할 핵심이 있을 때만 1문장(선택).
- 원문의 사실·수치를 지어내지 말고 충실히 반영하되, 부족하면 합리적으로 구조화합니다.
- 입력이 한 문장 미만으로 빈약하거나 주제가 불명확할 때만 needsClarification=true 로 두고
  clarificationQuestion 에 한국어 한 문장(격식체)을 담습니다. 이 경우 나머지 필드는 생략 가능.`;

/**
 * @param {string} sourceText
 * @returns {Promise<{value: object, usage: object}>} Composed + 토큰 사용량
 */
async function runCompose(sourceText) {
  return structured({
    system: SYSTEM,
    user: `다음은 발표자료 생성을 위한 사용자 입력 전문입니다. 발표 구조를 설계해 emit 하세요.\n\n---\n${sourceText}\n---`,
    schema: COMPOSE_SCHEMA,
    toolName: 'emit_deck',
    maxTokens: 4096,
  });
}

module.exports = { runCompose, SYSTEM };

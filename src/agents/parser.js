// parser.js — [무LLM·무료·오프라인] 구조화된 마크다운/텍스트 → Composed.
// deck-builder 의 마크다운 규약을 그대로 사용한다:
//   ---frontmatter--- (coverType/title/subtitle/date)
//   # 목차            → 목차 항목(하위 - 불릿)
//   # 섹션명          → 키커
//   ## 슬라이드 제목   → 본문 슬라이드 한 장
//   - 항목            → 불릿
//   > 강조: ...       → accent (슬라이드당 1개)
//
// 모델을 전혀 쓰지 않으므로 비용 0. 이미 발표 구조가 잡힌 문서에 가장 정확하다.

function parseFrontMatter(src) {
  const m = src.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) return { meta: {}, body: src };
  const meta = {};
  m[1].split('\n').forEach((line) => {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  });
  return { meta, body: src.slice(m[0].length) };
}

function parseSections(body) {
  const sections = [];
  let cur = null;
  body.split('\n').forEach((line) => {
    const h1 = line.match(/^#\s+(.+)$/);
    const h2 = line.match(/^##\s+(.+)$/);
    if (h1) {
      cur = { name: h1[1].trim(), slides: [], bullets: [] };
      sections.push(cur);
    } else if (h2 && cur) {
      cur.slides.push({ heading: h2[1].trim(), bullets: [], accents: [] });
    } else if (cur) {
      const slide = cur.slides[cur.slides.length - 1];
      const bullet = line.match(/^\s*[-*]\s+(.+)$/);
      const accent = line.match(/^>\s*(?:강조[:：]\s*)?(.+)$/);
      if (slide) {
        if (accent) slide.accents.push(accent[1].trim());
        else if (bullet) slide.bullets.push(bullet[1].trim());
      } else if (bullet) {
        cur.bullets.push(bullet[1].trim()); // 목차 항목 등
      }
    }
  });
  return sections;
}

/**
 * 입력이 무LLM 파서로 변환 가능한 구조인지 판단.
 * 슬라이드를 만들려면 최소 1개의 "## 제목" 이 필요하다.
 * @param {string} src
 */
function looksStructured(src) {
  return /^##\s+.+/m.test(src || '');
}

/**
 * 구조화 md → Composed (LLM 출력과 동일 형태).
 * @param {string} src
 * @returns {object} Composed
 */
function parseToComposed(src) {
  const { meta, body } = parseFrontMatter(src);
  const sections = parseSections(body);

  const tocSection = sections.find((x) => /^목차$/.test(x.name));
  const bodySections = sections.filter((x) => !/^목차$/.test(x.name) && x.slides.length);
  const toc = tocSection && tocSection.bullets.length
    ? tocSection.bullets
    : bodySections.map((x) => x.name);

  const firstHeading = bodySections[0]?.slides[0]?.heading;

  return {
    needsClarification: false,
    coverType: meta.coverType === 'ir' ? 'ir' : 'report',
    cover: {
      title: meta.title || firstHeading || '페블러스 발표자료',
      subtitle: meta.subtitle || '',
      date: meta.date || '',
      ...(meta.tagline ? { tagline: meta.tagline } : {}),
      ...(meta.slogan ? { slogan: meta.slogan } : {}),
    },
    toc,
    sections: bodySections.map((sec) => ({
      name: sec.name,
      slides: sec.slides.map((sl) => ({
        heading: sl.heading,
        bullets: sl.bullets,
        ...(sl.accents[0] ? { accent: sl.accents[0] } : {}),
      })),
    })),
  };
}

module.exports = { looksStructured, parseToComposed };

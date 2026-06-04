// pptx.js — Deck IR → .pptx
// 기존 검증된 빌더(slides/deck-builder/ppt-template.js)의 Deck API 를 그대로 사용한다.
// build-deck.js 의 본문 렌더 로직(불릿/액센트 배치)을 IR 입력에 맞춰 옮겨왔다.

const path = require('path');
const { Deck, FONT_KR, INK } = require('../../slides/deck-builder/ppt-template');

/**
 * @param {import('../agents/schema').DeckIR} ir
 * @param {string} outFile 절대경로(.pptx)
 * @returns {Promise<string>} outFile
 */
async function renderPptx(ir, outFile) {
  const deck = new Deck();

  // 1) 커버
  if (ir.coverType === 'ir') {
    deck.addCoverIR({
      tagline: ir.cover.tagline || 'Pebblous Makes Data Tangible',
      slogan: ir.cover.slogan || 'AI Data Doctor',
    });
  } else {
    deck.addCoverReport({
      title: ir.cover.title,
      subtitle: ir.cover.subtitle || '',
      date: ir.cover.date || '',
    });
  }

  // 2) 목차
  if (Array.isArray(ir.toc) && ir.toc.length) deck.addTOC(ir.toc);

  // 3) 본문
  (ir.sections || []).forEach((sec) => {
    (sec.slides || []).forEach((sl) => {
      const { slide, area } = deck.addBody({ kicker: sec.name, heading: sl.heading });

      if (sl.bullets && sl.bullets.length) {
        slide.addText(
          sl.bullets.map((t) => ({ text: t, options: { bullet: { code: '25CF' } } })),
          {
            x: area.x,
            y: area.y,
            w: area.w * 0.92,
            h: area.h - (sl.accents && sl.accents.length ? 1.6 : 0),
            fontFace: FONT_KR,
            fontSize: 22,
            color: INK,
            paraSpaceAfter: 8,
            lineSpacingMultiple: 1.5,
          },
        );
      }

      if (sl.accents && sl.accents.length) {
        const ay = area.y + area.h - 1.2;
        deck.addAccentBlock(slide, {
          x: area.x,
          y: ay,
          w: area.w,
          h: 1.0,
          caption: '강조',
          body: sl.accents[0],
        });
      }
    });
  });

  // 4) EOD
  deck.addEOD();

  await deck.write(outFile);
  return outFile;
}

module.exports = { renderPptx };

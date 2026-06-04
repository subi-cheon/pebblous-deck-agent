// html.js — Deck IR → 인터랙티브 HTML 덱 (단일 .html, 좌우 넘김)
// slides.md §2/§3/§4/§5/§5-A-4/§5-B 명세를 1280×720(=16:9) 스테이지에 px 단위로 재현.
// 다운로드 후에도 단독 동작하도록: TT Firs Neue 는 base64 인라인, 로고/페블 SVG 인라인,
// Pretendard 는 jsDelivr CDN @font-face 로 로드.

const fs = require('fs');
const path = require('path');

const ASSETS = path.resolve(__dirname, '../../assets');
const FONTS = path.resolve(__dirname, '../../public/assets/fonts');

const ORANGE = '#F86825';
const INK = '#1A1A1A';
const GRAY = '#8A8A8A';
const PEACH = '#FBE7D9';
const PEACH_DARK = '#F3CDB4';

function readSvg(p) {
  try {
    return fs.readFileSync(p, 'utf8').replace(/<\?xml[^>]*\?>/, '').trim();
  } catch {
    return '';
  }
}
function fontDataUri(file) {
  try {
    const b = fs.readFileSync(path.join(FONTS, file));
    return `data:font/otf;base64,${b.toString('base64')}`;
  } catch {
    return '';
  }
}
function esc(s = '') {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

const LOGO_ORANGE = readSvg(path.join(ASSETS, 'logos/Pebblous_orange.svg'));
const LOGO_WHITE = readSvg(path.join(ASSETS, 'logos/Pebblous_white.svg'));
const PEBBLE = readSvg(path.join(ASSETS, 'pebble/Pebble-4.svg'));
const TT_FIRS = fontDataUri('TT-Firs-Neue-Variable.otf');

// SVG 의 fill 을 강제로 한 색으로 칠한다(워드마크/페블 재색칠).
function recolor(svg, color) {
  return svg
    .replace(/fill="[^"]*"/g, `fill="${color}"`)
    .replace(/<svg /, `<svg fill="${color}" `);
}

function coverIR(cover) {
  return `<section class="slide cover-ir">
    <div class="tl tagline">${esc(cover.tagline || 'Pebblous Makes Data Tangible')}</div>
    <div class="tr domain">Pebblous.ai</div>
    <div class="pebble-r">${recolor(PEBBLE, ORANGE)}</div>
    <div class="wordmark-bl">${recolor(LOGO_ORANGE, ORANGE)}</div>
    <div class="slogan">${esc(cover.slogan || 'AI Data Doctor')}</div>
  </section>`;
}

function coverReport(cover) {
  return `<section class="slide cover-report">
    <div class="wordmark-tl">${recolor(LOGO_WHITE, '#FFFFFF')}</div>
    <div class="tr tagline-en">Pebblous Make Data Tangible</div>
    <div class="pebble-center">${recolor(PEBBLE, '#FFFFFF')}</div>
    <h1 class="cover-title">${esc(cover.title)}</h1>
    ${cover.subtitle ? `<p class="cover-subtitle">${esc(cover.subtitle)}</p>` : ''}
    <div class="cover-meta">
      ${cover.date ? `<div class="cover-date">${esc(cover.date)}</div>` : ''}
      <div class="cover-publisher">페블러스</div>
    </div>
  </section>`;
}

function toc(items) {
  const rows = items
    .map(
      (label, i) =>
        `<div class="toc-row"><span class="toc-idx">${String(i + 1).padStart(2, '0')}</span><span class="toc-label">${esc(label)}</span></div>`,
    )
    .join('');
  return `<section class="slide toc">
    <div class="wordmark-tl">${recolor(LOGO_ORANGE, ORANGE)}</div>
    <div class="pebble-toc">${recolor(PEBBLE, PEACH_DARK)}</div>
    <div class="toc-list">${rows}</div>
  </section>`;
}

function body(sec, slide, pageNo) {
  const bullets = (slide.bullets || []).map((b) => `<li>${esc(b)}</li>`).join('');
  const accent =
    slide.accents && slide.accents.length
      ? `<div class="accent"><div class="accent-caption">강조</div><div class="accent-body">${esc(slide.accents[0])}</div></div>`
      : '';
  return `<section class="slide body">
    <div class="kicker">${esc(sec.name)}</div>
    <h2 class="heading">${esc(slide.heading)}</h2>
    <div class="logo-tr">${recolor(LOGO_ORANGE, ORANGE)}</div>
    <div class="content">
      ${bullets ? `<ul class="bullets">${bullets}</ul>` : ''}
      ${accent}
    </div>
    <div class="company">페블러스</div>
    <div class="pageno">${pageNo}</div>
  </section>`;
}

function eod() {
  return `<section class="slide eod">
    <div class="tl tagline-en eod-tagline">Pebblous Makes Data Tangible</div>
    <div class="wordmark-tr">${recolor(LOGO_ORANGE, ORANGE)}</div>
    <div class="thankyou">Thank you.</div>
    <div class="eod-kicker">문의 · 협업 제안</div>
    <div class="eod-contact">
      <a href="mailto:contact@pebblous.ai">contact@pebblous.ai</a><span class="sep">  ·  </span><a href="https://pebblous.ai/" target="_blank" rel="noopener">pebblous.ai</a><span class="sep">  ·  </span><a href="https://dataclinic.ai/" target="_blank" rel="noopener">dataclinic.ai</a>
    </div>
    <div class="company">페블러스</div>
  </section>`;
}

/**
 * @param {import('../agents/schema').DeckIR} ir
 * @returns {string} 완성된 HTML 문서 문자열
 */
function renderHtmlString(ir) {
  const slides = [];
  slides.push(ir.coverType === 'ir' ? coverIR(ir.cover) : coverReport(ir.cover));
  if (ir.toc && ir.toc.length) slides.push(toc(ir.toc));
  let pageNo = 0;
  (ir.sections || []).forEach((sec) => {
    (sec.slides || []).forEach((sl) => {
      pageNo += 1;
      slides.push(body(sec, sl, pageNo));
    });
  });
  slides.push(eod());

  const title = esc(ir.cover.title || '페블러스 발표자료');

  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="stylesheet" as="style" crossorigin href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.css">
<style>
@font-face{font-family:"TT Firs Neue";src:url("${TT_FIRS}") format("opentype");font-weight:100 900;font-style:normal;font-display:swap}
*{margin:0;padding:0;box-sizing:border-box}
:root{--orange:${ORANGE};--ink:${INK};--gray:${GRAY};--peach:${PEACH}}
html,body{height:100%;background:#202024;font-family:"Pretendard",-apple-system,sans-serif;-webkit-font-smoothing:antialiased}
.stage-wrap{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;overflow:hidden}
.deck{position:relative;width:1280px;height:720px;transform-origin:center center}
.slide{position:absolute;inset:0;width:1280px;height:720px;background:#fff;overflow:hidden;display:none}
.slide.active{display:block}
/* 공통 좌표 (slides.md px 환산: inch*96) */
.tl{position:absolute;left:58px;top:43px}
.tr{position:absolute;right:58px;top:43px;text-align:right}
.company{position:absolute;left:58px;bottom:34px;font-weight:700;color:var(--orange);font-size:14px}
.pageno{position:absolute;right:58px;bottom:32px;font-family:"TT Firs Neue";color:var(--gray);font-size:15px}
svg{display:block;width:100%;height:100%}

/* ── IR 커버 ── */
.cover-ir{background:#fff}
.cover-ir .tagline,.cover-ir .domain{color:var(--orange);font-size:15px;font-weight:500}
.cover-ir .pebble-r{position:absolute;right:-90px;top:36px;width:648px;height:648px;opacity:1}
.cover-ir .wordmark-bl{position:absolute;left:58px;bottom:96px;width:520px;height:auto}
.cover-ir .slogan{position:absolute;left:58px;bottom:54px;color:var(--orange);font-size:19px;font-weight:500}

/* ── 리포트 커버 ── */
.cover-report{background:var(--orange)}
.cover-report .wordmark-tl{position:absolute;left:58px;top:48px;width:170px;height:auto}
.cover-report .tagline-en{font-family:"TT Firs Neue";color:#fff;font-size:24px;font-weight:500}
.cover-report .pebble-center{position:absolute;left:50%;top:50%;width:533px;height:533px;transform:translate(-50%,-50%) rotate(-8deg);opacity:.1}
.cover-report .cover-title{position:absolute;left:58px;top:300px;right:58px;color:#fff;font-size:66px;font-weight:700;letter-spacing:-.02em;line-height:1.1}
.cover-report .cover-subtitle{position:absolute;left:58px;top:392px;right:58px;color:#fff;font-size:22px;font-weight:400}
.cover-report .cover-meta{position:absolute;right:58px;bottom:54px;text-align:right;color:#fff}
.cover-report .cover-date{font-size:18px}
.cover-report .cover-publisher{font-size:18px;font-weight:700;margin-top:4px}

/* ── 목차 ── */
.toc{background:var(--peach)}
.toc .wordmark-tl{position:absolute;left:58px;top:48px;width:170px;height:auto}
.toc .pebble-toc{position:absolute;right:30px;top:50%;transform:translateY(-50%);width:504px;height:504px;opacity:.55}
.toc-list{position:absolute;left:76px;top:230px;right:420px}
.toc-row{display:flex;align-items:baseline;gap:22px;margin-bottom:22px}
.toc-idx{font-family:"TT Firs Neue";color:var(--orange);font-size:26px;font-weight:500;min-width:42px}
.toc-label{color:var(--ink);font-size:26px;font-weight:600}

/* ── 본문 ── */
.body{background:#fff}
.body .kicker{position:absolute;left:58px;top:52px;color:var(--orange);font-weight:700;font-size:17px}
.body .heading{position:absolute;left:58px;top:88px;right:230px;color:var(--ink);font-weight:700;font-size:40px;line-height:1.18;letter-spacing:-.02em}
.body .logo-tr{position:absolute;right:58px;top:50px;width:130px;height:auto}
.body .content{position:absolute;left:58px;top:210px;right:90px;bottom:80px}
.body .bullets{list-style:none}
.body .bullets li{position:relative;padding-left:26px;color:var(--ink);font-size:23px;line-height:1.5;margin-bottom:14px}
.body .bullets li::before{content:"";position:absolute;left:2px;top:13px;width:8px;height:8px;border-radius:50%;background:var(--ink)}
.body .accent{position:absolute;left:0;right:0;bottom:6px;padding-left:24px;border-left:4px solid var(--orange)}
.body .accent-caption{color:var(--orange);font-weight:700;font-size:14px;margin-bottom:6px}
.body .accent-body{color:var(--ink);font-size:20px;line-height:1.4}

/* ── EOD ── */
.eod{background:#fff}
.eod .eod-tagline{color:var(--orange);font-family:"TT Firs Neue";font-size:24px;font-weight:500}
.eod .wordmark-tr{position:absolute;right:58px;top:48px;width:200px;height:auto}
.eod .thankyou{position:absolute;left:58px;top:300px;color:var(--orange);font-family:"TT Firs Neue";font-weight:700;font-size:48px;letter-spacing:-.03em}
.eod .eod-kicker{position:absolute;left:58px;top:392px;color:var(--gray);font-size:22px}
.eod .eod-contact{position:absolute;left:58px;top:432px;font-family:"TT Firs Neue";font-size:26px;color:var(--ink)}
.eod .eod-contact a{color:var(--ink);text-decoration:none}
.eod .eod-contact .sep{color:var(--ink)}

/* ── 네비게이션 UI ── */
.nav{position:fixed;bottom:20px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:14px;background:rgba(20,20,22,.82);backdrop-filter:blur(8px);padding:8px 14px;border-radius:999px;z-index:10;color:#fff;font-size:14px}
.nav button{appearance:none;border:none;background:var(--orange);color:#fff;width:34px;height:34px;border-radius:50%;font-size:18px;cursor:pointer;line-height:1}
.nav button:disabled{opacity:.35;cursor:default}
.nav .count{font-family:"TT Firs Neue";min-width:54px;text-align:center}
.hint{position:fixed;top:16px;left:50%;transform:translateX(-50%);color:#888;font-size:12px;z-index:10}
@media print{.nav,.hint{display:none}.slide{display:block!important;position:relative;page-break-after:always;margin:0 auto}.stage-wrap{position:static}.deck{transform:none!important}}
</style>
</head>
<body>
<div class="hint">← → 또는 Space 로 이동 · F 전체화면 · P 인쇄/PDF</div>
<div class="stage-wrap"><div class="deck" id="deck">
${slides.join('\n')}
</div></div>
<div class="nav">
  <button id="prev" aria-label="이전">‹</button>
  <span class="count"><span id="cur">1</span> / ${slides.length}</span>
  <button id="next" aria-label="다음">›</button>
</div>
<script>
(function(){
  var slides=[].slice.call(document.querySelectorAll('.slide'));
  var i=0, deck=document.getElementById('deck');
  var prev=document.getElementById('prev'), next=document.getElementById('next'), cur=document.getElementById('cur');
  function fit(){
    var pad=48;
    var s=Math.min((window.innerWidth-pad)/1280,(window.innerHeight-pad)/720);
    deck.style.transform='scale('+s+')';
  }
  function show(n){
    i=Math.max(0,Math.min(slides.length-1,n));
    slides.forEach(function(s,k){s.classList.toggle('active',k===i)});
    cur.textContent=i+1;
    prev.disabled=i===0; next.disabled=i===slides.length-1;
  }
  prev.onclick=function(){show(i-1)}; next.onclick=function(){show(i+1)};
  document.addEventListener('keydown',function(e){
    if(e.key==='ArrowRight'||e.key===' '||e.key==='PageDown'){e.preventDefault();show(i+1)}
    else if(e.key==='ArrowLeft'||e.key==='PageUp'){e.preventDefault();show(i-1)}
    else if(e.key==='Home'){show(0)} else if(e.key==='End'){show(slides.length-1)}
    else if(e.key==='f'||e.key==='F'){if(!document.fullscreenElement)document.documentElement.requestFullscreen();else document.exitFullscreen()}
    else if(e.key==='p'||e.key==='P'){window.print()}
  });
  window.addEventListener('resize',fit);
  fit(); show(0);
})();
</script>
</body>
</html>`;
}

/**
 * @param {import('../agents/schema').DeckIR} ir
 * @param {string} outFile 절대경로(.html)
 * @returns {Promise<string>} outFile
 */
async function renderHtml(ir, outFile) {
  fs.writeFileSync(outFile, renderHtmlString(ir), 'utf8');
  return outFile;
}

module.exports = { renderHtml, renderHtmlString };

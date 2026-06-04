// server.js — 발표자료 자동 생성 챗봇 백엔드
//   POST /api/generate  (multipart: text + 파일들)  → SSE 로 진행상황 스트리밍 후 결과 URL 반환
//   GET  /outputs/:file → 생성물(.html / .pptx) 다운로드
//   GET  /preview/:file → HTML 덱 브라우저 미리보기
//
// 파이프라인: ① 프롬프팅 → ② 기획 → ③ 디자인 → 렌더(HTML + PPTX)

require('dotenv').config();
const express = require('express');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { runPipeline } = require('./src/agents/pipeline');
const { renderHtml } = require('./src/render/html');
const { renderPptx } = require('./src/render/pptx');

const app = express();
const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const OUTPUTS = path.join(ROOT, 'outputs');
const UPLOADS = path.join(ROOT, 'uploads');
fs.mkdirSync(OUTPUTS, { recursive: true });
fs.mkdirSync(UPLOADS, { recursive: true });

const upload = multer({
  dest: UPLOADS,
  limits: { fileSize: 5 * 1024 * 1024, files: 5 },
});

app.use(express.json());
app.use('/', express.static(path.join(ROOT, 'public')));
app.use('/outputs', express.static(OUTPUTS));
app.use('/assets', express.static(path.join(ROOT, 'public/assets')));

// HTML 덱 인라인 미리보기 (다운로드가 아니라 브라우저에서 바로 보기)
app.get('/preview/:file', (req, res) => {
  const f = path.basename(req.params.file);
  const p = path.join(OUTPUTS, f);
  if (!f.endsWith('.html') || !fs.existsSync(p)) return res.status(404).send('not found');
  res.type('html').send(fs.readFileSync(p, 'utf8'));
});

// Anthropic 가격(USD / 1M tokens). 로컬(ollama/parser)은 무료 → $0.
const PRICING = {
  'claude-sonnet-4-6': { in: 3, cached: 0.3, out: 15 },
  'claude-opus-4-8': { in: 15, cached: 1.5, out: 75 },
};
function estimateCost(usage) {
  if (!usage) return { usd: 0, free: true, source: 'cache', tokens: null }; // 캐시 적중
  // 로컬 프로바이더(ollama) 또는 무LLM 파서 → 비용 0
  if (usage.free) {
    return {
      usd: 0,
      free: true,
      source: usage.provider || 'local',
      model: usage.model,
      tokens: { input: usage.input_tokens || 0, output: usage.output_tokens || 0 },
    };
  }
  const model = usage.model || process.env.CLAUDE_MODEL || 'claude-sonnet-4-6';
  const p = PRICING[model] || PRICING['claude-sonnet-4-6'];
  const inT = usage.input_tokens || 0;
  const cacheRead = usage.cache_read_input_tokens || 0;
  const cacheWrite = usage.cache_creation_input_tokens || 0;
  const outT = usage.output_tokens || 0;
  const usd = (inT * p.in + cacheRead * p.cached + cacheWrite * p.in * 1.25 + outT * p.out) / 1e6;
  return {
    usd: +usd.toFixed(5),
    free: false,
    source: 'anthropic',
    model,
    tokens: { input: inT, cacheRead, cacheWrite, output: outT },
  };
}

const TEXT_EXT = new Set(['.md', '.txt', '.markdown', '.text']);

function extractFiles(files = []) {
  const parts = [];
  for (const file of files) {
    const ext = path.extname(file.originalname).toLowerCase();
    if (TEXT_EXT.has(ext)) {
      try {
        const content = fs.readFileSync(file.path, 'utf8');
        parts.push(`# 첨부파일: ${file.originalname}\n${content}`);
      } catch {
        /* skip */
      }
    } else {
      parts.push(`# 첨부파일(텍스트 추출 불가, 파일명만): ${file.originalname}`);
    }
    fs.unlink(file.path, () => {});
  }
  return parts.join('\n\n');
}

app.post('/api/generate', upload.array('files', 5), async (req, res) => {
  // SSE 헤더
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  });
  res.flushHeaders?.();
  const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

  try {
    const userText = (req.body.text || '').trim();
    const fileText = extractFiles(req.files);
    const sourceText = [userText, fileText].filter(Boolean).join('\n\n');

    if (!sourceText) {
      send('error', { message: '기획안 텍스트를 입력하거나 .md/.txt 파일을 첨부해 주세요.' });
      return res.end();
    }

    const STEP_LABEL = {
      compose: '① 구성 에이전트 (해석+기획 통합)',
      render: '② 렌더링 (코드 기반)',
    };
    const result = await runPipeline(sourceText, (step, detail) => {
      send('progress', { step, label: STEP_LABEL[step] || step, detail });
    });

    if (result.status === 'need_clarification') {
      send('clarify', { question: result.question });
      return res.end();
    }

    send('progress', { step: 'render', label: '렌더링', detail: 'HTML 덱과 PPTX 파일을 생성하고 있습니다' });

    const id = crypto.randomBytes(4).toString('hex');
    const base = `pebblous-deck-${id}`;
    const htmlPath = path.join(OUTPUTS, `${base}.html`);
    const pptxPath = path.join(OUTPUTS, `${base}.pptx`);

    await renderHtml(result.ir, htmlPath);
    await renderPptx(result.ir, pptxPath);

    const slideCount = (result.ir.sections || []).reduce((a, s) => a + s.slides.length, 0);
    send('done', {
      title: result.ir.cover.title,
      coverType: result.ir.coverType,
      slideCount,
      cached: result.cached,
      cost: estimateCost(result.usage),
      preview: `/preview/${base}.html`,
      html: `/outputs/${base}.html`,
      pptx: `/outputs/${base}.pptx`,
    });
    res.end();
  } catch (err) {
    console.error(err);
    send('error', { message: err.message || '생성 중 오류가 발생했습니다.' });
    res.end();
  }
});

app.listen(PORT, () => {
  const provider = (process.env.LLM_PROVIDER || 'ollama').toLowerCase();
  console.log(`\n  페블러스 발표자료 에이전트 → http://localhost:${PORT}`);
  if (provider === 'anthropic') {
    console.log('  LLM: Anthropic (유료)');
    if (!process.env.ANTHROPIC_API_KEY)
      console.warn('  ⚠ ANTHROPIC_API_KEY 미설정 — app/.env 에 키를 넣으세요.');
  } else {
    const model = process.env.OLLAMA_MODEL || 'qwen2.5:7b';
    console.log(`  LLM: 로컬 Ollama · ${model} (무료)  ·  구조화 md 첨부는 모델 없이 변환`);
    console.log(`  준비:  ollama pull ${model}   (https://ollama.com)`);
  }
  console.log('');
});

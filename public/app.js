// app.js — 프론트엔드 컨트롤러. 파일/텍스트 입력 → /api/generate (SSE) → 진행/결과 렌더.
(function () {
  const $ = (id) => document.getElementById(id);
  const dropzone = $('dropzone');
  const fileInput = $('fileInput');
  const filelist = $('filelist');
  const textInput = $('textInput');
  const generate = $('generate');
  const progress = $('progress');
  const agentTrack = $('agentTrack');
  const progressDetail = $('progressDetail');
  const clarify = $('clarify');
  const result = $('result');
  const errbox = $('errbox');

  let files = [];

  const STEPS = [
    { key: 'compose', name: '① 구성 에이전트', idle: '해석+기획 통합 대기' },
    { key: 'render', name: '② 렌더링', idle: 'HTML · PPTX (코드)' },
  ];

  function renderSteps(activeKey, doneKeys) {
    agentTrack.innerHTML = STEPS.map((s) => {
      const cls = doneKeys.includes(s.key) ? 'done' : s.key === activeKey ? 'active' : '';
      const state = doneKeys.includes(s.key) ? '완료' : s.key === activeKey ? '진행 중' : s.idle;
      return `<div class="agent-step ${cls}"><div class="dot"></div><div class="name">${s.name}</div><div class="state">${state}</div></div>`;
    }).join('');
  }

  // ── 파일 처리 ──
  function addFiles(list) {
    for (const f of list) {
      if (files.find((x) => x.name === f.name && x.size === f.size)) continue;
      files.push(f);
    }
    renderFiles();
  }
  function renderFiles() {
    filelist.innerHTML = files
      .map((f, i) => `<li>${f.name}<span class="rm" data-i="${i}">×</span></li>`)
      .join('');
  }
  filelist.addEventListener('click', (e) => {
    const i = e.target.getAttribute('data-i');
    if (i !== null) {
      files.splice(+i, 1);
      renderFiles();
    }
  });
  dropzone.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => addFiles(fileInput.files));
  ['dragover', 'dragenter'].forEach((ev) =>
    dropzone.addEventListener(ev, (e) => {
      e.preventDefault();
      dropzone.classList.add('drag');
    }),
  );
  ['dragleave', 'drop'].forEach((ev) =>
    dropzone.addEventListener(ev, (e) => {
      e.preventDefault();
      dropzone.classList.remove('drag');
    }),
  );
  dropzone.addEventListener('drop', (e) => addFiles(e.dataTransfer.files));

  // ── SSE 파서 (fetch 스트림) ──
  async function streamGenerate(form, handlers) {
    const res = await fetch('/api/generate', { method: 'POST', body: form });
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const chunks = buf.split('\n\n');
      buf = chunks.pop();
      for (const chunk of chunks) {
        const ev = (chunk.match(/^event: (.+)$/m) || [])[1];
        const dataLine = (chunk.match(/^data: (.+)$/m) || [])[1];
        if (!ev || !dataLine) continue;
        handlers[ev] && handlers[ev](JSON.parse(dataLine));
      }
    }
  }

  // ── 생성 ──
  async function run() {
    errbox.classList.add('hidden');
    clarify.classList.add('hidden');
    result.classList.add('hidden');

    const text = textInput.value.trim();
    if (!text && !files.length) {
      showError('기획 내용을 적거나 파일을 첨부해 주세요.');
      return;
    }

    const form = new FormData();
    form.append('text', text);
    files.forEach((f) => form.append('files', f));

    generate.disabled = true;
    generate.textContent = '생성 중…';
    progress.classList.remove('hidden');
    const done = [];
    renderSteps('prompting', done);
    progressDetail.textContent = '에이전트를 깨우고 있습니다…';

    try {
      await streamGenerate(form, {
        progress: (d) => {
          // 이전 단계들을 done 으로 표시
          const order = STEPS.map((s) => s.key);
          const idx = order.indexOf(d.step);
          order.slice(0, idx).forEach((k) => { if (!done.includes(k)) done.push(k); });
          renderSteps(d.step, done);
          progressDetail.textContent = d.detail || '';
        },
        clarify: (d) => {
          progress.classList.add('hidden');
          $('clarifyQ').textContent = d.question;
          clarify.classList.remove('hidden');
        },
        done: (d) => {
          progress.classList.add('hidden');
          $('resultTitle').textContent = d.title;
          let costNote;
          if (d.cached) {
            costNote = '캐시 재사용 · API 호출 0회 · $0';
          } else if (d.cost && d.cost.tokens) {
            const t = d.cost.tokens;
            costNote = `API 1회 · 입력 ${t.input + t.cacheRead}tok / 출력 ${t.output}tok · 약 $${d.cost.usd}`;
          } else {
            costNote = 'API 1회';
          }
          $('resultMeta').textContent =
            `${d.coverType === 'ir' ? 'IR · 회사소개' : '리포트'} 커버 · 본문 ${d.slideCount}장 · 커버/목차/EOD 자동 포함 · ${costNote}`;
          $('openPreview').href = d.preview;
          $('dlHtml').href = d.html;
          $('dlPptx').href = d.pptx;
          $('previewFrame').src = d.preview;
          result.classList.remove('hidden');
          result.scrollIntoView({ behavior: 'smooth', block: 'start' });
        },
        error: (d) => showError(d.message),
      });
    } catch (e) {
      showError('네트워크 오류: ' + e.message);
    } finally {
      generate.disabled = false;
      generate.textContent = '생성';
    }
  }

  function showError(msg) {
    progress.classList.add('hidden');
    errbox.textContent = '⚠ ' + msg;
    errbox.classList.remove('hidden');
  }

  generate.addEventListener('click', run);
  $('again').addEventListener('click', () => {
    result.classList.add('hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  // Cmd/Ctrl + Enter 로 생성
  textInput.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') run();
  });
})();

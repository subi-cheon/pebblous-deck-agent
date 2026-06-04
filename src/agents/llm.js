// llm.js — LLM 프로바이더 추상화. compose 에이전트는 이 파일의 structured() 만 호출한다.
//
// LLM_PROVIDER 로 백엔드 선택:
//   - 'ollama'    : 로컬 모델(무료·오프라인). 기본값. http://localhost:11434
//   - 'anthropic' : Claude API(유료). 크레딧이 있을 때만.
// 동일한 {value, usage} 계약을 돌려주므로 상위 코드(compose/pipeline)는 프로바이더를 모른다.
// usage.free=true 면 비용 0 (로컬).

const PROVIDER = (process.env.LLM_PROVIDER || 'ollama').toLowerCase();

const OLLAMA_HOST = process.env.OLLAMA_HOST || 'http://localhost:11434';
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'qwen2.5:7b';
const ANTHROPIC_MODEL = process.env.CLAUDE_MODEL || 'claude-sonnet-4-6';

/** 캐시 키에 쓸 활성 모델 태그(프로바이더 전환 시 캐시 자동 분리) */
function activeModelTag() {
  if (PROVIDER === 'anthropic') return `anthropic:${ANTHROPIC_MODEL}`;
  return `ollama:${OLLAMA_MODEL}`;
}

// ── Ollama (로컬, 무료) ───────────────────────────────────────────────
// /api/chat 에 format=<JSON Schema> 를 주면 모델 출력이 스키마에 맞는 JSON 으로 제약된다.
async function ollamaStructured({ system, user, schema, maxTokens }) {
  let res;
  try {
    res = await fetch(`${OLLAMA_HOST}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        stream: false,
        format: schema, // 구조화 출력(JSON Schema → grammar 제약)
        options: { temperature: 0.3, num_predict: maxTokens || 4096 },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
    });
  } catch (e) {
    throw new Error(
      `Ollama 에 연결할 수 없습니다(${OLLAMA_HOST}). Ollama 가 실행 중인지 확인하세요.\n` +
        `설치: https://ollama.com  ·  실행 후: ollama pull ${OLLAMA_MODEL}\n원인: ${e.message}`,
    );
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    if (res.status === 404)
      throw new Error(
        `Ollama 에 모델 '${OLLAMA_MODEL}' 이 없습니다. 먼저 받아주세요:  ollama pull ${OLLAMA_MODEL}`,
      );
    throw new Error(`Ollama 오류 ${res.status}: ${body.slice(0, 300)}`);
  }
  const data = await res.json();
  const content = data.message?.content ?? '';
  let value;
  try {
    value = JSON.parse(content);
  } catch {
    const m = content.match(/\{[\s\S]*\}/); // 혹시 텍스트가 섞이면 JSON 블록만 추출
    if (!m) throw new Error('Ollama 가 JSON 을 반환하지 않았습니다: ' + content.slice(0, 200));
    value = JSON.parse(m[0]);
  }
  return {
    value,
    usage: {
      provider: 'ollama',
      model: OLLAMA_MODEL,
      free: true,
      input_tokens: data.prompt_eval_count || 0,
      output_tokens: data.eval_count || 0,
    },
  };
}

// ── Anthropic (Claude API, 유료) ─────────────────────────────────────
let _anthropic = null;
async function anthropicStructured({ system, user, schema, toolName = 'emit', maxTokens = 4096 }) {
  const Anthropic = require('@anthropic-ai/sdk');
  if (!process.env.ANTHROPIC_API_KEY)
    throw new Error('ANTHROPIC_API_KEY 가 없습니다. 무료로 쓰려면 LLM_PROVIDER=ollama 로 두세요.');
  if (!_anthropic) _anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

  const msg = await _anthropic.messages.create({
    model: ANTHROPIC_MODEL,
    max_tokens: maxTokens,
    system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
    tools: [{ name: toolName, description: '결과를 이 스키마에 맞춰 한 번 호출합니다.', input_schema: schema }],
    tool_choice: { type: 'tool', name: toolName },
    messages: [{ role: 'user', content: user }],
  });
  const toolUse = msg.content.find((b) => b.type === 'tool_use');
  if (!toolUse) throw new Error('Claude 가 구조화 출력을 반환하지 않았습니다');
  return {
    value: toolUse.input,
    usage: {
      provider: 'anthropic',
      model: ANTHROPIC_MODEL,
      free: false,
      input_tokens: msg.usage?.input_tokens || 0,
      output_tokens: msg.usage?.output_tokens || 0,
      cache_read_input_tokens: msg.usage?.cache_read_input_tokens || 0,
      cache_creation_input_tokens: msg.usage?.cache_creation_input_tokens || 0,
    },
  };
}

/**
 * 활성 프로바이더로 구조화 JSON 을 생성한다.
 * @returns {Promise<{value:object, usage:object}>}
 */
async function structured(opts) {
  if (PROVIDER === 'anthropic') return anthropicStructured(opts);
  return ollamaStructured(opts);
}

module.exports = { structured, activeModelTag, PROVIDER, OLLAMA_MODEL, ANTHROPIC_MODEL };

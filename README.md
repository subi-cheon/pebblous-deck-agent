# 페블러스 발표자료 에이전트 (MVP)

기획안(`.md`/`.txt` 첨부 또는 자연어)을 입력하고 **[생성]** 을 누르면,
세 개의 에이전트가 페블러스 브랜드 규격에 맞춰 **인터랙티브 HTML 덱**과 **PPTX** 파일을 만들어 다운로드해 줍니다.

## 아키텍처 (무료·로컬 우선판)

```
사용자 입력(파일/자연어)
   │
   ▼
[캐시 조회]  입력 해시 적중 → 호출 0회, 저장된 구성 재사용  (cache/<hash>.json)
   │ (미스)
   ├─ 구조화 md/txt 감지 → [무LLM 파서]  모델 없이 변환            ($0·오프라인)
   └─ 자유 자연어        → ① 구성 에이전트(LLM 1회)
                              ├─ LLM_PROVIDER=ollama   로컬 모델   ($0)  ← 기본
                              └─ LLM_PROVIDER=anthropic Claude API (유료, 옵션)
   ▼
[코드 디자인]  buildDeckIR(Composed) → Deck IR  (LLM 없이 순수 코드 변환 + 브랜드 안전망)
   ▼
렌더 레이어 (비-LLM)
   ├─ PPTX : slides/deck-builder/ppt-template.js (기존 검증된 빌더 재사용)
   └─ HTML : src/render/html.js (좌우 넘김 인터랙티브 덱, 폰트/로고 인라인)
```

LLM 은 `src/agents/llm.js` 한 곳으로 추상화되어 있어 백엔드(ollama/anthropic)를 환경변수로 교체합니다.
색/폰트/픽셀/커버·목차·EOD 규격은 렌더러가 코드로 강제하므로 모델은 "무엇을 말할지(구조·콘텐츠)"만 생성합니다.

## 완전 무료로 쓰기 (로컬, 권장)

```bash
# 1) Ollama 설치 (https://ollama.com) 후 모델 1회 받기
ollama pull qwen2.5:7b          # 한국어+JSON 가벼움 / 품질 원하면 qwen2.5:14b

# 2) 앱 실행 (기본값이 이미 로컬 Ollama)
cd app && cp .env.example .env && npm install && npm start
```

- **구조화된 md/txt 첨부**(`#`,`##`,`-`,`>` 규약)는 Ollama 없이도 **모델조차 안 쓰고** 즉시 변환됩니다($0·오프라인).
- **자유 자연어**는 로컬 Ollama 모델이 처리합니다($0, 전기만). Ollama 가 안 떠 있으면 설치 안내 메시지가 뜹니다.
- 결과 화면에 매 생성의 비용/출처(`파서` / `ollama` / `캐시`)가 표시됩니다.

이전(프롬프팅→기획→디자인 = LLM 3~5회)을 **단일 호출 + 코드 디자인 + 캐시**로 재설계해
호출 횟수와 토큰을 대폭 줄였습니다. 색/폰트/픽셀/커버·목차·EOD 규격은 렌더러가 코드로 강제하므로
LLM 은 "무엇을 말할지(구조·콘텐츠)"만 생성합니다.

**비용 최적화 요약**
- 0. 무료 백엔드: 로컬 Ollama(자연어) + 무LLM 파서(구조화 md) → API 비용 $0
- A. 프롬프팅+기획+디자인을 `compose` 단일 호출로 통합 → 호출 3~5회 → 1회
- B. 디자인 단계 LLM 제거 → `buildDeckIR()` 코드 템플릿 변환
- C. 입력 해시 캐시(`cache/`) → 동일 입력 재생성 시 호출 0회
- D. 시스템 프롬프트 슬림화(시각 규칙 제거, ~2,300→~512tok) + (Anthropic 시) `cache_control`
- E. (Anthropic 시) 기본 모델 Sonnet → Opus 대비 입력/출력 5배 저렴

## 실행 (Anthropic 유료 백엔드를 쓸 경우)

```bash
cd app
cp .env.example .env        # LLM_PROVIDER=anthropic + ANTHROPIC_API_KEY 설정
npm install                 # 1회
npm start                   # → http://localhost:3000
```

> 무료(로컬)로 쓰려면 위의 **"완전 무료로 쓰기"** 절을 따르세요(기본값이 이미 로컬).
> `slides/deck-builder` 와 `assets` 는 디자인 시스템 스킬에서 복사된 것으로,
> PPTX 빌더가 `../../assets` 경로로 워드마크·페블 PNG를 찾도록 레이아웃을 맞춰 두었습니다.

## 디렉터리

| 경로 | 역할 |
|---|---|
| `server.js` | Express 서버. `POST /api/generate` (SSE 진행 스트리밍), `/preview/:f`, `/outputs/:f` |
| `src/agents/` | `llm(프로바이더 라우터) · parser(무LLM md) · compose(LLM 단일호출) · pipeline · cache · schema(COMPOSE_SCHEMA+buildDeckIR) · brand(규칙)` |
| `src/render/` | `pptx.js` (Deck API 구동), `html.js` (인터랙티브 덱) |
| `public/` | 브랜드 채팅 UI (`index.html · styles.css · app.js`) + 폰트/로고/토큰 |
| `slides/deck-builder/` | 기존 PPTX 빌더(재사용) | 
| `assets/` | 워드마크·페블 PNG/SVG |
| `outputs/` | 생성된 `.html` / `.pptx` |

## 브랜드 안전망

- `buildDeckIR()` 가 구조 JSON 을 Deck IR 로 변환하며 `sanitize()` 로 경미한 위반(부분 볼드 `**`,
  "목차" 라벨, 7개 초과 목차 등)을 렌더 직전 코드로 강제 보정합니다.
- `validateDeckIR()`(§7/§5-A 코드 검증)로 결과를 점검할 수 있습니다(개발/테스트용).
- 커버/목차/EOD 의 픽셀 규격과 EOD 3종 하이퍼링크는 렌더러가 코드로 강제하므로 모델이 어길 수 없습니다.
  → 디자인 단계에 LLM 재시도 루프가 필요 없어졌습니다(비용 절감의 핵심).

## 다음 단계 (배포)

로컬 검증 후 배포 시: `outputs/` 를 임시 스토리지로 분리, 동시성 제한/큐, 그리고 PPTX의
Pretendard·TT Firs Neue 폰트가 발표 PC에 설치되어야 함을 안내(또는 PDF 동시 출력)하면 됩니다.

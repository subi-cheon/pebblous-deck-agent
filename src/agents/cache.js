// cache.js — [최적화 C] 동일 입력 재생성 시 Claude 재호출 방지.
// 입력 텍스트(+모델+프롬프트 버전)의 sha256 해시를 키로 compose 결과를 cache/<hash>.json 에 저장.
// 동일 입력이 들어오면 Claude 호출 없이 저장된 구조 JSON 을 그대로 재사용한다.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { activeModelTag } = require('./llm');

// 프롬프트/스키마가 바뀌면 캐시를 자동 무효화하기 위한 버전 태그
const PROMPT_VERSION = 'v3-providers';

const CACHE_DIR = path.resolve(__dirname, '../../cache');
fs.mkdirSync(CACHE_DIR, { recursive: true });

/**
 * 입력 텍스트로 캐시 키(해시) 생성. 모델/프롬프트 버전이 바뀌면 다른 키가 된다.
 * @param {string} sourceText
 * @returns {string} 16자 해시
 */
function hashInput(sourceText) {
  return crypto
    .createHash('sha256')
    .update(`${PROMPT_VERSION}|${activeModelTag()}|${sourceText}`)
    .digest('hex')
    .slice(0, 16);
}

function cachePath(hash) {
  return path.join(CACHE_DIR, `${hash}.json`);
}

/** @returns {object|null} 저장된 compose 결과 또는 null */
function cacheGet(hash) {
  try {
    const p = cachePath(hash);
    if (!fs.existsSync(p)) return null;
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

/** compose 결과 저장 */
function cacheSet(hash, value) {
  try {
    fs.writeFileSync(cachePath(hash), JSON.stringify(value), 'utf8');
  } catch {
    /* 캐시 쓰기 실패는 치명적이지 않음 */
  }
}

module.exports = { hashInput, cacheGet, cacheSet, CACHE_DIR, PROMPT_VERSION };

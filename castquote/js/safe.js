/* ==========================================================
   safe.js - 안전하게 화면을 만들고, 데이터를 검사하는 도구
   ========================================================== */

// document.querySelector를 매번 쓰기 길어서 줄인 함수. $('#text') → id가 text인 태그
const $ = (selector) => document.querySelector(selector);

/**
 * HTML 태그를 하나 만들어요.
 * 예) el('p', { class: 'hello' }, '안녕') → <p class="hello">안녕</p>
 * [보안] 글자는 무조건 "글자"로만 들어가요. (innerHTML을 쓰지 않아요)
 */
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

/* ---------- 데이터 검사 ----------
   저장돼 있던 값도 망가졌을 수 있어요. 맞는 모양이 아니면 기본값(fallback)을 써요. */

// 글자인지 확인하고, 너무 길면 잘라요
function cleanText(value, max) {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

// 숫자인지 확인하고, min과 max 사이로 맞춰요
function cleanNumber(value, min, max, fallback) {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

// 정해진 목록에 있는 값만 받아요
function cleanChoice(value, choices, fallback) {
  return choices.includes(value) ? value : fallback;
}

// 색은 #4a5057처럼 # 뒤에 숫자와 a~f 6글자인 것만 받아요
function cleanColor(value, fallback) {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : fallback;
}

// 그림은 data:image/... 형식(파일 내용이 통째로 든 글자)만 받아요
function cleanImage(value) {
  if (typeof value !== 'string' || value.length > 12000000) return '';
  return /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value) ? value : '';
}

// 파일 이름에 못 쓰는 글자를 _로 바꿔요
function safeFileName(name) {
  return name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '').trim().slice(0, 40);
}

/* ==========================================================
   layout.js - 긴 글을 줄로 나누고, 줄을 다시 여러 장으로 나눠요
   ========================================================== */

const PAGE_BREAK = '[다음 장]'; // 이 줄을 만나면 무조건 다음 장으로

// 줄을 나눌 수 있는 가장 작은 조각을 찾는 규칙 두 가지
const BY_WORD = /\s|\S+/gu;
// 한글은 한 글자씩, 영어 단어는 통째로. 여는 괄호는 뒤 글자와, 문장부호는 앞 글자와 묶어요.
const BY_LETTER = /\s|[“‘([《〈「『]*(?:[A-Za-z0-9'-]+|\S)[.,!?…)\]"'”’》〉」』~:;]*/gu;

/**
 * 문단 하나를 너비에 맞춰 여러 줄로 나눠요.
 * 줄은 글자 대신 { start, end } 위치로 기억해요. 그래야 형광펜 위치를 찾을 수 있어요.
 */
function wrapParagraph(measure, plain, start, end, width, keepWords) {
  const lines = [];
  let from = start; // 지금 줄이 시작하는 자리
  const fits = (to) => measure(from, to) <= width;

  for (const match of plain.slice(start, end).matchAll(keepWords ? BY_WORD : BY_LETTER)) {
    const at = start + match.index;
    const to = at + match[0].length;
    if (/^\s$/.test(match[0])) {
      // 줄이 바뀐 뒤 맨 앞에 온 빈칸은 버려요. 문단 첫머리의 들여쓰기는 그대로 둬요.
      if (at === from && lines.length) from = to;
      continue;
    }
    if (fits(to)) continue;
    if (plain.slice(from, at).trim()) { // 이 조각은 다음 줄로 보내요
      lines.push({ start: from, end: at });
      from = at;
    }
    // 조각 하나가 한 줄보다 길면 글자 단위로 잘라요
    let cursor = from;
    for (const letter of plain.slice(from, to)) {
      const next = cursor + letter.length;
      if (cursor > from && !fits(next)) {
        lines.push({ start: from, end: cursor });
        from = cursor;
      }
      cursor = next;
    }
  }
  lines.push({ start: from, end, last: true }); // last: 문단의 마지막 줄 (양쪽 맞춤을 하지 않아요)
  return lines;
}

/** 글 전체를 장으로 나눠요. 결과는 [ [줄, 줄, ...], [줄, ...] ]
 *  measure(from, to)는 그 구간의 너비를 재는 함수예요. (js/draw.js의 textWidth) */
function makePages(measure, plain, { width, linesPerPage, keepWords }) {
  const pages = [[]];
  let start = 0;
  for (const paragraph of plain.split('\n')) {
    const end = start + paragraph.length;
    if (paragraph.trim() === PAGE_BREAK) {
      if (pages.at(-1).length) pages.push([]);
    } else {
      for (const line of wrapParagraph(measure, plain, start, end, width, keepWords)) {
        if (pages.at(-1).length >= linesPerPage) pages.push([]);
        const blank = !plain.slice(line.start, line.end).trim();
        if (blank && !pages.at(-1).length) continue; // 장의 맨 위는 빈 줄로 시작하지 않아요
        pages.at(-1).push({ ...line, blank });
      }
    }
    start = end + 1; // +1은 줄바꿈 글자
  }
  // 각 장의 끝에 남은 빈 줄을 지우고, 비어버린 장은 빼요
  for (const page of pages) while (page.length && page.at(-1).blank) page.pop();
  const filled = pages.filter((page) => page.length);
  return filled.length ? filled : [[]];
}

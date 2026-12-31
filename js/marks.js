/* ==========================================================
   marks.js - 기울임, 굵게, 형광펜, 밑줄

   글 속에 기호로 표시해요.  *기울임*  **굵게**  ==형광펜==  __밑줄__
   기호로 두면 나중에 글을 고쳐도 강조한 자리가 어긋나지 않아요.
   ========================================================== */

// 숫자 하나에 여러 표시를 같이 담아요(비트). 예) 형광펜 + 기울임 = 1 + 4 = 5
const MARK = 1;
const UNDER = 2;
const ITALIC = 4;
const BOLD = 8;
const TALK = 16; // 대사. 기호로 쓰지 않고, 그리기 직전에 따옴표를 찾아서 표시해요
const ALL_MARKS = [MARK, UNDER, ITALIC, BOLD];

// 기호와 뜻. *는 개수에 따라 달라요: *기울임* **굵게** ***둘 다***
const SIGNS = { '==': MARK, '__': UNDER, '*': ITALIC, '**': BOLD, '***': ITALIC | BOLD };

/** 문단 하나에서 짝이 맞는 기호를 찾아요. 결과는 Map(기호 위치 → { length, bits }) */
function findSigns(paragraph) {
  const signs = new Map();
  const open = {}; // 표시별로, 지금 열려 있는 기호의 위치
  // =+ : =가 이어진 만큼 한 덩어리로 봐요. 그래서 ===== 같은 구분선은 기호로 보지 않아요
  for (const match of paragraph.matchAll(/=+|_+|\*+/g)) {
    const bits = SIGNS[match[0]];
    if (!bits) continue;
    const at = match.index;
    const before = paragraph[at - 1] || ' ';
    const after = paragraph[at + match[0].length] || ' ';
    const sign = { length: match[0].length, bits: 0 };
    signs.set(at, sign);
    for (const bit of ALL_MARKS.filter((one) => bits & one)) {
      // 여는 기호는 바로 뒤에, 닫는 기호는 바로 앞에 글자가 붙어 있어야 해요
      if (open[bit] !== undefined) {
        if (/\s/.test(before)) continue;
        sign.bits |= bit;
        signs.get(open[bit]).bits |= bit;
        delete open[bit];
      } else if (/\S/.test(after)) {
        open[bit] = at;
      }
    }
  }
  // 짝을 못 찾은 기호는 그냥 글자로 둬요
  for (const [at, sign] of signs) if (!sign.bits) signs.delete(at);
  return signs;
}

/**
 * 기호가 든 글을 "보이는 글자"와 "글자마다의 표시"로 나눠요.
 * 예) '나는 ==책==이' → plain: '나는 책이', flags: [0,0,0,1,0]
 * toPlain[i] = 원래 글의 i번째 자리가 plain에서는 몇 번째인지
 */
function parseMarks(raw) {
  let plain = '';
  const flags = [];
  const toPlain = [];
  let start = 0;
  for (const paragraph of raw.split('\n')) {
    const signs = findSigns(paragraph);
    let now = 0; // 지금 켜져 있는 표시. 문단이 바뀌면 꺼져요
    for (let i = 0; i < paragraph.length;) {
      const sign = signs.get(i);
      if (sign) {
        now ^= sign.bits; // ^= : 꺼져 있으면 켜고, 켜져 있으면 꺼요
        for (let k = 0; k < sign.length; k += 1) toPlain[start + i + k] = plain.length;
        i += sign.length;
      } else {
        toPlain[start + i] = plain.length;
        plain += paragraph[i];
        flags.push(now);
        i += 1;
      }
    }
    start += paragraph.length;
    toPlain[start] = plain.length;
    start += 1;
    plain += '\n';
    flags.push(0);
  }
  // 마지막에 하나 더 붙은 줄바꿈을 빼요
  return { plain: plain.slice(0, -1), flags: flags.slice(0, -1), toPlain };
}

// 줄바꿈과, 표시의 맨 앞뒤에 걸린 빈칸에서는 표시를 지워요 (기호가 글자에 붙어 있게)
function trimFlags(plain, flags) {
  const result = flags.map((flag, i) => (plain[i] === '\n' ? 0 : flag));
  const pass = (i, neighbor) => { if (/\s/.test(plain[i])) result[i] &= neighbor || 0; };
  for (let i = 0; i < plain.length; i += 1) pass(i, result[i - 1]);
  for (let i = plain.length - 1; i >= 0; i -= 1) pass(i, result[i + 1]);
  return result;
}

// parseMarks의 반대. 표시가 바뀌는 자리마다 기호를 넣어요.
// toRaw[i] = plain의 i번째 글자가 새 글에서는 몇 번째인지
function writeMarks(plain, dirtyFlags) {
  const flags = trimFlags(plain, dirtyFlags);
  let raw = '';
  let now = 0;
  const toRaw = [];
  for (let i = 0; i <= plain.length; i += 1) {
    const change = now ^ (flags[i] || 0); // 바뀐 표시만 남아요
    if (change & MARK) raw += '==';
    if (change & UNDER) raw += '__';
    if (change & BOLD) raw += '**';
    if (change & ITALIC) raw += '*';
    now ^= change;
    toRaw[i] = raw.length;
    raw += plain[i] || '';
  }
  return { raw, toRaw };
}

/** 따옴표 안의 글자에 TALK 표시를 더한 새 flags를 돌려줘요. 따옴표도 같이 칠해요. */
function markTalk(plain, flags) {
  const result = [...flags];
  // 여는 따옴표부터 닫는 따옴표까지. [^”\n]은 '닫는 따옴표와 줄바꿈만 아니면'이라는 뜻이라,
  // 닫는 걸 깜빡한 대사가 다음 문단까지 번지지 않아요
  for (const match of plain.matchAll(/“[^”\n]*”|"[^"\n]*"|「[^」\n]*」|『[^』\n]*』/g)) {
    for (let i = match.index; i < match.index + match[0].length; i += 1) result[i] |= TALK;
  }
  return result;
}

/** 선택한 부분에 표시를 넣거나 빼요. 선택한 곳이 이미 전부 표시돼 있으면 빼요. */
function toggleMark(raw, start, end, bit) {
  const { plain, flags, toPlain } = parseMarks(raw);
  let from = toPlain[start];
  let to = toPlain[end];
  // 선택할 때 딸려온 앞뒤 빈칸은 빼요
  while (from < to && /\s/.test(plain[from])) from += 1;
  while (to > from && /\s/.test(plain[to - 1])) to -= 1;
  if (from === to) return null; // 선택한 글자가 없음

  const allOn = flags.slice(from, to).every((flag, i) => flag & bit || /\s/.test(plain[from + i]));
  for (let i = from; i < to; i += 1) flags[i] = allOn ? flags[i] & ~bit : flags[i] | bit;

  const { raw: text, toRaw } = writeMarks(plain, flags);
  return { text, start: toRaw[from], end: toRaw[to - 1] + 1 };
}

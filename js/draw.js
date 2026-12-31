/* ==========================================================
   draw.js - 이미지 그리기
   미리보기와 저장이 같은 함수(drawPage)를 써서, 보이는 그대로 저장돼요.
   <canvas>는 자바스크립트로 그리는 도화지예요.
   ========================================================== */

const measureCtx = document.createElement('canvas').getContext('2d'); // 글자 너비 재는 용도

// 캔버스에 넣을 글꼴 표시. 예) 46px "Nanum Myeongjo", serif
function fontOf(data, size) {
  const [name, , spare] = FONTS.find((font) => font[0] === data.font);
  return `${size}px "${name}", ${spare}`;
}

// 주소나 data: 글자로 그림을 불러와요
function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('사진을 읽지 못했어요.'));
    image.src = src;
  });
}

// 같은 사진을 매번 새로 읽지 않게 마지막 것을 기억해둬요
let photoCache = { src: '', image: null };
async function loadPhoto(src) {
  if (!src) return null;
  if (photoCache.src !== src) photoCache = { src, image: await loadImage(src) };
  return photoCache.image;
}

// 같은 표시가 이어진 구간끼리 묶어요. 예) 보통 3글자, 기울임 5글자, ...
function splitRuns(flags, start, end) {
  const runs = [];
  for (let from = start; from < end;) {
    let to = from + 1;
    while (to < end && flags[to] === flags[from]) to += 1;
    runs.push({ from, to, flag: flags[from] });
    from = to;
  }
  return runs;
}

// 표시에 맞는 글꼴. 예) italic 700 36px "Pretendard", sans-serif
function runFont(data, flag) {
  return `${flag & ITALIC ? 'italic ' : ''}${flag & BOLD ? '700 ' : ''}${fontOf(data, data.size)}`;
}

/* ---------- 자간 ----------
   글자를 하나씩 재고 그려야 자간을 넣을 수 있어요. 자간이 0이면 한 번에 그려요. */
const spacingOf = (data) => data.size * data.spacing / 100;

// 눈에 보이는 글자 단위로 나눠요. 이모지처럼 여러 코드가 합쳐진 글자도 안 쪼개져요
const segmenter = window.Intl && Intl.Segmenter ? new Intl.Segmenter('ko', { granularity: 'grapheme' }) : null;
const lettersOf = (text) => (segmenter ? [...segmenter.segment(text)].map((item) => item.segment) : [...text]);

function pieceWidth(ctx, text, spacing) {
  if (!spacing) return ctx.measureText(text).width;
  return lettersOf(text).reduce((sum, letter) => sum + ctx.measureText(letter).width + spacing, 0);
}

function drawPiece(ctx, text, x, y, spacing) {
  if (!spacing) { ctx.fillText(text, x, y); return; }
  for (const letter of lettersOf(text)) {
    ctx.fillText(letter, x, y);
    x += ctx.measureText(letter).width + spacing;
  }
}

// from부터 to까지의 너비. 굵은 글자는 더 넓어서 구간마다 글꼴을 바꿔가며 재요
function textWidth(ctx, { data, plain, flags }, from, to) {
  return splitRuns(flags, from, to).reduce((sum, run) => {
    ctx.font = runFont(data, run.flag);
    return sum + pieceWidth(ctx, plain.slice(run.from, run.to), spacingOf(data));
  }, 0);
}

/** 그리기 전 준비. 내용을 먼저 배치하면 각 장의 높이가 나오고, 그 높이에 맞춰 배경을 만들어요. */
async function prepare(data) {
  const ready = await prepareText(data);
  ready.photo = data.back === 'photo' ? await loadPhoto(data.photo) : null;
  ready.backs = [];
  if (data.back === 'html' && data.backHtml.trim()) {
    // 배경 HTML은 너비 600px짜리 화면으로 보고 그려요 (글씨나 무늬가 너무 작아지지 않게)
    const zoom = ready.width / 600;
    for (const height of ready.heights) ready.backs.push(await backToImage(data.backHtml, lookOf(data), 600, Math.ceil(height / zoom)));
  }
  return ready;
}

// HTML을 그릴 때 기본으로 쓸 글꼴과 글자색
function lookOf(data) {
  const [family, , spare] = FONTS.find((font) => font[0] === data.font);
  return { family, spare, ink: data.ink };
}

// 글꼴을 받고, 글을 장으로 나눠요
async function prepareText(data) {
  const kind = htmlKind(data.text);
  const parsed = parseMarks(kind === 'simple' ? htmlToMarks(data.text) : data.text);
  const { plain } = parsed;
  const flags = data.talk ? markTalk(plain, parsed.flags) : parsed.flags;
  // 구글 글꼴은 쓰인 글자가 든 조각만 받아와요. 그래서 실제 글을 같이 넘겨요.
  const letters = plain + data.title + data.author + '0123456789 /';
  const load = (weight) => document.fonts.load(`${weight} ${fontOf(data, 40)}`, letters);
  try {
    await Promise.all([load(400), flags.some((flag) => flag & BOLD) ? load(700) : null]);
  } catch (error) { /* 인터넷이 없으면 기기의 기본 글꼴로 그려요 */ }

  const [width, height] = RATIOS[data.ratio];
  const lineHeight = data.size * data.line;
  const small = Math.round(Math.max(24, data.size * 0.6)); // 출처 글자 크기
  const sourceLines = [data.title, data.author].filter((text) => text.trim()).length;
  // 출처와 쪽 번호가 들어갈 아래쪽 자리
  const footOf = (lines) => (lines ? lines * small * 1.5 + small * 1.6 : 0);
  // 글이 시작하는 자리. 상자가 있으면 여백에 상자 안쪽 여백까지 더해요
  const inset = data.margin + (data.box ? data.boxPad : 0);
  const base = { data, inset, kind, plain, flags, width, lineHeight, small };

  /* 꾸며진 HTML: 모양 그대로 한 장 */
  if (kind === 'styled') {
    const page = RATIOS.auto[0];
    const zoom = data.size / 16; // HTML의 기본 글자는 16px. '크기' 슬라이더만큼 전체를 키워요
    const view = await htmlToImage(data.text, { ...lookOf(data), spacing: data.spacing }, Math.round((page - inset * 2) / zoom));
    const drawn = (page - inset * 2) / view.width;
    const htmlHeight = view.height * drawn;
    return { ...base, width: page, html: view.image, htmlHeight, room: htmlHeight, pages: [[]],
      heights: [Math.ceil(htmlHeight + inset * 2 + footOf(sourceLines))] };
  }

  /* 글: 줄과 장으로 나누기 */
  const measure = (from, to) => textWidth(measureCtx, { data, plain, flags }, from, to);
  const split = (foot) => {
    const room = height - inset * 2 - foot; // 본문이 쓸 수 있는 높이
    const linesPerPage = Math.max(1, Math.floor(room / lineHeight));
    return { room, foot, pages: makePages(measure, plain, { width: width - inset * 2, linesPerPage, keepWords: data.keep }) };
  };
  let result = split(footOf(sourceLines));
  // 출처가 없어도 여러 장이면 쪽 번호 자리가 필요해서 다시 나눠요
  if (!sourceLines && data.number && result.pages.length > 1) result = split(footOf(1));
  // 장마다의 높이. '글 길이에 맞춤'이면 들어간 줄 수만큼만
  const heights = result.pages.map((lines) => (data.ratio === 'auto'
    ? Math.ceil(lines.length * lineHeight + inset * 2 + result.foot) : height));
  return { ...base, ...result, heights };
}

/** index번째 장을 도화지에 그려요. scale 1이 저장할 때의 크기예요. */
function drawPage(canvas, ready, index, scale) {
  const { data, inset, photo, width, lineHeight, small, room, pages } = ready;
  const height = ready.heights[index];
  // 휴대폰이 그릴 수 있는 크기를 넘으면 배율을 낮춰요
  scale = Math.min(scale, 16000 / height, Math.sqrt(16000000 / (width * height)));
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);

  /* 1. 배경 */
  ctx.fillStyle = data.bg;
  ctx.fillRect(0, 0, width, height);
  if (photo) {
    // 도화지를 꽉 채우게 키우고, 넘치는 부분은 '사진 위치' 값만큼 옮겨요
    const zoom = Math.max(width / photo.naturalWidth, height / photo.naturalHeight);
    const w = photo.naturalWidth * zoom;
    const h = photo.naturalHeight * zoom;
    ctx.drawImage(photo, (width - w) * data.shift / 100, (height - h) * data.shift / 100, w, h);
    ctx.globalAlpha = data.film / 100;
    ctx.fillRect(0, 0, width, height);
    ctx.globalAlpha = 1;
  }

  if (ready.backs[index]) {
    ctx.drawImage(ready.backs[index], 0, 0, width, height);
    ctx.globalAlpha = data.veil / 100;
    ctx.fillRect(0, 0, width, height);
    ctx.globalAlpha = 1;
  }

  /* 글 상자. 배경 위, 글 아래에 깔아요 */
  if (data.box) {
    const edge = data.margin;
    ctx.globalAlpha = data.boxAlpha / 100;
    ctx.fillStyle = data.boxColor;
    ctx.beginPath();
    ctx.roundRect(edge, edge, width - edge * 2, height - edge * 2, data.boxRound);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  /* 2. HTML이면 만들어둔 그림을 올리고, 아니면 글을 써요 */
  if (ready.html) ctx.drawImage(ready.html, inset, inset, width - inset * 2, ready.htmlHeight);

  /* 본문. 한 장짜리는 세로 가운데에, 여러 장이면 책처럼 위에서부터 */
  const lines = pages[index];
  let y = inset;
  if (pages.length === 1 && data.ratio !== 'auto') y += Math.max(0, (room - lines.length * lineHeight) / 2);
  ctx.textBaseline = 'alphabetic';
  for (const line of lines) {
    drawLine(ctx, ready, line, y);
    y += lineHeight;
  }

  /* 3. 쪽 번호는 왼쪽 아래, 출처는 오른쪽 아래 */
  const number = data.number && pages.length > 1 ? `${index + 1} / ${pages.length}` : '';
  const sources = [data.title, data.author].map((text) => text.trim()).filter(Boolean);
  const bottom = height - inset;
  ctx.fillStyle = data.ink;
  ctx.font = fontOf(data, small);
  const numberWidth = number ? ctx.measureText(number).width : 0;
  if (number) ctx.fillText(number, inset, bottom);
  // 출처가 쓸 수 있는 너비. 쪽 번호와 겹치지 않게 그만큼 빼요
  const space = width - inset * 2 - (number ? numberWidth + small : 0);
  sources.forEach((text, i) => {
    // 제목이 길면 들어갈 때까지 글자를 줄여요
    ctx.font = fontOf(data, small);
    const fit = Math.min(1, space / ctx.measureText(text).width);
    ctx.font = fontOf(data, small * fit);
    // 오른쪽 끝(너비 - 여백)에서 글 너비만큼 왼쪽으로 가면 오른쪽에 딱 붙어요
    const x = width - inset - ctx.measureText(text).width;
    ctx.fillText(text, x, bottom - (sources.length - 1 - i) * small * 1.5);
  });
}

// 본문 한 줄 그리기. 표시가 같은 글자끼리 묶어서 그려요.
function drawLine(ctx, ready, line, top) {
  const { data, inset, plain, flags, width, lineHeight } = ready;
  const end = line.start + plain.slice(line.start, line.end).trimEnd().length;
  const middle = top + lineHeight / 2;
  const base = middle + data.size * 0.36; // 글자가 줄 가운데에 오게 하는 높이
  const spacing = spacingOf(data);
  // 남는 공간. 줄의 맨 끝 글자 뒤에 붙은 자간은 안 보이니까 빼고 계산해요
  const spare = width - inset * 2 - (textWidth(ctx, ready, line.start, end) - spacing);
  // 줄이 시작하는 자리. 왼쪽 정렬은 0, 가운데는 남는 공간의 절반, 오른쪽은 전부를 앞에 둬요
  let x = inset + spare * { left: 0, justify: 0, center: 0.5, right: 1 }[data.align];

  /* 양쪽 맞춤: 남는 공간을 띄어쓰기마다 똑같이 나눠줘요 (gap).
     문단의 마지막 줄은 그대로 두고, 빈칸이 너무 벌어질 것 같은 줄도 그대로 둬요 */
  const first = line.start + plain.slice(line.start, end).search(/\S/); // 들여쓰기는 늘리지 않아요
  let gap = 0;
  if (data.align === 'justify' && !line.last) {
    const spaces = (plain.slice(first, end).match(/ /g) || []).length;
    if (spaces && spare / spaces < data.size * 1.5) gap = spare / spaces;
  }

  // 각 구간을 조각으로 나누고 어디에 놓을지 계산해요. gap이 있으면 띄어쓰기에서도 나눠요
  const runs = splitRuns(flags, line.start, end).map((run) => {
    const runX = x;
    let at = run.from;
    ctx.font = runFont(data, run.flag);
    const text = plain.slice(run.from, run.to);
    const pieces = (gap ? text.split(/( )/) : [text]).filter(Boolean).map((piece) => {
      const placed = { text: piece, x };
      x += pieceWidth(ctx, piece, spacing) + (piece === ' ' && at >= first ? gap : 0);
      at += piece.length;
      return placed;
    });
    return { ...run, x: runX, w: x - runX - spacing, pieces };
  });
  // 형광펜을 먼저 다 그리고, 밑줄과 글자를 그 위에 올려요
  for (const run of runs) {
    if (run.flag & MARK) {
      ctx.fillStyle = data.mark;
      ctx.fillRect(run.x - data.size * 0.06, middle - data.size * 0.6, run.w + data.size * 0.12, data.size * 1.2);
    }
  }
  for (const run of runs) {
    if (run.flag & UNDER) {
      ctx.fillStyle = data.under;
      ctx.fillRect(run.x, base + data.size * 0.17, run.w, Math.max(2, data.size * 0.06));
    }
    ctx.font = runFont(data, run.flag);
    ctx.fillStyle = run.flag & TALK ? data.talkColor : data.ink;
    run.pieces.forEach((piece) => drawPiece(ctx, piece.text, piece.x, base, spacing));
  }
}

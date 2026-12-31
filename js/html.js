/* ==========================================================
   html.js - 붙여넣은 글이 HTML일 때

   1) 단순한 HTML (<p>, <em>, <b> 정도)  → 기호가 든 글로 바꿔서 평소처럼 그려요.
   2) 꾸며진 HTML (style, class, 표 등)   → 모양 그대로 그림으로 만들어요. (HTML 뷰어)
   3) 웹페이지에서 복사한 서식 있는 글     → 기울임, 굵게 등을 기호로 바꿔서 넣어요.
   4) 배경 HTML                         → 2)와 같은 방법으로 그려서 글 뒤에 깔아요.
   ========================================================== */

const SIMPLE_TAGS = ['p', 'br', 'em', 'i', 'b', 'strong', 'u', 'mark', 'span', 'cite'];
// 이 중 하나라도 있으면 HTML로 봐요. <3 이나 <속마음> 같은 건 해당하지 않아요
const HTML_SIGN = /<\/(p|div|span|em|i|b|strong|u|s|mark|cite|h[1-6]|ul|ol|li|table|section|article|blockquote|font|center|details|style|body|html)\s*>|<br\s*\/?>/i;
const BLOCK_SIGN = /<(p|div|br|h[1-6]|ul|ol|table|section|article|blockquote|center|details)\b/i;

/** 글의 종류: '' (그냥 글), 'simple' (단순한 HTML), 'styled' (꾸며진 HTML) */
function htmlKind(text) {
  if (!HTML_SIGN.test(text)) return '';
  if (/<[^>]+\s(style|class|id|color|align)\s*=/i.test(text)) return 'styled';
  const tags = [...text.matchAll(/<\/?([a-z][a-z0-9]*)/gi)].map((match) => match[1].toLowerCase());
  return tags.every((tag) => SIMPLE_TAGS.includes(tag)) ? 'simple' : 'styled';
}

// 챗봇이 준 코드는 ```html 로 감싸져 있을 때가 많아서 벗겨요
function dropFence(text) {
  return text.replace(/^\s*```[a-z]*[ \t]*$/gim, '').trim();
}

// [보안] DOMParser로 읽으면 안에 든 스크립트가 실행되지 않아요
function parseHtml(source) {
  return new DOMParser().parseFromString(dropFence(source), 'text/html');
}

/* ---------- 1)과 3): HTML → 기호가 든 글 ---------- */

// 앞뒤로 한 줄을 비우는 태그와, 줄만 바꾸는 태그
const SPACED = ['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'UL', 'OL', 'TABLE', 'HR', 'PRE'];
const STACKED = ['DIV', 'LI', 'TR', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'DT', 'DD', 'SUMMARY', 'DETAILS', 'FIGURE', 'FIGCAPTION', 'CENTER'];
const SKIPPED = ['SCRIPT', 'STYLE', 'HEAD', 'TITLE', 'TEMPLATE', 'NOSCRIPT', 'SVG', 'BUTTON', 'TEXTAREA'];

function htmlToMarks(source) {
  // <br>이나 <p>가 하나도 없으면 원래 글의 줄바꿈을 살려요
  const keepLines = !BLOCK_SIGN.test(source);
  let plain = '';
  const flags = [];
  const write = (text, flag) => {
    plain += text;
    for (let i = 0; i < text.length; i += 1) flags.push(flag);
  };
  // 글 끝의 줄바꿈이 count개가 되게 채워요 (이미 있으면 더 넣지 않아요)
  const newline = (count) => {
    if (!plain.trim()) return;
    const have = plain.match(/\n*$/)[0].length;
    write('\n'.repeat(Math.max(0, count - have)), 0);
  };

  // 태그 안으로 한 겹씩 들어가면서 글자를 모아요 (자기 자신을 다시 부르는 재귀 함수)
  const walk = (node, flag, pre) => {
    if (node.nodeType === Node.TEXT_NODE) {
      let text = node.data.replace(/\u00a0/g, ' ').replace(/\r/g, '');
      if (!pre) text = text.replace(/\s+/g, ' '); // 코드의 들여쓰기는 빈칸 하나로
      if (!pre && /(^|\s)$/.test(plain)) text = text.trimStart();
      write(text, flag);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const tag = node.tagName.toUpperCase();
    if (SKIPPED.includes(tag)) return;
    if (tag === 'BR') { write('\n', 0); return; }

    const { fontStyle, fontWeight, textDecoration, whiteSpace } = node.style;
    const set = (bit, on) => { flag = on ? flag | bit : flag & ~bit; };
    if (['EM', 'I', 'CITE'].includes(tag)) set(ITALIC, true);
    if (['B', 'STRONG'].includes(tag) || /^H[1-6]$/.test(tag)) set(BOLD, true);
    if (tag === 'U') set(UNDER, true);
    if (tag === 'MARK') set(MARK, true);
    // style에 적힌 값이 태그보다 우선이에요. (구글 문서는 <b style="font-weight:normal">을 써요)
    if (fontStyle) set(ITALIC, /italic|oblique/.test(fontStyle));
    if (fontWeight) set(BOLD, fontWeight === 'bold' || Number(fontWeight) >= 600);
    if (/underline/.test(textDecoration) && tag !== 'A') set(UNDER, true);
    if (whiteSpace) pre = whiteSpace.startsWith('pre');
    if (tag === 'PRE') pre = true;

    const gap = SPACED.includes(tag) ? 2 : Number(STACKED.includes(tag));
    newline(gap);
    if (tag === 'LI') write('• ', 0);
    if (['TD', 'TH'].includes(tag) && !/(^|\s)$/.test(plain)) write(' ', 0); // 표의 칸 사이 띄우기
    node.childNodes.forEach((child) => walk(child, flag, pre));
    newline(gap);
  };
  walk(parseHtml(source).body, 0, keepLines);

  // 줄 끝의 빈칸과, 셋 넘게 이어진 줄바꿈을 정리해요
  return writeMarks(plain, flags).raw.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

// 붙여넣은 서식에 살릴 만한 강조가 있는지
function hasFormat(html) {
  return /<(em|i|b|strong|u|mark)\b|font-style:\s*italic|font-weight:\s*(bold|[6-9]00)/i.test(html);
}

/* ---------- 2): HTML 뷰어 ----------
   HTML을 SVG 그림 안에 넣으면(foreignObject) 브라우저가 모양 그대로 그림으로 만들어줘요.
   [보안] 그림이 된 HTML은 스크립트를 실행하거나 인터넷에 접속할 수 없어요. */

const XHTML = 'http://www.w3.org/1999/xhtml';

// 그림으로 만들기 전에 위험하거나 쓸모없는 것을 빼요
function cleanHtml(source) {
  const page = parseHtml(source);
  page.querySelectorAll('script, iframe, object, embed, link, meta, base, noscript, video, audio').forEach((node) => node.remove());
  // <head>에 있는 <style>도 같이 쓰려고 body 안으로 옮겨요
  page.head.querySelectorAll('style').forEach((style) => page.body.prepend(style));
  page.querySelectorAll('style').forEach((style) => { style.textContent = style.textContent.replace(/@import[^;]+;?/gi, ''); });
  page.querySelectorAll('details').forEach((node) => node.setAttribute('open', '')); // 접힌 글은 펼쳐요
  for (const node of [page.body, ...page.body.querySelectorAll('*')]) {
    for (const { name, value } of [...node.attributes]) {
      // on으로 시작하는 것(클릭하면 실행 등), 이상한 이름, 외부 주소는 빼요
      const outside = ['src', 'srcset', 'href', 'xlink:href'].includes(name) && !/^(data:image\/|#)/i.test(value);
      if (/^on/i.test(name) || !/^[a-z_][\w.-]*$/i.test(name) || outside) node.removeAttribute(name);
    }
  }
  return page.body;
}

const fontFiles = new Map(); // 한 번 받은 글꼴 파일은 다시 안 받아요

function toDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

// unicode-range 글자(예: 'U+AC00-AC10, U+20')에 codes 중 하나라도 들어 있는지
function rangeHas(range, codes) {
  if (!range) return true;
  return range.split(',').some((part) => {
    const [from, to = from] = part.trim().slice(2).split('-');
    // U+4?? 처럼 쓴 것은 400부터 4FF까지라는 뜻이에요
    const low = parseInt(from.replace(/\?/g, '0'), 16);
    const high = parseInt(to.replace(/\?/g, 'F'), 16);
    return codes.some((code) => code >= low && code <= high);
  });
}

/** SVG 그림은 페이지의 글꼴을 못 써요. 그래서 쓰인 글자가 든 글꼴 조각을 받아 그림 안에 넣어요. */
async function embedFont(family, text, bold) {
  const codes = [...new Set(text)].map((letter) => letter.codePointAt(0));
  const jobs = [];
  for (const sheet of document.styleSheets) {
    let rules = [];
    try { rules = [...sheet.cssRules]; } catch (error) { continue; }
    for (const rule of rules) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const get = (name) => rule.style.getPropertyValue(name);
      const weight = get('font-weight') || '400';
      if (get('font-family').replace(/["']/g, '') !== family) continue;
      if (weight !== '400' && !(bold && weight === '700')) continue;
      if (!rangeHas(get('unicode-range'), codes)) continue;
      const file = get('src').match(/url\(["']?(data:[^"')]+|[^"')]+\.woff2)/);
      if (!file) continue;
      const url = new URL(file[1], sheet.href || document.baseURI).href;
      if (url.startsWith('data:')) fontFiles.set(url, Promise.resolve(url)); // 이미 파일 내용이 들어 있는 글꼴
      if (!fontFiles.has(url)) fontFiles.set(url, fetch(url).then((answer) => {
        if (!answer.ok) throw new Error('글꼴을 받지 못했어요.');
        return answer.blob();
      }).then(toDataUrl));
      jobs.push(fontFiles.get(url).then(
        (data) => `@font-face{font-family:"${family}";font-weight:${weight};src:url(${data}) format("woff2");unicode-range:${get('unicode-range') || 'U+0-10FFFF'}}`,
        () => { fontFiles.delete(url); return ''; }, // 못 받으면 기기의 기본 글꼴로
      ));
    }
  }
  return (await Promise.all(jobs)).join('');
}

// 두 HTML(글, 배경)에 똑같이 들어가는 기본 꾸밈
function baseCss({ family, spare, ink }) {
  return `body{margin:0;color:${ink};font:16px/1.6 "${family}",${spare};overflow-wrap:anywhere}`
    + '*{animation:none!important;transition:none!important}img{max-width:100%}';
}

async function fontCss(source, body, family) {
  return embedFont(family, body.textContent, /<(b|strong|h[1-6]|th)\b|font-weight/i.test(source));
}

// 붙여넣은 HTML의 style이 이기도록 우리 꾸밈은 맨 앞에 넣어요
function addCss(body, text) {
  const css = document.createElementNS(XHTML, 'style');
  css.textContent = text;
  body.prepend(css);
}

/** 정리된 HTML을 SVG 안에 넣어 그림으로 바꿔요. */
async function bodyToImage(body, width, height) {
  // XMLSerializer: HTML을 SVG 안에 넣을 수 있는 엄격한 문법(XML)으로 바꿔줘요
  const inside = new XMLSerializer().serializeToString(body).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject x="0" y="0" width="100%" height="100%">${inside}</foreignObject></svg>`;
  const image = await loadImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
  // 사파리는 그림 속 글꼴을 조금 늦게 준비해서 잠깐 기다려요
  await new Promise((resolve) => setTimeout(resolve, 100));
  return image;
}

/** 글 HTML을 그림으로. 높이는 안 보이는 iframe에 한 번 펼쳐서 재요. */
async function htmlToImage(source, look, width) {
  const body = cleanHtml(source);
  addCss(body, await fontCss(source, body, look.family) + baseCss(look)
    + `body{letter-spacing:${(look.spacing || 0) / 100}em;display:flow-root${BLOCK_SIGN.test(source) ? '' : ';white-space:pre-line'}}`);

  // [보안] sandbox: iframe 안에서 스크립트가 절대 실행되지 않아요
  const frame = el('iframe', { sandbox: 'allow-same-origin', class: 'measure', 'aria-hidden': 'true', tabindex: '-1' });
  frame.style.width = width + 'px';
  let height = 0;
  try {
    const loaded = new Promise((resolve) => { frame.onload = resolve; });
    frame.srcdoc = '<!doctype html>' + body.outerHTML;
    document.body.append(frame);
    // 5초 안에 안 열리면 끝없이 기다리지 않고 멈춰요
    await Promise.race([loaded, new Promise((_, reject) => setTimeout(() => reject(new Error('HTML을 펼치지 못했어요. 다시 시도해 주세요.')), 5000))]);
    await frame.contentDocument.fonts.ready;
    const inner = frame.contentDocument.body;
    height = Math.ceil(Math.max(inner.getBoundingClientRect().height, inner.scrollHeight));
  } finally {
    frame.remove();
  }
  height = Math.min(20000, Math.max(1, height));
  try { return { image: await bodyToImage(body, width, height), width, height }; }
  catch (error) { throw new Error('이 HTML은 그림으로 만들지 못했어요. 글자만 뽑기를 눌러보세요.'); }
}

/** 배경 HTML을 정해진 크기에 꽉 차는 그림으로. 넘치는 부분은 잘려요. */
let backCache = new Map(); // 글만 고칠 때 배경을 매번 새로 만들지 않게 기억해둬요
async function backToImage(source, look, width, height) {
  const key = JSON.stringify([source, look, width, height]);
  if (backCache.has(key)) return backCache.get(key);
  const body = cleanHtml(source);
  addCss(body, await fontCss(source, body, look.family) + baseCss(look)
    + `html,body{height:${height}px;overflow:hidden}`);
  // 큰 상자 하나로 된 배경이면 그 상자를 끝까지 늘려요
  const boxes = [...body.children].filter((node) => node.tagName.toUpperCase() !== 'STYLE');
  if (boxes.length === 1 && boxes[0].style) {
    boxes[0].style.minHeight = height + 'px';
    boxes[0].style.boxSizing = 'border-box';
  }
  let image;
  try { image = await bodyToImage(body, width, height); }
  catch (error) { throw new Error('배경 HTML을 그림으로 만들지 못했어요. 코드를 확인해 주세요.'); }
  if (backCache.size > 5) backCache = new Map(); // 메모리를 너무 쓰지 않게 가끔 비워요
  backCache.set(key, image);
  return image;
}

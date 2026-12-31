/* ==========================================================
   app.js - 화면과 데이터를 연결하고 시작하는 파일
   ========================================================== */

// 화면 아래에 잠깐 뜨는 알림
let toastTimer = 0;
function toast(message) {
  const box = $('#toast');
  box.textContent = message;
  if (box.matches(':popover-open')) box.hidePopover();
  box.showPopover();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.hidePopover(), 4000);
}

// 묻는 창을 띄우고 답을 기다려요. 확인이면 true, 취소면 false
function ask(message) {
  const dialog = $('#ask');
  $('#ask-title').textContent = message;
  return new Promise((resolve) => {
    let ok = false;
    $('#ask-yes').onclick = () => { ok = true; dialog.close(); };
    $('#ask-no').onclick = () => dialog.close();
    dialog.onclose = () => resolve(ok); // Esc 키로 닫아도 취소로 처리돼요
    dialog.showModal();
  });
}

// 버튼에 할 일 연결. 일하는 동안은 버튼을 잠가서 두 번 눌리지 않게 해요
function onWork(button, action) {
  button.addEventListener('click', async () => {
    button.disabled = true;
    try { await action(); } catch (error) { toast(error.message); }
    button.disabled = false;
  });
}

/* ---------- 미리보기 ---------- */

let renderId = 0;
async function renderPages() {
  renderId += 1;
  const mine = renderId;
  // 글을 아직 안 썼으면 예시를 보여줘요 (저장되는 내용에는 안 들어가요)
  const data = state.text.trim() ? { ...state } : { ...state, text: '글을 붙여넣으면\n==여기에 바로 보여요.==' };
  // 꾸며진 HTML은 만드는 데 오래 걸려서, 입력이 잠깐 멈출 때까지 기다려요
  if (htmlKind(data.text) === 'styled' || data.back === 'html') {
    await new Promise((resolve) => setTimeout(resolve, 200));
    if (mine !== renderId) return;
  }
  let ready;
  try { ready = await prepare(data); } catch (error) { if (mine === renderId) toast(error.message); return; }
  if (mine !== renderId) return; // 글꼴을 받는 사이에 또 바뀌었으면 옛날 그림은 버려요

  const box = $('#pages');
  const count = ready.pages.length;
  // 도화지는 지우고 새로 만들지 않고 다시 써요. 모자라면 만들고, 남으면 빼요.
  while (box.children.length > count) box.lastChild.remove();
  while (box.children.length < count) box.append(newPage(box.children.length));
  // 장수가 많으면 휴대폰이 버거워해서 미리보기만 작게 그려요. 저장은 항상 원래 크기예요.
  const scale = count > 30 ? 0.3 : count > 8 ? 0.5 : 0.85;
  [...box.children].forEach((page, i) => {
    const canvas = page.querySelector('canvas');
    drawPage(canvas, ready, i, scale);
    const lines = ready.pages[i].map((line) => ready.plain.slice(line.start, line.end));
    canvas.setAttribute('aria-label', ready.html ? 'HTML 미리보기' : `${i + 1}번째 장: ${lines.join(' ')}`);
    page.querySelector('span').textContent = `${i + 1} / ${count}`;
    page.querySelector('figcaption').hidden = count === 1;
  });
  $('#copy').hidden = count > 1 || !canCopyImage();
  $('#save-all').textContent = count > 1 ? `이미지 ${count}장 저장` : '이미지로 저장';
}

function newPage(index) {
  const button = el('button', { class: 'btn-link', type: 'button' }, '이 장만 저장');
  onWork(button, () => saveOne(index));
  const copy = el('button', { class: 'btn-link', type: 'button' }, '복사');
  onWork(copy, () => copyOne(index));
  copy.hidden = !canCopyImage();
  return el('figure', { class: 'page' }, el('canvas', { role: 'img' }), el('figcaption', {}, el('span'), copy, button));
}

/* ---------- 입력칸 ---------- */

const inputs = [...document.querySelectorAll('[data-key]')];

// 슬라이더 옆에 보여줄 값
const RANGE_TEXT = {
  film: (value) => value + '%', veil: (value) => value + '%', shift: (value) => value + '%',
  size: (value) => value + 'px', line: (value) => value.toFixed(1) + '배', margin: (value) => value + 'px',
  spacing: (value) => (value > 0 ? '+' : '') + value + '%',
  boxAlpha: (value) => value + '%', boxRound: (value) => value + 'px', boxPad: (value) => value + 'px',
};

function renderForm() {
  for (const input of inputs) {
    const key = input.dataset.key;
    if (input.type === 'checkbox') input.checked = state[key];
    // 값이 같을 때 다시 넣으면 커서가 맨 뒤로 튀어서, 다를 때만 넣어요
    else if (input.value !== String(state[key])) input.value = state[key];
    if (input.type === 'range') input.closest('label').querySelector('output').textContent = RANGE_TEXT[key](state[key]);
  }
  const kind = htmlKind(state.text);
  const text = kind ? parseHtml(state.text).body.textContent.trim() : parseMarks(state.text).plain;
  $('#count').textContent = `${text.length}자`;

  // HTML일 때는 강조 버튼 대신 안내를 보여줘요
  $('#html-box').hidden = !kind;
  $('#tools-box').hidden = Boolean(kind);
  $('#break-box').hidden = Boolean(kind);
  $('#ratio-box').hidden = kind === 'styled'; // 모양 그대로 한 장으로 만들어서 비율이 없어요
  $('#html-note').textContent = kind === 'styled'
    ? '모양 그대로 한 장으로 만들어요. 인터넷 주소로 연결된 그림은 나오지 않아요. 형광펜, 정렬, 대사 색, 장 나누기를 쓰려면 글자만 뽑으세요.'
    : '태그를 읽어서 글로 보여주고 있어요. 형광펜이나 밑줄을 넣으려면 글자만 뽑으세요.';

  // 색 조합 버튼과 강조 버튼의 색
  [...$('#swatches').children].forEach((button, i) => {
    const same = ['bg', 'ink', 'mark', 'under'].every((key) => THEMES[i][key] === state[key]);
    button.setAttribute('aria-pressed', same);
  });
  const root = document.documentElement.style;
  root.setProperty('--mark', state.mark);
  root.setProperty('--on-mark', state.ink);
  root.setProperty('--under', state.under);

  const hasPhoto = Boolean(state.photo);
  $(`[name="back"][value="${state.back}"]`).checked = true;
  $('#talk-options').hidden = !state.talk;
  $('#box-options').hidden = !state.box;
  $('#back-photo').hidden = state.back !== 'photo';
  $('#back-html').hidden = state.back !== 'html';
  $('#photo-box').hidden = !hasPhoto;
  $('#photo-text').textContent = hasPhoto ? '다른 사진으로 바꾸기' : '사진 고르기';
  renderContrast();
}

/* ---------- 글자가 잘 보이는지 검사 ----------
   웹 접근성 기준(WCAG)의 명도 대비 계산이에요. 큰 글자는 3 이상이면 읽을 만해요. */
function brightness(color) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const value = parseInt(color.slice(i, i + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [dark, light] = [brightness(a), brightness(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}
function renderContrast() {
  const usesMark = parseMarks(state.text).flags.some((flag) => flag & MARK);
  let message = '';
  // 진한 상자가 깔려 있으면 배경색 대신 상자색과 비교해요
  if (state.box && state.boxAlpha >= 50) {
    if (contrast(state.ink, state.boxColor) < 3) message = '상자색과 글자색이 비슷해서 글이 잘 안 보일 수 있어요.';
  } else if (state.back === 'color' && contrast(state.ink, state.bg) < 3) message = '배경색과 글자색이 비슷해서 글이 잘 안 보일 수 있어요.';
  if (!message && usesMark && contrast(state.ink, state.mark) < 3) message = '형광펜색과 글자색이 비슷해서 강조한 글이 잘 안 보일 수 있어요.';
  // 대사 색은 뒤에 깔린 색(상자나 배경)과 비교해요
  const behind = state.box && state.boxAlpha >= 50 ? state.boxColor : state.back === 'color' ? state.bg : '';
  if (!message && state.talk && behind && contrast(state.talkColor, behind) < 3) message = '대사 색이 뒤에 깔린 색과 비슷해서 잘 안 보일 수 있어요.';
  $('#contrast').textContent = message;
  $('#contrast').hidden = !message;
}

// 데이터를 바꿀 때는 항상 이 함수로. 예) change({ size: 50 })
function change(values) {
  Object.assign(state, values);
  renderForm();
  renderPages();
  scheduleSave();
}

/* ---------- 버튼과 입력칸에 할 일 연결 ---------- */

// 배경과 글자에 어울리는 상자 색. 단색 배경에 같은 색 상자를 깔면 안 보여서 살짝 다른 색을 골라요
function boxColorFor({ back, bg, ink }) {
  if (back !== 'color') return bg;
  const darkInk = brightness(ink) < 0.4;
  if (!darkInk) return '#000000';
  return brightness(bg) > 0.9 ? '#e9ebed' : '#ffffff';
}

// 지금 배경과 글자색에 맞는 대사 색. 색 조합을 쓰고 있으면 그 조합의 색으로
function talkColorFor({ bg, ink }) {
  const theme = THEMES.find((one) => one.bg === bg && one.ink === ink);
  if (theme) return theme.talkColor;
  return brightness(ink) < 0.4 ? '#2f5f8f' : '#f0c987';
}

function setup() {
  setupStyles();
  $('[data-key="font"]').append(...FONTS.map(([value, name]) => el('option', { value }, name)));

  for (const input of inputs) {
    input.addEventListener('input', () => {
      let value = input.value;
      if (input.type === 'checkbox') value = input.checked;
      if (input.type === 'range') value = Number(input.value); // 슬라이더 값은 글자로 와서 숫자로 바꿔요
      const values = { [input.dataset.key]: value };
      if (input.id === 'box' && value) values.boxColor = boxColorFor(state); // 상자를 켤 때 어울리는 색으로 시작
      if (input.id === 'talk' && value) values.talkColor = talkColorFor(state);
      change(values);
    });
  }

  $('#swatches').append(...THEMES.map(({ name, ...colors }) => {
    const button = el('button', { class: 'swatch', type: 'button', 'aria-label': name, title: name }, '가');
    button.style.background = colors.bg;
    button.style.color = colors.ink;
    button.addEventListener('click', () => change({ ...colors, boxColor: boxColorFor({ ...state, ...colors }) }));
    return button;
  }));

  const text = $('#text');
  const mark = (bit) => {
    const result = toggleMark(state.text, text.selectionStart, text.selectionEnd, bit);
    if (!result) { toast('먼저 글에서 강조할 문장을 선택해 주세요.'); return; }
    if (result.text.length > 30000) { toast('글이 너무 길어서 표시를 더 넣을 수 없어요.'); return; }
    change({ text: result.text });
    text.focus();
    text.setSelectionRange(result.start, result.end); // 이어서 다른 표시도 할 수 있게 선택을 유지
  };
  $('#tool-italic').addEventListener('click', () => mark(ITALIC));
  $('#tool-bold').addEventListener('click', () => mark(BOLD));
  $('#tool-mark').addEventListener('click', () => mark(MARK));
  $('#tool-under').addEventListener('click', () => mark(UNDER));
  // 버튼을 눌러도 글 선택이 풀리지 않게 해요
  document.querySelectorAll('.tools .btn, #tool-break').forEach((button) => {
    button.addEventListener('mousedown', (event) => event.preventDefault());
  });

  $('#tool-break').addEventListener('click', () => {
    const at = text.selectionStart;
    const before = state.text.slice(0, at).trimEnd();
    const after = state.text.slice(at).trimStart();
    const next = `${before}\n${PAGE_BREAK}\n`;
    if (!before) { toast('나누고 싶은 문장 앞에 커서를 놓아주세요.'); return; }
    if ((next + after).length > 30000) { toast('글이 너무 길어서 더 넣을 수 없어요.'); return; }
    change({ text: next + after });
    text.focus();
    text.setSelectionRange(next.length, next.length);
  });

  /* 붙여넣기: 웹페이지에서 복사한 글이면 기울임, 굵게 등을 기호로 바꿔서 넣어요.
     HTML 코드를 붙여넣은 경우는 그대로 두면 htmlKind()가 알아봐요. */
  text.addEventListener('paste', (event) => {
    const plain = event.clipboardData.getData('text/plain');
    const html = event.clipboardData.getData('text/html');
    const isCode = htmlKind(plain);
    let value = plain;
    if (isCode) value = dropFence(plain);
    else if (hasFormat(html)) value = htmlToMarks(html);
    const room = 30000 - (state.text.length - (text.selectionEnd - text.selectionStart));
    if (value.length > room) toast('30,000자가 넘어서 뒷부분은 잘렸어요.');
    if (value === plain) return; // 바꿀 게 없으면 브라우저에 맡겨요
    event.preventDefault();
    text.setRangeText(value.slice(0, Math.max(0, room)), text.selectionStart, text.selectionEnd, 'end');
    change({ text: text.value });
  });
  $('#to-text').addEventListener('click', async () => {
    if (htmlKind(state.text) === 'simple' || await ask('HTML 코드를 지우고 글자만 남길까요?\n꾸민 모양은 사라져요.')) change({ text: htmlToMarks(state.text) });
  });

  $('#clear').addEventListener('click', async () => {
    if (await ask('글과 출처를 비울까요?\n꾸미기 설정은 그대로 남아요.')) change({ text: '', title: '', author: '' });
  });

  // 배경 종류 고르기
  document.querySelectorAll('[name="back"]').forEach((radio) => {
    radio.addEventListener('change', () => change({ back: radio.value }));
  });
  const backFile = $('#back-file');
  backFile.addEventListener('change', async () => {
    const file = backFile.files[0];
    if (!file) return;
    if (file.size > 2000000) toast('2MB보다 작은 HTML 파일을 골라주세요.');
    else change({ backHtml: await file.text() });
    backFile.value = '';
  });

  // 휴대폰 화면의 탭
  const showTab = (name) => {
    $('.editor').dataset.tab = name;
    document.querySelectorAll('.tabs button').forEach((button) => button.setAttribute('aria-current', button.dataset.tab === name));
  };
  document.querySelectorAll('.tabs button').forEach((button) => {
    button.addEventListener('click', () => { showTab(button.dataset.tab); window.scrollTo(0, 0); });
  });
  showTab('write');

  const photo = $('#photo-input');
  photo.addEventListener('change', async () => {
    const file = photo.files[0];
    if (!file) return;
    try { change({ photo: await shrinkImage(file), shift: 50 }); } catch (error) { toast(error.message); }
    photo.value = ''; // 비워둬야 같은 파일을 또 고를 수 있어요
  });
  $('#photo-remove').addEventListener('click', () => change({ photo: '' }));

  // 글이 없으면 저장하지 않아요
  const needText = (action) => () => {
    if (!state.text.trim()) throw new Error('먼저 발췌할 글을 넣어주세요.');
    return action();
  };
  onWork($('#save-all'), async () => needText(saveAll)());
  onWork($('#copy'), async () => needText(() => copyOne(0))());
  onWork($('#share'), async () => needText(shareAll)());
  $('#share').hidden = !canShareFiles();
}

// 파일을 엉뚱한 곳에 떨어뜨려도 브라우저가 그 파일을 열어버리지 않게 막아요
['dragover', 'drop'].forEach((type) => window.addEventListener(type, (event) => {
  if (event.dataTransfer.types.includes('Files') && !event.target.matches('input[type="file"]')) event.preventDefault();
}));

/* ---------- 시작! ---------- */
setup();                      // 1. 버튼과 입력칸 연결
loadState()                   // 2. 저장된 내용 꺼내기
  .then(loadStyles)           // 3. 저장해둔 스타일 꺼내기
  .then(() => { renderForm(); renderStyles(); renderPages(); }); // 4. 화면 그리기

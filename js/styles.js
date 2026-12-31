/* ==========================================================
   styles.js - 내 스타일 (꾸미기 설정에 이름을 붙여 저장하고 불러오기)

   글과 출처는 빼고, 글꼴·색·배경·글 상자·종이 설정만 저장해요.
   사진이나 배경 HTML이 들어 있으면 용량이 커서, 글을 칠 때마다 저장되는
   state와 따로 'styles'라는 이름으로 넣어둬요. (js/store.js의 IndexedDB)
   ========================================================== */

const MAX_STYLES = 50;
let styles = [];       // [{ id, name, look }]  look = 꾸미기 설정
let lookBefore = null; // 스타일을 적용하기 직전 모습. '되돌리기'에 써요

// 값을 검사하고 글, 제목, 작가를 뺀 나머지만 돌려줘요
function lookOnly(data) {
  const { text, title, author, ...look } = cleanState(data); // ...look: 앞에 적은 셋을 뺀 나머지 전부
  return look;
}

async function loadStyles() {
  if (!database) return;
  try {
    const saved = await readDatabase('styles');
    styles = (Array.isArray(saved) ? saved : []).filter((item) => item && typeof item === 'object').slice(0, MAX_STYLES).map((item) => ({
      id: cleanText(item.id, 60) || crypto.randomUUID(),
      name: cleanText(item.name, 30) || '이름 없음',
      look: lookOnly(item.look),
    }));
  } catch (error) { toast('저장해둔 스타일을 읽지 못했어요.'); }
}

// 새 목록을 먼저 저장하고, 성공했을 때만 화면에 반영해요
async function storeStyles(next) {
  if (!database) throw new Error('이 브라우저에서는 스타일을 저장할 수 없어요.');
  try { await writeDatabase('styles', next); }
  catch (error) { throw new Error('저장 공간이 부족해서 저장하지 못했어요. 안 쓰는 스타일을 지워주세요.'); }
  styles = next;
  renderStyles();
}

async function addStyle() {
  const input = $('#style-name');
  const name = input.value.trim();
  if (!name) { input.focus(); throw new Error('스타일 이름을 먼저 적어주세요.'); }
  const look = lookOnly(state);
  const same = styles.find((item) => item.name === name);
  if (same) {
    if (!await ask(`'${name}' 스타일이 이미 있어요.\n지금 모습으로 바꿀까요?`)) return;
    await storeStyles(styles.map((item) => (item === same ? { ...item, look } : item)));
  } else {
    if (styles.length >= MAX_STYLES) throw new Error(`스타일은 ${MAX_STYLES}개까지 저장할 수 있어요.`);
    await storeStyles([...styles, { id: crypto.randomUUID(), name, look }]);
  }
  input.value = '';
  toast(`'${name}' 스타일을 저장했어요.`);
}

function applyStyle(style) {
  lookBefore = lookOnly(state);
  change({ ...style.look });
  renderStyles();
}

async function removeStyle(style) {
  if (await ask(`'${style.name}' 스타일을 지울까요?`)) await storeStyles(styles.filter((item) => item !== style));
}

function renderStyles() {
  $('#style-list').replaceChildren(...styles.map((style) => {
    const { look } = style;
    // 배경색과 글자색으로 작은 견본을 보여줘요
    const sample = el('span', { class: 'style-sample', 'aria-hidden': 'true' }, '가');
    sample.style.background = look.back === 'photo' && look.photo ? `center / cover url(${look.photo})` : look.bg;
    sample.style.color = look.ink;
    const apply = el('button', { class: 'style-apply', type: 'button' }, sample, el('span', { class: 'style-name' }, style.name));
    apply.addEventListener('click', () => applyStyle(style));
    const remove = el('button', { class: 'btn-link', type: 'button', 'aria-label': `${style.name} 삭제` }, '삭제');
    onWork(remove, () => removeStyle(style));
    return el('li', {}, apply, remove);
  }));
  $('#style-empty').hidden = styles.length > 0;
  $('#style-undo').hidden = !lookBefore;
}

function setupStyles() {
  onWork($('#style-save'), addStyle);
  $('#style-name').addEventListener('keydown', (event) => {
    // isComposing: 한글을 조합하는 중에 누른 엔터는 무시해요
    if (event.key === 'Enter' && !event.isComposing) $('#style-save').click();
  });
  $('#style-undo').addEventListener('click', () => {
    change({ ...lookBefore });
    lookBefore = null;
    renderStyles();
  });
}

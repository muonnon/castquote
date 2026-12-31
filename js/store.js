/* ==========================================================
   store.js - 데이터의 모양과 자동 저장
   배경 사진이 커서 localStorage(5MB 정도) 대신 IndexedDB를 써요.
   ========================================================== */

// 고를 수 있는 글꼴. [진짜 이름, 화면에 보일 이름, 글꼴이 없을 때 대신 쓸 종류]
const FONTS = [
  ['Pretendard', '프리텐다드', 'sans-serif'],
  ['IBM Plex Sans KR', 'IBM Plex Sans', 'sans-serif'],
  ['Noto Sans KR', '본고딕', 'sans-serif'],
  ['Nanum Gothic', '나눔고딕', 'sans-serif'],
  ['Gowun Dodum', '고운돋움', 'sans-serif'],
  ['Nanum Myeongjo', '나눔명조', 'serif'],
  ['Noto Serif KR', '본명조', 'serif'],
  ['Gowun Batang', '고운바탕', 'serif'],
  ['Nanum Pen Script', '나눔손글씨 펜', 'cursive'],
];

// 비율별 이미지 크기 [가로, 세로]. auto는 세로가 글 길이에 따라 달라져요
const AUTO_MAX = 4000; // auto일 때 한 장의 최대 세로 길이. 넘으면 다음 장으로 나눠요
const RATIOS = { auto: [1200, AUTO_MAX], '4:5': [1080, 1350], '1:1': [1080, 1080], '9:16': [1080, 1920], '16:9': [1600, 900] };

// 색 조합. 버튼 하나로 다섯 가지 색이 같이 바뀌어요
const THEMES = [
  { name: '흰 종이', bg: '#ffffff', ink: '#26292d', mark: '#ffeb94', under: '#a63232', talkColor: '#2f5f8f' },
  { name: '회색 종이', bg: '#e3e5e7', ink: '#26292d', mark: '#f5efa8', under: '#a63232', talkColor: '#2f5f8f' },
  { name: '물색', bg: '#d0dde7', ink: '#1f2f3d', mark: '#ffffff', under: '#3a6a92', talkColor: '#8a3b2f' },
  { name: '먹색', bg: '#26292d', ink: '#f1f2f3', mark: '#7a3030', under: '#e58f8f', talkColor: '#f0c987' },
  { name: '붉은색', bg: '#752525', ink: '#fbeeee', mark: '#3f1212', under: '#f0c08c', talkColor: '#ffd9a0' },
  { name: '녹색', bg: '#2f4a3e', ink: '#eef4ee', mark: '#16291f', under: '#c5dd94', talkColor: '#ecd98c' },
];

/** 저장된 값을 검사해서 state 모양으로 만들어요. 빈 값을 넣으면 전부 기본값이 돼요. */
function cleanState(raw) {
  const data = raw && typeof raw === 'object' ? raw : {};
  return {
    text: cleanText(data.text, 30000),
    title: cleanText(data.title, 60),
    author: cleanText(data.author, 40),
    font: cleanChoice(data.font, FONTS.map((font) => font[0]), FONTS[0][0]),
    size: cleanNumber(data.size, 28, 80, 36),        // 글자 크기 (이미지에서의 px)
    line: cleanNumber(data.line, 1.3, 2.5, 1.6),     // 글자 크기의 몇 배만큼 줄을 띄울지
    align: cleanChoice(data.align, ['left', 'justify', 'center', 'right'], 'left'),
    spacing: cleanNumber(data.spacing, -10, 30, 0),  // 자간. 글자 크기의 몇 %만큼 벌릴지 (빼기면 좁게)
    talk: data.talk === true,                        // 대사 색 바꾸기
    talkColor: cleanColor(data.talkColor, THEMES[0].talkColor),
    keep: data.keep === true,                        // 단어 단위로 줄바꿈
    ratio: cleanChoice(data.ratio, Object.keys(RATIOS), 'auto'),
    margin: cleanNumber(data.margin, 0, 200, 84),
    number: data.number !== false,                   // 쪽 번호
    bg: cleanColor(data.bg, THEMES[0].bg),
    ink: cleanColor(data.ink, THEMES[0].ink),
    mark: cleanColor(data.mark, THEMES[0].mark),
    under: cleanColor(data.under, THEMES[0].under),
    back: cleanChoice(data.back, ['color', 'photo', 'html'], 'color'), // 배경 종류
    backHtml: cleanText(data.backHtml, 2000000),     // 배경 HTML 코드
    veil: cleanNumber(data.veil, 0, 95, 0),          // 배경 HTML 위에 배경색을 덮는 정도 (%)
    box: data.box === true,                          // 글 뒤에 상자 깔기
    boxColor: cleanColor(data.boxColor, '#ffffff'),
    boxAlpha: cleanNumber(data.boxAlpha, 5, 100, 75), // 상자의 진하기 (%)
    boxRound: cleanNumber(data.boxRound, 0, 80, 24),
    boxPad: cleanNumber(data.boxPad, 20, 120, 60),   // 상자 끝에서 글까지의 거리
    photo: cleanImage(data.photo),
    film: cleanNumber(data.film, 0, 95, 60),         // 사진 위에 배경색을 덮는 정도 (%)
    shift: cleanNumber(data.shift, 0, 100, 50),      // 사진의 어느 쪽을 보여줄지 (%)
  };
}

let state = cleanState();

/* ---------- IndexedDB ----------
   결과가 나중에 오는 방식이라 Promise로 감싸서 await로 기다릴 수 있게 했어요. */
let database = null;

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('castquote', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('data'); // 처음 열 때 표 만들기
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function readDatabase(key) {
  return new Promise((resolve, reject) => {
    const request = database.transaction('data').objectStore('data').get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function writeDatabase(key, value) {
  return new Promise((resolve, reject) => {
    const work = database.transaction('data', 'readwrite');
    work.objectStore('data').put(value, key);
    work.oncomplete = () => resolve();
    work.onabort = () => reject(work.error);
  });
}

// 페이지를 열 때 저장된 내용을 꺼내요
async function loadState() {
  try {
    database = await openDatabase();
    state = cleanState(await readDatabase('state'));
    $('#save-status').textContent = '자동 저장 켜짐';
  } catch (error) { // 시크릿 모드 등에서 저장 공간이 막힌 경우
    $('#save-status').textContent = '자동 저장 안 됨';
  }
}

/* ---------- 자동 저장: 입력이 0.4초 멈추면 한 번 저장해요 ---------- */
let saveTimer = 0;
let dirty = false; // 아직 저장 안 된 변경이 있는지

function scheduleSave() {
  if (!database) return;
  dirty = true;
  $('#save-status').textContent = '저장 중…';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 400);
}

async function saveNow() {
  clearTimeout(saveTimer);
  if (!dirty) return;
  dirty = false;
  try {
    await writeDatabase('state', state);
    if (!dirty) $('#save-status').textContent = '자동 저장됨';
  } catch (error) {
    dirty = true;
    $('#save-status').textContent = '자동 저장 안 됨';
  }
}

// 다른 앱으로 넘어가거나 창을 닫을 때, 기다리지 않고 바로 저장해요
document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
window.addEventListener('pagehide', saveNow);

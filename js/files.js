/* ==========================================================
   files.js - 사진 넣기, 이미지 저장, 공유
   ========================================================== */

/**
 * 고른 사진을 긴 쪽이 2400px이 되게 줄이고 JPEG로 바꿔요.
 * [보안] 도화지에 새로 그리면 사진 속에 숨은 정보(찍은 장소 등)가 사라져요.
 * 사진은 서버로 보내지 않아요. 전부 브라우저 안에서 처리돼요.
 */
async function shrinkImage(file) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('PNG, JPG, WEBP 사진만 넣을 수 있어요.');
  if (file.size > 30 * 1024 * 1024) throw new Error('30MB보다 작은 사진을 골라주세요.');
  const url = URL.createObjectURL(file); // 파일을 가리키는 임시 주소
  try {
    const image = await loadImage(url);
    const ratio = Math.min(1, 2400 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; // JPEG는 투명을 못 담아서 흰 바탕을 먼저 깔아요
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(url); // 다 쓴 임시 주소 정리
  }
}

// 준비된 내용의 index번째 장을 PNG 파일로 만들어요
function pageFile(ready, index) {
  const canvas = document.createElement('canvas');
  drawPage(canvas, ready, index, 1);
  const title = safeFileName(ready.data.title);
  const name = ['castquote', title, ready.pages.length > 1 ? index + 1 : ''].filter(Boolean).join('_') + '.png';
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      canvas.width = 0; // 휴대폰 메모리를 바로 비워요
      if (blob) resolve(new File([blob], name, { type: 'image/png' }));
      else reject(new Error('이미지를 만들지 못했어요.'));
    }, 'image/png');
  });
}

// 파일을 내려받게 해요. 안 보이는 링크를 만들어 대신 눌러주는 방식이에요
function download(file) {
  const url = URL.createObjectURL(file);
  const link = el('a', { href: url, download: file.name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function saveOne(index) {
  const ready = await prepare({ ...state });
  // 누르는 사이에 글이 줄어서 그 장이 없어졌으면 마지막 장을 저장해요
  await download(await pageFile(ready, Math.min(index, ready.pages.length - 1)));
}

// 이미지를 클립보드에 복사해요. 카톡이나 트위터에 바로 붙여넣을 수 있어요
function canCopyImage() {
  return Boolean(window.ClipboardItem && navigator.clipboard && navigator.clipboard.write);
}

async function copyOne(index) {
  // 만들어진 다음이 아니라 "만드는 중"인 약속(Promise)을 바로 넘겨요.
  // 버튼을 누른 직후에 불러야만 복사를 허락하는 브라우저가 있어서예요.
  const making = prepare({ ...state }).then((ready) => pageFile(ready, Math.min(index, ready.pages.length - 1)));
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': making })]);
  } catch (error) {
    await making; // 이미지를 만들다 실패한 거라면 그 이유를 보여줘요
    throw new Error('이 브라우저에서는 복사할 수 없어요. 이미지로 저장해 주세요.');
  }
  toast('이미지를 복사했어요. 원하는 곳에 붙여넣으세요.');
}

async function saveAll() {
  const ready = await prepare({ ...state }); // { ...state }: 저장하는 동안 글을 고쳐도 안 섞이게 복사
  for (let i = 0; i < ready.pages.length; i += 1) {
    await download(await pageFile(ready, i));
    // 너무 빨리 이어서 받으면 브라우저가 몇 장을 빼먹어서 잠깐 쉬어요
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
}

/* 공유하기: 휴대폰의 공유 창을 열어요. 거기서 사진첩에 저장하거나 앱으로 보낼 수 있어요. */
function canShareFiles() {
  const test = new File([''], 'test.png', { type: 'image/png' });
  return Boolean(navigator.canShare && navigator.canShare({ files: [test] }));
}

// 이미지 만드는 데 오래 걸리면 브라우저가 공유 창을 막아요.
// 그때 다시 누르면 바로 열리도록, 만든 파일을 기억해둬요.
let shareCache = { key: '', files: [] };
async function shareAll() {
  const key = JSON.stringify(state);
  if (shareCache.key !== key) {
    const ready = await prepare({ ...state });
    const files = [];
    for (let i = 0; i < ready.pages.length; i += 1) files.push(await pageFile(ready, i));
    shareCache = { key, files };
  }
  if (!navigator.canShare({ files: shareCache.files })) throw new Error('장수가 많아서 한 번에 공유할 수 없어요. 이미지로 저장해 주세요.');
  try {
    await navigator.share({ files: shareCache.files });
  } catch (error) {
    if (error.name === 'AbortError') return; // 공유 창을 그냥 닫은 경우
    if (error.name === 'NotAllowedError') throw new Error('준비됐어요. 공유하기를 한 번 더 눌러주세요.');
    throw new Error('공유하지 못했어요. 이미지로 저장해 주세요.');
  }
}

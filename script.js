const deadlineDays = document.getElementById('deadlineDays');
const judgeMessage = document.getElementById('judgeMessage');
const openJudgeModalBtn = document.getElementById('openJudgeModalBtn');
const judgeModal = document.getElementById('judgeModal');
const closeJudgeModalBtn = document.getElementById('closeJudgeModalBtn');
const judgeForm = document.getElementById('judgeForm');
const judgeSubmitBtn = document.getElementById('judgeSubmitBtn');
const wallNumberInput = document.getElementById('wallNumber');
const studentNumberInput = document.getElementById('studentNumber');
const imageUploadInput = document.getElementById('imageUpload');
const imagePreview = document.getElementById('imagePreview');
const judgeStatus = document.getElementById('judgeStatus');
const judgeResultArea = document.getElementById('judgeResultArea');
const CHECK_URL = 'https://takataka.msep.jp/tk17/check_picture';

let selectedImageDataUrl = '';
let isSubmitting = false;
let isPreparing = false;     // 画像を変換している間は、送信できない
let preparingToken = 0;      // 続けて画像を選び直したときに、古い変換の結果を捨てるための番号

// 送る前に、画像をJPEGに変換して縮小する(大きい写真・iPhoneのHEICの対策)
const MAX_IMAGE_EDGE = 1600;  // 長辺の最大(px)
const JPEG_QUALITY = 0.85;

// 提出の締切日は、壁画班アプリの管理画面「年度設定」で変更できます
const SETTINGS_URL = 'https://takataka.msep.jp/tk17/get_public_settings';

async function updateDeadline() {
  if (!deadlineDays) {
    return;
  }

  try {
    const response = await fetch(SETTINGS_URL);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    const settings = await response.json();
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(settings.submission_deadline || '');
    if (!match) {
      throw new Error('締切日が設定されていません');
    }
    const targetDate = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 23, 59, 59);
    const diffDays = Math.ceil((targetDate - new Date()) / (1000 * 60 * 60 * 24));
    deadlineDays.textContent = `${Math.max(diffDays, 0)}日`;
  } catch (error) {
    deadlineDays.textContent = '—';
  }
}

updateDeadline();

function openJudgeModal() {
  if (judgeModal) {
    judgeModal.classList.add('open');
    judgeModal.setAttribute('aria-hidden', 'false');
  }

  if (judgeResultArea) {
    judgeResultArea.hidden = true;
    judgeResultArea.innerHTML = '';
  }

  if (judgeStatus) {
    judgeStatus.textContent = '画像を選択して送信してください。';
  }
}

function closeJudgeModal() {
  if (judgeModal) {
    judgeModal.classList.remove('open');
    judgeModal.setAttribute('aria-hidden', 'true');
  }
}

function setSubmitPending(pending) {
  isSubmitting = pending;

  if (judgeSubmitBtn) {
    judgeSubmitBtn.disabled = pending;
    judgeSubmitBtn.textContent = pending ? '送信中...' : '画像判定を開始';
  }

  if (openJudgeModalBtn) {
    openJudgeModalBtn.disabled = pending;
  }
}

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// AIの判定が違うと思うとき、ほかの生徒に確認してもらって提出する
const PEER_URL = CHECK_URL.replace('check_picture', 'peer_approve');
function addPeerForm(number, studentNumber) {
  const box = document.createElement('div');
  box.className = 'peer-box';
  box.innerHTML = '<p>合っていると思うときは、ほかの生徒に作品を見てもらい、確認した人の学籍番号を入れてもらってください。</p><label>確認した人の学籍番号 <input type="text" inputmode="numeric" maxlength="4" /></label> <button type="button" class="judge-submit">確認して提出する</button><p role="status"></p>';
  const input = box.querySelector('input'), button = box.querySelector('button'), status = box.querySelector('[role="status"]');
  button.addEventListener('click', async () => {
    const approverNumber = input.value.normalize('NFKC').trim();
    if (!/^\d{4}$/.test(approverNumber) || approverNumber === studentNumber) {
      status.textContent = '自分以外の人の、4桁の学籍番号を入れてください。';
      return;
    }
    button.disabled = true;
    try {
      const res = await fetch(PEER_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ number, studentNumber, approverNumber }) });
      const data = await res.json();
      status.textContent = data.message;
      button.disabled = res.ok;
    } catch (error) {
      status.textContent = '送信できませんでした。もう一度お試しください。';
      button.disabled = false;
    }
  });
  judgeResultArea.append(box);
}

function renderResult(result) {
  if (!judgeResultArea) {
    return;
  }

  const isMatch = Boolean(result.is_match);
  const state = isMatch ? 'is-match-true' : 'is-match-false';
  const message = isMatch
    ? 'そのまま提出をしてください。'
    : 'コメントに沿ってやり直してください。合っているならば、ほかの人に確認を取って提出してください。';
  const differences = (Array.isArray(result.differences) ? result.differences : [])
    .filter((item) => String(item == null ? '' : item).trim() !== '');
  const differencesHtml = differences.length
    ? `<ol class="result-diffs">${differences.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ol>`
    : '<span class="result-none">違いは見つかりませんでした。</span>';

  judgeResultArea.hidden = false;
  judgeResultArea.innerHTML = `
    <div class="result-head ${state}">
      <span class="result-mark" aria-hidden="true">${isMatch ? '○' : '×'}</span>
      <p class="result-alert">${message}</p>
    </div>
    <table class="result-table" aria-label="画像判定の結果">
      <tbody>
        <tr>
          <th scope="row">判定</th>
          <td><span class="result-badge ${state}">${isMatch ? '一致' : '不一致'}</span></td>
        </tr>
        <tr>
          <th scope="row">スコア</th>
          <td class="result-score-cell">${escapeHtml(result.score)}</td>
        </tr>
        <tr>
          <th scope="row">違い</th>
          <td>${differencesHtml}</td>
        </tr>
        <tr>
          <th scope="row">コメント</th>
          <td>${escapeHtml(result.comment)}</td>
        </tr>
      </tbody>
    </table>
  `;
  if (!isMatch) addPeerForm(wallNumberInput.value.trim(), studentNumberInput.value.trim());
}

if (openJudgeModalBtn) {
  openJudgeModalBtn.addEventListener('click', openJudgeModal);
}

if (closeJudgeModalBtn) {
  closeJudgeModalBtn.addEventListener('click', closeJudgeModal);
}

if (judgeModal) {
  judgeModal.addEventListener('click', (event) => {
    if (event.target === judgeModal) {
      closeJudgeModal();
    }
  });
}

function decodeWithImageElement(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode failed')); };
    img.src = url;
  });
}

// 写真を読み込む(撮影時の向きの情報も反映する)。読み込めない形式なら失敗する
function decodeImage(file) {
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => decodeWithImageElement(file));
  }
  return decodeWithImageElement(file);
}

async function toResizedJpegDataUrl(file) {
  const source = await decodeImage(file);
  const width = source.naturalWidth || source.width;
  const height = source.naturalHeight || source.height;
  if (!width || !height) {
    throw new Error('empty image');
  }
  const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';              // 透明な部分は白にする(JPEGは透明を持てないため)
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  if (typeof source.close === 'function') {
    source.close();
  }
  return canvas.toDataURL('image/jpeg', JPEG_QUALITY);
}

if (imageUploadInput && imagePreview) {
  imageUploadInput.addEventListener('change', async (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) {
      return;
    }

    const token = ++preparingToken;
    selectedImageDataUrl = '';
    isPreparing = true;
    imagePreview.textContent = '画像を変換しています...';
    if (judgeStatus) {
      judgeStatus.textContent = '画像を変換しています...';
    }

    try {
      const dataUrl = await toResizedJpegDataUrl(file);
      if (token !== preparingToken) {
        return;
      }
      selectedImageDataUrl = dataUrl;
      const img = document.createElement('img');
      img.src = dataUrl;
      img.alt = 'アップロード画像';
      imagePreview.replaceChildren(img);
      if (judgeStatus) {
        judgeStatus.textContent = '画像を選択しました。「画像判定を開始」を押してください。';
      }
    } catch (error) {
      if (token !== preparingToken) {
        return;
      }
      const isHeic = /hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name);
      imagePreview.textContent = '画像を読み込めませんでした';
      if (judgeStatus) {
        judgeStatus.textContent = isHeic
          ? 'HEIC形式の画像をこの端末では読み込めませんでした。iPhoneの「設定 → カメラ → フォーマット」を「互換性優先」にして撮り直すか、JPEGに変換した写真を選んでください。'
          : '画像を読み込めませんでした。別の写真で試してください。';
      }
    } finally {
      if (token === preparingToken) {
        isPreparing = false;
      }
    }
  });
}

if (judgeForm) {
  judgeForm.addEventListener('submit', async (event) => {
    event.preventDefault();

    if (isSubmitting) {
      return;
    }

    if (isPreparing) {
      if (judgeStatus) {
        judgeStatus.textContent = '画像を変換しています。少し待ってから、もう一度押してください。';
      }
      return;
    }

    const number = wallNumberInput ? wallNumberInput.value.trim() : '';
    const studentNumber = studentNumberInput ? studentNumberInput.value.trim() : '';
    const isValidNumber = /^\d+$/.test(number);
    const isValidStudentNumber = /^\d{4}$/.test(studentNumber);

    if (!isValidNumber) {
      if (judgeStatus) {
        judgeStatus.textContent = '壁画番号は半角数字で入力してください。';
      }
      return;
    }

    if (!isValidStudentNumber) {
      if (judgeStatus) {
        judgeStatus.textContent = '学籍番号は半角4桁で入力してください。';
      }
      return;
    }

    if (!selectedImageDataUrl) {
      if (judgeStatus) {
        judgeStatus.textContent = '画像をアップロードしてください。';
      }
      return;
    }

   const payload = {
      number,
      studentNumber,
      image: selectedImageDataUrl,
    };

    setSubmitPending(true);

    if (judgeResultArea) {
      judgeResultArea.hidden = true;
      judgeResultArea.innerHTML = '';
    }

    if (judgeStatus) {
      judgeStatus.textContent = '送信中...';
    }

    try {
      const response = await fetch(CHECK_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(Object.assign(payload, { consent: Boolean(document.getElementById('ngConsent')?.checked) })),
      });

      if (!response.ok) {
        // 送りすぎで止められたとき(429)は、サーバーからの説明をそのまま見せる
        if (response.status === 429) {
          const info = await response.json().catch(() => ({}));
          const limited = new Error(info.message || '短時間にたくさん送られました。少し待ってから、もう一度お試しください。');
          limited.friendly = true;
          throw limited;
        }
        throw new Error(`HTTP ${response.status}`);
      }

      const result = await response.json();

      renderResult(result);

      if (judgeStatus) {
        judgeStatus.textContent = '判定結果を表示しました。';
      }
      if (judgeMessage) {
        judgeMessage.textContent = '画像判定結果を受信しました。';
      }
    } catch (error) {
      if (judgeStatus) {
        judgeStatus.textContent = error.friendly ? error.message : `送信に失敗しました: ${error.message}`;
      }
      if (judgeMessage) {
        judgeMessage.textContent = error.friendly ? '少し待ってから、もう一度送ってください。' : '送信に失敗しました。';
      }
    } finally {
      setSubmitPending(false);
    }
  });
}
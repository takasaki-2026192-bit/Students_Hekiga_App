// ============================================================
// 生徒側: ピクセル風の進捗マップ
// ・壁画の1マス=1枚のタイル。提出済み(緑)/作成中(黄)/未提出(灰)の3色で表示します。
// ・壁画番号(「101」や「101-104」)を入れると、その場所を赤い枠で示し、行・列を表示します。
// ・マップの四角を押しても、その番号の場所が分かります。
// ・名前や学籍番号は扱いません(サーバーも、番号の一覧と設定だけを返します)。
// ============================================================
(function () {
  const PROGRESS_URL = 'https://takataka.msep.jp/tk17/get_progress_map';

  const canvas = document.getElementById('pmapCanvas');
  const wrap = document.getElementById('pmapWrap');
  const summaryEl = document.getElementById('pmapSummary');
  const form = document.getElementById('pmapForm');
  const input = document.getElementById('pmapNumber');
  const clearBtn = document.getElementById('pmapClear');
  const resultEl = document.getElementById('pmapResult');
  if (!canvas || !wrap || !summaryEl || !form || !input || !resultEl) return;

  const COLORS = {
    grid: '#cfd6e2',      // マスの間のすき間
    none: '#e9edf3',      // 未提出
    done: '#4c9a62',      // 提出済み(緑)
    tried: '#f4b92e',     // 作成中(黄)
    band: 'rgba(27, 34, 64, 0.16)',
    mark: '#e5432d',      // 場所を示す赤
    markEdge: '#ffffff'
  };
  const STATUS_LABEL = ['未提出', '提出済み', '作成中'];

  // state: 0=未提出 1=提出済み 2=作成中
  let data = null;          // {cols, rows, order, total}
  let status = null;        // Uint8Array(total + 1)
  let targets = [];         // 強調する壁画番号の一覧

  function el(tag, props, ...kids) {
    const node = document.createElement(tag);
    Object.entries(props || {}).forEach(([key, value]) => {
      if (key === 'class') node.className = value;
      else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
      else if (value !== false && value != null) node.setAttribute(key, value);
    });
    kids.flat().forEach((kid) => { if (kid != null) node.append(kid); });
    return node;
  }

  // ---------- 番号 → 位置 ----------
  // 壁画の番号は「上から下へ、次の列へ(左の列から右の列へ)」= 'col'。これが標準です。
  // 'row'(左から右へ、次の行へ)は、設定に 'row' と書いてあるときだけ使います。
  function locate(n) {
    const { cols, rows, order } = data;
    const i = n - 1;
    return order === 'row'
      ? { x: i % cols, y: Math.floor(i / cols) }
      : { x: Math.floor(i / rows), y: i % rows };
  }
  function numberAt(x, y) {
    const { cols, rows, order } = data;
    return order === 'row' ? y * cols + x + 1 : x * rows + y + 1;
  }

  // ---------- 入力の読み取り ----------
  // 「101」「101-104」「101〜104」「101,105」「１０１」(全角)などに対応します。
  function parseNumbers(text) {
    const norm = String(text || '').normalize('NFKC').trim();
    if (!norm) return { error: '壁画番号を入れてください。' };
    const set = new Set();
    for (const token of norm.split(/[,、，\s]+/).filter(Boolean)) {
      let m = /^(\d{1,5})$/.exec(token);
      if (m) { set.add(Number(m[1])); continue; }
      m = /^(\d{1,5})[-‐‑‒–—―−ー〜~](\d{1,5})$/.exec(token);
      if (m) {
        const a = Number(m[1]); const b = Number(m[2]);
        const lo = Math.min(a, b); const hi = Math.max(a, b);
        if (hi - lo + 1 > 400) return { error: '範囲が広すぎます。400枚以内にしてください。' };
        for (let n = lo; n <= hi; n++) set.add(n);
        continue;
      }
      return { error: '「101」や「101-104」のように、数字で入れてください。' };
    }
    const list = [...set].sort((a, b) => a - b);
    const outside = list.filter((n) => n < 1 || n > data.total);
    if (outside.length) return { error: `壁画番号は 1〜${data.total} の間で入れてください。` };
    return { list };
  }

  // ---------- 描画 ----------
  function draw() {
    if (!data || !status) return;
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const cssW = Math.max(120, wrap.clientWidth);
    const W = Math.floor(cssW * dpr);
    const cw = W / data.cols;
    const ch = cw * 9 / 14;                       // 壁画のタイルは、横14:縦9
    const H = Math.ceil(ch * data.rows);
    canvas.width = W;
    canvas.height = H;
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${H / dpr}px`;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const gap = cw / dpr >= 5 ? Math.max(1, Math.round(dpr)) : 0;
    const rect = (x, y) => {
      const x0 = Math.round(x * cw); const y0 = Math.round(y * ch);
      return [x0, y0, Math.round((x + 1) * cw) - x0, Math.round((y + 1) * ch) - y0];
    };

    ctx.fillStyle = COLORS.grid;
    ctx.fillRect(0, 0, W, H);
    const fills = [COLORS.none, COLORS.done, COLORS.tried];
    for (let n = 1; n <= data.total; n++) {
      const { x, y } = locate(n);
      const [x0, y0, w, h] = rect(x, y);
      ctx.fillStyle = fills[status[n]];
      ctx.fillRect(x0, y0, w - gap, h - gap);
    }

    if (!targets.length) return;
    // 行と列の帯(強調が少ないときだけ)
    const pts = targets.map(locate);
    if (targets.length <= 12) {
      ctx.fillStyle = COLORS.band;
      new Set(pts.map((p) => p.y)).forEach((y) => { const r = rect(0, y); ctx.fillRect(0, r[1], W, r[3]); });
      new Set(pts.map((p) => p.x)).forEach((x) => { const r = rect(x, 0); ctx.fillRect(r[0], 0, r[2], H); });
    }
    // 小さい画面でも見つけやすいように、少数のときは、タイルの外側に大きめの輪も描く
    if (targets.length <= 12) {
      const pad = Math.max(3 * dpr, cw * 0.9);
      pts.forEach((p) => {
        const [x0, y0, w, h] = rect(p.x, p.y);
        ctx.lineWidth = Math.max(2, Math.round(dpr * 1.5)) + 2 * Math.round(dpr);
        ctx.strokeStyle = COLORS.markEdge;
        ctx.strokeRect(x0 - pad, y0 - pad, w + 2 * pad - gap, h + 2 * pad - gap);
        ctx.lineWidth = Math.max(2, Math.round(dpr * 1.5));
        ctx.strokeStyle = COLORS.mark;
        ctx.strokeRect(x0 - pad, y0 - pad, w + 2 * pad - gap, h + 2 * pad - gap);
      });
    }
    // 赤い枠(白で縁取りして、緑・黄の上でも見えるようにする)
    pts.forEach((p) => {
      const [x0, y0, w, h] = rect(p.x, p.y);
      const t = Math.max(2, Math.round(dpr * 1.5));
      ctx.lineWidth = t + 2 * Math.round(dpr);
      ctx.strokeStyle = COLORS.markEdge;
      ctx.strokeRect(x0 + t / 2, y0 + t / 2, w - t - gap, h - t - gap);
      ctx.lineWidth = t;
      ctx.strokeStyle = COLORS.mark;
      ctx.strokeRect(x0 + t / 2, y0 + t / 2, w - t - gap, h - t - gap);
    });
  }

  // ---------- 結果の文章 ----------
  function where(n) { const p = locate(n); return { row: p.y + 1, col: p.x + 1 }; }
  function describe(list) {
    if (list.length === 1) {
      const n = list[0]; const w = where(n);
      return `${n}番は、上から${w.row}行目・左から${w.col}列目です(${STATUS_LABEL[status[n]]})。`;
    }
    const count = [0, 0, 0];
    list.forEach((n) => { count[status[n]] += 1; });
    const first = where(list[0]); const last = where(list[list.length - 1]);
    let place;
    if (list.every((n) => where(n).row === first.row)) {
      const cols = list.map((n) => where(n).col);
      place = `上から${first.row}行目の、左から${Math.min(...cols)}〜${Math.max(...cols)}列目`;
    } else if (list.every((n) => where(n).col === first.col)) {
      const rows = list.map((n) => where(n).row);
      place = `左から${first.col}列目の、上から${Math.min(...rows)}〜${Math.max(...rows)}行目`;
    } else {
      place = `いちばん小さい${list[0]}番は上から${first.row}行目・左から${first.col}列目、いちばん大きい${list[list.length - 1]}番は上から${last.row}行目・左から${last.col}列目`;
    }
    return `${list.length}枚(${list[0]}〜${list[list.length - 1]}番): ${place}です。提出済み${count[1]}枚/作成中${count[2]}枚/未提出${count[0]}枚。`;
  }

  function show(list) {
    targets = list;
    resultEl.textContent = list.length ? describe(list) : '';
    draw();
    if (list.length) canvas.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  // ---------- 読み込み ----------
  function applyData(res) {
    const total = res.cols * res.rows;
    data = { cols: res.cols, rows: res.rows, order: res.order === 'row' ? 'row' : 'col', total };
    status = new Uint8Array(total + 1);
    (res.done || []).forEach((n) => { if (n >= 1 && n <= total) status[n] = 1; });
    (res.tried || []).forEach((n) => { if (n >= 1 && n <= total && status[n] !== 1) status[n] = 2; });
    const done = (res.done || []).filter((n) => n >= 1 && n <= total).length;
    const tried = (res.tried || []).filter((n) => n >= 1 && n <= total && status[n] === 2).length;
    const pct = Math.round((done / total) * 1000) / 10;
    summaryEl.replaceChildren(
      `提出済み ${done} / ${total}枚(${pct}%)・作成中 ${tried}枚`,
      ' ',
      el('button', { type: 'button', class: 'overview-refresh', onclick: load }, '更新'));
    canvas.hidden = false;
    // 更新したときは、強調している場所を残して、状態の表示だけ最新にする
    resultEl.textContent = targets.length ? describe(targets) : '';
    draw();
  }

  async function load() {
    try {
      const res = await fetch(PROGRESS_URL);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (!Number.isInteger(json.cols) || !Number.isInteger(json.rows) || json.cols < 1 || json.rows < 1) throw new Error('bad data');
      applyData(json);
    } catch (error) {
      summaryEl.replaceChildren(
        '読み込めませんでした。しばらくしてから、もう一度開いてください。',
        ' ',
        el('button', { type: 'button', class: 'overview-refresh', onclick: load }, 'もう一度'));
    }
  }

  // ---------- 操作 ----------
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!data) { resultEl.textContent = 'マップを読み込み中です。少し待ってから、もう一度押してください。'; return; }
    const parsed = parseNumbers(input.value);
    if (parsed.error) { targets = []; resultEl.textContent = parsed.error; draw(); return; }
    show(parsed.list);
  });
  clearBtn.addEventListener('click', () => { input.value = ''; show([]); });

  canvas.addEventListener('click', (event) => {
    if (!data) return;
    const r = canvas.getBoundingClientRect();
    const x = Math.floor(((event.clientX - r.left) / r.width) * data.cols);
    const y = Math.floor(((event.clientY - r.top) / r.height) * data.rows);
    if (x < 0 || y < 0 || x >= data.cols || y >= data.rows) return;
    const n = numberAt(x, y);
    input.value = String(n);
    show([n]);
  });

  let queued = false;
  function redrawSoon() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; draw(); });
  }
  if (window.ResizeObserver) new ResizeObserver(redrawSoon).observe(wrap);
  else window.addEventListener('resize', redrawSoon);

  load();
})();

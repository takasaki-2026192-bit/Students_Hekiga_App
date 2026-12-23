// ============================================================
// 生徒側: クラス別の提出ランキングと、期限を過ぎた未提出者(学籍番号)の表示
// ・名前は扱いません。学籍番号だけを表示します。
// ・未提出者は、提出期限の「翌日」から表示されます(期限前は表示されません)。
// ============================================================
(function () {
  const OVERVIEW_URL = 'https://takataka.msep.jp/tk17/get_submission_overview';

  const summaryEl = document.getElementById('overviewSummary');
  const rankingEl = document.getElementById('rankingList');
  const noteEl = document.getElementById('unsubmittedNote');
  const listEl = document.getElementById('unsubmittedList');
  if (!summaryEl || !rankingEl || !noteEl || !listEl) return;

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

  function formatDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    return m ? `${m[1]}年${Number(m[2])}月${Number(m[3])}日` : '';
  }

  // ---------- クラス別ランキング ----------
  function renderRanking(data) {
    const classes = [...(data.classes || [])].sort((a, b) =>
      b.rate - a.rate || b.tiles_done - a.tiles_done || a.grade - b.grade || a.class - b.class);
    if (!classes.length) {
      summaryEl.textContent = 'まだ割り当てが登録されていません。';
      rankingEl.replaceChildren();
      return;
    }
    const t = data.totals;
    const overall = t.tiles ? Math.round((t.tiles_done / t.tiles) * 1000) / 10 : 0;
    summaryEl.replaceChildren(
      `全体の提出率 ${overall}%(完了 ${t.students_done}/${t.students}人)`,
      ' ',
      el('button', { type: 'button', class: 'overview-refresh', onclick: load }, '更新'));
    let rank = 0, prevRate = null;
    rankingEl.replaceChildren(...classes.map((c, i) => {
      if (c.rate !== prevRate) { rank = i + 1; prevRate = c.rate; }   // 同じ提出率は、同じ順位
      return el('li', { class: `rank-row grade-${c.grade}${rank <= 3 ? ` top-${rank}` : ''}` },
        el('span', { class: 'rank-badge' }, String(rank)),
        el('span', { class: 'rank-name' }, `${c.grade}年${c.class}組`),
        el('span', { class: 'rank-bar', 'aria-hidden': 'true' }, el('span', { class: 'rank-fill', style: `width: ${Math.min(100, c.rate)}%` })),
        el('span', { class: 'rank-rate' }, `${c.rate}%`),
        el('span', { class: 'rank-people' }, `完了 ${c.students_done}/${c.students}人`));
    }));
  }

  // ---------- 期限を過ぎた未提出者 ----------
  function renderUnsubmitted(data) {
    listEl.replaceChildren();
    const when = formatDate(data.deadline);
    if (!data.deadline) { noteEl.textContent = '提出期限が設定されていません。'; return; }
    if (!data.deadline_passed) {
      noteEl.textContent = `提出期限(${when})を過ぎると、ここに、未提出の人の学籍番号が表示されます。`;
      return;
    }
    const people = data.unsubmitted || [];
    if (!people.length) { noteEl.textContent = '提出期限を過ぎた未提出者はいません。'; return; }
    noteEl.textContent = `提出期限(${when})を過ぎても、未提出の人が ${people.length} 人います。番号の下は、未提出の回です。`;
    const byGrade = new Map();
    people.forEach((p) => {
      const g = p.student_number[0];
      if (!byGrade.has(g)) byGrade.set(g, []);
      byGrade.get(g).push(p);
    });
    let first = true;
    [...byGrade.keys()].sort().forEach((g) => {
      const items = byGrade.get(g);
      const details = el('details', first ? { open: '' } : null,
        el('summary', null, `${g}年生(${items.length}人)`),
        el('ul', { class: `student-list grade-${g}` }, items.map((p) => {
          const nths = p.missing.map((m) => m.nth);
          const label = p.total > 1 ? `第${nths.join('・')}回` : '未提出';
          const nos = p.missing.map((m) => m.no).join('、');
          return el('li', { title: `全${p.total}回のうち、未提出は ${nths.length} 回(壁画番号 ${nos})` },
            el('span', { class: 'sn' }, p.student_number),
            el('span', { class: 'nth' }, label));
        })));
      listEl.append(details);
      first = false;
    });
  }

  async function load() {
    try {
      const res = await fetch(OVERVIEW_URL);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      renderRanking(data);
      renderUnsubmitted(data);
    } catch (error) {
      summaryEl.textContent = '読み込めませんでした。しばらくしてから、もう一度開いてください。';
      noteEl.textContent = '読み込めませんでした。';
      rankingEl.replaceChildren();
      listEl.replaceChildren();
    }
  }

  load();
})();

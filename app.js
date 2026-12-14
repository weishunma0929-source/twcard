'use strict';
/* 盤勢卡片:網頁只負責顯示。所有預測數字都由私人的計算程式算好放在資料庫,
   盤中即時範圍由伺服器端的 quote 程式回傳,這裡沒有任何預測公式。 */

const CFG = window.TWCARD || {};
const DEMO = !CFG.SUPABASE_URL || new URLSearchParams(location.search).has('demo');
const HASH_TYPE = new URLSearchParams(location.hash.slice(1)).get('type');   // 邀請 / 重設密碼連結
const ORDER = ['2330', '3711', '0050', '00981A'];
let sb = null, USER = null;
let CARDS = [], BARS = {}, SCORES = [], Q = {}, TX = [], STOPS = {}, CUR = 0, RANGE = 66;

/* ---------- 小工具 ---------- */
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clean = v => typeof v === 'string' ? esc(v) : Array.isArray(v) ? v.map(clean) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x)])) : v;
const twNow = () => new Date(Date.now() + 8 * 3600e3);
const TODAY = () => twNow().toISOString().slice(0, 10);
const md = d => d.slice(5).replace('-', '/');
const WD = '日一二三四五六', wd = d => WD[new Date(d + 'T00:00:00Z').getUTCDay()];
const fmt = n => Math.round(n).toLocaleString('zh-TW');
const sg = n => (n > 0 ? '+' : '') + n;
const pf = x => (x > 0 ? '+' : '') + (+x).toFixed(1) + '%';
const pct = (a, b) => (a / b - 1) * 100;
const px = v => v == null || isNaN(v) ? '-' : String(+(+v).toFixed(2));
const cls = v => String(v).trim().startsWith('-') ? 'dn' : 'up';
const tb = (a, c) => '<table>' + a.map(r => `<tr><td class="k">${r[0]}</td><td>${r[1]}</td>${c ? `<td class="${r[2] === '已成交' ? 'ok' : 'sub'}" style="width:56px">${r[2]}</td>` : ''}</tr>`).join('') + '</table>';
const det = (t, b) => `<details><summary>${t}</summary><div class="dd">${b}</div></details>`;
const ul = a => '<ul>' + a.map(x => `<li>${x}</li>`).join('') + '</ul>';
const cell = (l, v, sub) => `<div class="cell"><div class="l">${l}</div><div class="v ${sub ? cls(sub) : ''}">${v}${sub ? `<small>${sub}</small>` : ''}</div></div>`;
const sec = (icon, title, time, body, live) => `<section class="sec glass"><div class="sh"><span class="ic">${icon}</span><b>${title}</b>${time ? `<span class="t ${live ? 'live' : ''}">${time}</span>` : ''}</div>${body}</section>`;
const IC = {
  sun: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v2M5.6 7.6 4.2 6.2M18.4 7.6l1.4-1.4M3 15h18M7 15a5 5 0 0 1 10 0M5 19h14"/></svg>',
  live: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12h4l3-8 4 16 3-8h4"/></svg>',
  moon: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>',
  bag: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="7" width="18" height="13" rx="2.5"/><path d="M9 7V5h6v2"/></svg>',
  plus: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>',
  chart: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 19V9M12 19V5M19 19v-7"/></svg>',
  gear: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/></svg>',
  user: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
};

/* ---------- 資料存取(示範模式用本機檔案與瀏覽器儲存) ---------- */
const local = {
  get: (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } },
};
const getJSON = p => fetch(p, { cache: 'no-store' }).then(r => r.ok ? r.json() : null).catch(() => null);
function must({ data, error }) { if (error) throw error; return data; }

const API = {
  async cards() {
    const rows = DEMO ? (await getJSON('demo/cards.json')) || [] : must(await sb.from('cards').select('data'));
    return rows.map(r => clean(r.data)).sort((a, b) => (ORDER.indexOf(a.id) + 1 || 99) - (ORDER.indexOf(b.id) + 1 || 99));
  },
  async bars() {
    const rows = DEMO ? (await getJSON('demo/bars.json')) || [] : must(await sb.from('bars').select('stock_id,data'));
    return Object.fromEntries(rows.map(r => [r.stock_id, r.data]));
  },
  async scores() {
    return DEMO ? (await getJSON('demo/scores.json')) || [] : must(await sb.from('scores').select('trade_date,stock_id,data').order('trade_date', { ascending: false }).limit(500));
  },
  async quote() {
    if (DEMO) return null;
    const { data, error } = await sb.functions.invoke('quote');
    if (error) throw error;
    return data;
  },
  async trades() {
    if (DEMO) return local.get('twcard.demo.tx', []);
    return must(await sb.from('trades').select('id,stock_id,side,shares,price,trade_date').order('trade_date').order('id'))
      .map(r => ({ key: r.id, id: r.stock_id, side: r.side, shares: r.shares, price: +r.price, date: r.trade_date }));
  },
  async addTrade(t) {
    if (DEMO) { const a = local.get('twcard.demo.tx', []); a.push({ ...t, key: Date.now() }); return local.set('twcard.demo.tx', a); }
    must(await sb.from('trades').insert({ stock_id: t.id, side: t.side, shares: t.shares, price: t.price, trade_date: t.date }));
  },
  async delTrade(key) {
    if (DEMO) return local.set('twcard.demo.tx', local.get('twcard.demo.tx', []).filter(t => t.key !== key));
    must(await sb.from('trades').delete().eq('id', key));
  },
  async stops() {
    if (DEMO) return local.get('twcard.demo.stop', {});
    return Object.fromEntries(must(await sb.from('stops').select('stock_id,price')).map(r => [r.stock_id, +r.price]));
  },
  async setStop(id, price) {
    if (DEMO) { const s = local.get('twcard.demo.stop', {}); if (price) s[id] = price; else delete s[id]; return local.set('twcard.demo.stop', s); }
    if (price) must(await sb.from('stops').upsert({ user_id: USER.id, stock_id: id, price }, { onConflict: 'user_id,stock_id' }));
    else must(await sb.from('stops').delete().eq('stock_id', id));
  },
  async clearAll() {
    if (DEMO) { local.set('twcard.demo.tx', []); return local.set('twcard.demo.stop', {}); }
    must(await sb.from('trades').delete().eq('user_id', USER.id));
    must(await sb.from('stops').delete().eq('user_id', USER.id));
  },
};

/* ---------- 目前價格:即時報價 > 盤中快照 > 收盤 > 昨收 ---------- */
const card = id => CARDS.find(c => c.id === id);
const level = (c, k) => { const l = (c.mid.levels || []).find(x => x[0] === k); return l ? +l[1] : NaN; };
const liveQ = c => { const q = Q[c.id]; return q && q.date === c.date && c.mid.openSet && c.post.status !== 'done' ? q : null; };
// 最上面的價格:有即時報價就一律用即時價(盤前、盤中、收盤後都是)
function cur(c) {
  const q = Q[c.id], m = c.mid;
  if (q && q.price > 0) return { now: q.price, chg: q.chg, t: (q.time || '').slice(0, 5) + ' 即時', live: true };
  if (c.post.status === 'done') return { now: c.post.close, chg: c.post.ret, t: '收盤' };
  if (m.status === 'live') return { now: m.now, chg: m.nowP, t: m.t };
  return { now: c.pc, chg: 0, t: '尚未開盤' };
}
const lbl = (c, v) => v === level(c, '跌停') ? `${px(v)}(跌停)` : v === level(c, '漲停') ? `${px(v)}(漲停)` : px(v);
const rg = (c, a) => `${lbl(c, a[0])}–${lbl(c, a[1])}`;

/* ---------- 卡片 ---------- */
const bars = bk => { const mx = Math.max(...bk.map(b => b[2]), 1); return bk.map(b => { const u = b[0].startsWith('漲'); return `<div class="bar"><span class="${u ? 'up' : 'dn'}">${b[0]}</span><div class="tr"><i style="width:${b[2] / mx * 100}%;background:${u ? 'rgba(255,107,107,.6)' : 'rgba(61,220,132,.6)'}"></i></div><span>${b[2]}%</span></div><div class="rg">${b[1]}</div>`; }).join(''); };
function ladder(c, L) {
  const lo0 = Math.min(...L.map(x => x[2]), c.pc), hi0 = Math.max(...L.map(x => x[3]), c.pc), pad = (hi0 - lo0) * .06 || 1, lo = lo0 - pad, hi = hi0 + pad, X = v => (v - lo) / (hi - lo) * 100;
  return L.map(l => `<div class="lad"><span class="sub" style="font-size:12px">${l[0]}</span><div class="tr"><i style="left:${X(l[2])}%;width:${X(l[3]) - X(l[2])}%"></i><b style="left:${X(l[1])}%"></b><u style="left:${X(c.pc)}%"></u></div></div><div class="rg">預估 ${px(l[1])},範圍 ${px(l[2])}–${px(l[3])}</div>`).join('') + '<p class="meta" style="margin-left:60px">白線=昨收;綠色帶越短代表越確定</p>';
}
const newsHTML = list => list && list.length ? '<div class="news">' + list.map(n => {
  const ok = /^https:\/\//.test(n.url), t = new Date(n.time), tt = isNaN(t) ? '' : new Date(t.getTime() + 8 * 3600e3).toISOString().slice(5, 16).replace('-', '/').replace('T', ' ');
  return `<a ${ok ? `href="${n.url}" target="_blank" rel="noopener noreferrer"` : ''}><div style="font-size:14px">${n.title}${ok ? ' ↗' : ''}</div><div class="meta" style="margin:2px 0 0">${n.source} · ${tt}</div></a>`;
}).join('') + '</div>' : '<span class="sub">最近 24 小時沒有相關新聞</span>';

function renderCard() {
  const c = CARDS[CUR]; if (!c) { $('app').innerHTML = sec(IC.sun, '還沒有資料', '', '<p class="wait">計算程式第一次執行後就會出現(每個交易日 08:30)。</p>'); return; }
  const openDet = [...$('app').querySelectorAll('details')].map(d => d.open);
  const R = c.pre, M = c.mid, P = c.post, q = liveQ(c), k = cur(c);
  const w = c.hi - c.lo || 1, X = v => Math.max(0, Math.min(100, (v - c.lo) / w * 100)), xp = X(c.pc), xc = X(c.pClose), xn = X(k.now);
  let html = `
  <section class="hero glass">
    <div class="top"><span class="nm">${c.id} ${c.nm}</span><span class="pc">昨收 ${px(c.pc)}</span></div>
    <div class="verdict">${c.pUp < 50 ? '<span class="pill big dn">▼ 跌</span>' : '<span class="pill big up">▲ 漲</span>'}<span class="prob">收紅機率 <b>${c.pUp}%</b></span>${c.jump ? '<span class="pill warn">⚠ 可能跳脫</span>' : ''}</div>
    <div class="now"><span class="p ${cls(k.chg)}">${px(k.now)}</span><span class="c ${cls(k.chg)}">${pf(k.chg)}</span><span class="sub" style="font-size:12px">${k.t}</span></div>${c.note ? `<p class="meta" style="color:var(--warn)">⚠ ${c.note}</p>` : ''}
    <div class="range">
      <div class="track"><i style="width:${xp}%;background:rgba(61,220,132,.45)"></i><i style="flex:1;background:rgba(255,107,107,.45)"></i></div>
      <span class="mk" style="left:${xp}%;background:#fff;width:2px"></span>
      <span class="mk" style="left:${xc}%;background:rgba(255,255,255,.55)"></span><span class="tag sub" style="left:${xc}%">預測 ${px(c.pClose)}</span>
      ${M.status !== 'wait' || P.status === 'done' || k.live ? `<span class="mk" style="left:${xn}%;background:var(--${cls(k.chg)})"></span><span class="tag b ${cls(k.chg)}" style="left:${xn}%">目前 ${px(k.now)}</span>` : ''}
    </div>
    <div class="rl"><span class="dn">極端低 ${c.loT}</span><span class="sub">白線=昨收</span><span class="up">極端高 ${c.hiT}</span></div>
  </section>
  ${sec(IC.sun, '盤前', '08:30', `<div class="grid">${cell('預估開盤', R.open[0], R.open[1])}${cell('預估收盤', R.close[0], R.close[1])}${cell('收盤範圍', R.r80)}${cell('極端範圍', R.r90)}</div>
    <p class="say">${R.say}</p><p class="meta">前一晚 ${R.us.split(' · ').map(t => `<span style="white-space:nowrap">${t}</span>`).join(' · ')}</p><p class="meta">收盤範圍約八成機率、極端範圍約九成機率</p>
    ${det('漲跌機率', bars(R.bk))}${det('跳脫原因', ul(R.why))}${det('新聞', newsHTML(R.news))}${det('外資動向', R.fx)}${det('關鍵價位', tb(R.lv))}`)}`;

  if (M.status === 'wait') html += sec(IC.live, '盤中', '09:00 開盤', '<p class="wait">開盤後顯示實際開盤價、調整後的收盤範圍與掛單價位。</p>');
  else {
    const hi = q && q.high > 0 ? Math.max(M.high, q.high) : M.high, lo = q && q.low > 0 ? Math.min(M.low, q.low) : M.low;
    const close = q ? [px(q.adj.p50), pf(pct(q.adj.p50, c.pc))] : M.close, r80 = q ? q.adj.r80 : M.r80n;
    const adj = q ? [['十次五次', rg(c, q.adj.r50)], ['十次八次', rg(c, q.adj.r80)], ['十次九次', rg(c, q.adj.r90)]] : M.adj;
    const dn = level(c, '跌停'), up = level(c, '漲停'), posi = (k.now - r80[0]) / ((r80[1] - r80[0]) || 1);
    const where = pct(k.now, dn) < 2.5 ? `目前距跌停約 ${pct(k.now, dn).toFixed(1)}%` : pct(up, k.now) < 2.5 ? `目前距漲停約 ${pct(up, k.now).toFixed(1)}%` : posi < .33 ? '目前在收盤範圍的下半' : posi > .66 ? '目前在收盤範圍的上半' : '目前在收盤範圍中間';
    const lim = M.lim.map(([s, p, pr]) => [`${s === 'buy' ? '買' : '賣'} ${px(p)}`, `約 ${pr}%`, (s === 'buy' ? lo <= p : hi >= p) ? '已成交' : '未成交']);
    const dist = [['平盤', c.pc], ['近 20 日低點', level(c, '近 20 日低點')], ['跌停', dn]].map(([n, v]) => [`距${n} ${px(v)}`, pf(pct(v, k.now))]);
    const L = q ? [...M.lad, ['現在', q.adj.p50, q.adj.r80[0], q.adj.r80[1]]] : M.lad;
    const done = P.status === 'done';
    html += sec(IC.live, '盤中', done ? '已收盤' : (q ? '● ' : '') + k.t.replace(' 即時', '') + ' 更新', `<div class="grid">${cell('開盤', M.open[0], M.open[1])}${cell('高 / 低', `${px(hi)} / ${px(lo)}`)}${done ? cell('收盤', px(P.close), pf(P.ret)) : cell('預估收盤', close[0], close[1])}${cell(done ? '最後收盤範圍' : '收盤範圍', rg(c, r80))}</div>
      <p class="say">開盤比盤前預估${M.openErr < 0 ? '低' : '高'} ${Math.abs(M.openErr).toFixed(1)}%${done ? '' : ',' + where}。</p><p class="say" style="margin-top:4px">回到平盤 <b>${M.flat}</b> · 收盤${M.dn ? '翻紅' : '翻黑'} <b>${M.flip}</b></p>
      <p class="meta">${DEMO ? '示範模式:沒有即時報價' : '開著網頁時約每 15 秒更新'} · 掛單價位開盤後固定</p>
      ${det('範圍變化', ladder(c, L))}${det('範圍明細', tb(adj))}${det('掛單', tb(lim, 1) + '<p class="meta">價位依實際開盤價計算,開盤後不再變動</p>')}${det('價位距離', tb(dist))}`, !!q);
  }

  if (P.status === 'done') {
    html += sec(IC.moon, '盤後', '13:35 / 16:30', `<p class="say" style="margin-top:0"><span class="${P.headOk ? 'ok' : 'ng'}">${P.head[0]}</span> · ${P.head[1]} · ${P.head[2]}</p>
      ${det('驗證', tb(P.res.map(r => [r[0], `<span class="${r[2] ? 'ok' : 'ng'}">${r[2] ? '✓' : '✕'}</span> ${r[1]}`])))}
      ${det('盤中結果', tb(P.mid))}${det('法人', P.inst || (c.etf ? '<span class="sub">ETF 不做法人預估</span>' : '<span class="sub">約 16:30 後公布,屆時對照盤前的外資方向預估</span>'))}
      ${det('準確度', tb(P.acc))}${det('後市', tb(P.nxt))}`);
  } else {
    html += sec(IC.moon, '盤後', '13:35', `<p class="wait">收盤後顯示今天的驗證結果。</p>${det('準確度', tb(P.acc))}${det('後市', tb(P.nxt))}`);
  }
  $('app').innerHTML = html;
  $('app').querySelectorAll('details').forEach((d, i) => { if (openDet[i]) d.open = true; });
  $('clk').innerHTML = '最後更新<br>' + k.t;
  $('day').textContent = `${md(c.date)}(${wd(c.date)})`;
  renderPicker();
}
const chg = c => { const k = cur(c); return `<span class="${cls(k.chg)}" style="font-weight:600">${pf(k.chg)}</span>`; };
function renderPicker() {
  const c = CARDS[CUR]; if (!c) return;
  $('pickLbl').innerHTML = `<b style="font-weight:600">${c.id}</b> ${c.nm}<span style="margin-left:8px;font-size:14px">${chg(c)}</span>`;
  $('pickMenu').innerHTML = CARDS.map((x, k) => `<button role="option" aria-selected="${k === CUR}" data-i="${k}" class="${k === CUR ? 'on' : ''}"><span><b style="font-weight:600">${x.id}</b> ${x.nm}</span><span>${px(cur(x).now)} ${chg(x)}</span></button>`).join('');
}
function menu(open) { $('pickMenu').hidden = !open; $('pickBtn').setAttribute('aria-expanded', open); $('pick').classList.toggle('open', open); }

/* ---------- 持股 ---------- */
function kdata(id) {
  const b = BARS[id] || { k: [] }, K = (b.k || []).slice(), c = card(id);
  if (b.last && !K.some(d => d[0] === b.last.date)) K.push([b.last.date, b.last.o, b.last.h, b.last.l, b.last.c]);
  const q = c && liveQ(c);
  if (q && !K.some(d => d[0] === q.date) && q.open > 0) K.push([q.date, q.open, q.high, q.low, q.price]);
  else if (c && c.mid.status === 'live' && !K.some(d => d[0] === c.date)) K.push([c.date, c.mid.o, c.mid.high, c.mid.low, c.mid.now]);
  return K;
}
// 手續費 0.1425% × 折扣(存在自己帳號),無條件捨去;零股每筆最低 1 元、整股最低 20 元。證交稅:股票 0.3%、ETF 0.1%
const FEE = 0.001425;
function disc() { const d = +(USER && USER.user_metadata && USER.user_metadata.fee_disc); return d > 0 && d <= 1 ? d : 1; }
const fee = (amt, sh) => amt > 0 ? Math.max(sh % 1000 ? 1 : 20, Math.floor(amt * FEE * disc())) : 0;
function pos(id) {
  const T = TX.filter(t => t.id === id).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.key - b.key);
  const c0 = card(id), tax = c0 && c0.etf ? 0.001 : 0.003;
  let q = 0, raw = 0, cost = 0, real = 0;
  T.forEach(t => {
    const amt = t.shares * t.price;
    if (t.side === 'buy') { q += t.shares; raw += amt; cost += amt + fee(amt, t.shares); }
    else { const k = q ? t.shares / q : 0, cc = cost * k; real += amt - fee(amt, t.shares) - Math.floor(amt * tax) - cc; cost -= cc; raw -= raw * k; q -= t.shares; }
  });
  // 帳面收入:現在賣掉扣掉手續費和證交稅後拿到的錢
  const net = p => { const mv = p * q; return q ? mv - fee(mv, q) - Math.floor(mv * tax) : 0; };
  return { T, q, avg: q ? raw / q : 0, cost, real, net, pl: p => net(p) - cost, be: q ? cost / (q * (1 - FEE * disc() - tax)) : 0 };
}
function pBreak(now, q, stop) {
  if (stop >= now) return '已跌破'; const pts = [[now, 100], [q[0], 50], [q[1], 25], [q[2], 10]];
  for (let k = 0; k < 3; k++) { const [a, pa] = pts[k], [b, pb] = pts[k + 1]; if (stop <= a && stop >= b) return '約 ' + Math.round(pa + (pb - pa) * (a - stop) / ((a - b) || 1)) + '%'; }
  return '低於 10%';
}
const yl = v => v < 100 ? v.toFixed(2) : String(Math.round(v));
function kchart(id, P, stop) {
  const D = kdata(id).slice(-RANGE); if (!D.length) return '<p class="sub">還沒有 K 線資料</p>';
  const W = 360, H = 230, padR = 46, padT = 22, padB = 30, cw = (W - padR) / D.length;
  const marks = P.T.filter(t => t.date >= D[0][0]);
  let lo = Math.min(...D.map(d => d[3])), hi = Math.max(...D.map(d => d[2]));
  [P.q ? P.avg : null, stop, ...marks.map(t => t.price)].forEach(v => { if (v) { lo = Math.min(lo, v); hi = Math.max(hi, v); } });
  const pad = (hi - lo) * .08 || 1; lo -= pad; hi += pad; const Y = v => padT + (hi - v) / (hi - lo) * (H - padT - padB);
  let g = '';
  for (let k = 0; k <= 3; k++) { const v = lo + (hi - lo) * k / 3, y = Y(v); g += `<line x1="0" x2="${W - padR}" y1="${y}" y2="${y}" stroke="rgba(255,255,255,.07)"/><text x="${W - padR + 4}" y="${y + 4}" font-size="10" fill="rgba(255,255,255,.45)">${yl(v)}</text>`; }
  D.forEach((d, k) => { const x = k * cw + cw / 2, up = d[4] >= d[1], col = up ? '#ff6b6b' : '#3ddc84', bw = Math.max(1.2, cw * .62);
    g += `<line x1="${x}" x2="${x}" y1="${Y(d[2])}" y2="${Y(d[3])}" stroke="${col}" stroke-width="1"/><rect x="${x - bw / 2}" y="${Math.min(Y(d[1]), Y(d[4]))}" width="${bw}" height="${Math.max(1, Math.abs(Y(d[1]) - Y(d[4])))}" fill="${col}" rx="0.5"/>`; });
  const step = Math.ceil(D.length / 4); for (let k = 0; k < D.length; k += step) g += `<text x="${k * cw + cw / 2}" y="${H - 10}" font-size="10" fill="rgba(255,255,255,.45)" text-anchor="middle">${md(D[k][0])}</text>`;
  const hl = (v, col, lab) => { const y = Y(v); g += `<line x1="0" x2="${W - padR}" y1="${y}" y2="${y}" stroke="${col}" stroke-dasharray="4 3" stroke-width="1"/><rect x="${W - padR + 1}" y="${y - 8}" width="${padR - 2}" height="16" rx="4" fill="${col}"/><text x="${W - padR / 2}" y="${y + 4}" font-size="10" fill="#000" text-anchor="middle" font-weight="600">${lab}</text>`; };
  if (P.q) hl(P.avg, 'rgba(255,255,255,.85)', yl(P.avg));
  if (stop) hl(stop, '#ffcc66', yl(stop));
  const idx = {}; D.forEach((d, k) => idx[d[0]] = k); const stack = {};
  marks.forEach(t => { let k = idx[t.date]; if (k == null) { k = D.findIndex(d => d[0] >= t.date); if (k < 0) return; }
    const x = k * cw + cw / 2, n = (stack[k + t.side] = (stack[k + t.side] || 0) + 1) - 1, buy = t.side === 'buy', col = buy ? '#ffb547' : '#5ac8fa';
    const yp = Y(t.price); g += `<circle cx="${x}" cy="${yp}" r="3.5" fill="${col}" stroke="#000" stroke-width="1"/>`;
    const ty = buy ? yp + 14 + n * 24 : yp - 14 - n * 24;
    g += `<path d="M${x} ${buy ? ty - 9 : ty + 9} l-5 ${buy ? 8 : -8} h10z" fill="${col}"/>`;
    const lab = (buy ? '買' : '賣') + fmt(t.shares), tw = lab.length * 6.4 + 8, tx = Math.min(Math.max(x - tw / 2, 0), W - padR - tw);
    g += `<rect x="${tx}" y="${buy ? ty - 1 : ty - 13}" width="${tw}" height="14" rx="4" fill="rgba(0,0,0,.75)" stroke="${col}" stroke-width=".8"/><text x="${tx + tw / 2}" y="${buy ? ty + 10 : ty - 2}" font-size="10" fill="${col}" text-anchor="middle" font-weight="600">${lab}</text>`; });
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block;overflow:visible" role="img" aria-label="${id} 日K線與買賣點">${g}</svg>`;
}

function renderHoldList() {
  const box = $('holdList'); if (!box) return;
  const openDet = [...box.querySelectorAll('details')].map(d => d.open);
  const ids = CARDS.map(c => c.id).filter(id => TX.some(t => t.id === id));
  let un = 0, re = 0; ids.forEach(id => { const P = pos(id); un += P.pl(cur(card(id)).now); re += P.real; });
  const secs = ids.map(id => {
    const c = card(id), now = cur(c).now, P = pos(id), stop = STOPS[id], pl = P.pl(now), plp = P.cost ? pl / P.cost * 100 : 0, cc = pl >= 0 ? 'up' : 'dn';
    const rows = [['持有', `${fmt(P.q)} 股`], ['成交均價 / 現價', `${P.q ? P.avg.toFixed(2) : '-'} / ${px(now)}`]];
    if (P.q) rows.push(['投資成本(含手續費)', fmt(P.cost) + ' 元'], ['帳面收入(扣賣出費用)', fmt(P.net(now)) + ' 元']);
    if (P.real) rows.push(['已實現損益', `<span class="${P.real >= 0 ? 'up' : 'dn'}">${sg(fmt(P.real))}</span>`]);
    if (P.q) {
      const q = liveQ(c), [tl, th] = c.post.status === 'done' ? [now, now] : q ? q.adj.r80 : c.today || [now, now];
      const cl = v => `<span class="${v >= 0 ? 'up' : 'dn'}">${sg(fmt(v))}</span>`;
      if (c.post.status !== 'done') rows.push(['今日收盤區間損益', `${cl(P.pl(tl))} ~ ${cl(P.pl(th))}`]);
      rows.push(['損益兩平價', P.be.toFixed(2)], P.be > now ? ['回本需漲', `+${(P.be / now * 100 - 100).toFixed(1)}%`] : ['高於兩平價', `${(now / P.be * 100 - 100).toFixed(1)}%`]);
      // 未來區間是以計算當時的價格為基準,換算到目前價格
      const k = c.q.base ? now / c.q.base : 1, sc = a => a.map(v => v * k), r = v => c.etf ? +(v).toFixed(2) : Math.round(v);
      if (stop) rows.push(['停損', `${px(stop)}(${(stop / now * 100 - 100).toFixed(1)}%)`], ['5 日跌破停損', pBreak(now, sc(c.q.d5), stop)], ['20 日跌破停損', pBreak(now, sc(c.q.d20), stop)]);
      rows.push(['5 日一半機率可達', px(r(c.q.u5 * k))], ['20 日一半機率可達', px(r(c.q.u20 * k))]);
    }
    const txl = P.T.slice().reverse().map(t => `<div class="row" style="padding:9px 0"><span><span style="color:${t.side === 'buy' ? '#ffb547' : '#5ac8fa'};font-weight:600">${t.side === 'buy' ? '買' : '賣'}</span> ${fmt(t.shares)} 股 @ ${px(t.price)}</span><span class="sub" style="font-size:13px">${md(t.date)} <button class="x" data-del="${t.key}" aria-label="刪除這筆">✕</button></span></div>`).join('');
    return `<section class="sec glass"><div class="hd"><b style="font-size:17px">${c.id} ${c.nm}</b><span class="sub" style="font-size:13px">${P.q ? '未實現' : ''}</span></div>
      ${P.q ? `<div class="big ${cc}">${sg(fmt(pl))} 元</div><div class="${cc}" style="font-size:14px;font-weight:600">${sg(plp.toFixed(2))}%</div>` : '<div class="sub" style="margin-top:6px">已全部賣出</div>'}
      <div style="display:flex;gap:6px;margin:14px 0 6px">${[[22, '1 月'], [66, '3 月'], [130, '6 月']].map(r => `<button class="pillbtn ${RANGE === r[0] ? 'on' : ''}" data-r="${r[0]}">${r[1]}</button>`).join('')}</div>
      ${kchart(id, P, stop)}
      <p class="meta" style="margin-top:6px"><span style="color:#ffb547">▲ 買進</span> · <span style="color:#5ac8fa">▼ 賣出</span> · 圓點為成交價 · 白線成交均價${stop ? ' · <span style="color:#ffcc66">黃線停損</span>' : ''}</p>
      <div style="margin-top:8px">${tb(rows)}</div>
      ${det('交易紀錄(' + P.T.length + ')', txl)}</section>`;
  }).join('');
  box.innerHTML = ids.length ? `<section class="sec glass"><div class="grid">${cell('未實現損益', `<span class="${un >= 0 ? 'up' : 'dn'}">${sg(fmt(un))}</span>`)}${cell('已實現損益', `<span class="${re >= 0 ? 'up' : 'dn'}">${sg(fmt(re))}</span>`)}</div><p class="meta">以最新價格計算</p></section>` + secs
    : `<section class="sec glass"><div class="empty">${IC.bag}<br>還沒有持股<br><span style="font-size:12px;color:var(--faint)">輸入買賣紀錄後,會在 K 線上標出位置</span></div></section>`;
  box.querySelectorAll('details').forEach((d, i) => { if (openDet[i]) d.open = true; });
  box.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    if (!confirm('刪除這筆紀錄?')) return;
    try { await API.delTrade(+b.dataset.del); await reloadMine(); } catch (e) { alert('刪除失敗:' + e.message); }
  });
  box.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { RANGE = +b.dataset.r; renderHoldList(); });
}
function renderHold() {
  const first = Object.values(BARS).map(b => b.k && b.k[0] && b.k[0][0]).filter(Boolean).sort()[0] || '2020-01-01';
  $('v-hold').innerHTML = '<div id="holdList"></div>' + sec(IC.plus, '新增買賣', '', `<form id="hf" class="fm">
    <div style="grid-column:1/-1;display:flex;gap:8px" id="side"><button type="button" class="pillbtn on" data-s="buy" style="flex:1">買進</button><button type="button" class="pillbtn" data-s="sell" style="flex:1">賣出</button></div>
    <label>股票<select name="id">${CARDS.map(c => `<option value="${c.id}">${c.id} ${c.nm}</option>`).join('')}</select></label>
    <label>股數<input name="shares" type="number" inputmode="numeric" min="1" step="1" required placeholder="例:1500"></label>
    <label>成交價<input name="price" type="number" inputmode="decimal" step="any" min="0.01" required placeholder="例:2050"></label>
    <label>日期<input name="date" type="date" required value="${TODAY()}" min="${first}" max="${TODAY()}"></label>
    <label style="grid-column:1/-1">停損價(可不填,會套用到這檔)<input name="stop" type="number" inputmode="decimal" step="any" min="0.01" placeholder="例:1900"></label>
    <div style="grid-column:1/-1"><button class="btn" type="submit">加入</button></div></form>
    <p class="meta">${DEMO ? '示範模式:資料只存在這個瀏覽器' : '存在你的帳號裡,只有你自己看得到'}</p>`);
  let side = 'buy';
  $('side').onclick = e => { const b = e.target.closest('button'); if (!b) return; side = b.dataset.s; $('side').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); };
  $('hf').onsubmit = async e => {
    e.preventDefault(); const f = new FormData(e.target), id = f.get('id'), sh = +f.get('shares'), pr = +f.get('price'), date = f.get('date');
    if (!(sh > 0 && Number.isInteger(sh)) || !(pr > 0)) { alert('股數要是正整數、成交價要大於 0'); return; }
    if (side === 'sell') { const P = pos(id); if (sh > P.q) { alert(`目前只持有 ${fmt(P.q)} 股,不能賣出 ${fmt(sh)} 股`); return; } }
    const day = kdata(id).find(d => d[0] === date);
    if (!day) { if (!confirm(`${date} 不是交易日(或還沒有資料),確定要加入嗎?`)) return; }
    else if (pr < day[3] || pr > day[2]) { if (!confirm(`那天的價格在 ${px(day[3])} ~ ${px(day[2])} 之間,${pr} 不在範圍內,確定要加入嗎?`)) return; }
    const btn = e.target.querySelector('[type=submit]'); btn.disabled = true;
    try {
      await API.addTrade({ id, side, shares: sh, price: pr, date });
      if (f.get('stop')) await API.setStop(id, +f.get('stop'));
      e.target.reset(); e.target.date.value = TODAY(); await reloadMine();
    } catch (err) { alert('儲存失敗:' + err.message); } finally { btn.disabled = false; }
  };
  renderHoldList();
}

/* ---------- 驗證 ---------- */
function renderScore() {
  const S = SCORES, n = S.length, cnt = k => S.filter(s => s.data[k]).length;
  const oe = n ? (S.reduce((a, s) => a + Math.abs(s.data.oe), 0) / n).toFixed(1) + '%' : '-';
  const days = [...new Set(S.map(s => s.trade_date))];
  const per = CARDS.map(c => { const r = S.filter(s => s.stock_id === c.id), m = r.length; return [`${c.id} ${c.nm}`, m ? `方向 ${r.filter(s => s.data.dir).length}/${m} · 範圍 ${r.filter(s => s.data.r80).length}/${m}` : '-']; });
  const mk = v => v ? '<span class="ok">✓</span>' : '<span class="ng">✕</span>';
  $('v-score').innerHTML = sec(IC.chart, '累積', `${days.length} 個交易日`, `<div class="score">${cell('方向正確', n ? `${cnt('dir')} / ${n}` : '-')}${cell('在範圍內', n ? `${cnt('r80')} / ${n}` : '-')}${cell('開盤誤差', oe)}</div>
      <p class="meta">「在範圍內」用盤前的收盤範圍(約八成機率)。天數越多越有參考價值。</p>${n ? tb(per) : ''}`) +
    sec(IC.moon, '每日', '', days.length ? days.slice(0, 20).map(d => `<div class="row" style="font-weight:600"><span>${md(d)}(${wd(d)})</span></div>` +
      S.filter(s => s.trade_date === d).sort((a, b) => ORDER.indexOf(a.stock_id) - ORDER.indexOf(b.stock_id)).map(s => { const c = card(s.stock_id); return `<div class="row"><span>${esc(s.stock_id)} ${c ? c.nm : ''}</span><span style="font-size:13px">方向 ${mk(s.data.dir)} 範圍 ${mk(s.data.r80)} 開盤 ${sg(s.data.oe)}%</span></div>`; }).join('')).join('') : '<p class="wait">第一個交易日收盤後開始累積。</p>') +
    sec(IC.chart, '長期回測', '', CARDS.map(c => `<p style="margin:4px 0 0;font-weight:600">${c.id} ${c.nm}</p>${tb(c.post.acc)}`).join(''));
}

/* ---------- 設定 ---------- */
function download(name, text, type) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
function renderSet() {
  $('v-set').innerHTML =
    sec(IC.user, '帳號', '', DEMO ? '<p class="wait">示範模式(還沒連上資料庫)</p>' : `<div class="row"><span>登入帳號</span><span class="sub">${esc(USER.email || '')}</span></div>
      <form id="pwf" class="fm" style="grid-template-columns:1fr auto;margin-top:10px"><input name="pw" type="password" autocomplete="new-password" minlength="10" required placeholder="新密碼(至少 10 字)"><button class="btn" style="width:auto;padding:0 18px">更改</button></form>
      <button class="btn ghost" id="logout" style="margin-top:12px">登出</button>`) +
    sec(IC.bag, '手續費', '', `<form id="feef" class="fm" style="grid-template-columns:1fr auto"><input name="d" type="number" inputmode="decimal" step="0.01" min="0.1" max="10" required placeholder="例如 3.5" value="${disc() < 1 ? +(disc() * 10).toFixed(2) : ''}"><button class="btn" style="width:auto;padding:0 18px">儲存</button></form>
      <p class="meta">輸入券商手續費折數(3.5 折就填 3.5)。${disc() < 1 ? '目前:' + +(disc() * 10).toFixed(2) + ' 折' : '還沒設定,先用原價 0.1425% 計算'}。零股每筆最低 1 元、整股最低 20 元,賣出另扣證交稅(股票 0.3%、ETF 0.1%)。</p>`) +
    sec(IC.bag, '備份', '', `<p class="say" style="margin:0 0 10px;font-size:13px;color:var(--sub)">免費方案沒有自動備份,建議偶爾匯出一次。</p>
      <div class="grid"><button class="btn" id="expCsv">匯出持股(Excel)</button><button class="btn ghost" id="expJson">匯出完整備份</button></div>`) +
    sec(IC.gear, '追蹤股票', '', `${CARDS.map(c => `<span class="chip">${c.id} ${c.nm}</span>`).join('')}<p class="meta">新增股票需要先跑過歷史驗證,才會顯示預測</p>`) +
    sec(IC.live, '更新時間', '', [['盤前分析', '08:30'], ['開盤後重估', '09:05'], ['盤中', '開著網頁約每 15 秒'], ['收盤結果', '13:35'], ['法人買賣超', '16:30']].map(r => `<div class="row"><span>${r[0]}</span><span class="sub">${r[1]}</span></div>`).join('')) +
    sec(IC.sun, '顯示', '', `<div class="row"><span>漲跌顏色</span><span class="sub">紅漲綠跌</span></div><div class="row"><span>背景</span><span class="sub">純黑</span></div><div class="row"><span>持股單位</span><span class="sub">股</span></div>`) +
    sec(IC.chart, '資料來源', '', `<p class="say" style="margin:0;font-size:13px;color:var(--sub)">證交所(盤中即時報價)、FinMind(股價、法人、營收)、Yahoo Finance(ADR、費半)、期交所(台指期夜盤)、新聞標題(Google 新聞、中央社)</p>`) +
    `<button class="btn danger" id="clr" style="margin-bottom:14px">清除所有持股資料</button>`;
  const rows = () => TX.slice().sort((a, b) => a.date < b.date ? -1 : 1);
  $('expCsv').onclick = () => download(`持股紀錄_${TODAY()}.csv`, '﻿日期,股票,買賣,股數,成交價\n' + rows().map(t => [t.date, t.id, t.side === 'buy' ? '買進' : '賣出', t.shares, t.price].join(',')).join('\n') + '\n\n停損\n' + Object.entries(STOPS).map(([k, v]) => `${k},${v}`).join('\n'), 'text/csv');
  $('expJson').onclick = () => download(`twcard_backup_${TODAY()}.json`, JSON.stringify({ exported: new Date().toISOString(), trades: rows().map(({ key, ...t }) => t), stops: STOPS }, null, 1), 'application/json');
  $('clr').onclick = async () => {
    if (!confirm('會刪除你帳號裡所有買賣紀錄和停損價,刪除後無法復原。建議先按「匯出完整備份」。確定刪除?')) return;
    try { await API.clearAll(); await reloadMine(); alert('已清除'); } catch (e) { alert('清除失敗:' + e.message); }
  };
  $('feef').onsubmit = async e => {
    e.preventDefault(); const v = +e.target.d.value; if (!(v > 0 && v <= 10)) return alert('請輸入 0.1 到 10 之間的折數');
    const d = +(v / 10).toFixed(4);
    if (DEMO) USER.user_metadata = { ...(USER.user_metadata || {}), fee_disc: d };
    else { const { data, error } = await sb.auth.updateUser({ data: { fee_disc: d } }); if (error) return alert('儲存失敗:' + error.message); USER = data.user; }
    renderSet(); renderHoldList();
  };
  if (!DEMO) {
    $('logout').onclick = () => sb.auth.signOut();
    $('pwf').onsubmit = async e => { e.preventDefault(); const { error } = await sb.auth.updateUser({ password: e.target.pw.value }); alert(error ? '更改失敗:' + error.message : '密碼已更改'); if (!error) e.target.reset(); };
  }
}

/* ---------- 載入與更新 ---------- */
async function reloadShared() {
  try {
    [CARDS, BARS, SCORES] = await Promise.all([API.cards(), API.bars(), API.scores()]);
    if (CUR >= CARDS.length) CUR = 0;
    renderCard(); renderHoldList(); renderScore();
  } catch (e) { console.error(e); }
}
async function reloadMine() { [TX, STOPS] = await Promise.all([API.trades(), API.stops()]); renderHoldList(); }
const marketOpen = () => { const t = twNow(), d = t.getUTCDay(), m = t.getUTCHours() * 60 + t.getUTCMinutes(); return d > 0 && d < 6 && m >= 510 && m <= 815; };
async function pullQuote(force) {
  if (DEMO || document.hidden || (!force && !marketOpen())) return;
  try {
    const d = await API.quote(); if (!(d && d.quotes)) return;
    Q = d.quotes;
    // 已開盤但盤中格還是「等待開盤」:伺服器剛補開,重新讀卡片
    if (CARDS.some(c => c.mid.status === 'wait' && Q[c.id] && Q[c.id].open > 0 && Q[c.id].date === c.date)) await reloadShared();
    else { renderCard(); renderHoldList(); }
  } catch (e) { console.warn('即時報價失敗', e); }
}

async function showMain() {
  $('login').hidden = true; $('main').hidden = false;
  $('pickBtn').onclick = e => { e.stopPropagation(); menu($('pickMenu').hidden); };
  $('pickMenu').onclick = e => { const b = e.target.closest('button'); if (!b) return; CUR = +b.dataset.i; renderCard(); menu(false); };
  document.addEventListener('click', e => { if (!e.target.closest('#pick')) menu(false); });
  const tabs = $('tabs');
  tabs.onclick = e => { const b = e.target.closest('button'); if (!b) return;
    tabs.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.id === 'v-' + b.dataset.v));
    $('ttl').textContent = b.dataset.t; window.scrollTo(0, 0); };
  $('app').innerHTML = '<p class="wait">載入中…</p>';
  try { [CARDS, BARS, SCORES, TX, STOPS] = await Promise.all([API.cards(), API.bars(), API.scores(), API.trades(), API.stops()]); }
  catch (e) { $('app').innerHTML = sec(IC.sun, '載入失敗', '', `<p class="wait">${esc(e.message || e)}</p>`); return; }
  renderCard(); renderHold(); renderScore(); renderSet();
  pullQuote(true);
  setInterval(() => pullQuote(), 15000);
  setInterval(() => { if (!document.hidden) reloadShared(); }, 5 * 60e3);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { reloadShared(); pullQuote(); } });
}

function showLogin(msg) {
  $('main').hidden = true; $('login').hidden = false;
  $('login').innerHTML = `<div class="login glass"><h2>盤勢卡片</h2><p class="sub" style="margin:0 0 16px">請登入</p>
    <form id="lf" class="fm"><label>Email<input name="email" type="email" autocomplete="username" required></label>
    <label>密碼<input name="pw" type="password" autocomplete="current-password" required></label><button class="btn">登入</button></form>
    <button class="linkbtn" id="forgot">忘記密碼 / 設定密碼</button><p class="msg ${msg ? 'ok' : ''}" id="lmsg">${msg || ''}</p></div>`;
  const say = (t, ok) => { $('lmsg').textContent = t; $('lmsg').className = 'msg ' + (ok ? 'ok' : 'err'); };
  $('lf').onsubmit = async e => {
    e.preventDefault(); const btn = e.target.querySelector('button'); btn.disabled = true; say('');
    const { data, error } = await sb.auth.signInWithPassword({ email: e.target.email.value.trim(), password: e.target.pw.value });
    btn.disabled = false;
    if (error) return say('帳號或密碼不正確');
    USER = data.user; showMain();
  };
  $('forgot').onclick = async () => {
    const f = $('lf').email, email = f.value.trim();
    if (!email) { f.focus(); return say('請先在上面的 Email 欄位輸入你的 Email,再按一次「忘記密碼 / 設定密碼」'); }
    $('forgot').disabled = true; say('寄送中…', true);
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    $('forgot').disabled = false;
    if (error) return say(/rate|limit|seconds/i.test(error.message) ? '寄信次數太多,請過一小時再試' : '寄送失敗:' + error.message);
    say('已寄出。請到信箱(也看垃圾郵件)點信裡的連結,就會出現設定密碼畫面', true);
  };
}
function showSetPw() {
  $('main').hidden = true; $('login').hidden = false;
  $('login').innerHTML = `<div class="login glass"><h2>設定密碼</h2><p class="sub" style="margin:0 0 16px">${esc(USER && USER.email || '')}</p>
    <form id="sf" class="fm"><label>新密碼(至少 10 字)<input name="a" type="password" autocomplete="new-password" minlength="10" required></label>
    <label>再輸入一次<input name="b" type="password" autocomplete="new-password" minlength="10" required></label><button class="btn">儲存</button></form><p class="msg err" id="smsg"></p></div>`;
  $('sf').onsubmit = async e => {
    e.preventDefault(); const a = e.target.a.value;
    if (a !== e.target.b.value) return $('smsg').textContent = '兩次輸入不一樣';
    const { error } = await sb.auth.updateUser({ password: a });
    if (error) return $('smsg').textContent = '儲存失敗:' + error.message;
    history.replaceState(null, '', location.pathname); showMain();
  };
}

(async function boot() {
  if (DEMO) { USER = { email: 'demo' }; return showMain(); }
  sb = supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  sb.auth.onAuthStateChange((ev, session) => {
    if (ev === 'PASSWORD_RECOVERY') { USER = session && session.user; showSetPw(); }
    else if (ev === 'SIGNED_OUT') location.reload();
  });
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return showLogin();
  USER = session.user;
  if (HASH_TYPE === 'invite' || HASH_TYPE === 'recovery') return showSetPw();
  showMain();
})();

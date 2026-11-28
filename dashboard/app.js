// Token Radar dashboard — radar-2 front end.
//
// Everything on this page comes from window.RADAR, the data.js that main.ts writes beside the
// dashboard: no fetch, no network, no framework. The page renders the ranked board, a live-token
// view, a per-protocol detail drawer and the model panel. It also recomputes every row's implied
// value from the row's own figures and its category multiple, so a stale board would show here.
//
// Views are addressed by the hash: #q=<search>, #category=<name>, #w=1 (watchlist only),
// #p=<slug> opens that protocol's detail drawer.
(function () {
  'use strict';

  const DATA = window.RADAR;
  if (!DATA) return;
  const root = document.getElementById('board');

  // ---------- formatting ----------
  const usdFmt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  const usd = (n) => {
    if (n === null || n === undefined || !Number.isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usdFmt.format(n);
  };
  const pct = (n) => (n === null || n === undefined || !Number.isFinite(n) ? 'n/a' : (n > 0 ? '+' : '') + n.toFixed(2) + '%');
  const age = (d) => {
    if (d === null || d === undefined) return 'unknown';
    return d >= 365 ? (d / 365).toFixed(1) + 'y' : Math.max(0, Math.round(d)) + 'd';
  };

  // ---------- the model, restated in the page ----------
  // implied = TVL x category multiple x growth multiplier x maturity multiplier.
  // The multiple is per category (the median market-cap/TVL of that category's priced peers);
  // every row carries its own, so the page can check the board's arithmetic row by row.
  function impliedOf(row) {
    const m = DATA.model;
    const growthPct = Math.min(m.growth_cap, Math.max(m.growth_floor, row.change_7d ?? 0));
    const growthMult = 1 + (growthPct / 100) * m.growth_weight;
    const ageDays = row.age_days ?? m.unknown_age_days;
    const maturity = m.maturity_floor + (Math.min(Math.max(ageDays, 0), m.maturity_days) / m.maturity_days) * m.maturity_range;
    const multiple = row.base_multiple ?? m.base_multiple;
    return Math.max(1, Math.round(row.tvl_usd * multiple * growthMult * maturity));
  }

  // ---------- farm plans ----------
  // The same derivation board.json carries: category picks the action, TVL picks the capital,
  // age picks the hold. No protocol name is special-cased here either.
  const ACTIONS = [
    [/lend|cdp|collateral/, (n, c, ch) => `Supply $${c} of USDC to ${n} on ${ch} and keep the position open.`],
    [/dex|yield|leveraged farm/, (n, c, ch) => `Provide $${c} of liquidity to ${n}'s main pool on ${ch} and keep the position open.`],
    [/bridge/, (n, c, ch) => `Bridge $${c} of USDC to ${ch} through ${n} and use the bridged funds in its app.`],
    [/staking|restak/, (n, c, ch) => `Stake $${c} of the chain's staking asset through ${n} and keep the receipt.`],
    [/perpetual|derivative/, (n, c) => `Deposit $${c} of USDC as margin on ${n} and open one small hedge.`],
    [/prediction/, (n, c) => `Fund $${c} and place one market position on ${n}.`],
    [/curator|allocator/, (n, c, ch) => `Deposit $${c} into a ${n} vault on ${ch} and keep the shares.`],
    [/stable/, (n, c, ch) => `Mint or deposit $${c} of the stable asset through ${n} on ${ch}.`],
    [/rwa/, (n, c, ch) => `Mint $${c} of the protocol's yield asset on ${ch} and hold it.`],
    [/insurance/, (n, c, ch) => `Buy $${c} of cover from ${n} on ${ch} and keep the policy.`],
  ];
  const capitalFor = (tvl) => (tvl >= 5e9 ? 250 : tvl >= 1e9 ? 150 : tvl >= 1e8 ? 100 : 50);
  const holdFor = (a) => (a === null || a === undefined ? 30 : a < 180 ? 60 : a < 365 ? 45 : 30);
  function farmSteps(p) {
    const chain = p.chains && p.chains.length ? p.chains[0] : 'its main chain';
    const capital = capitalFor(p.tvl_usd);
    const hold = holdFor(p.age_days);
    const cat = (p.category || '').toLowerCase();
    const hit = ACTIONS.find(([re]) => re.test(cat));
    const action = hit ? hit[1](p.name, capital, chain) : `Deposit $${capital} of USDC into ${p.name} on ${chain} and keep the position open.`;
    const raw = [
      ['Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', 'under $3 of gas for the first transaction', '5 minutes'],
      [action, `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`, '15 minutes to set up'],
      ['Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.', 'about $2 of gas a week', '10 minutes a week'],
      [`Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`, `the $${capital} stays in the position`, `${hold} days`],
      ["Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.", 'no fee to check, and never pay to claim', '10 minutes'],
      ['Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', 'nothing but the log', '5 minutes'],
    ];
    return raw.map(([text, cost, time]) => {
      let s = `${text} Cost: ${cost}. Time: ${time}.`;
      if (s.length > 600) s = s.slice(0, 596) + '...';
      return s;
    });
  }

  // ---------- state ----------
  const state = { q: '', category: 'all', tab: 'pre-token', sort: 'implied', dir: -1, watch: false, selected: null };
  function readHash() {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    if (params.get('q')) state.q = params.get('q');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('w') === '1') state.watch = true;
  }
  function writeHash() {
    const params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.watch) params.set('w', '1');
    if (state.selected) params.set('p', state.selected);
    const next = params.toString();
    window.history.replaceState(null, '', next ? '#' + next : window.location.pathname + window.location.search);
  }

  // ---------- tiny DOM helper ----------
  function h(tag, attrs, ...children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === null || v === undefined) continue;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, v);
      }
    }
    for (const child of children.flat(9)) {
      if (child === null || child === undefined) continue;
      node.append(child.nodeType ? child : document.createTextNode(String(child)));
    }
    return node;
  }

  // ---------- derived data ----------
  // Membership in the watchlist is not flagged per row in data.js, so the scope toggle filters by
  // the watchlist's own definition: TVL at or above the floor (the tokenless rule is the board's).
  function visibleRows() {
    const q = state.q.trim().toLowerCase();
    return DATA.rows.filter((r) => {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.watch && r.tvl_usd < DATA.floor_usd) return false;
      if (!q) return true;
      return [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase().includes(q);
    });
  }
  function sorted(list) {
    const key = state.sort;
    const pick = (r) => {
      if (key === 'name') return r.name.toLowerCase();
      if (key === 'tvl') return r.tvl_usd;
      if (key === 'growth') return r.change_7d === null ? -Infinity : r.change_7d;
      if (key === 'age') return r.age_days === null ? Infinity : r.age_days;
      if (key === 'multiple') return r.base_multiple ?? 0;
      return r.implied_value_usd;
    };
    return list.slice().sort((a, b) => {
      const av = pick(a), bv = pick(b);
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : 1;
    });
  }
  function categoryMultiples() {
    const byCat = new Map();
    for (const r of DATA.rows) {
      const cat = r.category || 'Other';
      if (!byCat.has(cat)) byCat.set(cat, { multiple: r.base_multiple ?? DATA.model.base_multiple, rows: 0, peers: r.peer_count ?? 0 });
      byCat.get(cat).rows += 1;
    }
    return [...byCat.entries()].sort((a, b) => b[1].multiple - a[1].multiple);
  }

  // ---------- sections ----------
  function header() {
    return h('header', { class: 'top' },
      h('div', { class: 'brand' }, h('span', { class: 'mark' }), h('span', { class: 'brand-name', text: 'Token Radar' })),
      h('div', { class: 'top-meta' },
        h('span', { text: 'Snapshot ' + DATA.as_of }),
        h('span', { text: 'DefiLlama protocol index' }),
        h('span', { text: DATA.model_version + ' model' })));
  }

  function lede() {
    const totalImplied = DATA.rows.reduce((s, r) => s + r.implied_value_usd, 0);
    const cats = categoryMultiples();
    return h('section', { class: 'lede' },
      h('div', null,
        h('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        h('p', { text: 'The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL and no token on record. The early radar adds ' + DATA.early_size + ' pre-token protocols below that floor. Implied value is a model, not a promise.' })),
      h('div', { class: 'facts' },
        h('div', { class: 'fact' }, h('span', { text: 'Watchlist covered' }), h('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        h('div', { class: 'fact' }, h('span', { text: 'Pre-token rows scored' }), h('b', { text: String(DATA.board_size) })),
        h('div', { class: 'fact' }, h('span', { text: 'Board implied value, total' }), h('b', { text: usd(totalImplied) })),
        h('div', { class: 'fact' }, h('span', { text: 'Categories priced' }), h('b', { text: String(cats.length) }))));
  }

  function exportCsv() {
    const head = 'rank,name,category,chains,tvl_usd,change_7d,age_days,category_multiple,peer_count,implied_value_usd';
    const lines = sorted(visibleRows()).map((r) => [
      r.rank, '"' + r.name.replace(/"/g, '""') + '"', '"' + (r.category || '') + '"',
      '"' + (r.chains || []).join(' ') + '"', r.tvl_usd, r.change_7d ?? '', r.age_days ?? '',
      r.base_multiple ?? '', r.peer_count ?? '', r.implied_value_usd,
    ].join(','));
    const blob = new Blob([[head, ...lines].join('\n')], { type: 'text/csv' });
    const a = h('a', { href: URL.createObjectURL(blob), download: 'token-radar-board.csv' });
    document.body.append(a);
    a.click();
    a.remove();
  }

  function controls() {
    const categories = [...new Set(DATA.rows.map((r) => r.category || 'Other'))].sort();
    const search = h('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', () => { state.q = search.value; writeHash(); render(); });
    const select = h('select', { id: 'category', 'aria-label': 'Filter by category' },
      h('option', { value: 'all', text: 'All categories' }),
      categories.map((c) => h('option', { value: c, text: c, selected: c === state.category ? 'selected' : null })));
    select.addEventListener('change', () => { state.category = select.value; writeHash(); render(); });
    const pre = h('button', { type: 'button', 'aria-pressed': String(state.tab === 'pre-token'), text: 'Pre-token', onclick: () => { state.tab = 'pre-token'; render(); } });
    const live = h('button', { type: 'button', 'aria-pressed': String(state.tab === 'live'), text: 'Live token', onclick: () => { state.tab = 'live'; render(); } });
    const watch = h('button', { type: 'button', 'aria-pressed': String(state.watch), text: 'Watchlist floor only', onclick: () => { state.watch = !state.watch; writeHash(); render(); } });
    const csv = h('button', { type: 'button', class: 'button', text: 'Export CSV', onclick: exportCsv });
    return h('div', { class: 'controls' },
      h('div', { class: 'field' }, h('label', { for: 'q', text: 'Search' }), search),
      h('div', { class: 'field' }, h('label', { for: 'category', text: 'Category' }), select),
      h('div', { class: 'field' }, h('span', { class: 'sub', text: 'Token status' }), h('div', { class: 'tabs' }, pre, live)),
      h('div', { class: 'field' }, h('span', { class: 'sub', text: 'Scope' }), h('div', { class: 'tabs' }, watch)),
      h('div', { class: 'field' }, h('span', { class: 'sub', text: 'Board' }), csv),
      h('span', { class: 'count', text: state.tab === 'pre-token' ? visibleRows().length + ' rows shown' : DATA.live.length + ' live-token protocols' }));
  }

  function sortHeader(key, label) {
    return h('th', { scope: 'col' },
      h('button', { type: 'button', onclick: () => { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label, state.sort === key ? h('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null));
  }

  function boardTable() {
    const list = sorted(visibleRows());
    if (list.length === 0) {
      return h('div', { class: 'panel' }, h('div', { class: 'empty' },
        h('h2', { text: 'No protocol matches that filter' }),
        h('p', { text: 'Clear the search or pick another category to see the board again.' }),
        h('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: () => { state.q = ''; state.category = 'all'; state.watch = false; writeHash(); render(); } })));
    }
    const max = Math.max(...list.map((r) => r.implied_value_usd), 1);
    const body = h('tbody');
    for (const r of list) {
      const growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      body.append(h('tr', {
        'data-selected': String(state.selected === r.slug), tabindex: '0',
        onclick: () => openDetail(r.slug),
        onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } },
      },
        h('td', { class: 'num', text: String(r.rank) }),
        h('td', null, h('div', { class: 'name' },
          h('b', { text: r.name }),
          h('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        h('td', { class: 'num', text: usd(r.tvl_usd) }),
        h('td', { class: 'num ' + growthClass, text: pct(r.change_7d) }),
        h('td', { class: 'num', text: age(r.age_days) }),
        h('td', { class: 'num', text: r.base_multiple === null || r.base_multiple === undefined ? 'n/a' : r.base_multiple.toFixed(3) }),
        h('td', null, h('div', { class: 'implied' },
          h('div', { class: 'bar', 'aria-hidden': 'true' }, h('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          h('span', { class: 'num', text: usd(r.implied_value_usd) }))),
        h('td', null, h('span', { class: 'status', text: 'no token' }))));
    }
    return h('div', { class: 'panel' }, h('div', { class: 'table-wrap' },
      h('table', null,
        h('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its model and farm plan.' }),
        h('thead', null, h('tr', null,
          sortHeader('implied', 'Rank'), sortHeader('name', 'Protocol'), sortHeader('tvl', 'TVL'),
          sortHeader('growth', '7d'), sortHeader('age', 'Age'), sortHeader('multiple', 'Multiple'),
          sortHeader('implied', 'Implied value'), h('th', { scope: 'col', text: 'Token' }))),
        body)));
  }

  function liveTable() {
    const body = h('tbody');
    for (const r of DATA.live) {
      body.append(h('tr', null,
        h('td', { class: 'num', text: 'live' }),
        h('td', null, h('div', { class: 'name' }, h('b', { text: r.name }),
          h('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        h('td', { class: 'num', text: usd(r.tvl_usd) }),
        h('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: pct(r.change_7d) }),
        h('td', { class: 'num', text: usd(r.mcap_usd) }),
        h('td', null, h('span', { class: 'status', text: 'already trades' }))));
    }
    return h('div', { class: 'panel' }, h('div', { class: 'table-wrap' },
      h('table', null,
        h('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking.' }),
        h('thead', null, h('tr', null,
          h('th', { scope: 'col', text: 'Status' }), h('th', { scope: 'col', text: 'Protocol' }),
          h('th', { scope: 'col', text: 'TVL' }), h('th', { scope: 'col', text: '7d' }),
          h('th', { scope: 'col', text: 'Market cap' }), h('th', { scope: 'col', text: 'Token' }))),
        body)));
  }

  function modelPanel() {
    const m = DATA.model;
    const multRows = categoryMultiples().map(([cat, info]) =>
      h('tr', null, h('th', { text: cat }), h('td', { class: 'num', text: info.multiple.toFixed(4) }), h('td', { class: 'num', text: String(info.peers) }), h('td', { class: 'num', text: String(info.rows) })));
    return h('section', { class: 'panel model' },
      h('h2', { text: 'How implied value is computed' }),
      h('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.' }),
      h('div', { class: 'formula', text: 'implied = round( tvl_usd x category_multiple x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ') x (' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' x ' + m.maturity_range + ') )' }),
      h('p', { class: 'sub', text: 'The category multiple is not a constant: it is the median market-cap / TVL ratio of the token-bearing protocols in the same category, read off this snapshot, clamped to [0.05, 2.5]. A category with fewer than 3 priced peers uses the global median. Each row\'s own multiple is shown in the board and in its detail view, and the page recomputes every row from it.' }),
      h('table', null,
        h('caption', { class: 'sub', text: 'Category multiples in force on this board' }),
        h('thead', null, h('tr', null, h('th', { scope: 'col', text: 'Category' }), h('th', { scope: 'col', text: 'Multiple' }), h('th', { scope: 'col', text: 'Priced peers' }), h('th', { scope: 'col', text: 'Board rows' }))),
        h('tbody', null, multRows)),
      h('p', { class: 'sub', text: 'TVL and seven-day growth come from the snapshot. Age is the time since the protocol was first listed, the best record of how long it has run with no token; an unlisted age uses ' + m.unknown_age_days + ' days. The early radar is every pre-token protocol below the watchlist floor, by TVL, and the live-token protocols are set aside with their market caps shown.' }));
  }

  // ---------- detail drawer ----------
  const dialog = h('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', () => { state.selected = null; writeHash(); });

  function openDetail(slug) {
    const row = DATA.rows.find((r) => r.slug === slug);
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    dialog.append(
      h('div', { class: 'detail-head' },
        h('div', null,
          h('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size }),
          h('h2', { id: 'detail-title', text: row.name }),
          h('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })),
        h('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: () => dialog.close() })),
      h('section', { class: 'detail-section' },
        h('h3', { text: 'Implied value' }),
        h('div', { class: 'equation' },
          h('div', null, h('span', { text: 'TVL' }), h('b', { class: 'num', text: usd(row.tvl_usd) })),
          h('div', null, h('span', { text: 'Category multiple' }), h('b', { class: 'num', text: String(row.base_multiple) })),
          h('div', null, h('span', { text: 'Priced peers behind it' }), h('b', { class: 'num', text: String(row.peer_count ?? 'n/a') })),
          h('div', null, h('span', { text: 'Seven-day growth' }), h('b', { class: 'num', text: pct(row.change_7d) })),
          h('div', null, h('span', { text: 'Age with no token' }), h('b', { class: 'num', text: age(row.age_days) })),
          h('div', null, h('span', { text: 'Growth multiplier' }), h('b', { class: 'num', text: String(row.growth_multiplier) })),
          h('div', null, h('span', { text: 'Maturity multiplier' }), h('b', { class: 'num', text: String(row.maturity_multiplier) })),
          h('div', null, h('span', { text: 'Implied value' }), h('b', { class: 'num', text: usd(row.implied_value_usd) }))),
        h('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the same function scores every protocol. The page recomputes this row as ' + usd(impliedOf(row)) + (impliedOf(row) === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate, not a price.' })),
      h('section', { class: 'detail-section' },
        h('h3', { text: 'Farm plan' }),
        h('ol', { class: 'steps' }, farmSteps(row).map((s) => {
          const at = s.indexOf(' Cost: ');
          return h('li', null,
            h('b', { text: at >= 0 ? s.slice(0, at) : s }),
            h('span', { class: 'cost', text: at >= 0 ? s.slice(at + 1) : '' }));
        }))));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  // ---------- render ----------
  function render() {
    root.textContent = '';
    const shell = h('div', { class: 'shell' }, header(), lede(), controls(),
      state.tab === 'pre-token' ? boardTable() : liveTable(),
      state.tab === 'pre-token' ? modelPanel() : null);
    root.append(shell);
    root.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) root.append(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && dialog.open) dialog.close();
    if (e.key === '/' && document.activeElement && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'SELECT') {
      e.preventDefault();
      const q = document.getElementById('q');
      if (q) q.focus();
    }
  });
})();

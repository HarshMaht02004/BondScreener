/* ---------- State ---------- */
let bonds = [];
let filtered = [];
let sortKey = '_coupon';
let sortDir = 'desc';
let page = 1;
const PAGE_SIZE = 40;
let watchlist = new Set(loadWatchlist());

const el = id => document.getElementById(id);

/* ---------- Helpers ---------- */
function toNumber(str){
  if(str===undefined||str===null) return null;
  const s = String(str).replace(/,/g,'').replace('₹','').trim();
  if(s==='' || s==='-') return null;
  const n = parseFloat(s);
  return isNaN(n) ? null : n;
}

function parseMaturity(str){
  if(!str) return null;
  const d = new Date(str);
  return isNaN(d.getTime()) ? null : d;
}

function ratingBucket(ratingStr){
  if(!ratingStr || ratingStr.trim()==='') return 'unrated';
  const r = ratingStr.toUpperCase();
  if(r.includes('AAA')) return 'AAA';
  if(r.includes('AA')) return 'AA';
  if(/(?:^|[^A])A(?:[^A]|$)/.test(r) || r.includes('A/') || r.startsWith('A')) {
    if(r.includes('AA')) return 'AA';
    return 'A';
  }
  return 'BBB';
}

function ratingRank(bucket){
  return {AAA:4, AA:3, A:2, BBB:1, unrated:0}[bucket] ?? 0;
}

function loadWatchlist(){
  try{
    return JSON.parse(localStorage.getItem('bondwise_watchlist')||'[]');
  }catch(e){ return []; }
}
function saveWatchlist(){
  localStorage.setItem('bondwise_watchlist', JSON.stringify([...watchlist]));
}

/* ---------- Load data ---------- */
fetch('bonds.json')
  .then(r => r.json())
  .then(data => {
    bonds = data.map((b, i) => {
      const coupon = toNumber(b['COUPON RATE']);
      const ltp = toNumber(b['LTP']);
      const chng = toNumber(b['%CHNG']);
      const maturity = parseMaturity(b['MATURITY DATE']);
      const bucket = ratingBucket(b['CREDIT RATING']);
      return {
        ...b,
        _id: b['ISIN'] || ('row'+i),
        _coupon: coupon,
        _ltp: ltp,
        _chng: chng,
        _maturity: maturity,
        _ratingBucket: bucket,
        _ratingRank: ratingRank(bucket)
      };
    });
    buildTicker();
    applyFilters();
  })
  .catch(() => {
    el('emptyState').hidden = false;
    el('emptyState').textContent = 'Could not load bond data. Make sure bonds.json sits alongside this page.';
  });

/* ---------- Ticker tape ---------- */
function buildTicker(){
  const sample = bonds.filter(b => b._coupon!=null && b._ltp!=null).slice(0, 60);
  const items = sample.map(b => {
    const dir = (b._chng==null) ? '' : (b._chng >= 0 ? 'up' : 'down');
    const arrow = dir==='up' ? '▲' : dir==='down' ? '▼' : '•';
    const chngTxt = b._chng==null ? '' : ` ${arrow} ${Math.abs(b._chng).toFixed(2)}%`;
    return `<span>${b.SYMBOL || b._id} · ${b._coupon!=null?b._coupon.toFixed(2)+'%':''} · ₹${b._ltp!=null?b._ltp.toLocaleString('en-IN'):'—'}<span class="${dir}">${chngTxt}</span></span>`;
  }).join('');
  el('ticker').innerHTML = items + items; // duplicate for seamless loop
}

/* ---------- Filtering ---------- */
function getFilters(){
  return {
    q: el('search').value.trim().toLowerCase(),
    rating: el('rating').value,
    couponMin: parseFloat(el('couponMin').value) || null,
    priceMax: parseFloat(el('priceMax').value) || null,
    maturityBefore: parseInt(el('maturityBefore').value) || null,
    watchOnly: el('watchOnly').checked
  };
}

function applyFilters(){
  const f = getFilters();

  filtered = bonds.filter(b => {
    if(f.watchOnly && !watchlist.has(b._id)) return false;
    if(f.q){
      const hay = `${b.SYMBOL||''} ${b.ISIN||''}`.toLowerCase();
      if(!hay.includes(f.q)) return false;
    }
    if(f.rating){
      if(f.rating === 'BBB'){
        if(!(b._ratingBucket === 'BBB')) return false;
      } else if(b._ratingBucket !== f.rating) return false;
    }
    if(f.couponMin != null && (b._coupon == null || b._coupon < f.couponMin)) return false;
    if(f.priceMax != null && (b._ltp == null || b._ltp > f.priceMax)) return false;
    if(f.maturityBefore && (!b._maturity || b._maturity.getFullYear() > f.maturityBefore)) return false;
    return true;
  });

  sortFiltered();
  page = 1;
  renderStats();
  renderTable();
}

/* ---------- Sorting ---------- */
function sortFiltered(){
  filtered.sort((a, b) => {
    let av = a[sortKey], bv = b[sortKey];
    if(av instanceof Date) av = av.getTime();
    if(bv instanceof Date) bv = bv.getTime();
    if(av == null) av = sortDir === 'asc' ? Infinity : -Infinity;
    if(bv == null) bv = sortDir === 'asc' ? Infinity : -Infinity;
    if(typeof av === 'string') av = av.toLowerCase();
    if(typeof bv === 'string') bv = bv.toLowerCase();
    if(av < bv) return sortDir === 'asc' ? -1 : 1;
    if(av > bv) return sortDir === 'asc' ? 1 : -1;
    return 0;
  });
}

document.querySelectorAll('th.sortable').forEach(th => {
  th.addEventListener('click', () => {
    const key = th.dataset.key;
    if(sortKey === key){
      sortDir = sortDir === 'asc' ? 'desc' : 'asc';
    } else {
      sortKey = key;
      sortDir = 'desc';
    }
    document.querySelectorAll('th.sortable').forEach(t => t.classList.remove('active'));
    th.classList.add('active');
    sortFiltered();
    renderTable();
  });
});

/* ---------- Stats ---------- */
function renderStats(){
  el('statCount').textContent = filtered.length.toLocaleString('en-IN');
  el('statWatch').textContent = watchlist.size;

  const coupons = filtered.map(b => b._coupon).filter(v => v != null);
  el('statAvgCoupon').textContent = coupons.length
    ? (coupons.reduce((a,c) => a+c, 0) / coupons.length).toFixed(2) + '%'
    : '–';

  const safe = filtered.filter(b => b._ratingRank >= 3).length;
  el('statSafe').textContent = filtered.length
    ? Math.round((safe / filtered.length) * 100) + '%'
    : '–';
}

/* ---------- Table render ---------- */
function fmtMoney(n){
  return n == null ? '—' : '₹' + n.toLocaleString('en-IN', {maximumFractionDigits:2});
}
function fmtMaturity(d){
  if(!d) return '—';
  return d.toLocaleDateString('en-IN', {day:'2-digit', month:'short', year:'numeric'});
}
function ratingPillClass(bucket){
  if(bucket === 'AAA' || bucket === 'AA') return 'rating-pill';
  if(bucket === 'unrated') return 'rating-pill unrated';
  return 'rating-pill weak';
}

function renderTable(){
  const tbody = el('tbody');
  const start = (page - 1) * PAGE_SIZE;
  const pageItems = filtered.slice(start, start + PAGE_SIZE);

  if(pageItems.length === 0){
    tbody.innerHTML = '';
    el('emptyState').hidden = false;
  } else {
    el('emptyState').hidden = true;
    tbody.innerHTML = pageItems.map(b => {
      const chngClass = b._chng == null ? '' : (b._chng >= 0 ? 'chng-up' : 'chng-down');
      const chngTxt = b._chng == null ? '—' : (b._chng >= 0 ? '+' : '') + b._chng.toFixed(2) + '%';
      const isWatched = watchlist.has(b._id);
      return `<tr data-id="${escapeAttr(b._id)}">
        <td class="star-cell"><button class="star-btn ${isWatched?'active':''}" data-watch="${escapeAttr(b._id)}" aria-label="Toggle watchlist">${isWatched?'★':'☆'}</button></td>
        <td class="symbol-cell">${escapeHtml(b.SYMBOL||'—')}</td>
        <td>${escapeHtml(b.ISIN||'—')}</td>
        <td class="num">${b._coupon!=null ? b._coupon.toFixed(2)+'%' : '—'}</td>
        <td class="num">${fmtMoney(b._ltp)}</td>
        <td class="num ${chngClass}">${chngTxt}</td>
        <td><span class="${ratingPillClass(b._ratingBucket)}">${b._ratingBucket==='unrated'?'Unrated':escapeHtml(b['CREDIT RATING']||b._ratingBucket)}</span></td>
        <td>${fmtMaturity(b._maturity)}</td>
      </tr>`;
    }).join('');
  }

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  el('pageInfo').textContent = `Page ${page} of ${totalPages}`;
  el('prevPage').disabled = page <= 1;
  el('nextPage').disabled = page >= totalPages;
}

function escapeHtml(s){
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function escapeAttr(s){ return escapeHtml(s); }

/* ---------- Row interactions ---------- */
el('tbody').addEventListener('click', e => {
  const star = e.target.closest('[data-watch]');
  if(star){
    e.stopPropagation();
    toggleWatch(star.dataset.watch);
    return;
  }
  const row = e.target.closest('tr[data-id]');
  if(row) openDrawer(row.dataset.id);
});

function toggleWatch(id){
  if(watchlist.has(id)) watchlist.delete(id);
  else watchlist.add(id);
  saveWatchlist();
  renderStats();
  renderTable();
  if(el('watchOnly').checked) applyFilters();
}

/* ---------- Pagination ---------- */
el('prevPage').addEventListener('click', () => { if(page>1){ page--; renderTable(); window.scrollTo({top: el('bondTable').offsetTop - 100, behavior:'smooth'}); } });
el('nextPage').addEventListener('click', () => {
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  if(page < totalPages){ page++; renderTable(); window.scrollTo({top: el('bondTable').offsetTop - 100, behavior:'smooth'}); }
});

/* ---------- Filters wiring ---------- */
['search','rating','couponMin','priceMax','maturityBefore'].forEach(id => {
  el(id).addEventListener('input', applyFilters);
  el(id).addEventListener('change', applyFilters);
});
el('watchOnly').addEventListener('change', applyFilters);

el('resetBtn').addEventListener('click', () => {
  el('search').value = '';
  el('rating').value = '';
  el('couponMin').value = '';
  el('priceMax').value = '';
  el('maturityBefore').value = '';
  el('watchOnly').checked = false;
  applyFilters();
});

/* ---------- Drawer ---------- */
let currentDrawerId = null;

function openDrawer(id){
  const b = bonds.find(x => x._id === id);
  if(!b) return;
  currentDrawerId = id;

  el('drawerSeries').textContent = b.SERIES ? `Series ${b.SERIES}` : 'Listed bond';
  el('drawerSymbol').textContent = b.SYMBOL || '—';
  el('drawerIsin').textContent = b.ISIN || '—';
  el('drawerCoupon').textContent = b._coupon != null ? b._coupon.toFixed(2)+'%' : '—';
  el('drawerLtp').textContent = fmtMoney(b._ltp);
  el('drawerFace').textContent = b['FACE VALUE'] ? '₹'+b['FACE VALUE'] : '—';
  const chngTxt = b._chng == null ? '—' : (b._chng>=0?'+':'')+b._chng.toFixed(2)+'%';
  el('drawerChng').textContent = chngTxt;
  el('drawerChng').style.color = b._chng==null ? '' : (b._chng>=0 ? 'var(--teal)' : 'var(--red)');
  el('drawerVolume').textContent = b['VOLUME  (Shares)'] || '—';
  el('drawerValue').textContent = b['VALUE   (₹ Crores)'] ? '₹'+b['VALUE   (₹ Crores)']+' Cr' : '—';
  el('drawerMaturity').textContent = fmtMaturity(b._maturity);

  if(b._maturity){
    const years = (b._maturity - new Date()) / (1000*60*60*24*365.25);
    el('drawerYears').textContent = years > 0 ? years.toFixed(1)+' yrs' : 'Matured';
  } else {
    el('drawerYears').textContent = '—';
  }

  if(b._coupon != null && b._ltp){
    const cy = (b._coupon / b._ltp) * 100;
    el('drawerYtmVal').textContent = cy.toFixed(2)+'%';
  } else {
    el('drawerYtmVal').textContent = '—';
  }

  el('drawerRating').textContent = b['CREDIT RATING'] && b['CREDIT RATING'].trim() ? b['CREDIT RATING'] : 'Not rated by the agencies in this dataset';
  el('drawerAgency').textContent = b['CREDIT RATING AGENCY'] ? 'Rated by ' + b['CREDIT RATING AGENCY'] : '';

  const watched = watchlist.has(id);
  const wbtn = el('drawerWatch');
  wbtn.textContent = watched ? '★ In your watchlist' : '☆ Add to watchlist';
  wbtn.classList.toggle('active', watched);

  el('drawer').classList.add('open');
  el('drawer').setAttribute('aria-hidden','false');
}

function closeDrawer(){
  el('drawer').classList.remove('open');
  el('drawer').setAttribute('aria-hidden','true');
}

el('drawerClose').addEventListener('click', closeDrawer);
el('drawerBackdrop').addEventListener('click', closeDrawer);
document.addEventListener('keydown', e => { if(e.key === 'Escape') closeDrawer(); });

el('drawerWatch').addEventListener('click', () => {
  if(!currentDrawerId) return;
  toggleWatch(currentDrawerId);
  const watched = watchlist.has(currentDrawerId);
  el('drawerWatch').textContent = watched ? '★ In your watchlist' : '☆ Add to watchlist';
  el('drawerWatch').classList.toggle('active', watched);
});

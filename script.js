'use strict';

// ─── CONFIG ──────────────────────────────────────────────────
let API_URL = '';
let DEMO    = true;

function loadConfig() {
  const u = localStorage.getItem('rz_api_url') || '';
  if (u && u.startsWith('http')) { API_URL = u; DEMO = false; return true; }
  return false;
}
function saveConfig(u) { localStorage.setItem('rz_api_url', u); }
function clearConfig() { localStorage.removeItem('rz_api_url'); API_URL = ''; DEMO = true; }

// ─── API HELPER ───────────────────────────────────────────────
async function api(action, body = null) {
  const url = API_URL + '?action=' + action;
  const opts = { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json' } };
  if (body) opts.body = JSON.stringify(body);
  const r = await fetch(url, opts);
  const j = await r.json();
  if (!j.success) throw new Error(j.error || 'API error');
  return j.data;
}

// ─── WIZARD ──────────────────────────────────────────────────
async function testConn() {
  const u = document.getElementById('w-api-url').value.trim();
  const res = document.getElementById('test-res');
  const btn = document.querySelector('.wb-test');
  if (!u) { showRes('err', '⚠ Isi URL dulu!'); return; }
  btn.textContent = '⏳...'; btn.disabled = true;
  try {
    const r = await fetch(u + '?action=test');
    const j = await r.json();
    if (j.success) { showRes('ok', '✓ ' + j.data); }
    else showRes('err', '✗ ' + j.error);
  } catch(e) { showRes('err', '✗ Gagal: ' + e.message + ' — Pastikan Laragon aktif & path api.php benar'); }
  finally { btn.textContent = '🔌 Test Koneksi'; btn.disabled = false; }
  function showRes(t, m) { res.style.display='block'; res.className='test-res tr-'+t; res.textContent=m; }
}

async function initDB() {
  const u = document.getElementById('w-api-url').value.trim();
  const res = document.getElementById('test-res');
  const btn = document.querySelector('.wb-init');
  if (!u) { res.style.display='block'; res.className='test-res tr-err'; res.textContent='⚠ Isi URL dulu!'; return; }
  btn.textContent = '⏳ Init...'; btn.disabled = true;
  try {
    const r = await fetch(u + '?action=init', { method: 'POST', headers: {'Content-Type':'application/json'}, body: '{}' });
    const j = await r.json();
    res.style.display = 'block';
    if (j.success) { res.className='test-res tr-ok'; res.textContent='✓ ' + j.data; }
    else { res.className='test-res tr-err'; res.textContent='✗ ' + j.error; }
  } catch(e) { res.style.display='block'; res.className='test-res tr-err'; res.textContent='✗ ' + e.message; }
  finally { btn.textContent = '🗄 Init Database'; btn.disabled = false; }
}

function saveConn() {
  const u = document.getElementById('w-api-url').value.trim();
  if (!u) { toast('Isi URL API dulu!', 'err'); return; }
  saveConfig(u);
  API_URL = u; DEMO = false;
  document.getElementById('setup-wiz').style.display = 'none';
  initApp();
  toast('✓ Terhubung ke MySQL!', 'ok');
}

function startDemo() {
  DEMO = true; API_URL = '';
  document.getElementById('setup-wiz').style.display = 'none';
  initApp();
  toast('Mode Demo aktif — data tidak tersimpan', 'info', 6000);
}

// ─── SETTINGS ─────────────────────────────────────────────────
function showSettings() {
  const u = localStorage.getItem('rz_api_url') || '—';
  document.getElementById('set-url-d').textContent = u.length > 40 ? u.substring(0, 40) + '...' : u;
  document.getElementById('set-api-url').value = localStorage.getItem('rz_api_url') || '';
  document.getElementById('set-units').textContent = units.length + ' unit';
  document.getElementById('set-badge').innerHTML = DEMO
    ? '<span class="conn-b cb-demo">Mode Demo</span>'
    : '<span class="conn-b cb-live">✓ Live MySQL</span>';
  openM('m-settings');
}
async function saveSettingsCreds() {
  const u = document.getElementById('set-api-url').value.trim();
  if (!u) { toast('Isi URL API!', 'err'); return; }
  saveConfig(u); API_URL = u; DEMO = false;
  toast('URL disimpan!', 'ok');
  closeM('m-settings');
  await fetchAll();
  updateStatus(true);
}
function resetCreds() {
  if (!confirm('Reset konfigurasi?')) return;
  clearConfig(); closeM('m-settings'); location.reload();
}

// ─── STATE ────────────────────────────────────────────────────
let units=[], sessions=[], savedSess=[], history=[];
let curPage='dashboard';
let miUnitId=null, miJam=1, miCons='PS3';
let tjUnitId=null, tjJam=1, tjSessId=null;
let spUnitId=null, spSessId=null;
let rsId=null;
let stUnitId=null, stSessId=null;
let euId=null;

// ─── HELPERS ─────────────────────────────────────────────────
const rp  = n => 'Rp ' + Number(n).toLocaleString('id-ID');
const ft  = iso => new Date(iso).toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'});
const fd  = iso => new Date(iso).toLocaleDateString('id-ID',{day:'numeric',month:'short',year:'numeric'});
const fdur = m => { const h=Math.floor(m/60),mn=m%60; return h>0?`${h}j${mn>0?' '+mn+'m':''}`:`${mn}m`; };
const fcd = s => { const h=Math.floor(s/3600),m=Math.floor((s%3600)/60),sc=s%60; return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(sc).padStart(2,'0')}`; };
const today = () => new Date().toDateString();
const isToday = iso => new Date(iso).toDateString() === today();
const startOfWeek = () => { const d=new Date(); d.setDate(d.getDate()-d.getDay()); d.setHours(0,0,0,0); return d; };
const genId = () => 'loc-' + Math.random().toString(36).substr(2,9) + Date.now();
const esc   = s => { const d=document.createElement('div'); d.textContent=s||''; return d.innerHTML; };
const remSecs = sess => Math.floor((new Date(sess.end_time).getTime()-Date.now())/1000);
const getSess  = uid => sessions.find(s=>s.unit_id===uid) || null;
const getSaved = uid => savedSess.find(s=>s.unit_id===uid) || null;
const consBadge = c => {
  const t=(c||'').toUpperCase();
  if(t.includes('PS3')) return `<span class="cons-badge cb-ps3">🎮 PS3</span>`;
  if(t.includes('PS4')) return `<span class="cons-badge cb-ps4">🎮 PS4</span>`;
  if(t.includes('PS5')) return `<span class="cons-badge cb-ps5">🎮 PS5</span>`;
  return `<span class="cons-badge cb-other">🎮 ${esc(c||'Unit')}</span>`;
};

function unitStatus(u) {
  const s = getSess(u.id);
  if (s) { const r=remSecs(s); return r<=600?'warn':'occ'; }
  return 'avail';
}

// ─── TOAST ───────────────────────────────────────────────────
function toast(msg, type='info', dur=3000) {
  const tc = document.getElementById('toast-c');
  const el = document.createElement('div');
  el.className = 'toast t-' + type;
  el.innerHTML = `<span>${{ok:'✓',err:'✗',info:'ℹ',purple:'💾'}[type]||'•'}</span><span>${esc(msg)}</span>`;
  tc.appendChild(el);
  setTimeout(() => { el.style.animation='t-out .3s ease forwards'; setTimeout(()=>el.remove(),320); }, dur);
}

// ─── DEMO DATA ─────────────────────────────────────────────────
const D_UNITS = [
  {id:'u1',nomor:1,tipe:'PS5',harga:15000},
  {id:'u2',nomor:2,tipe:'PS5',harga:15000},
  {id:'u3',nomor:3,tipe:'PS4',harga:10000},
  {id:'u4',nomor:4,tipe:'PS4',harga:10000},
  {id:'u5',nomor:5,tipe:'PS3',harga:8000},
];
const D_SESSIONS = [
  {id:'s1',unit_id:'u2',unit_name:'PS5 2',customer:'Budi',console_type:'PS5',start_time:new Date(Date.now()-22*60000).toISOString(),end_time:new Date(Date.now()+98*60000).toISOString(),duration_minutes:120,harga:15000},
  {id:'s2',unit_id:'u4',unit_name:'PS4 4',customer:'Andi',console_type:'PS4',start_time:new Date(Date.now()-55*60000).toISOString(),end_time:new Date(Date.now()+5*60000).toISOString(),duration_minutes:60,harga:10000},
];
const D_SAVED = [
  {id:'sv1',unit_id:null,unit_name:'PS4 3',customer:'Tono',console_type:'PS4',remaining_minutes:45,saved_at:new Date(Date.now()-20*60000).toISOString()},
];
const D_HISTORY = [
  {id:'h1',unit_name:'PS5 1',tipe:'PS5',console_type:'PS5',customer:'Rudi',duration_minutes:120,total:30000,start_time:new Date(Date.now()-3*3600000).toISOString(),end_time:new Date(Date.now()-1*3600000).toISOString(),created_at:new Date(Date.now()-1*3600000).toISOString()},
  {id:'h2',unit_name:'PS4 3',tipe:'PS4',console_type:'PS4',customer:'Deni',duration_minutes:60,total:10000,start_time:new Date(Date.now()-5*3600000).toISOString(),end_time:new Date(Date.now()-4*3600000).toISOString(),created_at:new Date(Date.now()-4*3600000).toISOString()},
];

// ─── FETCH ────────────────────────────────────────────────────
async function fetchAll() {
  if (DEMO) {
    units=JSON.parse(JSON.stringify(D_UNITS));
    sessions=JSON.parse(JSON.stringify(D_SESSIONS));
    savedSess=JSON.parse(JSON.stringify(D_SAVED));
    history=JSON.parse(JSON.stringify(D_HISTORY));
    updateStatus(false); renderAll(); return;
  }
  try {
    const d = await api('fetch_all');
    units    = d.units    || [];
    sessions = d.sessions || [];
    savedSess= d.saved    || [];
    history  = d.history  || [];
    updateStatus(true); renderAll();
  } catch(e) { updateStatus(false); toast('Koneksi gagal: ' + e.message, 'err'); }
}

function renderAll() {
  updateBadges();
  if(curPage==='dashboard') renderDash();
  if(curPage==='kelola')    renderKelola();
  if(curPage==='saved')     renderSaved();
  if(curPage==='riwayat')   renderRiwayat();
  if(curPage==='laporan')   renderLaporan();
}

function updateStatus(ok) {
  const el  = document.getElementById('conn-st');
  const url = document.getElementById('conn-url');
  if (DEMO) {
    el.innerHTML = '<span class="dot dot-p"></span> Mode Demo';
    url.textContent = 'Data tidak tersimpan ke database';
  } else if (ok) {
    el.innerHTML = '<span class="dot dot-g"></span> Terhubung MySQL';
    url.textContent = API_URL.replace('http://','').replace('https://','');
  } else {
    el.innerHTML = '<span class="dot dot-r"></span> Koneksi gagal';
    url.textContent = 'Periksa Laragon & api.php';
  }
}

function updateBadges() {
  const sv=savedSess.length, rw=history.length;
  ['badge-sv','bn-badge-sv'].forEach(id=>{const el=document.getElementById(id);el.textContent=sv;el.classList.toggle('show',sv>0);});
  ['badge-rw','bn-badge-rw'].forEach(id=>{const el=document.getElementById(id);el.textContent=rw;el.classList.toggle('show',rw>0);});
}

// ─── NAV ──────────────────────────────────────────────────────
function goPage(p) {
  curPage=p;
  document.querySelectorAll('.page').forEach(el=>el.classList.remove('active'));
  document.getElementById('page-'+p)?.classList.add('active');
  ['dashboard','kelola','saved','riwayat','laporan'].forEach(x=>{
    document.getElementById('nav-'+x)?.classList.toggle('active',x===p);
    document.getElementById('bn-'+x)?.classList.toggle('active',x===p);
  });
  closeSb(); renderAll();
}
function toggleSb(){document.getElementById('sidebar').classList.toggle('open');document.getElementById('sb-overlay').classList.toggle('show');}
function closeSb(){document.getElementById('sidebar').classList.remove('open');document.getElementById('sb-overlay').classList.remove('show');}

// ─── TIMERS ───────────────────────────────────────────────────
const timers = {};
function startTimers() {
  Object.values(timers).forEach(clearInterval);
  Object.keys(timers).forEach(k=>delete timers[k]);
  sessions.forEach(s => { tickTimer(s); timers[s.id]=setInterval(()=>tickTimer(s),1000); });
}
function tickTimer(sess) {
  const el=document.getElementById('tmr-'+sess.id);
  const pb=document.getElementById('pb-'+sess.id);
  if (!el) return;
  const r=remSecs(sess), tot=sess.duration_minutes*60;
  const pct=Math.min(100,Math.max(0,((tot-r)/tot)*100));
  el.className='timer-disp '+(r<=0?'t-over':r<=600?'t-warn':'t-ok');
  el.textContent=r<=0?'WAKTU HABIS':fcd(r);
  if(pb){pb.style.width=pct+'%';pb.style.background=r<=0?'var(--red)':r<=600?'var(--amber)':'var(--green)';}
}

// ─── CARD ─────────────────────────────────────────────────────
function buildCard(u, withActions=true) {
  const st=unitStatus(u), sess=getSess(u.id);
  const stMap={
    avail:{cls:'uc-avail',chip:'chip-avail',lbl:'Tersedia'},
    occ:{cls:'uc-occ',chip:'chip-occ',lbl:'Sedang Main'},
    warn:{cls:'uc-warn',chip:'chip-warn',lbl:'Hampir Habis'},
  };
  const sm=stMap[st];
  const consType=sess?.console_type||u.tipe||'PS';
  let inner='';
  if (sess) {
    const r=remSecs(sess),tot=sess.duration_minutes*60;
    const pct=Math.min(100,Math.max(0,((tot-r)/tot)*100));
    const cls=r<=0?'t-over':r<=600?'t-warn':'t-ok';
    inner=`<div class="timer-block">
      <div class="timer-top"><span class="timer-cust">👤 ${esc(sess.customer)}</span><span class="timer-end">s/d ${ft(sess.end_time)}</span></div>
      <div class="timer-disp ${cls}" id="tmr-${sess.id}">${r<=0?'WAKTU HABIS':fcd(r)}</div>
      <div class="prog-wrap"><div class="prog-fill" id="pb-${sess.id}" style="width:${pct}%;background:${r<=0?'var(--red)':r<=600?'var(--amber)':'var(--green)'}"></div></div>
      <div class="timer-meta"><span>${fdur(sess.duration_minutes)}</span><span>${rp(sess.duration_minutes/60*sess.harga)}</span></div>
    </div>`;
  }
  let actions='';
  if (withActions) {
    if (st==='avail') actions=`<button class="ca-main" onclick="showMulai('${u.id}')">Mulai Sesi</button>`;
    else actions=`
      <button class="ca-icon ca-add" onclick="showTambah('${u.id}')" title="Tambah Waktu">+</button>
      <button class="ca-icon ca-save" onclick="showSimpan('${u.id}')" title="Simpan Sesi">💾</button>
      <button class="ca-icon ca-stop" onclick="showStop('${u.id}')" title="Akhiri Sesi">⏹</button>`;
  }
  return `<div class="unit-card ${sm.cls}">
    <div class="uc-head">
      <div class="uc-left">
        <div class="uc-num">${u.nomor}</div>
        <div class="uc-sub">Unit PS</div>
        <div class="uc-price">${rp(u.harga)}/jam</div>
      </div>
      <div class="uc-right">${consBadge(consType)}<div class="status-chip ${sm.chip}"><div class="s-dot"></div>${sm.lbl}</div></div>
    </div>
    ${inner}
    ${withActions?`<div class="card-actions">${actions}</div>`:''}
  </div>`;
}

// ─── RENDER PAGES ─────────────────────────────────────────────
function renderDash() {
  document.getElementById('tgl').textContent=new Date().toLocaleDateString('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  const todayH=history.filter(h=>isToday(h.created_at));
  document.getElementById('d-avail').textContent=units.filter(u=>unitStatus(u)==='avail').length;
  document.getElementById('d-act').textContent=sessions.length;
  document.getElementById('d-warn').textContent=sessions.filter(s=>{const r=remSecs(s);return r>0&&r<=600;}).length;
  document.getElementById('d-rev').textContent=rp(todayH.reduce((a,h)=>a+h.total,0));
  document.getElementById('dash-grid').innerHTML=units.map(u=>buildCard(u,true)).join('');
  startTimers();
}

function renderKelola() {
  document.getElementById('kelola-unit-count').textContent=units.length;
  document.getElementById('kelola-count-badge').textContent=units.length+' unit';
  const tb=document.getElementById('tbl-unit');
  const stPillMap={
    avail:'<span class="st-pill stp-avail"><span style="width:6px;height:6px;border-radius:50%;background:var(--green);display:inline-block"></span> Tersedia</span>',
    occ:'<span class="st-pill stp-occ"><span style="width:6px;height:6px;border-radius:50%;background:var(--red);display:inline-block"></span> Sedang Main</span>',
    warn:'<span class="st-pill stp-warn"><span style="width:6px;height:6px;border-radius:50%;background:var(--amber);display:inline-block"></span> Hampir Habis</span>',
  };
  tb.innerHTML=units.map(u=>`<tr>
    <td><div class="unit-no-circle">${u.nomor}</div></td>
    <td>${consBadge(u.tipe)}</td>
    <td class="mono">${rp(u.harga)}</td>
    <td>${stPillMap[unitStatus(u)]||''}</td>
    <td style="text-align:right"><div style="display:inline-flex;gap:6px">
      <button class="tbl-icon-btn tbl-edit" onclick="showModalUnit('${u.id}')" title="Edit">✏</button>
      <button class="tbl-icon-btn tbl-del" onclick="hapusUnit('${u.id}','${esc(u.tipe+' '+u.nomor)}')" title="Hapus">🗑</button>
    </div></td>
  </tr>`).join('')||'<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:24px">Belum ada unit</td></tr>';
  document.getElementById('kelola-grid').innerHTML=units.map(u=>buildCard(u,true)).join('');
  startTimers();
}

function renderSaved() {
  const empty=document.getElementById('saved-empty'),grid=document.getElementById('saved-grid');
  if(!savedSess.length){empty.style.display='block';grid.innerHTML='';return;}
  empty.style.display='none';
  grid.innerHTML=savedSess.map(sv=>`
    <div class="saved-card">
      <div class="sv-head"><div class="sv-unit">💾 ${esc(sv.unit_name||'Sesi')}</div><div class="sv-tag">TERSIMPAN</div></div>
      ${consBadge(sv.console_type)}
      <div style="font-size:.86rem;font-weight:600;margin-top:8px">👤 ${esc(sv.customer)}</div>
      <div class="sv-big-time">${fdur(sv.remaining_minutes)}</div>
      <div class="sv-meta2">Disimpan: ${ft(sv.saved_at)} · ${fd(sv.saved_at)}</div>
      <div class="sv-acts">
        <button class="ca-resume" style="flex:1;padding:10px" onclick="showResume('${sv.id}')">🎮 Gunakan Sesi</button>
        <button class="ca-icon ca-clear" onclick="hapusSavedId('${sv.id}')" title="Hapus">🗑</button>
      </div>
    </div>`).join('');
}

function renderRiwayat() {
  const q=(document.getElementById('rw-search').value||'').toLowerCase();
  let d=history.filter(h=>!q||(h.customer||'').toLowerCase().includes(q)||(h.unit_name||'').toLowerCase().includes(q));
  document.getElementById('rw-count').textContent=d.length+' transaksi';
  const tb=document.getElementById('tbl-rw');
  if(!d.length){tb.innerHTML='<tr><td colspan="9" style="text-align:center;color:var(--muted);padding:24px">Belum ada riwayat</td></tr>';return;}
  tb.innerHTML=d.map((h,i)=>`<tr>
    <td class="mono">${d.length-i}</td>
    <td>${esc(h.unit_name)}</td>
    <td>${consBadge(h.console_type||h.tipe)}</td>
    <td>${esc(h.customer)}</td>
    <td>${fdur(h.duration_minutes)}</td>
    <td class="mono">${ft(h.start_time)}</td>
    <td class="mono">${ft(h.end_time)}</td>
    <td class="mono" style="color:#f0b429;font-weight:700">${rp(h.total)}</td>
    <td><button class="tbl-icon-btn tbl-del" onclick="hapusSatuRw('${h.id}')">🗑</button></td>
  </tr>`).join('');
}

function renderLaporan() {
  const todayH=history.filter(h=>isToday(h.created_at));
  const weekH=history.filter(h=>new Date(h.created_at)>=startOfWeek());
  const avgD=todayH.length?Math.round(todayH.reduce((a,h)=>a+h.duration_minutes,0)/todayH.length):0;
  document.getElementById('lap-hari').textContent=rp(todayH.reduce((a,h)=>a+h.total,0));
  document.getElementById('lap-minggu').textContent=rp(weekH.reduce((a,h)=>a+h.total,0));
  document.getElementById('lap-total').textContent=rp(history.reduce((a,h)=>a+h.total,0));
  document.getElementById('lap-sesi').textContent=todayH.length+' sesi';
  document.getElementById('lap-avg').textContent=fdur(avgD);
  const types=['PS5','PS4','PS3'];
  document.getElementById('breakdown-row').innerHTML=types.map(t=>{
    const d=history.filter(h=>(h.console_type||h.tipe||'').toUpperCase().includes(t));
    return `<div class="bd-card"><div class="bd-type">${consBadge(t)}</div><div class="bd-rev">${rp(d.reduce((a,h)=>a+h.total,0))}</div><div class="bd-sesi">${d.length} sesi total</div></div>`;
  }).join('');
  const chart=document.getElementById('chart-bars');
  const days=[];
  for(let i=6;i>=0;i--){
    const d=new Date();d.setDate(d.getDate()-i);d.setHours(0,0,0,0);
    const dH=history.filter(h=>{const hd=new Date(h.created_at);hd.setHours(0,0,0,0);return hd.getTime()===d.getTime();});
    days.push({lbl:d.toLocaleDateString('id-ID',{weekday:'short',day:'numeric'}),rev:dH.reduce((a,h)=>a+h.total,0)});
  }
  const maxRev=Math.max(...days.map(d=>d.rev),1);
  chart.innerHTML=days.map(d=>`<div class="bar-row"><div class="bar-lbl">${d.lbl}</div><div class="bar-bg"><div class="bar-fill" style="width:${(d.rev/maxRev*100).toFixed(1)}%"></div></div><div class="bar-val">${d.rev>0?rp(d.rev):'—'}</div></div>`).join('');
  const tb=document.getElementById('tbl-lap');
  if(!todayH.length){tb.innerHTML='<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:20px">Belum ada transaksi hari ini</td></tr>';return;}
  tb.innerHTML=todayH.map(h=>`<tr><td>${esc(h.unit_name)}</td><td>${consBadge(h.console_type||h.tipe)}</td><td>${esc(h.customer)}</td><td>${fdur(h.duration_minutes)}</td><td class="mono" style="color:#f0b429;font-weight:700">${rp(h.total)}</td></tr>`).join('');
}

// ─── EXPORT ───────────────────────────────────────────────────
function exportCSV(scope) {
  const d=scope==='today'?history.filter(h=>isToday(h.created_at)):history;
  if(!d.length){toast('Tidak ada data','err');return;}
  const rows=[['No','Unit','Konsol','Pelanggan','Durasi (menit)','Mulai','Selesai','Total']];
  d.forEach((h,i)=>rows.push([i+1,h.unit_name,h.console_type||h.tipe||'—',h.customer,h.duration_minutes,ft(h.start_time),ft(h.end_time),h.total]));
  const blob=new Blob([rows.map(r=>r.join(',')).join('\n')],{type:'text/csv;charset=utf-8;'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);
  a.download=`rentalzone-${new Date().toLocaleDateString('id-ID').replace(/\//g,'-')}.csv`;a.click();
  toast('CSV diunduh!','ok');
}

// ─── MODAL MULAI ──────────────────────────────────────────────
function showMulai(uid) {
  const u=units.find(x=>x.id===uid);if(!u)return;
  miUnitId=uid;miJam=1;miCons=u.tipe||'PS3';
  document.getElementById('mi-unit').value=`${u.tipe} ${u.nomor} — ${rp(u.harga)}/jam`;
  document.getElementById('mi-nama').value='';
  document.getElementById('mi-cons-custom').value='';
  updConsBtns(miCons);
  buildPkg(u.harga);
  updJam('mi',miJam,u.harga);
  openM('m-mulai');
}
function buildPkg(h){document.getElementById('mi-pkg').innerHTML=[1,2,3,4,6,8].map(j=>`<button class="pkg-btn" onclick="setPkg(${j})">${j}j</button>`).join('');}
function setPkg(j){miJam=j;const u=units.find(x=>x.id===miUnitId);updJam('mi',j,u?.harga||10000);document.querySelectorAll('#mi-pkg .pkg-btn').forEach((b,i)=>b.classList.toggle('sel',[1,2,3,4,6,8][i]===j));}
function chgJam(p,d){
  if(p==='mi'){miJam=Math.max(1,Math.min(12,miJam+d));}
  else{tjJam=Math.max(1,Math.min(8,tjJam+d));}
  const j=p==='mi'?miJam:tjJam;
  const u=units.find(x=>x.id===(p==='mi'?miUnitId:tjUnitId));
  updJam(p,j,u?.harga||10000);
  if(p==='mi')document.querySelectorAll('#mi-pkg .pkg-btn').forEach(b=>b.classList.remove('sel'));
}
function updJam(p,j,h){
  const t=j*h, e=new Date(Date.now()+j*3600*1000);
  document.getElementById(p+'-jam-val').textContent=j+' JAM';
  const hint=document.getElementById(p+'-hint');if(hint)hint.textContent=`Selesai ${ft(e.toISOString())} — Bayar ${rp(t)}`;
  const tv=document.getElementById(p+'-total');if(tv)tv.textContent=rp(t);
}
function selCons(c){miCons=c;updConsBtns(c);document.getElementById('mi-cons-custom').value='';}
function setConsCustom(){const v=document.getElementById('mi-cons-custom').value;if(v){miCons=v;updConsBtns(null);}}
function updConsBtns(sel){
  const btns=document.querySelectorAll('#mi-cons-btns .cons-btn');
  const map=['PS3','PS4','PS5'];
  btns.forEach((b,i)=>{b.className='cons-btn';if(sel&&sel===map[i])b.className='cons-btn c-'+sel.toLowerCase();});
}

async function konfMulai() {
  const u=units.find(x=>x.id===miUnitId);if(!u)return;
  const nama=document.getElementById('mi-nama').value.trim()||'Guest';
  const cons=document.getElementById('mi-cons-custom').value.trim()||miCons;
  const st=new Date(),et=new Date(st.getTime()+miJam*3600*1000);
  const total=miJam*u.harga;
  // Tutup modal mulai DULU sebelum buka struk
  closeM('m-mulai');
  if (DEMO) {
    const ns={id:genId(),unit_id:miUnitId,unit_name:`${u.tipe} ${u.nomor}`,customer:nama,console_type:cons,start_time:st.toISOString(),end_time:et.toISOString(),duration_minutes:miJam*60,harga:u.harga};
    sessions.push(ns);
    renderAll();
    showStruk('awal',`${u.tipe} ${u.nomor}`,cons,nama,st,miJam*60,et,total);
    toast(`▶ ${u.tipe} ${u.nomor} dimulai!`,'ok');
    return;
  }
  try {
    await api('session_start',{unit_id:miUnitId,unit_name:`${u.tipe} ${u.nomor}`,customer:nama,console_type:cons,start_time:fmtDT(st),end_time:fmtDT(et),duration_minutes:miJam*60,harga:u.harga});
    showStruk('awal',`${u.tipe} ${u.nomor}`,cons,nama,st,miJam*60,et,total);
    toast(`▶ ${u.tipe} ${u.nomor} dimulai!`,'ok');
    await fetchAll();
  } catch(e) { toast('Gagal: '+e.message,'err'); }
}

// ─── MODAL TAMBAH ─────────────────────────────────────────────
function showTambah(uid) {
  const u=units.find(x=>x.id===uid),s=getSess(uid);if(!u||!s)return;
  tjUnitId=uid;tjSessId=s.id;tjJam=1;
  document.getElementById('tj-unit').value=`${u.tipe} ${u.nomor}`;
  updJam('tj',1,u.harga);openM('m-tambah');
}
async function konfTambah() {
  const u=units.find(x=>x.id===tjUnitId),s=getSess(tjUnitId);if(!u||!s)return;
  const ne=new Date(new Date(s.end_time).getTime()+tjJam*3600*1000),ext=tjJam*u.harga;
  closeM('m-tambah');
  if (DEMO) {
    const i=sessions.findIndex(x=>x.id===s.id);
    if(i>-1)sessions[i]={...sessions[i],end_time:ne.toISOString(),duration_minutes:s.duration_minutes+tjJam*60};
    renderAll();
    showStruk('tambah',`${u.tipe} ${u.nomor}`,s.console_type,s.customer,new Date(s.start_time),tjJam*60,ne,ext);
    toast(`+${tjJam}j untuk ${u.tipe} ${u.nomor}`,'info');
    return;
  }
  try {
    await api('session_extend',{id:s.id,end_time:fmtDT(ne),duration_minutes:s.duration_minutes+tjJam*60});
    showStruk('tambah',`${u.tipe} ${u.nomor}`,s.console_type,s.customer,new Date(s.start_time),tjJam*60,ne,ext);
    toast(`+${tjJam}j untuk ${u.tipe} ${u.nomor}`,'info');
    await fetchAll();
  } catch(e) { toast('Gagal: '+e.message,'err'); }
}

// ─── MODAL SIMPAN ─────────────────────────────────────────────
function showSimpan(uid) {
  const u=units.find(x=>x.id===uid),s=getSess(uid);if(!u||!s)return;
  const r=remSecs(s);if(r<=0){toast('Waktu sudah habis, gunakan Akhiri Sesi','err');return;}
  spUnitId=uid;spSessId=s.id;
  document.getElementById('sp-unit').textContent=`${u.tipe} ${u.nomor}`;
  document.getElementById('sp-nama').textContent=s.customer;
  document.getElementById('sp-cons').textContent=s.console_type;
  document.getElementById('sp-sisa').textContent=fdur(Math.ceil(r/60));
  openM('m-simpan');
}
async function konfSimpan() {
  const u=units.find(x=>x.id===spUnitId),s=sessions.find(x=>x.id===spSessId);if(!u||!s)return;
  const r=remSecs(s),rm=Math.ceil(r/60);
  if(rm<=0){toast('Waktu sudah habis!','err');return;}
  closeM('m-simpan');
  if (DEMO) {
    sessions=sessions.filter(x=>x.id!==s.id);
    savedSess.push({id:genId(),unit_id:null,unit_name:`${u.tipe} ${u.nomor}`,customer:s.customer,console_type:s.console_type,remaining_minutes:rm,saved_at:new Date().toISOString()});
    toast(`💾 Sesi ${s.customer} disimpan! Sisa ${fdur(rm)}`,'purple');renderAll();return;
  }
  try {
    await api('saved_add',{unit_id:null,unit_name:`${u.tipe} ${u.nomor}`,customer:s.customer,console_type:s.console_type,remaining_minutes:rm});
    await api('session_delete',{id:s.id});
    toast(`💾 Sesi ${s.customer} disimpan! Sisa ${fdur(rm)}`,'purple');
    await fetchAll();
  } catch(e) { toast('Gagal simpan: '+e.message,'err'); }
}

// ─── MODAL RESUME ─────────────────────────────────────────────
function showResume(savedId) {
  const sv=savedSess.find(x=>x.id===savedId);if(!sv)return;
  rsId=savedId;
  document.getElementById('rs-nama').textContent=sv.customer;
  document.getElementById('rs-cons').textContent=sv.console_type;
  document.getElementById('rs-sisa').textContent=fdur(sv.remaining_minutes);
  document.getElementById('rs-saved').textContent=ft(sv.saved_at);
  const sel=document.getElementById('rs-unit-sel');
  const availUnits=units.filter(u=>unitStatus(u)==='avail');
  sel.innerHTML='<option value="">— Pilih Unit —</option>'+
    availUnits.map(u=>`<option value="${u.id}">${u.tipe} ${u.nomor} — ${rp(u.harga)}/jam</option>`).join('');
  if(!availUnits.length) sel.innerHTML='<option value="">Tidak ada unit tersedia</option>';
  openM('m-resume');
}
function konfHapusSaved(){if(!confirm('Hapus sisa waktu ini?'))return;hapusSavedId(rsId);closeM('m-resume');}
async function konfResume() {
  const sv=savedSess.find(x=>x.id===rsId);if(!sv)return;
  const uid=document.getElementById('rs-unit-sel').value;
  if(!uid){toast('Pilih unit dulu!','err');return;}
  const u=units.find(x=>x.id===uid);if(!u){toast('Unit tidak valid','err');return;}
  const st=new Date(),et=new Date(st.getTime()+sv.remaining_minutes*60*1000);
  closeM('m-resume');
  if (DEMO) {
    savedSess=savedSess.filter(x=>x.id!==rsId);
    sessions.push({id:genId(),unit_id:u.id,unit_name:`${u.tipe} ${u.nomor}`,customer:sv.customer,console_type:sv.console_type,start_time:st.toISOString(),end_time:et.toISOString(),duration_minutes:sv.remaining_minutes,harga:u.harga});
    toast(`▶ Sesi ${sv.customer} dimulai di ${u.tipe} ${u.nomor}`,'purple');renderAll();return;
  }
  try {
    await api('session_start',{unit_id:u.id,unit_name:`${u.tipe} ${u.nomor}`,customer:sv.customer,console_type:sv.console_type,start_time:fmtDT(st),end_time:fmtDT(et),duration_minutes:sv.remaining_minutes,harga:u.harga});
    await api('saved_delete',{id:rsId});
    toast(`▶ Sesi ${sv.customer} dimulai di ${u.tipe} ${u.nomor}`,'purple');
    await fetchAll();
  } catch(e) { toast('Gagal: '+e.message,'err'); }
}
async function hapusSavedId(id) {
  if(DEMO){savedSess=savedSess.filter(x=>x.id!==id);toast('Simpanan dihapus','info');renderAll();return;}
  try{await api('saved_delete',{id});toast('Simpanan dihapus','info');await fetchAll();}catch(e){toast('Gagal: '+e.message,'err');}
}

// ─── MODAL STOP ───────────────────────────────────────────────
function showStop(uid) {
  const u=units.find(x=>x.id===uid),s=getSess(uid);if(!u||!s)return;
  stUnitId=uid;stSessId=s.id;
  const r=remSecs(s);
  document.getElementById('st-unit').textContent=`${u.tipe} ${u.nomor}`;
  document.getElementById('st-nama').textContent=s.customer;
  document.getElementById('st-cons').textContent=s.console_type;
  document.getElementById('st-mulai').textContent=ft(s.start_time);
  document.getElementById('st-sisa').textContent=r>0?fcd(r):'SUDAH LEWAT';
  openM('m-stop');
}
async function konfStop() {
  const u=units.find(x=>x.id===stUnitId),s=sessions.find(x=>x.id===stSessId);if(!u||!s)return;
  const et=new Date(),dur=Math.max(1,Math.ceil((et.getTime()-new Date(s.start_time).getTime())/60000));
  const total=Math.ceil(dur/60*u.harga);
  closeM('m-stop');
  if (DEMO) {
    history.unshift({id:genId(),unit_name:`${u.tipe} ${u.nomor}`,tipe:u.tipe,console_type:s.console_type,customer:s.customer,duration_minutes:dur,total,start_time:s.start_time,end_time:et.toISOString(),created_at:et.toISOString()});
    sessions=sessions.filter(x=>x.id!==s.id);
    toast(`■ Sesi selesai. Total ${rp(total)}`,'ok');renderAll();return;
  }
  try {
    await api('history_add',{unit_name:`${u.tipe} ${u.nomor}`,tipe:u.tipe,console_type:s.console_type,customer:s.customer,duration_minutes:dur,total,start_time:fmtDT(new Date(s.start_time)),end_time:fmtDT(et)});
    await api('session_delete',{id:s.id});
    toast(`■ Sesi selesai. Total ${rp(total)}`,'ok');
    await fetchAll();
  } catch(e) { toast('Gagal: '+e.message,'err'); }
}

// ─── UNIT CRUD ────────────────────────────────────────────────
function showModalUnit(id) {
  euId=id||null;
  document.getElementById('mu-title').textContent=id?'✏ Edit Unit PS':'+ Tambah Unit PS';
  document.getElementById('eu-id').value=id||'';
  if(id){const u=units.find(x=>x.id===id);if(u){document.getElementById('eu-no').value=u.nomor;document.getElementById('eu-tipe').value=u.tipe;document.getElementById('eu-harga').value=u.harga;}}
  else{document.getElementById('eu-no').value='';document.getElementById('eu-tipe').value='';document.getElementById('eu-harga').value='10000';}
  openM('m-unit');
}
function euSelC(v){document.getElementById('eu-tipe').value=v;}
async function simpanUnit() {
  const no=parseInt(document.getElementById('eu-no').value),tipe=document.getElementById('eu-tipe').value.trim(),harga=parseInt(document.getElementById('eu-harga').value);
  if(!no||!tipe||!harga){toast('Lengkapi semua field!','err');return;}
  const p={nomor:no,tipe,harga};
  if(DEMO){
    if(euId){const i=units.findIndex(x=>x.id===euId);if(i>-1)units[i]={...units[i],...p};toast('Unit diperbarui','ok');}
    else{units.push({id:genId(),...p});toast('Unit ditambahkan','ok');}
    closeM('m-unit');renderAll();return;
  }
  try {
    if(euId){await api('unit_edit',{id:euId,...p});toast('Unit diperbarui','ok');}
    else{await api('unit_add',p);toast('Unit ditambahkan','ok');}
    closeM('m-unit');await fetchAll();
  }catch(e){toast('Gagal: '+e.message,'err');}
}
async function hapusUnit(id,name) {
  if(!confirm(`Hapus "${name}"?`))return;
  if(DEMO){sessions=sessions.filter(x=>x.unit_id!==id);savedSess=savedSess.filter(x=>x.unit_id!==id);units=units.filter(x=>x.id!==id);toast(`"${name}" dihapus`,'info');renderAll();return;}
  try{await api('unit_delete',{id});toast(`"${name}" dihapus`,'info');await fetchAll();}catch(e){toast('Gagal: '+e.message,'err');}
}

// ─── RIWAYAT CRUD ─────────────────────────────────────────────
async function hapusSatuRw(id) {
  if(!confirm('Hapus riwayat ini?'))return;
  if(DEMO){history=history.filter(x=>x.id!==id);toast('Dihapus','info');renderAll();return;}
  try{await api('history_delete',{id});toast('Dihapus','info');await fetchAll();}catch(e){toast('Gagal: '+e.message,'err');}
}
async function hapusSemuaRiwayat() {
  if(!confirm('Hapus SEMUA riwayat?'))return;
  if(DEMO){history=[];toast('Semua riwayat dihapus','info');renderAll();return;}
  try{await api('history_delete_all',{});toast('Semua dihapus','info');await fetchAll();}catch(e){toast('Gagal: '+e.message,'err');}
}

// ─── STRUK — FIX TIDAK DOBEL ──────────────────────────────────
// Fungsi showStruk hanya mengisi data DAN membuka overlay struk.
// Modal lain sudah ditutup SEBELUM fungsi ini dipanggil (closeM di konfMulai/konfTambah).
// Tombol cetak menggunakan window.print() yang hanya print .struk-wrap via CSS @media print.
function showStruk(type, unit, cons, nama, mulai, dur, berakhir, total) {
  const bCls={awal:'sb-awal',tambah:'sb-tambah',resume:'sb-resume'}[type];
  const bTxt={awal:'PEMBAYARAN AWAL',tambah:'TAMBAH WAKTU',resume:'LANJUT SESI'}[type];
  document.getElementById('s-badge').className='s-badge '+bCls;
  document.getElementById('s-badge').textContent=bTxt;
  document.getElementById('s-unit').textContent=unit;
  document.getElementById('s-cons').textContent=cons;
  document.getElementById('s-nama').textContent=nama;
  document.getElementById('s-mulai').textContent=ft(mulai.toISOString());
  document.getElementById('s-dur').textContent=fdur(dur);
  document.getElementById('s-akhir').textContent=ft(berakhir.toISOString());
  document.getElementById('s-total').textContent=total>0?rp(total):'GRATIS (Lanjut Sesi)';
  // Buka hanya overlay struk — pastikan semua overlay lain sudah tertutup
  document.querySelectorAll('.overlay').forEach(o=>o.classList.remove('show'));
  document.getElementById('m-struk').classList.add('show');
}

// Cetak struk tanpa double: gunakan CSS @media print yang sudah benar
function cetakStruk() {
  window.print();
}

// ─── MODAL HELPERS ────────────────────────────────────────────
const openM  = id => document.getElementById(id).classList.add('show');
const closeM = id => document.getElementById(id).classList.remove('show');

// Klik overlay (area gelap di luar modal) hanya tutup modal itu sendiri
document.querySelectorAll('.overlay').forEach(o => {
  o.addEventListener('click', e => {
    // Hanya tutup jika klik langsung di overlay (bukan di konten modal di dalamnya)
    if (e.target === o) o.classList.remove('show');
  });
});

// ─── DATETIME FORMAT ──────────────────────────────────────────
// MySQL butuh format 'YYYY-MM-DD HH:MM:SS', bukan ISO string
function fmtDT(d) {
  const pad = n => String(n).padStart(2,'0');
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

// ─── AUTO REFRESH ─────────────────────────────────────────────
setInterval(fetchAll, 15000);

// ─── INIT ─────────────────────────────────────────────────────
function initApp() {
  document.getElementById('tgl').textContent = new Date().toLocaleDateString('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  updateStatus(!DEMO);
  fetchAll();
  if (DEMO) {
    const b = document.createElement('div');
    b.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:9997;background:linear-gradient(90deg,#7c3aed,#a855f7);color:#fff;padding:8px 18px;font-size:.8rem;font-weight:700;display:flex;align-items:center;justify-content:space-between;gap:12px;';
    b.innerHTML = `<span>🟣 MODE DEMO — Data tidak tersimpan. <button onclick="showSettings()" style="background:rgba(255,255,255,.2);border:none;border-radius:5px;padding:2px 10px;color:#fff;cursor:pointer;font-weight:700;margin-left:8px">⚙ Setup Laragon</button></span><button onclick="this.parentElement.remove();document.querySelector('.main').style.paddingTop='30px'" style="background:rgba(255,255,255,.15);border:none;border-radius:5px;padding:3px 10px;color:#fff;cursor:pointer;font-weight:700">✕</button>`;
    document.body.prepend(b);
    document.querySelector('.main').style.paddingTop = '50px';
  }
}

window.addEventListener('DOMContentLoaded', () => {
  if (loadConfig()) {
    document.getElementById('setup-wiz').style.display = 'none';
    initApp();
  }
});
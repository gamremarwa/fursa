/* فرصة — job finder around you + tailored cover letter & CV. All data stays in this browser (localStorage). */
(function () {
'use strict';

/* ---------------- helpers ---------------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 10);
const enc = encodeURIComponent;
function toast(msg, ms = 2400) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('on'), ms); }
function modal(html) { $('#sheet').innerHTML = html; $('#modal').classList.remove('hidden'); }
function closeModal() { $('#modal').classList.add('hidden'); }
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal' || e.target.dataset.close != null) closeModal(); });

/* ---------------- storage ---------------- */
const KEY = 'fursa.v1';
const blankProfile = () => ({ name: '', title: '', phone: '', email: '', city: '', link: '', summary: '', skills: '', languages: '', exp: [], edu: [] });
let S;
try { S = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { S = {}; }
S.profile = Object.assign(blankProfile(), S.profile || {});
S.profileEn = Object.assign(blankProfile(), S.profileEn || {});
S.jobs = S.jobs || [];
S.loc = S.loc || null;
S.cats = S.cats || ['office', 'ngo', 'edu', 'tech'];
S.draft = S.draft || { title: '', co: '', req: '', lang: 'ar' };
let saveT;
const save = () => { clearTimeout(saveT); saveT = setTimeout(() => localStorage.setItem(KEY, JSON.stringify(S)), 150); };

/* ---------------- navigation ---------------- */
function go(page) {
  $$('#nav button').forEach(b => b.classList.toggle('on', b.dataset.page === page));
  $$('.page').forEach(p => p.classList.toggle('hidden', p.id !== 'page-' + page));
  if (page === 'map') setTimeout(() => map && map.invalidateSize(), 50);
  if (page === 'profile') renderProfile();
  if (page === 'jobs') renderJobs();
  if (page === 'cv') checkProfile();
  if (page === 'remote') { renderRemoteLinks(); if (!remote.length) searchRemote(); }
  location.hash = page;
}
$('#nav').addEventListener('click', e => { const b = e.target.closest('button'); if (b) go(b.dataset.page); });
document.addEventListener('click', e => { const a = e.target.closest('[data-goto]'); if (a) { e.preventDefault(); go(a.dataset.goto); } });

/* =====================================================================
   1) MAP — places near you (OpenStreetMap / Overpass) + job-site searches
   ===================================================================== */
const CATS = {
  office:  { t: 'شركات ومكاتب', ico: '🏢', c: '#1800AD', q: ['nwr["office"]["name"]["office"!~"^(government|ngo|association|foundation|charity|it|telecommunication|advertising_agency|insurance|accountant|financial)$"]'] },
  tech:    { t: 'تقنية وإعلام', ico: '💻', c: '#3A2BD1', q: ['nwr["office"~"^(it|telecommunication|advertising_agency|newspaper|coworking)$"]["name"]', 'nwr["amenity"="coworking_space"]["name"]'] },
  ngo:     { t: 'جمعيات ومؤسسات', ico: '🤝', c: '#14866D', q: ['nwr["office"~"^(ngo|association|foundation|charity|non_profit)$"]["name"]', 'nwr["amenity"="community_centre"]["name"]'] },
  edu:     { t: 'تعليم وتدريب', ico: '🎓', c: '#B7791F', q: ['nwr["amenity"~"^(school|college|university|kindergarten|language_school|training)$"]["name"]'] },
  health:  { t: 'صحة', ico: '🏥', c: '#C0364B', q: ['nwr["amenity"~"^(hospital|clinic|doctors|dentist|pharmacy)$"]["name"]'] },
  finance: { t: 'بنوك ومالية', ico: '🏦', c: '#0F6E8C', q: ['nwr["amenity"="bank"]["name"]', 'nwr["office"~"^(insurance|accountant|financial)$"]["name"]'] },
  gov:     { t: 'حكومي وبلديات', ico: '🏛️', c: '#555A6E', q: ['nwr["office"="government"]["name"]', 'nwr["amenity"~"^(townhall|post_office|courthouse)$"]["name"]'] },
  shop:    { t: 'محلات وتجارة', ico: '🛍️', c: '#8E44AD', q: ['nwr["shop"]["name"]'] },
  food:    { t: 'مطاعم وفنادق', ico: '🍽️', c: '#D35400', q: ['nwr["amenity"~"^(restaurant|cafe|fast_food)$"]["name"]', 'nwr["tourism"~"^(hotel|guest_house)$"]["name"]'] },
};
const PHOTON = {
  office: ['office'], tech: ['office:it', 'office:telecommunication', 'office:advertising_agency', 'office:newspaper', 'amenity:coworking_space'],
  ngo: ['office:ngo', 'office:association', 'office:foundation', 'office:charity', 'amenity:community_centre'],
  edu: ['amenity:school', 'amenity:college', 'amenity:university', 'amenity:kindergarten', 'amenity:language_school', 'amenity:training'],
  health: ['amenity:hospital', 'amenity:clinic', 'amenity:doctors', 'amenity:dentist', 'amenity:pharmacy'],
  finance: ['amenity:bank', 'office:insurance', 'office:accountant', 'office:financial'],
  gov: ['office:government', 'amenity:townhall', 'amenity:post_office', 'amenity:courthouse'],
  shop: ['shop'], food: ['amenity:restaurant', 'amenity:cafe', 'amenity:fast_food', 'tourism:hotel', 'tourism:guest_house'],
};
async function photon(cats, lat, lng, r) {
  const res = await Promise.all(cats.map(k => fetch(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}&radius=${r / 1000}&limit=50&` + PHOTON[k].map(t => 'osm_tag=' + enc(t)).join('&'))
    .then(x => { if (!x.ok) throw new Error(x.status); return x.json(); })));
  const els = [];
  res.forEach(d => (d.features || []).forEach(f => {
    const p = f.properties || {};
    els.push({ type: p.osm_type, id: p.osm_id, lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0],
      tags: { name: p.name, [p.osm_key]: p.osm_value, 'addr:street': p.street, 'addr:city': p.city || p.district } });
  }));
  return { elements: els };
}
const TYPE_AR = {
  company: 'شركة', it: 'تقنية معلومات', telecommunication: 'اتصالات', advertising_agency: 'وكالة إعلان', newspaper: 'إعلام', coworking: 'مساحة عمل', coworking_space: 'مساحة عمل',
  ngo: 'مؤسسة أهلية', association: 'جمعية', foundation: 'مؤسسة', charity: 'جمعية خيرية', community_centre: 'مركز مجتمعي', school: 'مدرسة', college: 'كلية', university: 'جامعة',
  kindergarten: 'روضة', language_school: 'مركز لغات', training: 'مركز تدريب', hospital: 'مستشفى', clinic: 'عيادة', doctors: 'عيادة', dentist: 'طبيب أسنان', pharmacy: 'صيدلية',
  bank: 'بنك', insurance: 'تأمين', accountant: 'محاسبة', financial: 'مالية', government: 'جهة حكومية', townhall: 'بلدية', post_office: 'بريد', courthouse: 'محكمة',
  restaurant: 'مطعم', cafe: 'كافيه', fast_food: 'وجبات سريعة', hotel: 'فندق', guest_house: 'نُزل', lawyer: 'محاماة', estate_agent: 'عقارات', architect: 'هندسة معمارية', educational_institution: 'مؤسسة تعليمية', travel_agent: 'سفر وسياحة', employment_agency: 'مكتب توظيف',
};
const DEFAULT = { lat: 31.9038, lng: 35.2034, city: 'رام الله', cityEn: 'Ramallah' };

let map, meMarker, circle, layer, places = [];
function initMap() {
  const c = S.loc || DEFAULT;
  map = L.map('map', { zoomControl: true }).setView([c.lat, c.lng], 14);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
  layer = L.layerGroup().addTo(map);
  map.on('click', e => setLoc(e.latlng.lat, e.latlng.lng, true));
  setLoc(c.lat, c.lng, false, c);
}
function setLoc(lat, lng, lookup, known) {
  S.loc = Object.assign(S.loc || {}, { lat, lng }); save();
  if (meMarker) meMarker.setLatLng([lat, lng]);
  else meMarker = L.marker([lat, lng], { icon: L.divIcon({ className: '', html: '<div class="me"></div>', iconSize: [18, 18] }), zIndexOffset: 1000 }).addTo(map).bindTooltip('إنتِ هون');
  drawCircle(); renderLinks();
  if (known && known.city) { $('#city').value = known.city; S.loc.city = known.city; S.loc.cityEn = known.cityEn; renderLinks(); }
  if (lookup) reverse(lat, lng);
}
function drawCircle() {
  if (!S.loc) return;
  const r = +$('#radius').value;
  if (circle) circle.remove();
  circle = L.circle([S.loc.lat, S.loc.lng], { radius: r, color: '#1800AD', weight: 1, fillOpacity: .05 }).addTo(map);
}
$('#radius').addEventListener('change', () => { drawCircle(); map.fitBounds(circle.getBounds()); });

async function reverse(lat, lng) {
  $('#where').textContent = 'بحدّد المنطقة…';
  const get = lang => fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=12&lat=${lat}&lon=${lng}&accept-language=${lang}`).then(r => r.json());
  try {
    const [ar, en] = await Promise.all([get('ar'), get('en')]);
    const pick = a => (a && (a.city || a.town || a.village || a.municipality || a.county || a.state) || '').replace(/[\u200e\u200f]/g, '');
    const city = pick(ar.address), cityEn = pick(en.address);
    Object.assign(S.loc, { city, cityEn }); save();
    $('#city').value = city;
    $('#where').textContent = '📍 ' + (ar.display_name || city).replace(/[\u200e\u200f]/g, '').split(/[،,]\s*/).slice(0, 3).join('، ');
    renderLinks();
  } catch { $('#where').textContent = 'ما قدرت أعرف اسم المنطقة، اكتبي المدينة بإيدك.'; }
}

$('#locBtn').addEventListener('click', () => {
  if (!navigator.geolocation) return toast('المتصفح ما بيدعم تحديد الموقع');
  $('#locBtn').disabled = true; $('#locBtn').textContent = '⏳ بحدّد موقعك…';
  navigator.geolocation.getCurrentPosition(p => {
    $('#locBtn').disabled = false; $('#locBtn').textContent = '📍 موقعي الحالي';
    setLoc(p.coords.latitude, p.coords.longitude, true);
    map.fitBounds(circle.getBounds());
    scan();
  }, err => {
    $('#locBtn').disabled = false; $('#locBtn').textContent = '📍 موقعي الحالي';
    toast(err.code === 1 ? 'لازم تسمحي للمتصفح يعرف موقعك (من أيقونة القفل جنب الرابط)' : 'ما قدرت أحدد الموقع، اضغطي على الخريطة بدالها', 4000);
  }, { enableHighAccuracy: true, timeout: 12000 });
});

/* job-site search links */
function renderLinks() {
  const kw = $('#kw').value.trim(), city = $('#city').value.trim(), cityEn = (S.loc && S.loc.cityEn) || '';
  const both = [kw, city].filter(Boolean).join(' ');
  const L_ = [
    ['🔎', 'Google وظائف', `https://www.google.com/search?ibp=htl;jobs&q=${enc('وظائف ' + both)}`],
    ['📰', 'Google آخر أسبوع', `https://www.google.com/search?tbs=qdr:w&q=${enc('مطلوب ' + both)}`],
    ['🇵🇸', 'Jobs.ps', `https://www.google.com/search?tbs=qdr:m&q=${enc('site:jobs.ps ' + (kw || 'وظيفة') + (city ? ' ' + city : ''))}`],
    ['💼', 'LinkedIn', `https://www.linkedin.com/jobs/search/?keywords=${enc(kw)}&location=${enc((cityEn ? cityEn + ', ' : '') + 'Palestine')}`],
    ['📘', 'فيسبوك', `https://www.facebook.com/search/posts/?q=${enc('مطلوب ' + both)}`],
    ['🧭', 'Bayt', `https://www.google.com/search?tbs=qdr:m&q=${enc('site:bayt.com ' + (kw || 'jobs') + ' Palestine')}`],
    ['🌐', 'فرصة.كوم', `https://www.for9a.com/en/jobs/countries/ps`],
    ['🇺🇳', 'وظائف الأمم المتحدة', `https://unjobs.org/countries/occupied-palestinian-territory`],
    ['🧑‍💻', 'مستقل', `https://mostaql.com/projects${kw ? '?keyword=' + enc(kw) : ''}`, 'فريلانس'],
  ];
  const ll = S.loc ? `@${S.loc.lat.toFixed(5)},${S.loc.lng.toFixed(5)},15z` : '';
  $('#gmaps').innerHTML = ['شركات', 'مؤسسات', 'مدارس', 'مراكز تدريب', 'مستشفيات', 'بنوك', 'شركة تسويق', 'مطبعة'].map(w => `<a href="https://www.google.com/maps/search/${enc(w)}/${ll}" target="_blank" rel="noopener">📍 ${w}</a>`).join('');
  $('#siteLinks').innerHTML = L_.map(([i, t, u, s]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${i} ${t}${s ? ` <small>${s}</small>` : ''}</a>`).join('');
}
['#kw', '#city'].forEach(s => $(s).addEventListener('input', () => { if (s === '#city' && S.loc) { S.loc.city = $('#city').value; save(); } renderLinks(); }));

/* category chips */
function renderCats() {
  $('#cats').innerHTML = Object.entries(CATS).map(([k, v]) => `<button class="chip ${S.cats.includes(k) ? 'on' : ''}" data-k="${k}">${v.ico} ${v.t}</button>`).join('');
}
$('#cats').addEventListener('click', e => {
  const b = e.target.closest('.chip'); if (!b) return;
  const k = b.dataset.k; S.cats = S.cats.includes(k) ? S.cats.filter(x => x !== k) : [...S.cats, k]; save(); renderCats();
});

const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
async function overpass(q, onTry) {
  let last;
  for (let round = 0; round < 2; round++) for (const u of OVERPASS) {
    try {
      onTry && onTry(round * OVERPASS.length + OVERPASS.indexOf(u));
      const r = await fetch(u, { method: 'POST', body: 'data=' + enc(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
      const t = await r.text();
      let j; try { j = JSON.parse(t); } catch { last = new Error('bad ' + r.status); continue; }
      if (j.remark && /error/i.test(j.remark)) { last = new Error(j.remark); continue; }
      return j;
    } catch (e) { last = e; }
  }
  throw last;
}
function catOf(t) {
  const o = t.office, a = t.amenity;
  if (/^(it|telecommunication|advertising_agency|newspaper|coworking)$/.test(o) || a === 'coworking_space') return 'tech';
  if (/^(ngo|association|foundation|charity|non_profit)$/.test(o) || a === 'community_centre') return 'ngo';
  if (/^(insurance|accountant|financial)$/.test(o) || a === 'bank') return 'finance';
  if (o === 'government' || /^(townhall|post_office|courthouse)$/.test(a)) return 'gov';
  if (o) return 'office';
  if (/^(school|college|university|kindergarten|language_school|training)$/.test(a)) return 'edu';
  if (/^(hospital|clinic|doctors|dentist|pharmacy)$/.test(a)) return 'health';
  if (/^(restaurant|cafe|fast_food)$/.test(a) || t.tourism) return 'food';
  if (t.shop) return 'shop';
  return 'office';
}
function dist(a, b, c, d) { const R = 6371e3, r = Math.PI / 180, x = (c - a) * r, y = (d - b) * r; const h = Math.sin(x / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(y / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); }
const fmtD = m => m < 1000 ? Math.round(m) + ' م' : (m / 1000).toFixed(1) + ' كم';

async function scan() {
  if (!S.loc) return toast('حددي موقعك أول');
  if (!S.cats.length) return toast('اختاري نوع واحد على الأقل');
  const r = +$('#radius').value, { lat, lng } = S.loc;
  const parts = S.cats.flatMap(k => CATS[k].q).map(q => `${q}(around:${r},${lat},${lng});`).join('');
  const q = `[out:json][timeout:25];(${parts});out center tags 600;`;
  $('#scanBtn').disabled = true; $('#scanBtn').textContent = '⏳ عم بدوّر…';
  $('#places').innerHTML = '<div class="status">عم بجيب الأماكن من الخريطة…</div>';
  try {
    let data;
    try { data = await photon(S.cats, lat, lng, r); } catch { data = null; }
    if (!data || !data.elements.length) data = await overpass(q, n => { if (n) $('#places').innerHTML = `<div class="status">الخادم مزحوم، بجرب خادم ثاني (${n + 1})…</div>`; });
    const seen = new Set();
    places = data.elements.map(el => {
      const t = el.tags || {}, la = el.lat ?? el.center?.lat, lo = el.lon ?? el.center?.lon;
      const name = t['name:ar'] || t.name, key = name + '|' + Math.round(la * 2000);
      if (!name || la == null || seen.has(key)) return null; seen.add(key);
      const cat = catOf(t);
      if (!S.cats.includes(cat)) return null;
      const typ = t.office || t.amenity || t.shop || t.tourism || '';
      return {
        id: el.type + el.id, name, nameEn: t['name:en'] && t['name:en'] !== name ? t['name:en'] : '', cat, type: TYPE_AR[typ] || (t.shop ? 'محل' : typ.replace(/_/g, ' ')),
        lat: la, lng: lo, d: dist(lat, lng, la, lo),
        phone: t.phone || t['contact:phone'] || t.mobile || '', web: t.website || t['contact:website'] || t['contact:facebook'] || t.facebook || '', email: t.email || t['contact:email'] || '',
        addr: [t['addr:street'], t['addr:city']].filter(Boolean).join('، '),
      };
    }).filter(Boolean).sort((a, b) => a.d - b.d);
    drawPlaces();
  } catch (e) {
    $('#places').innerHTML = '<div class="status">خوادم الخريطة المجانية مزحومة هلّق. جربي كمان دقيقة، أو استعملي أزرار خرائط جوجل فوق.</div>';
  }
  $('#scanBtn').disabled = false; $('#scanBtn').textContent = '🔎 دوّري بالمنطقة';
}
$('#scanBtn').addEventListener('click', scan);

const pinIcon = (cat, saved) => L.divIcon({ className: '', iconSize: [26, 26], iconAnchor: [13, 26], popupAnchor: [0, -24],
  html: `<div class="pin" style="background:${saved ? '#14866D' : CATS[cat].c}"><span>${saved ? '📌' : CATS[cat].ico}</span></div>` });
const markers = {};
function placeActs(p) {
  const q = enc(`${p.name} وظائف`);
  return `<a href="https://www.google.com/search?q=${q}" target="_blank" rel="noopener">🔍 وظائف عندهم</a>` +
    `<a href="https://www.facebook.com/search/top/?q=${enc(p.name)}" target="_blank" rel="noopener">📘 صفحتهم</a>` +
    (p.web ? `<a href="${esc(/^https?:/.test(p.web) ? p.web : 'https://' + p.web)}" target="_blank" rel="noopener">🌐 موقعهم</a>` : '') +
    (p.phone ? `<a href="tel:${esc(p.phone.split(';')[0])}">☎ اتصال</a>` : '') +
    (p.email ? `<a href="mailto:${esc(p.email)}">✉ إيميل</a>` : '') +
    `<a href="https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}" target="_blank" rel="noopener">🧭 الطريق</a>` +
    `<button data-save-place="${esc(p.id)}">➕ لقائمتي</button>`;
}
function drawPlaces() {
  layer.clearLayers();
  for (const k in markers) delete markers[k];
  const savedIds = new Set(S.jobs.map(j => j.placeId).filter(Boolean));
  places.forEach(p => {
    markers[p.id] = L.marker([p.lat, p.lng], { icon: pinIcon(p.cat, savedIds.has(p.id)) }).addTo(layer)
      .bindPopup(`<b>${esc(p.name)}</b>${p.nameEn ? `<br><small>${esc(p.nameEn)}</small>` : ''}<br><span class="tag">${esc(p.type)}</span> · ${fmtD(p.d)}<div class="item"><div class="acts">${placeActs(p)}</div></div>`);
  });
  drawSavedJobs();
  $('#placesCount').textContent = places.length ? `(${places.length})` : '';
  $('#places').innerHTML = places.length ? places.slice(0, 150).map(p => `
    <div class="item" data-pid="${esc(p.id)}">
      <b>${CATS[p.cat].ico} ${esc(p.name)}</b>
      <div class="meta"><span>${esc(p.type)}</span><span>${fmtD(p.d)}</span>${p.addr ? `<span>${esc(p.addr)}</span>` : ''}</div>
      <div class="acts">${placeActs(p)}</div>
    </div>`).join('') + (places.length > 150 ? '<div class="status">وفي كمان على الخريطة…</div>' : '')
    : '<div class="status">ما لقيت أماكن مسجّلة على الخريطة بهالمسافة. كبّري المسافة أو زيدي الأنواع.</div>';
}
$('#places').addEventListener('click', e => {
  if (e.target.closest('a,button')) return;
  const it = e.target.closest('[data-pid]'); if (!it) return;
  const m = markers[it.dataset.pid]; if (m) { map.flyTo(m.getLatLng(), 17, { duration: .6 }); m.openPopup(); if (innerWidth < 900) scrollTo({ top: 0, behavior: 'smooth' }); }
});
document.addEventListener('click', e => {
  const b = e.target.closest('[data-save-place]'); if (!b) return;
  const p = places.find(x => x.id === b.dataset.savePlace); if (!p) return;
  if (S.jobs.some(j => j.placeId === p.id)) return toast('موجودة أصلاً بقائمتك');
  S.jobs.unshift({ id: uid(), placeId: p.id, title: 'تواصل / سؤال عن شواغر', co: p.name, link: p.web, phone: p.phone, email: p.email, lat: p.lat, lng: p.lng, status: 'saved', date: today(), notes: p.type });
  save(); updateCount(); drawPlaces(); toast('انضافت لوظائفي 📌');
});
let savedLayer;
function drawSavedJobs() {
  if (!map) return;
  if (savedLayer) savedLayer.remove();
  savedLayer = L.layerGroup(S.jobs.filter(j => j.lat && !places.some(p => p.id === j.placeId)).map(j =>
    L.marker([j.lat, j.lng], { icon: pinIcon('office', true) }).bindPopup(`<b>${esc(j.co)}</b><br>${esc(j.title)}`))).addTo(map);
}

/* =====================================================================
   2) REMOTE JOBS — Remotive + Arbeitnow public APIs
   ===================================================================== */
let remote = [], rSrcOff = new Set();
const SRC = { 'Remote OK': '#0E0B2E', Jobicy: '#14866D', Remotive: '#1800AD', Arbeitnow: '#B7791F' };
const WORLD = /(worldwide|anywhere|global|emea|mena|middle east|asia|europe|international|^remote$|^$)/i;
const rtext = j => (j.title + ' ' + j.co + ' ' + (j.cat || '') + ' ' + (j.tags || '')).toLowerCase();
function renderRemoteLinks() {
  const kw = $('#rkw').value.trim() || 'designer', k = enc(kw);
  const mk = arr => arr.map(([i, t, u, s]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${i} ${t}${s ? ` <small>${s}</small>` : ''}</a>`).join('');
  $('#rLinksJobs').innerHTML = mk([
    ['💼', 'LinkedIn عن بُعد', `https://www.linkedin.com/jobs/search/?keywords=${k}&f_WT=2&location=Worldwide&sortBy=DD`],
    ['🔎', 'Google وظائف', `https://www.google.com/search?ibp=htl;jobs&q=${enc('remote ' + kw)}`],
    ['🟦', 'Indeed', `https://www.indeed.com/jobs?q=${k}&l=Remote&sort=date`],
    ['🏠', 'We Work Remotely', `https://weworkremotely.com/remote-jobs/search?term=${k}`],
    ['🏔️', 'Himalayas', `https://himalayas.app/jobs?q=${k}`],
    ['🧭', 'Working Nomads', `https://www.workingnomads.com/jobs?tag=${k}`],
    ['🚀', 'Wellfound', `https://wellfound.com/jobs?query=${k}&remote=true`, 'شركات ناشئة'],
    ['🌐', 'Remote.co', `https://remote.co/remote-jobs/search/?search_keywords=${k}`],
    ['🧑‍💻', 'Remote OK', `https://remoteok.com/remote-${encodeURIComponent(kw.toLowerCase().replace(/\s+/g, '-'))}-jobs`],
    ['🗂️', 'Jobicy', `https://jobicy.com/?s=${k}`],
  ]);
  $('#rLinksFree').innerHTML = mk([
    ['🟩', 'Upwork', `https://www.upwork.com/nx/search/jobs/?q=${k}&sort=recency`],
    ['🔵', 'Freelancer', `https://www.freelancer.com/jobs/?keyword=${k}`],
    ['🟢', 'Fiverr', `https://www.fiverr.com/search/gigs?query=${k}`, 'شوفي المنافسين والأسعار'],
    ['🟠', 'PeoplePerHour', `https://www.peopleperhour.com/freelance-jobs?q=${k}`],
    ['🟣', 'Contra', `https://contra.com/search/projects?query=${k}`],
    ['🎨', 'Behance Jobs', `https://www.behance.net/joblist?search=${k}`, 'للمصممين'],
    ['🎨', 'Dribbble Jobs', `https://dribbble.com/jobs?keyword=${k}&location=Anywhere`, 'للمصممين'],
  ]);
  $('#rLinksArab').innerHTML = mk([
    ['🧑‍💻', 'مستقل', `https://mostaql.com/projects?keyword=${k}`],
    ['🟡', 'خمسات (طلبات)', `https://khamsat.com/community/requests`],
    ['🧭', 'Bayt عن بُعد', `https://www.google.com/search?tbs=qdr:m&q=${enc('site:bayt.com remote ' + kw)}`],
    ['💼', 'LinkedIn الإمارات', `https://www.linkedin.com/jobs/search/?keywords=${k}&f_WT=2&location=United%20Arab%20Emirates&sortBy=DD`],
    ['💼', 'LinkedIn السعودية', `https://www.linkedin.com/jobs/search/?keywords=${k}&f_WT=2&location=Saudi%20Arabia&sortBy=DD`],
    ['📘', 'فيسبوك', `https://www.facebook.com/search/posts/?q=${enc('مطلوب عن بعد ' + kw)}`],
    ['🌐', 'فرصة.كوم', `https://www.for9a.com/en/opportunity?type=jobs`],
  ]);
}
const getJ = u => fetch(u).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
async function searchRemote() {
  const kw = $('#rkw').value.trim(), k = kw.toLowerCase();
  renderRemoteLinks();
  $('#rBtn').disabled = true;
  $('#rList').innerHTML = '<div class="status">عم بجيب الوظائف من 4 مواقع…</div>';
  const out = [], kws = k.split(/\s+/).filter(Boolean).map(w => w.length > 5 ? w.replace(/(ers|er|ing|s)$/, '') : w), has = j => !kws.length || kws.every(w => rtext(j).includes(w));
  const tasks = [
    getJ('https://remoteok.com/api').then(d => d.filter(j => j.id).forEach(j => out.push({
      id: 'ro' + j.id, title: j.position, co: j.company, url: j.url, where: j.location || 'Worldwide', tags: (j.tags || []).join(' '), cat: (j.tags || []).slice(0, 3).join(', '),
      date: (j.date || '').slice(0, 10), salary: j.salary_min ? `$${Math.round(j.salary_min / 1000)}k–${Math.round(j.salary_max / 1000)}k` : '', src: 'Remote OK', desc: j.description,
    }))),
    getJ('https://jobicy.com/api/v2/remote-jobs?count=100').then(d => (d.jobs || []).forEach(j => out.push({
      id: 'jc' + j.id, title: textOf(j.jobTitle), co: j.companyName, url: j.url, where: j.jobGeo, type: [].concat(j.jobType || []).join(', '), cat: [].concat(j.jobIndustry || []).map(textOf).join(', '),
      date: (j.pubDate || '').slice(0, 10), salary: j.annualSalaryMin ? `${j.salaryCurrency || '$'} ${j.annualSalaryMin}–${j.annualSalaryMax}` : '', src: 'Jobicy', desc: j.jobDescription,
    }))),
    getJ(`https://remotive.com/api/remote-jobs?limit=100${kw ? '&search=' + enc(kw) : ''}`).then(d => (d.jobs || []).forEach(j => out.push({
      id: 'rm' + j.id, title: j.title, co: j.company_name, url: j.url, where: j.candidate_required_location, type: (j.job_type || '').replace(/_/g, ' '), cat: j.category, tags: (j.tags || []).join(' '),
      date: (j.publication_date || '').slice(0, 10), salary: j.salary, src: 'Remotive', desc: j.description, pre: true,
    }))),
    ...[1, 2, 3].map(p => getJ('https://www.arbeitnow.com/api/job-board-api?page=' + p).then(d => (d.data || []).filter(j => j.remote).forEach(j => out.push({
      id: 'an' + j.slug, title: j.title, co: j.company_name, url: j.url, where: j.location, type: (j.job_types || []).join(', '), cat: (j.tags || []).slice(0, 3).join(', '), tags: (j.tags || []).join(' '),
      date: j.created_at ? new Date(j.created_at * 1000).toISOString().slice(0, 10) : '', src: 'Arbeitnow', desc: j.description,
    })))),
  ];
  const res = await Promise.allSettled(tasks);
  $('#rBtn').disabled = false;
  const seen = new Set();
  remote = out.filter(j => (j.pre && kw) || has(j)).filter(j => { const key = (j.title + '|' + j.co).toLowerCase(); if (seen.has(key)) return false; seen.add(key); return true; })
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  remote.failed = res.every(r => r.status === 'rejected');
  drawRemote();
}
function drawRemote() {
  const counts = {}; remote.forEach(j => counts[j.src] = (counts[j.src] || 0) + 1);
  $('#rSrc').innerHTML = Object.keys(SRC).map(s => `<button class="chip ${rSrcOff.has(s) ? '' : 'on'}" data-src="${s}">${s} (${counts[s] || 0})</button>`).join('');
  const world = $('#rWorld').checked;
  const list = remote.filter(j => !rSrcOff.has(j.src) && (!world || WORLD.test(String(j.where || '').trim())));
  $('#rCount').textContent = remote.length ? `(${list.length})` : '';
  if (!list.length) {
    $('#rList').innerHTML = `<div class="status">${remote.failed ? 'المواقع ما ردّت هلّق، جربي كمان شوي.' : remote.length ? 'في نتائج بس مش لكل الدول. شيلي علامة "بس اللي بتقبل من أي دولة" لتشوفيها.' : 'ما في نتائج بهالكلمة. جربي كلمة إنجليزية أعم (مثلاً design أو marketing)، أو استعملي أزرار المواقع فوق.'}</div>`;
    return;
  }
  $('#rList').innerHTML = list.slice(0, 200).map(j => `
    <div class="item">
      <div class="row between"><b>${esc(j.title)}</b><span class="tag" style="background:${SRC[j.src]}14;color:${SRC[j.src]}">${esc(j.src)}</span></div>
      <div class="meta"><span>🏢 ${esc(j.co)}</span>${j.where ? `<span>🌍 ${esc(j.where)}</span>` : ''}${j.type ? `<span>${esc(j.type)}</span>` : ''}${j.date ? `<span>📅 ${esc(j.date)}</span>` : ''}${j.salary ? `<span>💰 ${esc(j.salary)}</span>` : ''}</div>
      <div class="acts"><a href="${esc(j.url)}" target="_blank" rel="noopener">فتح الإعلان ↗</a><button data-rsave="${esc(j.id)}">📌 احفظي</button><button data-rcv="${esc(j.id)}">✍️ سيرة وخطاب إلها</button></div>
    </div>`).join('') + (list.length > 200 ? '<div class="status">في أكثر. ضيّقي البحث بكلمة أدق.</div>' : '');
}
$('#rSrc').addEventListener('click', e => { const b = e.target.closest('[data-src]'); if (!b) return; const s = b.dataset.src; rSrcOff.has(s) ? rSrcOff.delete(s) : rSrcOff.add(s); drawRemote(); });
$('#rWorld').addEventListener('change', drawRemote);
$('#rkw').addEventListener('input', renderRemoteLinks);
const textOf = html => { const d = document.createElement('div'); d.innerHTML = String(html || '').replace(/<\/(p|li|h\d|div)>|<br\s*\/?>/gi, '\n'); return d.textContent.replace(/\n\s*\n+/g, '\n').trim(); };
function reqFromDesc(desc) {
  const t = textOf(desc); const lines = t.split('\n').map(s => s.trim()).filter(s => s.length > 12 && s.length < 260);
  const i = lines.findIndex(l => /requirement|qualification|what you|you have|you bring|skills|profile|المتطلبات|المؤهلات/i.test(l));
  return (i >= 0 ? lines.slice(i + 1, i + 14) : lines.slice(0, 14)).join('\n');
}
$('#rBtn').addEventListener('click', searchRemote);
$('#rkw').addEventListener('keydown', e => { if (e.key === 'Enter') searchRemote(); });
$('#rList').addEventListener('click', e => {
  const s = e.target.closest('[data-rsave]'), c = e.target.closest('[data-rcv]');
  const j = remote.find(x => x.id === (s || c || {}).dataset?.[s ? 'rsave' : 'rcv']); if (!j) return;
  if (s) { if (!S.jobs.some(x => x.link === j.url)) { S.jobs.unshift({ id: uid(), title: j.title, co: j.co, link: j.url, status: 'saved', date: today(), notes: 'عن بُعد · ' + (j.where || ''), req: reqFromDesc(j.desc) }); save(); updateCount(); } toast('انحفظت بوظائفي 📌'); }
  if (c) openInCv({ title: j.title, co: j.co, req: reqFromDesc(j.desc), lang: 'en' });
});

/* =====================================================================
   3) TRACKER — وظائفي
   ===================================================================== */
const ST = { saved: 'محفوظة', applied: 'قدّمت', interview: 'مقابلة', offer: 'عرض', rejected: 'ما زبطت' };
const today = () => new Date().toISOString().slice(0, 10);
let jf = 'all';
function updateCount() { $('#jobsCount').textContent = S.jobs.length || ''; }
function renderJobs() {
  const list = S.jobs.filter(j => jf === 'all' || j.status === jf);
  $('#jobList').innerHTML = list.length ? list.map(j => `
    <div class="item" data-jid="${j.id}">
      <div class="row between"><b>${esc(j.title || 'بدون مسمى')}</b>
        <button class="jstat js-${j.status}" data-cycle title="اضغطي لتغيير الحالة">${ST[j.status]}</button></div>
      <div class="meta"><span>🏢 ${esc(j.co || '—')}</span><span>📅 ${esc(j.date)}</span>${j.phone ? `<span>☎ ${esc(j.phone)}</span>` : ''}</div>
      ${j.notes ? `<p>${esc(j.notes)}</p>` : ''}
      <div class="acts">
        ${j.link ? `<a href="${esc(j.link)}" target="_blank" rel="noopener">فتح ↗</a>` : ''}
        <button data-jcv>✍️ سيرة وخطاب</button><button data-jedit>تعديل</button><button data-jdel>حذف</button>
      </div>
    </div>`).join('') : `<div class="status">${S.jobs.length ? 'ما في وظائف بهالحالة.' : 'لسا ما حفظتِ ولا وظيفة. احفظي من الخريطة أو من "عن بُعد"، أو ضيفي وحدة بإيدك.'}</div>`;
}
$('#jobFilter').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; jf = b.dataset.f; $$('#jobFilter button').forEach(x => x.classList.toggle('on', x === b)); renderJobs(); });
$('#addJob').addEventListener('click', () => jobForm());
$('#jobList').addEventListener('click', e => {
  const it = e.target.closest('[data-jid]'); if (!it) return; const j = S.jobs.find(x => x.id === it.dataset.jid);
  if (e.target.closest('[data-cycle]')) { const k = Object.keys(ST); j.status = k[(k.indexOf(j.status) + 1) % k.length]; save(); renderJobs(); }
  else if (e.target.closest('[data-jdel]')) { if (confirm('أحذفها؟')) { S.jobs = S.jobs.filter(x => x !== j); save(); updateCount(); renderJobs(); } }
  else if (e.target.closest('[data-jedit]')) jobForm(j);
  else if (e.target.closest('[data-jcv]')) openInCv({ title: j.title, co: j.co, req: j.req || '', lang: S.draft.lang });
});
function jobForm(j) {
  const n = !j; j = j || { id: uid(), title: '', co: '', link: '', status: 'saved', date: today(), notes: '', req: '' };
  modal(`<h2>${n ? 'وظيفة جديدة' : 'تعديل'}</h2>
    <label class="f"><span>المسمى</span><input id="m_title" value="${esc(j.title)}"></label>
    <label class="f"><span>الشركة</span><input id="m_co" value="${esc(j.co)}"></label>
    <label class="f"><span>رابط الإعلان</span><input id="m_link" dir="ltr" value="${esc(j.link)}"></label>
    <div class="grid2"><label class="f"><span>الحالة</span><select id="m_status">${Object.entries(ST).map(([k, v]) => `<option value="${k}" ${k === j.status ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <label class="f"><span>التاريخ</span><input id="m_date" type="date" value="${esc(j.date)}"></label></div>
    <label class="f"><span>المطلوب بالوظيفة</span><textarea id="m_req" rows="4">${esc(j.req || '')}</textarea></label>
    <label class="f"><span>ملاحظات</span><textarea id="m_notes" rows="2">${esc(j.notes)}</textarea></label>
    <div class="foot"><button class="btn ghost" data-close>إلغاء</button><button class="btn primary" id="m_ok">حفظ</button></div>`);
  $('#m_ok').onclick = () => {
    ['title', 'co', 'link', 'status', 'date', 'req', 'notes'].forEach(k => j[k] = $('#m_' + k).value.trim());
    if (n) S.jobs.unshift(j); save(); updateCount(); renderJobs(); closeModal();
  };
}

/* =====================================================================
   4) PROFILE — ملفي
   ===================================================================== */
let plang = 'ar';
const P = () => plang === 'en' ? S.profileEn : S.profile;
const hasEn = () => !!(S.profileEn.name || S.profileEn.summary || S.profileEn.exp.length);
const prof = lang => lang === 'en' && hasEn() ? S.profileEn : S.profile;
function renderProfile() {
  const p = P();
  const inp = (k, label, ph = '', attrs = '') => `<label class="f"><span>${label}</span><input data-k="${k}" value="${esc(p[k])}" placeholder="${esc(ph)}" ${attrs}></label>`;
  $('#profileForm').innerHTML = `
  <div class="card row between"><div><b>نسخة الملف</b><p class="hint" style="margin:2px 0 0">للسير الإنجليزية عبّي نسخة English (بالإنجليزي). لو فاضية، بستعمل العربية.</p></div>
    <div class="seg" id="plangSeg"><button data-pl="ar" class="${plang === 'ar' ? 'on' : ''}">عربي</button><button data-pl="en" class="${plang === 'en' ? 'on' : ''}">English</button></div>
    ${plang === 'en' && !hasEn() && S.profile.name ? '<button class="btn soft sm" id="copyAr">انسخي من العربي وترجمي فوقه</button>' : ''}</div>
  <div class="card"><h3>معلوماتي الأساسية ${plang === 'en' ? '(English)' : ''}</h3>
    <p class="hint" style="margin:0 0 10px">بتتعبّى مرة وحدة، وكل سيرة وخطاب بينبنوا منها. المعلومات بتضل على جهازك بس.</p>
    <div class="grid2">${inp('name', 'الاسم الكامل', 'مروة …')}${inp('title', 'مسماي المهني', 'مصممة جرافيك ومديرة سوشال ميديا')}
    ${inp('phone', 'الجوال', '+970 59…', 'dir="ltr"')}${inp('email', 'الإيميل', 'name@mail.com', 'dir="ltr"')}
    ${inp('city', 'المدينة', 'رام الله، فلسطين')}${inp('link', 'رابط أعمالي / لينكدإن', 'behance.net/…', 'dir="ltr"')}</div>
    <label class="f"><span>نبذة عني (3-4 أسطر)</span><textarea data-k="summary" rows="3" placeholder="شو بتعملي، وشو بيميّزك، وشو نوع الشغل اللي بتحبيه">${esc(p.summary)}</textarea></label>
    <label class="f"><span>مهاراتي (افصلي بفاصلة)</span><textarea data-k="skills" rows="2" placeholder="Photoshop, Illustrator, إدارة سوشال ميديا, كتابة محتوى, Canva, خدمة عملاء">${esc(p.skills)}</textarea></label>
    <label class="f"><span>اللغات</span><input data-k="languages" value="${esc(p.languages)}" placeholder="العربية (اللغة الأم)، الإنجليزية (جيد جداً)"></label>
  </div>
  <div class="card"><div class="row between"><h3>الخبرات</h3><button class="btn soft sm" data-add="exp">＋ خبرة</button></div>
    ${p.exp.map((e, i) => `<div class="repeat"><button class="btn danger xs x" data-rm="exp" data-i="${i}">حذف</button>
      <div class="grid2">${rIn('exp', i, 'role', 'المسمى', e.role)}${rIn('exp', i, 'org', 'الجهة', e.org, 'ServUp')}${rIn('exp', i, 'from', 'من', e.from, '2023')}${rIn('exp', i, 'to', 'إلى', e.to, 'الآن')}</div>
      <label class="f"><span>شو عملتِ وإنجازاتك (كل سطر نقطة)</span><textarea data-r="exp" data-i="${i}" data-f="points" rows="4" placeholder="صممت هوية بصرية لـ 15 عميل&#10;أدرت حسابات سوشال ميديا وزدت التفاعل 40%">${esc(e.points)}</textarea></label></div>`).join('') || '<p class="hint">ضيفي خبراتك، حتى الفريلانس (ServUp) بيعتبر خبرة قوية.</p>'}
  </div>
  <div class="card"><div class="row between"><h3>التعليم والدورات</h3><button class="btn soft sm" data-add="edu">＋ إضافة</button></div>
    ${p.edu.map((e, i) => `<div class="repeat"><button class="btn danger xs x" data-rm="edu" data-i="${i}">حذف</button>
      <div class="grid2">${rIn('edu', i, 'degree', 'الشهادة / الدورة', e.degree, 'بكالوريوس …')}${rIn('edu', i, 'school', 'الجامعة / الجهة', e.school)}${rIn('edu', i, 'year', 'السنة', e.year)}</div></div>`).join('') || '<p class="hint">ضيفي شهادتك وأي دورات مهمة.</p>'}
  </div>
  <div class="card"><h3>نسخة احتياطية</h3>
    <div class="row"><button class="btn ghost sm" id="exportBtn">⬇️ تنزيل نسخة</button><label class="btn ghost sm">⬆️ استرجاع نسخة<input type="file" id="importIn" accept=".json" hidden></label></div>
    <p class="hint">كل شي محفوظ بهالمتصفح. نزّلي نسخة لو بدك تنقليه لجهاز ثاني.</p></div>`;
}
function rIn(g, i, f, label, v, ph = '') { return `<label class="f"><span>${label}</span><input data-r="${g}" data-i="${i}" data-f="${f}" value="${esc(v)}" placeholder="${esc(ph)}"></label>`; }
$('#profileForm').addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.k) P()[t.dataset.k] = t.value;
  else if (t.dataset.r) P()[t.dataset.r][+t.dataset.i][t.dataset.f] = t.value;
  else return;
  save();
});
$('#profileForm').addEventListener('click', e => {
  const a = e.target.closest('[data-add]'), r = e.target.closest('[data-rm]');
  if (a) { P()[a.dataset.add].push(a.dataset.add === 'exp' ? { role: '', org: '', from: '', to: '', points: '' } : { degree: '', school: '', year: '' }); save(); renderProfile(); }
  if (r) { P()[r.dataset.rm].splice(+r.dataset.i, 1); save(); renderProfile(); }
  const pl = e.target.closest('[data-pl]'); if (pl) { plang = pl.dataset.pl; renderProfile(); }
  if (e.target.id === 'copyAr') { S.profileEn = JSON.parse(JSON.stringify(S.profile)); save(); renderProfile(); toast('انسخ. هلّق بدّلي كل نص لنسخته الإنجليزية'); }
  if (e.target.id === 'exportBtn') {
    const b = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' }); const u = URL.createObjectURL(b);
    Object.assign(document.createElement('a'), { href: u, download: `fursa-backup-${today()}.json` }).click(); URL.revokeObjectURL(u);
  }
});
$('#profileForm').addEventListener('change', e => {
  if (e.target.id !== 'importIn' || !e.target.files[0]) return;
  e.target.files[0].text().then(t => { const d = JSON.parse(t); if (!d.profile) throw 0; S = Object.assign(S, d); save(); updateCount(); renderProfile(); toast('رجعت النسخة ✓'); }).catch(() => toast('الملف مش نسخة صحيحة'));
});

/* =====================================================================
   5) GENERATOR — tailored cover letter + CV (local, rule-based)
   ===================================================================== */
const STOP = new Set(('في من على الى إلى عن مع او أو و ثم كل اي أي هذا هذه ذلك التي الذي ان أن إن كان تكون يكون لدى لديه لديها لدي عند قد ما لا ب ل ك به بها فيها منها عليها ' +
  'خبره خبرة سنوات سنه سنة سنتين عام اعوام أعوام جيد جيدة ممتاز ممتازة قدره قدرة القدره القدرة مهاره مهارة مهارات مهارات القدرة على العمل يفضل يُفضّل مطلوب مطلوبة المطلوب المرشح المتقدم شهاده شهادة ' +
  'the a an and or of to in on for with at by from as is are be have has must should will can able ability experience years year strong good excellent knowledge skills skill required preferred plus ' +
  'working work proven least minimum degree related field etc our we you your their candidate role position team').split(/\s+/));
const SYN = [
  ['photoshop', 'فوتوشوب'], ['illustrator', 'اليستريتور', 'الستريتور'], ['indesign', 'انديزاين'], ['canva', 'كانفا'], ['figma', 'فيجما'], ['premiere', 'بريمير'], ['after effects', 'افتر افكت'],
  ['excel', 'اكسل', 'إكسل'], ['word', 'وورد'], ['office', 'اوفيس', 'أوفيس'], ['powerpoint', 'بوربوينت', 'باوربوينت'],
  ['design', 'تصميم', 'designer', 'مصمم', 'مصممه', 'graphic', 'جرافيك', 'غرافيك'], ['ui', 'ux', 'واجهات'], ['branding', 'هويه', 'هوية', 'brand', 'identity'],
  ['marketing', 'تسويق', 'marketer', 'مسوق', 'مسوقه', 'digital marketing'], ['social media', 'سوشال ميديا', 'سوشيال ميديا', 'التواصل الاجتماعي', 'منصات التواصل'],
  ['content', 'محتوى', 'محتوي', 'copywriting', 'كتابه', 'كتابة', 'writing', 'writer', 'كاتب', 'كاتبه'], ['seo', 'سيو', 'تحسين محركات البحث'], ['ads', 'اعلانات', 'إعلانات', 'advertising', 'ممول', 'ممولة'],
  ['sales', 'مبيعات', 'بيع'], ['customer service', 'خدمه العملاء', 'خدمة عملاء', 'خدمه عملاء', 'customer support', 'support', 'دعم فني'], ['communication', 'تواصل', 'اتصال', 'communications'],
  ['teamwork', 'فريق', 'team player', 'العمل الجماعي'], ['management', 'اداره', 'إدارة', 'manager', 'مدير', 'مديره', 'managing'], ['project management', 'اداره مشاريع', 'إدارة مشاريع', 'مشاريع'],
  ['accounting', 'محاسبه', 'محاسبة', 'accountant', 'محاسب'], ['finance', 'مالي', 'ماليه', 'financial'], ['translation', 'ترجمه', 'ترجمة', 'translator', 'مترجم'],
  ['english', 'انجليزي', 'الانجليزيه', 'الإنجليزية', 'انجليزيه', 'انكليزي'], ['arabic', 'عربي', 'العربيه', 'العربية'], ['french', 'فرنسي', 'الفرنسيه'], ['hebrew', 'عبري', 'العبريه'],
  ['programming', 'برمجه', 'برمجة', 'developer', 'مبرمج', 'development', 'تطوير'], ['javascript', 'js', 'جافاسكربت'], ['python', 'بايثون'], ['wordpress', 'ووردبريس'],
  ['video', 'فيديو', 'مونتاج', 'editing', 'montage', 'video editing'], ['photography', 'تصوير', 'photographer', 'مصور'], ['data entry', 'ادخال بيانات', 'إدخال بيانات'],
  ['teaching', 'تدريس', 'teacher', 'معلم', 'معلمه', 'training', 'تدريب', 'مدرب'], ['research', 'بحث', 'ابحاث', 'أبحاث'], ['admin', 'اداري', 'إداري', 'سكرتاريا', 'secretary', 'administrative'],
  ['organized', 'منظم', 'منظمه', 'تنظيم', 'organization'], ['deadline', 'deadlines', 'ضغط', 'المواعيد'], ['creative', 'ابداع', 'إبداع', 'ابداعي', 'creativity'], ['analysis', 'تحليل', 'analytics', 'analytical'],
  ['crm', 'ادارة علاقات العملاء'], ['freelance', 'فريلانس', 'عمل حر', 'remote', 'عن بعد'],
];
const norm = s => String(s || '').toLowerCase().replace(/[ً-ْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[^\p{L}\p{N}+#.\s]/gu, ' ').replace(/\s+/g, ' ').trim();
const SYN_N = SYN.map(g => g.map(norm));
const stem = t => t.replace(/^(وال|بال|كال|فال|لل|ال)(?=.{3})/, '').replace(/^و(?=.{4})/, '');
function terms(s) {
  const n = norm(s), out = new Set();
  n.split(' ').forEach(t => { t = t.replace(/\.$/, ''); if (t.length < 2 || STOP.has(t)) return; const st = stem(t); if (!STOP.has(st) && st.length > 1) out.add(st); });
  SYN_N.forEach((g, i) => { if (g.some(w => w.includes(' ') ? (' ' + n + ' ').includes(' ' + w + ' ') : out.has(w) || out.has(stem(w)))) out.add('§' + i); });
  return out;
}
const overlap = (a, b) => { let c = 0; a.forEach(x => { if (b.has(x)) c++; }); return c; };
const splitList = s => String(s || '').split(/[,،;\n]+/).map(x => x.trim()).filter(Boolean);
const lines = s => String(s || '').split(/\n|•|·|▪|●|(?:^|\s)[-*]\s|\d+[.)]\s|؛|;/).map(x => x.replace(/^[\s\-–*•.:]+/, '').trim()).filter(x => x.length > 3);
function yearsExp(p) {
  const ys = p.exp.map(e => +(String(e.from).match(/(19|20)\d\d/) || [0])[0]).filter(Boolean);
  return ys.length ? Math.max(0, new Date().getFullYear() - Math.min(...ys)) : 0;
}
const yrsAr = n => n === 1 ? 'سنة' : n === 2 ? 'سنتين' : n <= 10 ? `${n} سنوات` : `${n} سنة`;
const listAr = a => a.length < 2 ? a.join('') : a.slice(0, -1).join('، ') + ' و' + a[a.length - 1];
const listEn = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];

function analyze(job) {
  const p = prof(job.lang);
  const skills = splitList(p.skills).map(s => ({ s, t: terms(s) }));
  const self = terms([p.title, p.summary].join(' '));
  const pts = p.exp.flatMap((e, ei) => lines(e.points).map(x => ({ x, ei, t: terms(x) })));
  const reqLines = lines(job.req).slice(0, 25);
  const all = terms(job.req + ' ' + job.title);
  const reqs = reqLines.map(r => {
    const t = terms(r);
    const sk = skills.filter(s => overlap(s.t, t) > 0);
    const best = pts.map(pt => ({ pt, o: overlap(pt.t, t) })).filter(z => z.o > 0).sort((a, b) => b.o - a.o)[0];
    const langHit = overlap(terms(p.languages), t) > 0;
    const ny = (norm(r).match(/(\d+)\s*(?:\+\s*)?(?:سنوات|سنه|سنين|years?|yrs)/) || [])[1] || (/سنتين|two years/.test(norm(r)) ? 2 : /سنه واحده|one year/.test(norm(r)) ? 1 : 0);
    const yrsOk = ny && yearsExp(p) >= +ny;
    const selfHit = overlap(self, t) > 0 && (!ny || yrsOk);
    return { r, sk: sk.map(z => z.s), pt: best && best.pt, ok: sk.length > 0 || !!best || langHit || selfHit || (yrsOk && overlap(all, t) > 0) };
  });
  const hitSkills = skills.filter(s => overlap(s.t, all) > 0).map(s => s.s);
  const otherSkills = skills.map(s => s.s).filter(s => !hitSkills.includes(s));
  const score = reqs.length ? Math.round(100 * reqs.filter(r => r.ok).length / reqs.length) : 0;
  const exp = p.exp.map((e, ei) => ({ ...e, pts: lines(e.points).map(x => ({ x, o: overlap(terms(x), all) })).sort((a, b) => b.o - a.o) }));
  return { reqs, hitSkills, otherSkills, score, exp, years: yearsExp(p) };
}

function checkProfile() {
  const p = S.profile, miss = [];
  if (!p.name) miss.push('اسمك'); if (!p.skills) miss.push('مهاراتك'); if (!p.exp.length) miss.push('خبراتك');
  const enWarn = $('#jLang').value === 'en' && !hasEn() ? '<br>💡 ملفك بالعربي، فالسيرة الإنجليزية رح يطلع محتواها عربي. عبّي نسخة English في <a href="#" data-goto="profile">ملفي</a>.' : '';
  $('#profileWarn').innerHTML = (miss.length ? `⚠️ عشان تطلع النتيجة قوية، عبّي ${listAr(miss)} في <a href="#" data-goto="profile">ملفي</a>.` : '') + enWarn;
}

function contactHtml(p, en) {
  return [p.phone && `<span dir="ltr">${esc(p.phone)}</span>`, p.email && `<span dir="ltr">${esc(p.email)}</span>`, p.city && esc(p.city), p.link && `<span dir="ltr">${esc(p.link.replace(/^https?:\/\//, ''))}</span>`].filter(Boolean).join('<br>');
}

function buildLetter(job, A) {
  const p = prof(job.lang), en = job.lang === 'en', co = job.co || (en ? 'your company' : 'شركتكم');
  const d = new Date().toLocaleDateString(en ? 'en-GB' : 'ar-PS-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });
  const top = A.reqs.filter(r => r.ok).sort((a, b) => (b.pt ? 1 : 0) - (a.pt ? 1 : 0)).slice(0, 3);
  const exp0 = p.exp[0];
  const proof = top.map(r => {
    const where = r.pt && p.exp[r.pt.ei] ? `${p.exp[r.pt.ei].role}${p.exp[r.pt.ei].org ? (en ? ' at ' : ' في ') + p.exp[r.pt.ei].org : ''}` : '';
    const ev = r.pt ? r.pt.x.replace(/[.。]$/, '') : (en ? `I work daily with ${listEn(r.sk)}` : `أعمل بشكل يومي على ${listAr(r.sk)}`);
    return `<li><b>${esc(r.r.replace(/[.:]$/, ''))}:</b> ${esc(ev)}${where ? ` (${esc(where)})` : ''}.</li>`;
  }).join('');
  const skillsLine = A.hitSkills.length ? A.hitSkills.slice(0, 6) : splitList(p.skills).slice(0, 5);
  const yrs = A.years;
  let body;
  if (en) {
    body = `
      <p>Dear Hiring Team at ${esc(co)},</p>
      <p>I am writing to apply for the <b>${esc(job.title)}</b> position${job.co ? ` at ${esc(job.co)}` : ''}. I am a ${esc(p.title || 'professional')}${yrs ? ` with ${yrs} year${yrs > 1 ? 's' : ''} of hands-on experience` : ''}${exp0 && exp0.org ? `, currently working with ${esc(exp0.org)}` : ''}, and the requirements of this role match the work I do every day.</p>
      ${proof ? `<p>Here is how my experience lines up with what you are looking for:</p><ul>${proof}</ul>` : ''}
      ${skillsLine.length ? `<p>I bring solid skills in ${esc(listEn(skillsLine))}${p.languages ? `, and I speak ${esc(p.languages)}` : ''}. I am organised, reliable with deadlines, and used to working directly with clients to deliver results they are happy with.</p>` : ''}
      <p>My CV is attached for your review${p.link ? `, and you can see samples of my work at <span dir="ltr">${esc(p.link)}</span>` : ''}. I would welcome the chance to discuss how I can contribute to ${esc(co)}. Thank you for your time and consideration.</p>
      <div class="l-sign">Kind regards,<b>${esc(p.name || 'Your Name')}</b><span dir="ltr">${esc([p.phone, p.email].filter(Boolean).join(' · '))}</span></div>`;
  } else {
    body = `
      <p class="l-to"><b>إلى: فريق التوظيف${job.co ? ' في ' + esc(job.co) : ''}</b><br>الموضوع: طلب توظيف لوظيفة ${esc(job.title)}</p>
      <p>تحية طيبة وبعد،</p>
      <p>يسعدني أن أتقدّم لوظيفة <b>${esc(job.title)}</b>${job.co ? ` لدى ${esc(job.co)}` : ''}. أعمل ${esc(p.title || 'في هذا المجال')}${yrs ? ` منذ ${yrsAr(yrs)}` : ''}${exp0 && exp0.org ? `، وحالياً مع ${esc(exp0.org)}` : ''}، وعندما قرأت متطلبات الوظيفة وجدتها قريبة جداً من العمل الذي أقوم به كل يوم.</p>
      ${proof ? `<p>وهذا ما أستطيع تقديمه مقابل أهم ما تطلبونه:</p><ul>${proof}</ul>` : ''}
      ${skillsLine.length ? `<p>كما أمتلك مهارات قوية في ${esc(listAr(skillsLine))}${p.languages ? `، وأتقن ${esc(p.languages)}` : ''}. أحرص على الالتزام بالمواعيد والتنظيم، ولديّ خبرة في التعامل المباشر مع العملاء وتقديم نتائج ترضيهم.</p>` : ''}
      <p>أرفقت سيرتي الذاتية للاطّلاع${p.link ? `، ويمكنكم مشاهدة نماذج من أعمالي على <span dir="ltr">${esc(p.link)}</span>` : ''}. يسعدني ترتيب مقابلة في الوقت الذي يناسبكم لنناقش كيف يمكنني الإضافة إلى ${esc(co)}. شكراً لوقتكم واهتمامكم.</p>
      <div class="l-sign">مع خالص التحية،<b>${esc(p.name || 'اسمك')}</b><span dir="ltr">${esc([p.phone, p.email].filter(Boolean).join(' · '))}</span></div>`;
  }
  return `<div class="l-head"><div><h1>${esc(p.name || (en ? 'Your Name' : 'اسمك'))}</h1><div class="t">${esc(p.title)}</div></div><div class="c">${contactHtml(p, en)}</div></div>
    <div class="l-date">${esc(d)}</div>${body}`;
}

function buildCv(job, A) {
  const p = prof(job.lang), en = job.lang === 'en';
  const H = en ? { sum: 'Profile', exp: 'Experience', skills: 'Skills', edu: 'Education & Training', lang: 'Languages' } : { sum: 'نبذة', exp: 'الخبرات', skills: 'المهارات', edu: 'التعليم والدورات', lang: 'اللغات' };
  const lead = A.hitSkills.slice(0, 4);
  const intro = en
    ? `${job.title}${A.years ? ` with ${A.years}+ year${A.years > 1 ? 's' : ''} of experience` : ''}${lead.length ? ` in ${listEn(lead)}` : ''}.`
    : `${job.title}${A.years ? ` بخبرة ${yrsAr(A.years)}` : ''}${lead.length ? ` في ${listAr(lead)}` : ''}.`;
  const exps = A.exp.map(e => `
    <div class="exp"><div class="exp-h"><b>${esc(e.role)}</b><span>${esc([e.from, e.to].filter(Boolean).join(' – '))}</span></div>
    ${e.org ? `<div class="org">${esc(e.org)}</div>` : ''}
    ${e.pts.length ? `<ul>${e.pts.map(x => `<li>${esc(x.x)}</li>`).join('')}</ul>` : ''}</div>`).join('');
  const skills = [...A.hitSkills.map(s => `<span class="hit">${esc(s)}</span>`), ...A.otherSkills.map(s => `<span>${esc(s)}</span>`)].join('');
  const edu = p.edu.map(e => `<div class="exp"><div class="exp-h"><b>${esc(e.degree)}</b><span>${esc(e.year)}</span></div>${e.school ? `<div class="org">${esc(e.school)}</div>` : ''}</div>`).join('');
  return `<div class="cv-top"><div><h1>${esc(p.name || (en ? 'Your Name' : 'اسمك'))}</h1><div class="role">${esc(job.title || p.title)}</div></div><div class="contact">${contactHtml(p, en)}</div></div>
    <h2>${H.sum}</h2><p>${esc(intro)} ${esc(p.summary)}</p>
    ${exps ? `<h2>${H.exp}</h2>${exps}` : ''}
    ${skills ? `<h2>${H.skills}</h2><div class="skills">${skills}</div>` : ''}
    ${edu ? `<h2>${H.edu}</h2>${edu}` : ''}
    ${p.languages ? `<h2>${H.lang}</h2><p>${esc(p.languages)}</p>` : ''}`;
}

let curDoc = 'letter';
function job() { return { title: $('#jTitle').value.trim(), co: $('#jCo').value.trim(), req: $('#jReq').value.trim(), lang: $('#jLang').value }; }
['#jTitle', '#jCo', '#jReq', '#jLang'].forEach(s => $(s).addEventListener('input', () => { S.draft = job(); save(); checkProfile(); }));
function generate() {
  const j = job();
  if (!j.title) return toast('اكتبي المسمى الوظيفي أول');
  const A = analyze(j);
  $('#letter').innerHTML = buildLetter(j, A); $('#cvdoc').innerHTML = buildCv(j, A);
  [$('#letter'), $('#cvdoc')].forEach(d => { d.lang = j.lang; d.dir = j.lang === 'en' ? 'ltr' : 'rtl'; });
  $('#cvEmpty').classList.add('hidden'); $('#stageBar').classList.remove('hidden'); $('#editHint').classList.remove('hidden');
  showDoc(curDoc);
  if (A.reqs.length) {
    $('#matchCard').classList.remove('hidden');
    $('#score').textContent = A.score + '%';
    $('#reqs').innerHTML = A.reqs.map(r => `<li class="${r.ok ? 'yes' : 'no'}"><em>${r.ok ? '✅' : '⚠️'}</em><div>${esc(r.r)}${r.ok ? '' : '<small>ما لقيت إشي بملفك بيغطيها. إذا عندك فيها خبرة، ضيفيها بملفك وأعيدي.</small>'}</div></li>`).join('');
  } else $('#matchCard').classList.add('hidden');
  S.last = { j, at: Date.now() }; save();
  if (innerWidth < 900) $('#stageBar').scrollIntoView({ behavior: 'smooth' });
}
function showDoc(d) {
  curDoc = d;
  $$('#docTabs button').forEach(b => b.classList.toggle('on', b.dataset.doc === d));
  $('#letter').classList.toggle('hidden', d !== 'letter'); $('#cvdoc').classList.toggle('hidden', d !== 'cvdoc');
}
$('#genBtn').addEventListener('click', generate);
$('#docTabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) showDoc(b.dataset.doc); });
$('#printBtn').addEventListener('click', () => {
  const j = job(), t = document.title;
  document.title = `${curDoc === 'letter' ? (j.lang === 'en' ? 'Cover Letter' : 'خطاب تغطية') : 'CV'} - ${prof(j.lang).name || ''} - ${j.title}`;
  window.print(); setTimeout(() => document.title = t, 500);
});
$('#saveApp').addEventListener('click', () => {
  const j = job();
  let x = S.jobs.find(z => z.title === j.title && z.co === j.co);
  if (!x) { x = { id: uid(), title: j.title, co: j.co, link: '', status: 'applied', date: today(), notes: '', req: j.req }; S.jobs.unshift(x); }
  else { x.status = x.status === 'saved' ? 'applied' : x.status; x.req = j.req; }
  save(); updateCount(); toast('انحفظت بوظائفي كـ "قدّمت" 📌');
});
$('#claudeBtn').addEventListener('click', async () => {
  const j = job(), p = prof(j.lang), en = j.lang === 'en';
  const prompt = `${en ? 'Write in English.' : 'اكتب بالعربية الفصحى البسيطة.'}
I'm applying for this job. Using ONLY the facts in my profile (do not invent experience, numbers or degrees), write:
1) a tailored one-page cover letter, and
2) a tailored CV (summary, experience bullets rewritten to match the requirements, skills ordered by relevance).
Then list any requirement I don't clearly meet, with one honest line I could say about it.

JOB TITLE: ${j.title}
COMPANY: ${j.co || '-'}
REQUIREMENTS:
${j.req || '-'}

MY PROFILE:
Name: ${p.name}
Title: ${p.title}
Contact: ${[p.phone, p.email, p.city, p.link].filter(Boolean).join(' | ')}
Summary: ${p.summary}
Skills: ${p.skills}
Languages: ${p.languages}
Experience:
${p.exp.map(e => `- ${e.role} @ ${e.org} (${e.from} – ${e.to})\n${lines(e.points).map(x => '  • ' + x).join('\n')}`).join('\n')}
Education:
${p.edu.map(e => `- ${e.degree}, ${e.school} ${e.year}`).join('\n')}`;
  try { await navigator.clipboard.writeText(prompt); } catch { }
  window.open('https://claude.ai/new?q=' + enc(prompt.slice(0, 6000)), '_blank', 'noopener');
  toast('نسخت الطلب كامل. لو ما انعبى لحاله، الصقيه (Ctrl+V) في Claude', 4500);
});
function openInCv(j) {
  $('#jTitle').value = j.title || ''; $('#jCo').value = j.co || ''; $('#jReq').value = j.req || ''; if (j.lang) $('#jLang').value = j.lang;
  S.draft = job(); save(); go('cv'); generate();
}

/* ---------------- boot ---------------- */
$('#jTitle').value = S.draft.title || ''; $('#jCo').value = S.draft.co || ''; $('#jReq').value = S.draft.req || ''; $('#jLang').value = S.draft.lang || 'ar';
renderCats(); renderLinks(); updateCount();
if (window.L) initMap(); else $('#map').innerHTML = '<div class="status">ما قدرت أحمّل الخريطة.</div>';
const start = location.hash.slice(1);
go(['map', 'remote', 'cv', 'jobs', 'profile'].includes(start) ? start : (S.profile.name ? 'map' : 'profile'));
if (S.draft.title && S.profile.name) generate();
})();

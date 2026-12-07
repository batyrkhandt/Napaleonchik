/* Наполеон'чик — приложение доставки: водитель и диспетчер, одна база */
{
const $ = s => document.querySelector(s);
const fmt = n => new Intl.NumberFormat('ru-RU').format(Math.round(n || 0));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const btn = (cls, txt, fn) => { const b = el('button', cls, txt); b.type = 'button'; if (fn) b.onclick = fn; return b; };
const num = v => typeof v === 'number' && isFinite(v);
const dayRu = d => d ? d.split('-').reverse().join('.') : '';
const isPhone = () => window.matchMedia('(max-width:760px)').matches;
const PAY = {kaspi:'Kaspi QR', cash:'Наличные', debt:'Б.О. (долг)'};
const CONF = {a:'по адресу (± квартал)', b:'примерно — по району', c:'адрес не найден — точка условная', u:'поставлено вручную'};
const STATUS = ['активный', 'спящий', 'закрыт'];
const API = window.API;

const S = {user:null, drivers:[], DM:{}, shops:[], orders:[], ordBy:{}, dlv:{}, shifts:[], set:{}, day:TODAY(),
  tab:null, selDrv:null, flt:'all', q:'', zones:true, sleep:false, edit:false, add:false, openForm:null, selId:null,
  dAll:false, debts:null, sleeping:null, imp:null, bannerOff:false};

let toastT = 0;
function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 3000); }
const fail = e => toast((e && e.message) ? e.message : 'Ошибка — попробуйте ещё раз');
const staff = () => S.user && (S.user.role === 'admin' || S.user.role === 'dispatcher');

/* ---------------- map (только у диспетчера; водителю не грузится) ---------------- */
const loadJS = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('Не загрузилось: ' + src)); document.head.append(s); });
const loadCSS = href => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.append(l); };
let xlsxP = null; const needXLSX = () => xlsxP || (xlsxP = loadJS('vendor/xlsx.full.min.js').catch(e => { xlsxP = null; throw e; }));
const mapEl = $('#map');
let map = null, rZones = null, zoneLayer = null, mkLayer = null;
async function initMap() {
 if (map) return;
 loadCSS('vendor/leaflet.css');
 await loadJS('vendor/leaflet.js');
 await Promise.all([loadJS('vendor/d3-delaunay.min.js'), loadJS('vendor/polygon-clipping.umd.min.js'), loadJS('map.js')]);
 mapEl.hidden = false;
 map = L.map('map', {zoomSnap:.5, minZoom:10, maxZoom:18, zoomControl:false, attributionControl:true}).setView([43.25, 76.9], 12);
 L.control.zoom({position:'topright'}).addTo(map);
 map.attributionControl.setPrefix(false).addAttribution('© участники OpenStreetMap');
 map.createPane('base').style.zIndex = 200;
 map.createPane('zones').style.zIndex = 350;
 const lp = map.createPane('lbl'); lp.style.zIndex = 450; lp.style.pointerEvents = 'none';
 rZones = L.svg({pane:'zones', padding:.5});
 zoneLayer = L.layerGroup().addTo(map); mkLayer = L.layerGroup().addTo(map);
 const zoomCls = () => { const z = map.getZoom(); mapEl.classList.toggle('z13', z >= 13); mapEl.classList.toggle('z14', z >= 14.5); };
 map.on('zoomend', zoomCls); zoomCls();
 map.on('popupclose', () => { if (S.selId) { S.selId = null; renderMarkers(); } });
 map.on('click', async e => {
  if (!S.add) return; S.add = false; mapEl.style.cursor = ''; banner();
  try { const s = await API.addShop({name:'Новый магазин', driver_id:S.selDrv, lat:+e.latlng.lat.toFixed(5), lon:+e.latlng.lng.toFixed(5), geo_conf:'u', status:'активный'}); S.shops.push(s); refresh(); setTimeout(() => openCard(s.id), 30); } catch (x) { fail(x); }
 });
 try {
  const r = await fetch('data/map.json'); NapoMap.prepMap(await r.json()); NapoMap.baseLayer.addTo(map);
  map.setMaxBounds([[43.06, 76.62], [43.5, 77.25]]);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => NapoMap.baseLayer.redraw());
 } catch (e) { toast('Улицы не загрузились — проверьте интернет'); }
}

/* bottom sheet (только диспетчер на телефоне) */
let SHEET = 'half';
const sheetVis = st => { const H = window.innerHeight; return {peek:Math.min(178, H * .3), half:Math.round(H * .52), full:H - 70}[st || SHEET]; };
function setSheet(st) { SHEET = st; const p = $('#panel'); if (!isPhone() || !map) { p.style.height = ''; p.dataset.sheet = ''; return; } p.style.height = sheetVis(st) + 'px'; p.dataset.sheet = st; if (st === 'peek') p.scrollTop = 0; }
function pads() { const p = $('#panel'); return isPhone() ? {paddingTopLeft:[24, 70], paddingBottomRight:[24, sheetVis() + 24]} : {paddingTopLeft:[p.offsetWidth + 40, 30], paddingBottomRight:[60, 30]}; }
function fitTo(arr) { if (!map) return; const ll = arr.filter(s => s.lat != null).map(s => [s.lat, s.lon]); if (ll.length) map.fitBounds(ll, {...pads(), maxZoom:15}); }
function centerOn(ll, z) { if (!map) return; const p = $('#panel'); map.setView(ll, z, {animate:false}); if (isPhone()) map.panBy([0, sheetVis() / 2 - 20], {animate:false}); else map.panBy([-(p.offsetWidth + 16) / 2, 0], {animate:false}); }

/* ---------------- derived data ---------------- */
const WS = () => num(S.set.ws_lat) && num(S.set.ws_lon) ? {lat:S.set.ws_lat, lon:S.set.ws_lon} : S.wsDef;
function km(a, b) { const R = 6371, t = Math.PI / 180, dLa = (b.lat - a.lat) * t, dLo = (b.lon - a.lon) * t; const h = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); }
function eta(s) { const w = WS(); if (!w || s.lat == null) return null; const v = +S.set.speed || 40, k = +S.set.road_k || 1.3, b = +S.set.load_min || 3; return Math.max(1, Math.round(b + km(w, s) * k / v * 60)); }
const ord = s => S.ordBy[s.id];
const sum = s => (ord(s) || {}).amount || 0;
const dv = s => { const o = ord(s); return o ? S.dlv[o.id] : null; };
const onMap = s => s.lat != null && S.DM[s.driver_id] && s.driver_id !== 'САМОВЫВОЗ';
const matches = s => !S.q || (s.name + ' ' + (s.address || '') + ' ' + (s.aliases || []).join(' ')).toLowerCase().includes(S.q.toLowerCase());
function shown(s) {
 if (!onMap(s)) return false;
 if (S.user.role === 'driver') return s.driver_id === S.user.driver_id && (S.dAll ? s.status === 'активный' : sum(s) > 0);
 return (!S.selDrv || s.driver_id === S.selDrv) && (S.sleep || s.status === 'активный' || sum(s) > 0) && (S.flt === 'all' || sum(s) > 0) && matches(s);
}
const cv = d => d ? '--c:' + d.color + ';--t:' + (['#f2a600', '#00b894'].includes(d.color) ? '#1d1d1f' : '#fff') : '--c:#888;--t:#fff';
const badge = (d, cls) => { const e = el('span', cls || 'L', d ? d.letter : '·'); e.style.cssText = cv(d); return e; };
const sortByEta = arr => arr.slice().sort((a, b) => (eta(a) ?? 999) - (eta(b) ?? 999) || a.name.localeCompare(b.name, 'ru'));
/* сумма отгрузки: если водитель исправил накладную — его сумма, иначе по реестру */
const shipOf = o => { const d = S.dlv[o.id]; return d && d.status === 'ok' && d.shipped != null ? d.shipped : o.amount; };
const changed = o => { const d = S.dlv[o.id]; return !!(d && d.status === 'ok' && d.shipped != null && d.shipped !== o.amount); };
function dayTotals(drvId) {
 const os = S.orders.filter(o => !drvId || o.driver_id === drvId);
 const t = {orders:os.length, amount:0, shipped:0, delivered:0, rejected:0, kaspi:0, cash:0, debt:0, returned:0, changed:0};
 os.forEach(o => {
  t.amount += o.amount; const d = S.dlv[o.id]; if (!d) return; if (d.status === 'no') { t.rejected++; return; }
  const sh = shipOf(o); t.delivered++; t.shipped += sh; t.returned += d.returned || 0; if (changed(o)) t.changed++;
  if (t[d.pay] != null) t[d.pay] += Math.max(0, sh - (d.returned || 0));
 });
 return t;
}
/* З/П водителя: % из реестра («% водит.») от суммы отгрузки, вниз до 10 тг — как в бумажном отчёте */
function salaryOf(drvId) {
 let z = 0, any = false;
 S.orders.forEach(o => {
  if (o.driver_id !== drvId) return; const d = S.dlv[o.id]; if (!d || d.status !== 'ok') return;
  const s = S.shops.find(x => x.id === o.shop_id); const p = s && num(+s.pct) && s.pct != null ? +s.pct : null;
  if (p == null) return; any = true; z += shipOf(o) * p / 100;
 });
 return any ? Math.floor(z / 10) * 10 : null;
}

/* ---------------- markers & zones ---------------- */
const MK = {}; let wsMk = null;
function pinHtml(s) {
 const d = S.DM[s.driver_id], t = eta(s), c = ['pin'], x = dv(s);
 if (sum(s) > 0) c.push('o'); if (s.status !== 'активный') c.push('z'); if (s.geo_conf === 'c') c.push('q');
 if (x) c.push(x.status === 'ok' ? 'done' : 'rej'); if (S.selId === s.id) c.push('sel');
 return '<div class="' + c.join(' ') + '" style="' + cv(d) + '"><b>' + esc(d ? d.letter : '·') + '</b><span>' + (t == null ? '—' : t + '<em> мин</em>') + (s.geo_conf === 'c' ? ' ?' : '') + '</span></div><i class="pnm">' + esc(s.name) + '</i>';
}
function renderMarkers() {
 if (!map) return;
 const keep = new Set();
 S.shops.forEach(s => {
  if (!shown(s)) return;
  keep.add(s.id);
  const html = pinHtml(s); let m = MK[s.id];
  if (!m) {
   m = L.marker([s.lat, s.lon], {icon:L.divIcon({className:'pinw', html, iconSize:null}), riseOnHover:true, title:s.name});
   m._html = html; m._id = s.id;
   m.on('click', () => openCard(m._id));
   m.on('dragend', () => { const p = m.getLatLng(); saveShop(m._id, {lat:+p.lat.toFixed(5), lon:+p.lng.toFixed(5), geo_conf:'u'}); });
   MK[s.id] = m; mkLayer.addLayer(m);
  } else {
   if (!mkLayer.hasLayer(m)) mkLayer.addLayer(m);
   const ll = m.getLatLng(); if (Math.abs(ll.lat - s.lat) > 1e-6 || Math.abs(ll.lng - s.lon) > 1e-6) m.setLatLng([s.lat, s.lon]);
   if (m._html !== html) { m.setIcon(L.divIcon({className:'pinw', html, iconSize:null})); m._html = html; }
  }
  m.setZIndexOffset(S.selId === s.id ? 2000 : sum(s) > 0 ? 600 : 200);
  if (m.dragging) (S.edit && staff()) ? m.dragging.enable() : m.dragging.disable();
 });
 for (const id in MK) if (!keep.has(+id) && mkLayer.hasLayer(MK[id])) mkLayer.removeLayer(MK[id]);
 const w = WS(); if (!w) return;
 const h = '<div class="wsm' + (num(S.set.ws_lat) ? '' : ' unset') + '" title="Цех">Ц</div>';
 if (!wsMk) {
  wsMk = L.marker([w.lat, w.lon], {icon:L.divIcon({className:'wsw', html:h, iconSize:null}), zIndexOffset:3000, title:'Цех'}).addTo(map); wsMk._html = h;
  wsMk.on('dragend', () => { const p = wsMk.getLatLng(); saveSettings({ws_lat:+p.lat.toFixed(5), ws_lon:+p.lng.toFixed(5)}); toast('Цех поставлен — время пересчитано'); });
  wsMk.on('click', () => { const n = el('div', 'card'); n.append(el('h3', '', 'Цех'), el('div', 'small', S.set.ws_addr || (num(S.set.ws_lat) ? 'Адрес не подписан' : 'Стоит условно. Диспетчер: «Ещё» → «Изменить карту» и перетащите квадрат.'))); L.popup({maxWidth:280}).setLatLng(wsMk.getLatLng()).setContent(n).openOn(map); });
 } else {
  const ll = wsMk.getLatLng(); if (Math.abs(ll.lat - w.lat) > 1e-6 || Math.abs(ll.lng - w.lon) > 1e-6) wsMk.setLatLng([w.lat, w.lon]);
  if (wsMk._html !== h) { wsMk.setIcon(L.divIcon({className:'wsw', html:h, iconSize:null})); wsMk._html = h; }
 }
 (S.edit && staff()) ? wsMk.dragging.enable() : wsMk.dragging.disable();
}
const K = 0.729;
const ringArea = r => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][1] + r[i][1]) * (r[j][0] - r[i][0]); return a / 2; };
function territories() {
 const P = S.shops.filter(s => s.status === 'активный' && onMap(s) && s.geo_conf !== 'c');
 if (P.length < 3) return {};
 const pts = P.map(s => [s.lon * K, s.lat]); const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), pad = .03;
 const vor = d3.Delaunay.from(pts).voronoi([Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad]);
 const R = .0105, by = {};
 P.forEach((s, i) => {
  const cell = vor.cellPolygon(i); if (!cell) return;
  const c = []; for (let j = 0; j < 32; j++) { const a = j / 32 * 2 * Math.PI; c.push([pts[i][0] + R * Math.cos(a), pts[i][1] + R * Math.sin(a)]); } c.push(c[0]);
  try { const pc = polygonClipping.intersection([cell], [c]); if (pc.length) (by[s.driver_id] = by[s.driver_id] || []).push(pc); } catch (e) {}
 });
 const out = {}; for (const [d, l] of Object.entries(by)) { try { out[d] = l.length > 1 ? polygonClipping.union(...l) : l[0]; } catch (e) {} }
 return out;
}
function renderZones() {
 if (!map) return;
 zoneLayer.clearLayers();
 if (!S.zones) return;
 let T = {}; try { T = territories(); } catch (e) { return; }
 const only = S.user.role === 'driver' ? S.user.driver_id : S.selDrv;
 S.drivers.forEach(d => {
  if (only && only !== d.id) return; const mp = T[d.id]; if (!mp || !mp.length) return;
  const ll = mp.map(poly => poly.map(r => r.map(p => [p[1], p[0] / K])));
  zoneLayer.addLayer(L.polygon(ll, {renderer:rZones, className:'zone' + (only ? ' on' : ''), color:d.color, fillColor:d.color, interactive:false}));
  let big = null, ba = 0; ll.forEach(poly => { const a = Math.abs(ringArea(poly[0])); if (a > ba) { ba = a; big = poly[0]; } });
  if (big) zoneLayer.addLayer(L.marker(NapoMap.centroid(big), {pane:'lbl', interactive:false, keyboard:false, icon:L.divIcon({className:'zl', iconSize:null, html:'<span style="--c:' + esc(d.color) + '">' + esc(d.name) + '</span>'})}));
 });
}

/* ---------------- saving ---------------- */
async function saveShop(id, patch) {
 const s = S.shops.find(x => x.id === id); if (s) Object.assign(s, patch); refresh();
 try { await API.updateShop(id, patch); } catch (e) { fail(e); }
}
async function saveSettings(patch) { Object.assign(S.set, patch); refresh(); try { await API.saveSettings(patch); } catch (e) { fail(e); } }

/* ---------------- адрес → точка на карте (OpenStreetMap Nominatim, бесплатно, ~1 запрос в секунду) ---------------- */
const BBOX = [76.62, 43.06, 77.25, 43.5];                  // Алматы: запад, юг, восток, север
const KZ = {'қ':'к', 'ң':'н', 'ғ':'г', 'ү':'у', 'ұ':'у', 'ө':'о', 'һ':'х', 'і':'и', 'ә':'а', 'ё':'е'};
const normTxt = t => String(t || '').toLowerCase().replace(/[қңғүұөһіәё]/g, c => KZ[c]);
const STREET_WORDS = /^(ул|улица|пр|пр-т|проспект|просп|пер|переулок|мкр|микрорайон|мкрн|бульвар|б-р|шоссе|тракт|көшесі|даңғылы|дангылы|кошеси|street|avenue|д|дом)$/;
/* «ул.ЖАМБЫЛ 175 маг. со стороны Ауэзова» → «ЖАМБЫЛ 175» */
function cleanAddr(a) {
 let s = String(a || '').replace(/\s+/g, ' ').trim().replace(/^(ул\.?|улица|пр\.?|пр-т|проспект)\s*/i, '');
 const m = s.match(/^(.*?[А-Яа-яЁёӘәҒғҚқҢңӨөҰұҮүҺһІіA-Za-z\-])\.?\s*(\d+(?:\s?[А-Яа-яA-Za-z](?![А-Яа-яA-Za-z]))?(?:\/\d+[А-Яа-яA-Za-z]?)?)/);
 return (m ? m[1] + ' ' + m[2] : s.split(/[.,;(]/)[0]).replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim();
}
const streetStem = q => { const w = normTxt(q).replace(/[^a-zа-я0-9\s\-]/g, ' ').split(/\s+/).filter(x => x.length >= 4 && !STREET_WORDS.test(x) && !/\d/.test(x)); return w.length ? w[0].slice(0, Math.min(5, w[0].length - 1)) : ''; };
const houseOf = q => { const m = String(q).match(/(\d+(?:\s?[А-Яа-яA-Za-z](?![А-Яа-яA-Za-z]))?(?:\/\d+[А-Яа-яA-Za-z]?)?)\s*$/); return m ? normTxt(m[1]).replace(/\s/g, '') : ''; };
let geoLast = 0;
async function geocode(addr) {
 const q = cleanAddr(addr); if (!q) return {q, list:[]};
 const wait = 1100 - (Date.now() - geoLast); if (wait > 0) await new Promise(r => setTimeout(r, wait)); geoLast = Date.now();
 const u = 'https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=6&countrycodes=kz&accept-language=ru&bounded=1&viewbox=' + [BBOX[0], BBOX[3], BBOX[2], BBOX[1]].join(',') + '&q=' + encodeURIComponent(q + ', Алматы');
 const r = await fetch(u); if (!r.ok) throw new Error('Поиск адреса не ответил (' + r.status + ')');
 const stem = streetStem(q), house = houseOf(q);
 const list = (await r.json()).map(x => {
  const ad = x.address || {}, road = ad.road || ad.pedestrian || ad.neighbourhood || ad.suburb || x.name || '';
  const hn = normTxt(ad.house_number || '').replace(/\s/g, '');
  const roadOk = !!stem && normTxt(road + ' ' + x.display_name.split(',')[0]).split(/[^a-zа-я0-9]+/).some(w => w.startsWith(stem));
  const houseOk = !!house && hn === house;
  const label = [road, ad.house_number].filter(Boolean).join(', ') || x.display_name.split(',')[0];
  const area = ad.city_district || ad.suburb || '';
  return {lat:+(+x.lat).toFixed(5), lon:+(+x.lon).toFixed(5), label, area, roadOk, houseOk, score:(roadOk ? 2 : 0) + (houseOk ? 2 : 0) + (hn ? 1 : 0)};
 }).filter(c => c.lat > BBOX[1] && c.lat < BBOX[3] && c.lon > BBOX[0] && c.lon < BBOX[2]).sort((a, b) => b.score - a.score);
 return {q, list};
}
/* сохранить новую точку магазина и показать её */
function placeShop(id, c, extra) {
 saveShop(id, {...(extra || {}), lat:c.lat, lon:c.lon, geo_conf:c.houseOk ? 'a' : (c.roadOk ? 'b' : 'u')});
 if (map) { map.closePopup(); setTimeout(() => openCard(id, true), 60); }
}
/* после смены адреса: уверенный результат — переносим сразу, сомнительный — даём выбрать */
async function relocate(id, addr, ask) {
 const s = S.shops.find(x => x.id === id); if (!s) return;
 toast('Ищу адрес на карте…');
 let g; try { g = await geocode(addr); } catch (e) { toast('Поиск адреса недоступен — перетащите точку вручную'); return; }
 const best = g.list[0];
 if (!ask && best && best.roadOk && best.houseOk) { placeShop(id, best); toast('Точка перенесена: ' + best.label); return; }
 if (!g.list.length) { toast('«' + g.q + '» не найден на карте — перетащите точку вручную'); return; }
 chooseSpot(s, g, addr);
}
function chooseSpot(s, g, addr) {
 if (!map) return;
 const exactNone = !g.list.some(c => c.houseOk);
 const n = el('div', 'card'); n.append(el('h3', '', 'Где находится «' + s.name + '»?'), el('div', 'small', exactNone ? 'Дом «' + g.q + '» на карте не найден — нашлась только улица. Выберите ближайшее место или оставьте точку и перетащите её вручную.' : 'По адресу «' + g.q + '» нашлось несколько мест. Выберите правильное:'));
 const box = el('div', 'cands');
 g.list.slice(0, 5).forEach(c => {
  const b = btn('cand'); b.append(el('b', '', c.label), el('span', '', (c.area ? c.area + ' · ' : '') + (c.houseOk ? 'дом совпал' : c.roadOk ? 'улица совпала' : 'другая улица')));
  b.onclick = () => { placeShop(s.id, c, {address:addr}); toast('Точка перенесена: ' + c.label); };
  box.append(b);
 });
 n.append(box, btn('btn gh', 'Оставить точку как есть', () => map.closePopup()));
 const ll = s.lat != null ? [s.lat, s.lon] : [g.list[0].lat, g.list[0].lon];
 const pp = pads();
 L.popup({maxWidth:320, autoPanPaddingTopLeft:pp.paddingTopLeft, autoPanPaddingBottomRight:pp.paddingBottomRight, offset:[0, -26]}).setLatLng(ll).setContent(n).openOn(map);
}
/* магазины с условной точкой или без точки — найти по адресам разом (только уверенные совпадения) */
async function relocateAll(btnEl) {
 const todo = S.shops.filter(s => s.address && (s.lat == null || s.geo_conf === 'c'));
 if (!todo.length) { toast('Все точки уже стоят по адресам'); return; }
 if (!confirm('Найти точки по адресам для ' + todo.length + ' магазинов? Займёт около ' + Math.ceil(todo.length * 1.2) + ' сек.')) return;
 btnEl.disabled = true; let ok = 0;
 for (let i = 0; i < todo.length; i++) {
  btnEl.textContent = 'Ищу… ' + (i + 1) + ' из ' + todo.length;
  try { const g = await geocode(todo[i].address); const c = g.list[0]; if (c && c.roadOk) { const gc = c.houseOk ? 'a' : 'b'; Object.assign(todo[i], {lat:c.lat, lon:c.lon, geo_conf:gc}); await API.updateShop(todo[i].id, {lat:c.lat, lon:c.lon, geo_conf:gc}); ok++; } } catch (e) {}
 }
 refresh(); toast('Нашлось по адресу: ' + ok + ' из ' + todo.length + '. Остальные перетащите вручную.');
}
async function mark(o, data) {
 const prev = S.dlv[o.id];
 S.dlv[o.id] = {order_id:o.id, ...data, marked_at:new Date().toISOString()}; S.openForm = null; refresh();
 try { await API.mark(o.id, data); toast(data.status === 'ok' ? 'Отмечено: отдал' : 'Отмечено: не принял'); }
 catch (e) { if (prev) S.dlv[o.id] = prev; else delete S.dlv[o.id]; refresh(); fail(e); }
}
async function unmark(o) { const prev = S.dlv[o.id]; delete S.dlv[o.id]; S.openForm = null; refresh(); try { await API.unmark(o.id); toast('Отметка снята'); } catch (e) { S.dlv[o.id] = prev; refresh(); fail(e); } }

/* ---------------- delivery form (driver card + popup) ---------------- */
const field = (label, input) => { const l = el('label', 'fld', label); l.append(input); return l; };
const numIn = (v, ph) => { const i = el('input', 'inp'); i.type = 'number'; i.inputMode = 'numeric'; i.min = '0'; i.step = '10'; i.placeholder = ph || '0'; i.value = v == null ? '' : v; return i; };
const toInt = v => Math.max(0, Math.round(parseFloat(String(v).replace(/\s/g, '').replace(',', '.')) || 0));
function dlvText(x, o) {
 const t = x.marked_at ? new Date(x.marked_at).toLocaleTimeString('ru-RU', {hour:'2-digit', minute:'2-digit'}) : '';
 if (x.status !== 'ok') return '✕ не принял' + (t ? ' · ' + t : '');
 const ch = o && x.shipped != null && x.shipped !== o.amount;
 return '✓ отдал' + (t ? ' в ' + t : '') + (x.pay ? ' · ' + PAY[x.pay] : '') + (ch ? ' · отгрузка ' + fmt(x.shipped) + ' тг' : '') + (x.returned ? ' · возврат ' + fmt(x.returned) + ' тг' : '');
}
function dlvForm(o, onDone) {
 const x = S.dlv[o.id]; let st = x ? x.status : 'ok', pay = x ? x.pay || '' : '';
 const box = el('div');
 const acts = el('div', 'dacts'); const bo = btn('bok', '✓ Отдал'), bn = btn('bno', '✕ Не принял');
 const okBox = el('div');
 /* сумма отгрузки: если товара не хватило — водитель исправляет */
 const shp = numIn(x && x.shipped != null ? x.shipped : o.amount); shp.id = 'shp-' + o.id;
 const shpL = field('Сумма отгрузки, тг · по накладной ' + fmt(o.amount), shp);
 const why = el('input', 'inp'); why.placeholder = 'Причина: не хватило товара…'; why.value = x && x.comment ? x.comment : ''; why.maxLength = 120;
 const whyL = field('Почему изменили', why);
 const quick = el('div', 'links');
 ['не хватило товара', 'брак', 'магазин взял меньше'].forEach(t => quick.append(btn('mini', t, () => { why.value = t; })));
 whyL.append(quick);
 const payg = el('div', 'payg');
 const ret = numIn(x && x.returned ? x.returned : '');
 const retL = field('Возврат, тг', ret);
 const sync = () => {
  bo.style.opacity = st === 'ok' ? 1 : .4; bn.style.opacity = st === 'no' ? 1 : .4; okBox.hidden = st !== 'ok';
  const ch = toInt(shp.value) !== o.amount && String(shp.value).trim() !== '';
  whyL.hidden = !ch; shpL.classList.toggle('chg', ch);
  payg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.p === pay));
 };
 bo.onclick = () => { st = 'ok'; sync(); }; bn.onclick = () => { st = 'no'; sync(); };
 shp.oninput = sync;
 Object.entries(PAY).forEach(([k, t]) => { const b = btn('', t, () => { pay = k; sync(); }); b.dataset.p = k; payg.append(b); });
 acts.append(bo, bn); okBox.append(shpL, whyL, payg, retL); box.append(acts, okBox);
 const row = el('div', 'grid2'); row.style.marginTop = '12px';
 row.append(btn('btn', 'Сохранить', () => {
  if (st === 'no') { mark(o, {status:'no'}); onDone && onDone(); return; }
  if (!pay) { toast('Выберите оплату: Kaspi QR, наличные или Б.О.'); return; }
  if (String(shp.value).trim() === '') { toast('Введите сумму отгрузки'); return; }
  const sh = toInt(shp.value), r = toInt(ret.value);
  if (r > sh) { toast('Возврат больше суммы отгрузки'); return; }
  const ch = sh !== o.amount;
  if (ch && sh > o.amount && !confirm('Сумма отгрузки больше накладной (' + fmt(o.amount) + ' тг). Сохранить?')) return;
  mark(o, {status:'ok', pay, returned:r, shipped:ch ? sh : null, comment:ch ? (why.value.trim() || null) : null}); onDone && onDone();
 }), btn('btn gh', x ? 'Снять отметку' : 'Отмена', () => { if (x) unmark(o); else { S.openForm = null; refresh(); } onDone && onDone(); }));
 box.append(row); sync();
 return box;
}
function itemsText(o) { const it = o && o.items ? Object.entries(o.items).filter(([, v]) => v > 0) : []; return it.length ? it.map(([k, v]) => k.charAt(0) + k.slice(1).toLowerCase() + ' ' + v).join(' · ') + ' шт' : ''; }

/* маршрут в приложении 2ГИС от того места, где сейчас водитель */
const isIOS = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = () => /Android/i.test(navigator.userAgent);
function route2gis(s) {
 const exact = s.lat != null && s.geo_conf !== 'c';
 if (!exact) {   /* точки нет или она условная — ищем по названию и адресу */
  const q = encodeURIComponent((s.name + ' ' + (s.address || '')).trim());
  return {href:'https://2gis.kz/almaty/search/' + q, web:true, approx:true};
 }
 const pt = s.lon + ',' + s.lat, web = 'https://2gis.kz/almaty/directions/points/%7C' + s.lon + '%2C' + s.lat;
 if (isAndroid()) return {href:'intent://2gis.ru/routeSearch/rsType/car/to/' + pt + '#Intent;scheme=dgis;package=ru.dublgis.dgismobile;S.browser_fallback_url=' + encodeURIComponent(web) + ';end'};
 if (isIOS()) return {href:'dgis://2gis.ru/routeSearch/rsType/car/to/' + pt, fallback:web};
 return {href:web, web:true};
}
function routeBtn(s, cls) {
 const r = route2gis(s), a = el('a', cls || 'route', r.approx ? 'Найти в 2ГИС' : 'Маршрут в 2ГИС');
 a.href = r.href; a.rel = 'noopener';
 if (r.web) a.target = '_blank';
 if (r.fallback) a.onclick = () => {   /* нет 2ГИС на iPhone — откроем сайт */
  let gone = false; const off = () => { gone = true; };
  document.addEventListener('visibilitychange', off, {once:true}); window.addEventListener('pagehide', off, {once:true});
  setTimeout(() => { if (!gone && document.visibilityState === 'visible') location.href = r.fallback; }, 1800);
 };
 return a;
}
function telLink(s) {
 if (!s.phone) return null; const first = String(s.phone).split(/[,;]/)[0], tel = first.replace(/[^\d+]/g, '');
 const a = el('a', 'mini', '☎ ' + first.trim()); a.href = 'tel:' + (tel.startsWith('8') ? '+7' + tel.slice(1) : tel); return a;
}
function navLinks(s) {
 const w = el('div', 'links'); const t = telLink(s); if (t) w.append(t);
 if (s.lat != null || s.name) w.append(routeBtn(s, 'mini'));
 return w;
}
function dlvCard(s, i) {
 const o = ord(s), x = o ? S.dlv[o.id] : null;
 const c = el('div', 'dc' + (x ? (x.status === 'ok' ? ' done' : ' rej') : '')); c.id = 'dc-' + s.id;
 const r1 = el('div', 'r1'); r1.append(el('span', 'no', String(i + 1)));
 const mid = el('div'); mid.append(el('h3', '', s.name), el('div', 'ad', s.address || 'адрес не указан'));
 if (s.accept_from || s.early_time) mid.append(el('div', 'ad', (s.early_time ? 'Ранняя доставка к ' + s.early_time : 'Принимают с ' + s.accept_from)));
 if (s.note) mid.append(el('div', 'ad', '📝 ' + s.note));
 if (o && itemsText(o)) mid.append(el('div', 'it', itemsText(o) + (o.invoice_no ? ' · накладная №' + o.invoice_no : '')));
 const rt = el('div', 'rt');
 if (o && changed(o)) { const b = el('b', '', fmt(shipOf(o)) + ' тг'); rt.append(b, el('s', '', fmt(o.amount))); }
 else rt.append(el('b', '', o ? fmt(o.amount) + ' тг' : 'нет заказа'));
 rt.append(el('small', '', (eta(s) ?? '—') + ' мин от цеха'));
 r1.append(mid, rt); c.append(r1);
 const lk = el('div', 'dlinks'); lk.append(routeBtn(s)); const t = telLink(s); if (t) lk.append(t); c.append(lk);
 if (s.geo_conf === 'c' || s.lat == null) c.append(el('div', 'small', 'Точка магазина не уточнена — 2ГИС найдёт его по названию и адресу.'));
 if (!o) return c;
 if (x && S.openForm !== o.id) {
  const st = el('div', 'stt'); st.append(el('span', 'chip ' + (x.status === 'ok' ? 'ok' : 'no'), dlvText(x, o)));
  if (changed(o) && x.comment) st.append(el('div', 'small', 'Причина: ' + x.comment));
  c.append(st);
  const e = btn('mini', 'Изменить', () => { S.openForm = o.id; refresh(); }); e.style.marginTop = '10px'; c.append(e);
  return c;
 }
 if (S.openForm === o.id) { c.append(dlvForm(o)); return c; }
 const acts = el('div', 'dacts one'); acts.append(btn('bok', 'Отметить доставку', () => { S.openForm = o.id; refresh(); }));
 c.append(acts); return c;
}
function showOnMap(s) { if (!map) return; if (isPhone()) setSheet('peek'); setTimeout(() => openCard(s.id, true), isPhone() ? 260 : 0); }

/* ---------------- popup card ---------------- */
function openCard(id, fly) {
 if (!map) return;
 const s = S.shops.find(x => x.id === id); if (!s || s.lat == null) return;
 S.selId = id; renderMarkers();
 const n = el('div', 'card'), d = S.DM[s.driver_id], o = ord(s), x = o ? S.dlv[o.id] : null;
 n.append(el('h3', '', s.name));
 const who = el('div', 'who'); who.append(badge(d), el('span', '', (d ? d.name : 'без водителя') + (eta(s) != null ? ' · ~' + eta(s) + ' мин · ' + km(WS(), s).toFixed(1).replace('.', ',') + ' км' : ''))); n.append(who);
 const dl = el('dl'); const row = (k, v) => { if (v) dl.append(el('dt', '', k), el('dd', '', v)); };
 row('Адрес', s.address || 'не указан'); row('Телефон', s.phone); row('Принимают с', s.accept_from); row('Ранние', s.early_time);
 row('Заказ', o ? fmt(o.amount) + ' тг' + (o.positions ? ' · ' + o.positions + ' поз.' : '') + (changed(o) ? ' → отгружено ' + fmt(shipOf(o)) + ' тг' : '') : 'нет'); row('Состав', o ? itemsText(o) : '');
 row('Доставка', o ? (x ? dlvText(x, o) : 'ещё не отмечено') : ''); if (o && changed(o) && x.comment) row('Причина', x.comment); row('Статус', s.status); row('Заметка', s.note); row('Точка', CONF[s.geo_conf]);
 n.append(dl);
 if (S.edit && staff()) {
  const sel = el('select'); [['', 'без водителя'], ...S.drivers.map(x => [x.id, x.name])].forEach(([v, t]) => { const op = el('option', '', t); op.value = v; if (v === (s.driver_id || '')) op.selected = true; sel.append(op); });
  const st = el('select'); STATUS.forEach(v => { const op = el('option', '', v); op.value = v; if (v === s.status) op.selected = true; st.append(op); });
  const nm = el('input'); nm.value = s.name; nm.maxLength = 80; const ad = el('input'); ad.value = s.address || ''; const nt = el('input'); nt.value = s.note || ''; nt.placeholder = 'вход со двора, звонить заранее…';
  const geo = el('div', 'links');
  geo.append(btn('mini', '🔎 Найти по адресу', () => { const v = ad.value.trim(); if (!v) { toast('Впишите адрес'); return; } relocate(id, v, true); }),
   btn('mini', '📍 Я у магазина', () => {
    if (!navigator.geolocation) { toast('Телефон не даёт местоположение'); return; }
    toast('Определяю местоположение…');
    navigator.geolocation.getCurrentPosition(p => placeShop(id, {lat:+p.coords.latitude.toFixed(5), lon:+p.coords.longitude.toFixed(5)}, {address:ad.value.trim() || null}),
     () => toast('Нет доступа к местоположению — разрешите его в браузере'), {enableHighAccuracy:true, timeout:15000});
   }));
  n.append(field('Название', nm), field('Водитель', sel), field('Статус', st), field('Адрес', ad), geo, field('Заметка', nt), el('div', 'small', 'Сменили адрес — точка переедет сама. Тонко поправить можно перетаскиванием метки.'));
  const a = el('div', 'acts'); a.append(btn('btn', 'Сохранить', () => {
   const addr = ad.value.trim() || null, moved = !!addr && addr !== (s.address || '');
   saveShop(id, {name:nm.value.trim() || s.name, driver_id:sel.value || null, status:st.value, address:addr, note:nt.value.trim() || null}); map.closePopup();
   if (moved) relocate(id, addr); else toast('Сохранено');
  }), btn('btn gh', 'Закрыть', () => map.closePopup()));
  n.append(a);
 } else if (o && (staff() || s.driver_id === S.user.driver_id)) {
  n.append(dlvForm(o, () => map.closePopup()));
 }
 n.append(navLinks(s));
 if (fly) centerOn([s.lat, s.lon], Math.max(map.getZoom(), 15));
 const pp = pads();
 L.popup({maxWidth:320, autoPanPaddingTopLeft:pp.paddingTopLeft, autoPanPaddingBottomRight:pp.paddingBottomRight, offset:[0, -26]}).setLatLng([s.lat, s.lon]).setContent(n).openOn(map);
}

/* ---------------- panel: shared pieces ---------------- */
function header(title) {
 const h = el('header', 'hd'); h.append(el('div', 'brand', 'Наполеон’чик'), el('h1', '', title));
 const sub = el('div', 'sub'); sub.append(document.createTextNode(staff() ? 'Алматы · заказы на' : 'Заказы на'));
 const di = el('input', 'day'); di.type = 'date'; di.value = S.day; di.onchange = () => { if (di.value) { S.day = di.value; loadDay(); } };
 sub.append(di); h.append(sub); return h;
}
function tabs(list) {
 const nav = el('nav', 'tabs'); nav.setAttribute('role', 'tablist');
 list.forEach(([k, t]) => { const b = btn('', t, () => { S.tab = k; if (isPhone() && SHEET === 'peek') setSheet('half'); refresh(); if (k === 'debts') loadDebts(); }); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', S.tab === k); nav.append(b); });
 return nav;
}
function sums(t) {
 const g = el('div', 'sums');
 [['Kaspi QR', t.kaspi], ['Наличные', t.cash], ['Б.О.', t.debt], ['Возвраты', t.returned]].forEach(([k, v]) => { const d = el('div', '', k); d.append(el('b', '', fmt(v) + ' тг')); g.append(d); });
 return g;
}
function legend() {
 const lg = el('div', 'lg'); const st = 'position:static;transform:none;display:inline-flex;--c:#257de0;--t:#fff';
 [['pin o', 'Б', '18 мин', 'заказал сегодня'], ['pin', 'Б', '12 мин', 'не заказывал'], ['pin o done', 'Б', '14 мин', 'водитель отметил «Отдал»'], ['pin q', 'Б', '9 мин ?', 'точка условная']].forEach(([c, l, t, txt]) => {
  const r = el('div'); const w = el('span'); w.style.cssText = 'position:relative;display:inline-block;min-width:80px;height:26px'; w.innerHTML = '<div class="' + c + '" style="' + st + '"><b>' + l + '</b><span>' + t + '</span></div>'; r.append(w, el('span', '', txt)); lg.append(r);
 });
 return lg;
}

/* ---------------- driver screens (без карты) ---------------- */
function driverView(v) {
 const me = S.DM[S.user.driver_id];
 if (!me) { v.append(header('Нет водителя'), el('p', 'small', 'Ваш логин не привязан к водителю. Попросите диспетчера указать водителя в профиле.'), logoutBtn()); return; }
 const t = dayTotals(me.id);
 const h = header(me.name); const pr = el('div', 'bar'); const i = el('i'); i.style.width = (t.orders ? Math.round((t.delivered + t.rejected) / t.orders * 100) : 0) + '%'; pr.append(i);
 h.append(el('div', 'small', t.orders + ' магазинов · ' + fmt(t.amount) + ' тг'), pr, el('div', 'small', 'Отдал ' + t.delivered + ' из ' + t.orders + (t.rejected ? ' · не приняли ' + t.rejected : '') + (t.changed ? ' · изменена отгрузка: ' + t.changed : '')), sums(t));
 v.append(h, tabs([['orders', 'Заказы'], ['shift', 'Смена и отчёт']]));
 if (S.tab === 'shift') return shiftView(v, me, t);
 const withOrder = S.orders.filter(o => o.driver_id === me.id).map(o => S.shops.find(s => s.id === o.shop_id)).filter(Boolean);
 const mine = S.shops.filter(s => s.driver_id === me.id && s.status === 'активный');
 const list = sortByEta(S.dAll ? [...new Set([...withOrder, ...mine])] : withOrder);
 const tl = el('div', 'tools');
 tl.append(btn('mini', S.dAll ? 'Только заказы' : 'Все мои точки (' + mine.length + ')', () => { S.dAll = !S.dAll; refresh(); }), btn('mini', '↻ Обновить', () => loadDay()));
 v.append(tl);
 const lb = el('div', 'dlist');
 if (!list.length) lb.append(el('div', 'empty', 'На ' + dayRu(S.day) + ' заказов нет. Выберите другой день вверху.'));
 list.forEach((s, k) => lb.append(dlvCard(s, k)));
 v.append(lb);
}

/* расходы водителя за смену: З/П, мойка, парковка… (черновик хранится на телефоне до сдачи) */
const EXP_QUICK = ['З/П', 'Мойка', 'Обед', 'Парковка', 'Бензин', 'Другое'];
const expKey = (day, d) => 'napo-exp-' + day + '-' + d;
function expLoad(me, sh) {
 const k = expKey(S.day, me.id);
 if (S.expFor === k && S.exp) return S.exp;
 let x = null;
 try { x = JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) {}
 if (!x && sh && Array.isArray(sh.expenses) && sh.expenses.length) x = sh.expenses.map(r => ({label:r.label, amount:r.amount, auto:false}));
 if (!x) x = [{label:'З/П', amount:null, auto:true}];
 S.exp = x; S.expFor = k; return x;
}
const expSave = me => { try { localStorage.setItem(expKey(S.day, me.id), JSON.stringify(S.exp)); } catch (e) {} };
const expVal = (r, me) => r.auto ? (salaryOf(me.id) || 0) : (+r.amount || 0);
const expClean = me => S.exp.map(r => ({label:String(r.label || '').trim() || 'Расход', amount:Math.round(expVal(r, me))})).filter(r => r.amount > 0);

function shiftView(v, me, t) {
 const sh = S.shifts.find(x => x.driver_id === me.id);
 const exp = expLoad(me, sh); NapoReport.warm();
 const locked = !!(sh && sh.accepted_at);
 const sec = el('section', 'sec');
 sec.append(el('h2', '', 'Итог смены за ' + dayRu(S.day)));
 const g = el('div', 'tot');
 const cell = (k, val, cls) => { const d = el('div', cls || ''); d.append(el('span', '', k), el('b', '', fmt(val) + ' тг')); g.append(d); return d; };
 cell('Отгружено', t.shipped); cell('Возвраты', t.returned); cell('Kaspi QR', t.kaspi); cell('Б.О. (не оплачено)', t.debt); cell('Наличные', t.cash);
 sec.append(g);
 const left = t.orders - t.delivered - t.rejected;
 if (left > 0) sec.append(el('p', 'warn', '❗ Не отмечено заказов: ' + left + '. Отметьте их на вкладке «Заказы».'));
 v.append(sec);

 /* расходы */
 const es = el('section', 'sec'); es.append(el('h2', '', 'Расходы и З/П — вычитаются из наличных'));
 const rows = el('div', 'exps');
 const totB = el('b'), handB = el('b'), handL = el('span');
 const recalc = () => {
  const tot = exp.reduce((a, r) => a + expVal(r, me), 0), hand = t.cash - tot;
  totB.textContent = fmt(tot) + ' тг';
  handL.textContent = hand >= 0 ? 'К сдаче наличными' : 'Цех должен водителю';
  handB.textContent = fmt(Math.abs(hand)) + ' тг';
 };
 const zp = salaryOf(me.id);
 exp.forEach((r, k) => {
  const line = el('div', 'exp');
  const lb = el('input', 'inp'); lb.value = r.label || ''; lb.placeholder = 'Название'; lb.maxLength = 40; lb.disabled = locked;
  const am = numIn(r.auto ? (zp ?? '') : r.amount, r.auto ? 'сумма' : '0'); am.disabled = locked;
  lb.oninput = () => { r.label = lb.value; expSave(me); };
  am.oninput = () => { r.amount = am.value === '' ? null : toInt(am.value); r.auto = false; expSave(me); recalc(); };
  const x = btn('ex', '✕', () => { exp.splice(k, 1); expSave(me); refresh(); }); x.setAttribute('aria-label', 'Убрать строку'); x.disabled = locked;
  line.append(lb, am, x); rows.append(line);
  if (r.auto) rows.append(el('div', 'small hint', zp != null ? 'З/П посчитана сама: % из реестра от суммы отгрузки. Можно исправить.' : 'Впишите З/П — процент водителя в реестре не указан.'));
 });
 es.append(rows);
 if (!locked) {
  const q = el('div', 'links');
  EXP_QUICK.forEach(n => q.append(btn('mini', '+ ' + n, () => {
   exp.push(n === 'З/П' ? {label:'З/П', amount:null, auto:true} : {label:n === 'Другое' ? '' : n, amount:null, auto:false});
   expSave(me); refresh(); setTimeout(() => { const ins = document.querySelectorAll('.exp input[type=number]'); const last = ins[ins.length - 1]; if (last) last.focus(); }, 30);
  })));
  es.append(q);
 }
 const sumBox = el('div', 'hand'); const a1 = el('div'); a1.append(el('span', '', 'Итого расходы'), totB); const a2 = el('div', 'big'); a2.append(handL, handB); sumBox.append(a1, a2);
 es.append(sumBox); recalc();
 v.append(es);

 /* сдача */
 const cs = el('section', 'sec');
 const note = el('input', 'inp'); note.placeholder = 'Комментарий к смене (необязательно)'; note.value = sh && sh.note ? sh.note : ''; note.disabled = locked;
 cs.append(field('Комментарий', note));
 if (sh) cs.append(el('p', 'small', 'Смена сдана в ' + new Date(sh.closed_at).toLocaleTimeString('ru-RU', {hour:'2-digit', minute:'2-digit'}) + (sh.accepted_at ? ' · ✓ касса принята диспетчером' : ' · ждёт подтверждения диспетчера')));
 const b = btn('btn', sh ? 'Обновить смену и отправить отчёт' : 'Сдать смену и отправить отчёт', () => {
  if (left > 0 && !confirm('Не отмечено заказов: ' + left + '. Всё равно сдать смену?')) return;
  const e = expClean(me), et = e.reduce((a, r) => a + r.amount, 0);
  /* отчёт и окно «Поделиться» (WhatsApp и др.) — сразу в этом нажатии; смена сохраняется параллельно */
  const R = reportData(me.id); R.closedAt = new Date().toISOString(); R.note = note.value.trim() || null;
  let pkg = null, shared;
  try { pkg = NapoReport.prepare(R); shared = NapoReport.share(pkg); } catch (x) { pkg = null; }
  b.disabled = true;
  API.closeShift({day:S.day, driver_id:me.id, kaspi:t.kaspi, cash:t.cash, debt:t.debt, returned:t.returned, delivered:t.delivered, rejected:t.rejected,
   shipped_total:t.shipped, expenses:e, expenses_total:et, note:R.note})
   .then(async () => { toast('Смена сдана'); await loadShifts(); refresh(); }, x => { fail(x); b.disabled = false; });
  NapoReport.open(R, {toast}, pkg || undefined, pkg ? shared : undefined);
 });
 b.style.marginTop = '14px'; if (locked) b.disabled = true;
 cs.append(b);
 if (sh) { const r = btn('btn gh', '📄 Открыть отчёт', () => openReport(me.id)); r.style.marginTop = '8px'; cs.append(r); }
 v.append(cs);
 const acc = el('section', 'sec'); acc.append(el('div', 'small', 'Вы вошли как ' + (S.user.name || me.name) + '.'), logoutBtn()); v.append(acc);
}

/* ---------------- отчёт водителя (как бумажный бланк) ---------------- */
function reportData(drvId) {
 const d = S.DM[drvId], sh = S.shifts.find(x => x.driver_id === drvId);
 const os = S.orders.filter(o => o.driver_id === drvId);
 const byShop = Object.fromEntries(S.shops.map(s => [s.id, s]));
 const order = sortByEta(os.map(o => byShop[o.shop_id]).filter(Boolean)).map(s => os.find(o => o.shop_id === s.id));
 os.forEach(o => { if (!order.includes(o)) order.push(o); });
 const tot = {inv:0, ret:0, qr:0, debt:0, cash:0}, rows = [], changes = [];
 order.forEach((o, i) => {
  const s = byShop[o.shop_id] || {name:'—'}, x = S.dlv[o.id];
  const r = {n:i + 1, name:s.name, inv:null, ret:null, pay:'', qr:null, debt:null, cash:null, st:x ? x.status : 'none', ch:false};
  if (x && x.status === 'ok') {
   r.inv = shipOf(o); r.ret = x.returned || 0; const net = Math.max(0, r.inv - r.ret);
   r.pay = {kaspi:'QR', cash:'НАЛ', debt:'Б.О.'}[x.pay] || ''; if (x.pay === 'kaspi') r.qr = net; else if (x.pay === 'cash') r.cash = net; else r.debt = net;
   tot.inv += r.inv; tot.ret += r.ret; tot.qr += r.qr || 0; tot.debt += r.debt || 0; tot.cash += r.cash || 0;
   if (changed(o)) { r.ch = true; changes.push({name:s.name, from:o.amount, to:r.inv, why:x.comment || ''}); }
  } else r.pay = x ? 'не принял' : 'не отмечен';
  rows.push(r);
 });
 const isMe = S.user.role === 'driver' && S.user.driver_id === drvId;
 const exp = isMe && S.exp && S.expFor === expKey(S.day, drvId) ? expClean({id:drvId}) : (sh && Array.isArray(sh.expenses) ? sh.expenses : []);
 const expTotal = exp.reduce((a, r) => a + (+r.amount || 0), 0);
 return {day:S.day, driver:d ? d.name : drvId, rows, tot, exp, expTotal, hand:tot.cash - expTotal, changes, note:sh && sh.note,
  closedAt:sh && sh.closed_at, accepted:!!(sh && sh.accepted_at)};
}
function openReport(drvId) { NapoReport.open(reportData(drvId), {toast}); }

function logoutBtn() { const b = btn('btn gh', 'Выйти', async () => { await API.signOut(); location.reload(); }); b.style.marginTop = '10px'; return b; }

/* ---------------- dispatcher screens ---------------- */
function staffView(v) {
 const t = dayTotals();
 const h = header('Карта доставки');
 const k = el('div', 'kpi'); [[S.orders.length, 'заказали'], [fmt(t.amount), 'сумма, тг'], [t.delivered + '/' + t.orders, 'отдано']].forEach(([a, b]) => { const d = el('div'); d.append(el('b', '', String(a)), el('span', '', b)); k.append(d); });
 h.append(k); v.append(h, tabs([['shops', 'Магазины'], ['drivers', 'Водители'], ['debts', 'Долги'], ['more', 'Ещё']]));
 ({shops:shopsTab, drivers:driversTab, debts:debtsTab, more:moreTab})[S.tab](v);
}
function shopsTab(v) {
 const sec = el('section', 'sec');
 const seg = el('div', 'seg'); [['all', 'Все активные'], ['ord', 'Заказали']].forEach(([k, t]) => { const b = btn('', t, () => { S.flt = k; refresh(); }); b.setAttribute('aria-pressed', S.flt === k); seg.append(b); });
 const z = el('label', 'ck'); const zi = el('input'); zi.type = 'checkbox'; zi.checked = S.zones; zi.onchange = () => { S.zones = zi.checked; refresh(); }; z.append(zi, document.createTextNode('Районы водителей'));
 const sl = el('label', 'ck'); const si = el('input'); si.type = 'checkbox'; si.checked = S.sleep; si.onchange = () => { S.sleep = si.checked; refresh(); }; sl.append(si, document.createTextNode('Спящие и закрытые'));
 const q = el('input', 'inp'); q.type = 'search'; q.placeholder = 'Найти магазин или адрес'; q.value = S.q; q.style.marginTop = '8px';
 let qt = 0; q.oninput = () => { clearTimeout(qt); qt = setTimeout(() => { S.q = q.value.trim(); renderMarkers(); renderList(); }, 180); };
 sec.append(seg, z, sl, q);
 if (S.selDrv) sec.append(btn('mini', '✕ Показать всех водителей (сейчас: ' + S.DM[S.selDrv].name + ')', () => { S.selDrv = null; refresh(); }));
 const list = el('section', 'list'); list.id = 'list';
 v.append(sec, list); renderList();
}
function renderList() {
 const box = document.getElementById('list'); if (!box) return; box.textContent = '';
 const arr = sortByEta(S.shops.filter(shown));
 box.append(el('div', 'pick', arr.length + ' ' + (S.flt === 'ord' ? 'заказали' : 'точек') + ' · по времени от цеха'));
 if (!arr.length) { box.append(el('div', 'empty', 'Ничего не найдено. Снимите фильтр или поиск.')); return; }
 arr.forEach(s => {
  const b = btn('row' + (S.selId === s.id ? ' on' : ''));
  b.append(badge(S.DM[s.driver_id], 'L' + (sum(s) > 0 ? '' : ' w')));
  const mid = el('span'); const nm = el('span', 'nm', s.name); if (s.geo_conf === 'c') nm.append(el('i', 'q', '?'));
  const x = dv(s); mid.append(nm, el('span', 'ad', x ? dlvText(x, ord(s)) : (s.address || 'адрес не указан')));
  const m = el('span', 'm'); m.append(el('b', '', (eta(s) ?? '—') + ' мин')); if (sum(s) > 0) m.append(el('small', '', fmt(sum(s)) + ' тг'));
  b.append(mid, m); b.onclick = () => showOnMap(s); box.append(b);
 });
}
function driversTab(v) {
 const sec = el('section', 'sec'); sec.append(el('h2', '', 'Нажмите на водителя — на карте останутся его район и магазины'));
 S.drivers.filter(d => d.id !== 'САМОВЫВОЗ').forEach(d => {
  const t = dayTotals(d.id), sh = S.shifts.find(x => x.driver_id === d.id);
  const c = el('div', 'card2' + (S.selDrv === d.id ? ' on' : ''));
  const top = btn('dr'); top.append(badge(d)); const mid = el('span'); mid.append(el('span', 'nm', d.name), el('span', 'ds', 'заказов ' + t.orders + ' · отдал ' + t.delivered + (t.rejected ? ' · не приняли ' + t.rejected : '') + (t.changed ? ' · изменена отгрузка: ' + t.changed : ''))); top.append(mid, el('span', 'sm', fmt(t.amount) + ' тг'));
  top.onclick = () => { S.selDrv = S.selDrv === d.id ? null : d.id; refresh(); if (S.selDrv) { if (isPhone()) setSheet('peek'); setTimeout(() => fitTo(S.shops.filter(shown)), isPhone() ? 260 : 0); } };
  const bar = el('div', 'bar'); const i = el('i'); i.style.width = (t.orders ? Math.round((t.delivered + t.rejected) / t.orders * 100) : 0) + '%'; bar.append(i);
  c.append(top, bar, sums(t));
  const foot = el('div', 'links');
  if (sh) {
   const hand = (sh.cash || 0) - (sh.expenses_total || 0);
   foot.append(el('span', 'chip ' + (sh.accepted_at ? 'ok' : 'w'), 'Смена сдана ' + new Date(sh.closed_at).toLocaleTimeString('ru-RU', {hour:'2-digit', minute:'2-digit'}) + ' · ' + (hand >= 0 ? 'к сдаче ' + fmt(hand) : 'водителю ' + fmt(-hand)) + ' тг' + (sh.accepted_at ? ' · ✓ принята' : '')));
   foot.append(btn('mini', '📄 Отчёт', () => openReport(d.id)));
   if (!sh.accepted_at) foot.append(btn('mini', 'Принять кассу', async () => { try { await API.acceptShift(sh.id); toast('Касса принята'); await loadShifts(); refresh(); } catch (e) { fail(e); } }));
  } else foot.append(el('span', 'chip w', 'Смена ещё не сдана'));
  c.append(foot); sec.append(c);
 });
 v.append(sec);
 const lo = el('section', 'sec'); lo.append(el('h2', '', 'Логины водителей для приложения'), el('p', 'small', 'bektas · rinat · zhenis · sultan · afanasiy. Пароли задаются при создании пользователя в базе (см. инструкцию).')); v.append(lo);
}
function debtsTab(v) {
 const sec = el('section', 'sec'); sec.append(el('h2', '', 'Долги магазинов — отдано в долг минус оплаты'));
 if (!S.debts) { sec.append(el('div', 'empty', 'Загружаю…')); v.append(sec); return; }
 const ds = S.debts.filter(d => d.balance > 0);
 if (!ds.length) sec.append(el('div', 'empty', 'Долгов нет.'));
 ds.forEach(d => {
  const c = el('div', 'card2'); const top = el('div', 'dr'); top.append(badge(S.DM[d.driver_id]));
  const mid = el('span'); mid.append(el('span', 'nm', d.name || '—'), el('span', 'ds', 'в долг ' + fmt(d.debt_total) + ' · оплачено ' + fmt(d.paid_total) + (d.last_debt_day ? ' · последний ' + dayRu(d.last_debt_day) : ''))); top.append(mid, el('span', 'sm', fmt(d.balance) + ' тг'));
  c.append(top);
  const f = el('div', 'grid3'); f.style.marginTop = '10px';
  const am = el('input', 'inp'); am.type = 'number'; am.inputMode = 'numeric'; am.placeholder = 'Сумма'; am.min = '1';
  const me = el('select', 'inp'); [['kaspi', 'Kaspi'], ['cash', 'Наличные'], ['other', 'Другое']].forEach(([k, t]) => { const o = el('option', '', t); o.value = k; me.append(o); });
  f.append(am, me, btn('btn', '+ Оплата', async () => { const a = Math.round(+am.value); if (!(a > 0)) { toast('Введите сумму'); return; } try { await API.addPayment({shop_id:d.shop_id, amount:a, method:me.value, day:TODAY()}); toast('Оплата записана'); loadDebts(); } catch (e) { fail(e); } }));
  c.append(f); if (d.phone) c.append(navLinks({phone:d.phone, lat:null}));
  sec.append(c);
 });
 v.append(sec);
 const sl = el('section', 'sec'); sl.append(el('h2', '', 'Давно не заказывали — кому позвонить'));
 const ss = (S.sleeping || []).filter(x => x.days_without_order == null || x.days_without_order >= 7).slice(0, 40);
 if (!ss.length) sl.append(el('div', 'empty', 'Все активные магазины заказывали за последнюю неделю.'));
 ss.forEach(x => { const r = el('div', 'row'); r.append(badge(S.DM[x.driver_id], 'L w')); const mid = el('span'); mid.append(el('span', 'nm', x.name), el('span', 'ad', x.phone || 'нет телефона')); const m = el('span', 'm'); m.append(el('b', '', x.days_without_order == null ? 'нет заказов' : x.days_without_order + ' дн.')); r.append(mid, m); sl.append(r); });
 v.append(sl);
}
function moreTab(v) {
 const im = el('section', 'sec'); im.append(el('h2', '', 'Загрузить реестр (xlsx) — заказы появятся у водителей'));
 const tm = new Date(); tm.setDate(tm.getDate() + 1); const tmS = tm.getFullYear() + '-' + String(tm.getMonth() + 1).padStart(2, '0') + '-' + String(tm.getDate()).padStart(2, '0');
 const di = el('input', 'inp'); di.type = 'date'; di.value = S.imp ? S.imp.day : tmS;
 const drop = el('label', 'drop'); const fi = el('input'); fi.type = 'file'; fi.accept = '.xlsx,.xls,.xlsm';
 drop.append(fi, el('b', '', S.imp ? S.imp.file : 'Выбрать файл реестра'), el('span', 'small', S.imp ? S.imp.rows.length + ' магазинов · ' + S.imp.rows.filter(r => r.amount > 0).length + ' заказов · ' + fmt(S.imp.rows.reduce((a, r) => a + (r.amount || 0), 0)) + ' тг' : 'Файл «РЕЕСТР дд мм» из Google Таблиц: Файл → Скачать → xlsx'));
 fi.onchange = async () => { const f = fi.files[0]; if (!f) return; try { await needXLSX(); const rows = parseRegistry(await f.arrayBuffer()); S.imp = {file:f.name, rows, day:di.value}; refresh(); } catch (e) { fail(e); } };
 im.append(field('Дата доставки', di), drop);
 const go = btn('btn', 'Загрузить в базу', async () => {
  if (!S.imp) { toast('Сначала выберите файл'); return; }
  go.disabled = true;
  try { const r = await API.importRegistry(di.value, S.imp.rows); toast('Загружено: ' + r.orders + ' заказов'); S.imp = null; S.day = di.value; await loadAll(); } catch (e) { fail(e); go.disabled = false; }
 });
 go.style.marginTop = '10px'; go.disabled = !S.imp; im.append(go);
 const ed = el('section', 'sec'); ed.append(el('h2', '', 'Карта'));
 const eb = btn('btn' + (S.edit ? ' gh' : ''), S.edit ? '✓ Готово' : '✎ Изменить карту', () => { S.edit = !S.edit; S.add = false; mapEl.classList.toggle('editing', S.edit); map && map.closePopup(); refresh(); });
 const nUnk = S.shops.filter(x => x.address && (x.lat == null || x.geo_conf === 'c')).length;
 if (nUnk) { const rb = btn('btn gh', '🔎 Найти точки по адресам (' + nUnk + ' без точной точки)', () => relocateAll(rb)); rb.style.marginBottom = '8px'; ed.append(rb); }
 ed.append(eb, el('p', 'small', S.edit ? 'Перетаскивайте метки и квадрат «Ц». Нажмите на метку, чтобы поменять водителя, статус, адрес.' : 'Двигать точки, менять водителя, ставить цех и добавлять магазины.'));
 if (S.edit) {
  ed.append(btn('btn gh', '+ Новый магазин (нажмите на карту)', () => { S.add = true; mapEl.style.cursor = 'crosshair'; banner(); if (isPhone()) setSheet('peek'); }));
  const g = el('div', 'grid3'); g.style.marginTop = '10px';
  [['speed', 'Скорость, км/ч', 10, 90], ['road_k', 'Коэфф. дороги', 1, 2], ['load_min', 'Погрузка, мин', 0, 30]].forEach(([k, l, lo, hi]) => { const i = el('input'); i.type = 'number'; i.step = k === 'road_k' ? '0.05' : '1'; i.value = S.set[k] ?? ''; i.onchange = () => { const x = parseFloat(String(i.value).replace(',', '.')); if (x >= lo && x <= hi) saveSettings({[k]:x}); else toast('От ' + lo + ' до ' + hi); }; g.append(field(l, i)); });
  const wa = el('input'); wa.value = S.set.ws_addr || ''; wa.placeholder = 'адрес цеха'; wa.onchange = async () => {
   const v = wa.value.trim() || null; saveSettings({ws_addr:v}); if (!v) return;
   toast('Ищу адрес цеха…');
   try { const g = await geocode(v), c = g.list[0];
    if (c && c.roadOk && c.houseOk) { saveSettings({ws_lat:c.lat, ws_lon:c.lon}); toast('Цех перенесён: ' + c.label); if (map) map.setView([c.lat, c.lon], 15); }
    else toast('Адрес цеха не найден точно — перетащите квадрат «Ц» вручную');
   } catch (e) { toast('Поиск адреса недоступен — перетащите «Ц» вручную'); }
  };
  ed.append(g, field('Адрес цеха', wa));
 }
 const ac = el('section', 'sec'); ac.append(el('h2', '', 'Аккаунт'), el('p', 'small', 'Вы: ' + (S.user.name || '') + ' · ' + (S.user.role === 'admin' ? 'администратор' : 'диспетчер') + (API.mode === 'demo' ? ' · ДЕМО-режим, данные только на этом устройстве' : ' · общая база')), logoutBtn());
 const ft = el('section', 'sec'); ft.append(legend(), el('p', 'small', 'Время в метке — оценка от цеха: расстояние по прямой × коэффициент дороги ÷ скорость + погрузка.'), el('p', 'small', 'Карта: © участники OpenStreetMap (ODbL); данные улиц подготовлены проектом «Әкім» (github.com/RootVandal/akim).'));
 v.append(im, ed, ac, ft);
}

/* ---------------- registry import (xlsx in the browser) ---------------- */
function parseRegistry(buf) {
 const wb = XLSX.read(buf, {type:'array'});
 const ws = wb.Sheets['МАГАЗИНЫ'] || wb.Sheets[wb.SheetNames.find(n => /магазин/i.test(n))];
 if (!ws) throw new Error('В файле нет листа «МАГАЗИНЫ»');
 const A = XLSX.utils.sheet_to_json(ws, {header:1, raw:true, defval:null});
 const H = (A[0] || []).map(x => String(x || '').trim().toLowerCase());
 const col = (...keys) => H.findIndex(h => keys.some(k => h.startsWith(k)));
 const C = {code:col('№'), name:col('магазин'), drv:col('водитель'), pct:col('% водит'), from:col('принимают'), addr:col('адрес'), tel:col('телефон'), st:col('статус'), note:col('заметка'), sum:col('сумма заказа', 'сумма'), pos:col('позиций'), inv:col('№ накладной'), early:col('время (ранние)', 'время')};
 if (C.name < 0 || C.sum < 0) throw new Error('Не нашёл колонки «Магазин» и «Сумма заказа» в первой строке листа');
 const CATS = ['ПОАЧО', 'ПИРОЖКИ', 'БУЛОЧКИ', 'ПИГОДИ', 'ЛОДОЧКИ', 'БЛИНЫ', 'ЧЕБУРЕКИ', 'КОНДИТЕРКА'];
 const catCol = Object.fromEntries(CATS.map(c => [c, H.findIndex(h => h === c.toLowerCase() + ' шт')]));
 const hhmm = v => { if (v == null || v === '' || v === 0) return null; if (typeof v === 'number') { const m = Math.round(v * 1440); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); } return String(v).trim(); };
 const rows = [];
 A.slice(1).forEach(r => {
  const name = r[C.name]; if (!name || !String(name).trim()) return;
  const code = parseInt(r[C.code], 10); if (!(code > 0)) return;
  let tel = r[C.tel] == null ? '' : String(r[C.tel]).replace(/\n/g, ', '); if (/\.0$/.test(tel)) tel = tel.slice(0, -2);
  const items = {}; CATS.forEach(c => { const i = catCol[c]; const n = i >= 0 ? Math.round(+r[i] || 0) : 0; if (n > 0) items[c] = n; });
  const st = String(r[C.st] || 'активный').trim().toLowerCase();
  rows.push({code, name:String(name).trim(), driver:String(r[C.drv] || '').trim().toUpperCase(), pct:C.pct >= 0 && typeof r[C.pct] === 'number' ? r[C.pct] : null,
   address:C.addr >= 0 && r[C.addr] ? String(r[C.addr]).trim() : '', phone:tel, accept_from:C.from >= 0 ? hhmm(r[C.from]) : null, early_time:C.early >= 0 ? hhmm(r[C.early]) : null,
   status:STATUS.includes(st) ? st : 'активный', note:C.note >= 0 && r[C.note] ? String(r[C.note]).trim() : '',
   amount:Math.max(0, Math.round(+r[C.sum] || 0)), positions:C.pos >= 0 ? Math.round(+r[C.pos] || 0) : 0, invoice_no:C.inv >= 0 && +r[C.inv] > 0 ? Math.round(+r[C.inv]) : null, items});
 });
 if (!rows.length) throw new Error('Лист «МАГАЗИНЫ» пустой');
 return rows;
}

/* ---------------- banner & render ---------------- */
function banner() {
 const b = $('#banner'), t = $('#bTxt');
 if (S.add) { t.textContent = 'Нажмите на карту там, где стоит новый магазин.'; b.hidden = false; return; }
 if (staff() && !num(S.set.ws_lat) && !S.bannerOff) { t.textContent = 'Цех стоит условно — минуты примерные. «Ещё» → «Изменить карту» → перетащите квадрат «Ц».'; b.hidden = false; return; }
 b.hidden = true;
}
$('#bX').onclick = () => { if (S.add) { S.add = false; mapEl.style.cursor = ''; } else S.bannerOff = true; banner(); };
function refresh() {
 if (!S.user) return;
 const v = $('#view'), top = $('#panel').scrollTop; v.textContent = '';
 staff() ? staffView(v) : driverView(v);
 $('#panel').scrollTop = top;
 if (map) { renderMarkers(); renderZones(); }
 banner();
}

/* ---------------- loading ---------------- */
async function loadShifts() { try { S.shifts = await API.shifts(S.day); } catch (e) { S.shifts = []; } }
async function loadDay() {
 try {
  const [os, ds] = await Promise.all([API.orders(S.day), API.deliveries(S.day)]);
  S.orders = os; S.ordBy = {}; os.forEach(o => { S.ordBy[o.shop_id] = o; });
  S.dlv = {}; ds.forEach(d => { S.dlv[d.order_id] = d; });
  await loadShifts();
 } catch (e) { fail(e); }
 refresh();
}
async function loadDebts() { try { [S.debts, S.sleeping] = await Promise.all([API.debts(), API.sleeping()]); } catch (e) { fail(e); S.debts = []; } if (S.tab === 'debts') refresh(); }
async function loadAll() {
 const [dr, sh, st] = await Promise.all([API.drivers(), API.shops(), API.settings()]);
 S.drivers = dr; S.DM = Object.fromEntries(dr.map(d => [d.id, d])); S.shops = sh; S.set = st || {};
 const act = sh.filter(s => s.lat != null && s.status === 'активный');
 if (act.length) { const la = act.map(s => s.lat).sort((a, b) => a - b), lo = act.map(s => s.lon).sort((a, b) => a - b); S.wsDef = {lat:la[la.length >> 1], lon:lo[lo.length >> 1]}; }
 await loadDay();
}
let liveT = 0;
async function start() {
 const user = await API.session();
 if (!user) return showLogin();
 S.user = await API.profile();
 if (!S.user) return showLogin();
 $('#login').hidden = true; $('#panel').hidden = false;
 document.body.classList.toggle('staff', staff()); document.body.classList.toggle('drv', !staff());
 S.tab = staff() ? 'shops' : 'orders';
 if (staff()) { try { await initMap(); } catch (e) { toast('Карта не загрузилась — проверьте интернет'); } }
 await loadAll();
 if (!S.orders.length) { const ld = await API.lastDay(); if (ld && ld !== S.day) { S.day = ld; await loadDay(); } }
 setSheet(staff() ? 'half' : 'full');
 const vis = S.shops.filter(shown); fitTo(vis.length ? vis : S.shops.filter(s => s.lat != null && s.status === 'активный'));
 API.subscribe(() => { clearTimeout(liveT); liveT = setTimeout(loadDay, 400); });
 if (staff()) loadDebts();
}
function showLogin() {
 $('#login').hidden = false; $('#panel').hidden = true;
 $('#demoNote').hidden = API.mode !== 'demo';
}
$('#loginForm').addEventListener('submit', async e => {
 e.preventDefault(); const err = $('#loginErr'); err.textContent = '';
 const b = $('#loginBtn'); b.disabled = true;
 try { await API.signIn($('#lg').value, $('#pw').value); await start(); } catch (x) { err.textContent = x.message === 'Invalid login credentials' ? 'Неверный логин или пароль' : x.message; }
 b.disabled = false;
});

/* bottom-sheet drag */
{
 const p = $('#panel'), g = $('#grab'); let y0 = 0, t0 = 0, h0 = 0, drag = false, moved = false;
 g.addEventListener('pointerdown', e => { if (!isPhone() || !map) return; drag = true; moved = false; y0 = e.clientY; t0 = Date.now(); h0 = p.offsetHeight; p.style.transition = 'none'; try { g.setPointerCapture(e.pointerId); } catch (x) {} });
 g.addEventListener('pointermove', e => { if (!drag) return; const dy = e.clientY - y0; if (Math.abs(dy) > 4) moved = true; p.style.height = Math.max(110, Math.min(window.innerHeight - 70, h0 - dy)) + 'px'; });
 const end = e => {
  if (!drag) return; drag = false; p.style.transition = '';
  if (!moved) { setSheet(SHEET === 'peek' ? 'half' : SHEET === 'half' ? 'full' : 'half'); return; }
  const vis = p.offsetHeight, v = (e.clientY - y0) / Math.max(1, Date.now() - t0), order = ['peek', 'half', 'full'];
  let best = order.reduce((m, st) => Math.abs(sheetVis(st) - vis) < Math.abs(sheetVis(m) - vis) ? st : m, 'half');
  if (v > .6) best = order[Math.max(0, order.indexOf(best) - 1)]; else if (v < -.6) best = order[Math.min(2, order.indexOf(best) + 1)];
  setSheet(best);
 };
 g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
 g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSheet(SHEET === 'full' ? 'half' : 'full'); } });
 let rT = 0; window.addEventListener('resize', () => { clearTimeout(rT); rT = setTimeout(() => { if (map) setSheet(SHEET); }, 120); });
}

/* boot */
(async () => {
 try { await start(); } catch (e) { fail(e); showLogin(); }
})();
}

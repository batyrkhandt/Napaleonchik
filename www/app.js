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
const PAY = {kaspi:'Kaspi', cash:'Наличные', debt:'Долг'};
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

/* ---------------- map ---------------- */
const map = L.map('map', {zoomSnap:.5, minZoom:10, maxZoom:18, zoomControl:false, attributionControl:true}).setView([43.25, 76.9], 12);
L.control.zoom({position:'topright'}).addTo(map);
map.attributionControl.setPrefix(false).addAttribution('© участники OpenStreetMap');
map.createPane('base').style.zIndex = 200;
map.createPane('zones').style.zIndex = 350;
const lp = map.createPane('lbl'); lp.style.zIndex = 450; lp.style.pointerEvents = 'none';
const rZones = L.svg({pane:'zones', padding:.5});
const zoneLayer = L.layerGroup().addTo(map), mkLayer = L.layerGroup().addTo(map);
const mapEl = $('#map');
const zoomCls = () => { const z = map.getZoom(); mapEl.classList.toggle('z13', z >= 13); mapEl.classList.toggle('z14', z >= 14.5); };
map.on('zoomend', zoomCls); zoomCls();

/* bottom sheet */
let SHEET = 'half';
const sheetVis = st => { const H = window.innerHeight; return {peek:Math.min(178, H * .3), half:Math.round(H * .52), full:H - 70}[st || SHEET]; };
function setSheet(st) { SHEET = st; const p = $('#panel'); if (!isPhone()) { p.style.height = ''; p.dataset.sheet = ''; return; } p.style.height = sheetVis(st) + 'px'; p.dataset.sheet = st; if (st === 'peek') p.scrollTop = 0; }
function pads() { const p = $('#panel'); return isPhone() ? {paddingTopLeft:[24, 70], paddingBottomRight:[24, sheetVis() + 24]} : {paddingTopLeft:[p.offsetWidth + 40, 30], paddingBottomRight:[60, 30]}; }
function fitTo(arr) { const ll = arr.filter(s => s.lat != null).map(s => [s.lat, s.lon]); if (ll.length) map.fitBounds(ll, {...pads(), maxZoom:15}); }
function centerOn(ll, z) { const p = $('#panel'); map.setView(ll, z, {animate:false}); if (isPhone()) map.panBy([0, sheetVis() / 2 - 20], {animate:false}); else map.panBy([-(p.offsetWidth + 16) / 2, 0], {animate:false}); }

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
function dayTotals(drvId) {
 const os = S.orders.filter(o => !drvId || o.driver_id === drvId);
 const t = {orders:os.length, amount:0, delivered:0, rejected:0, kaspi:0, cash:0, debt:0, returned:0};
 os.forEach(o => { t.amount += o.amount; const d = S.dlv[o.id]; if (!d) return; if (d.status === 'no') { t.rejected++; return; } t.delivered++; t.returned += d.returned || 0; t[d.pay] += Math.max(0, o.amount - (d.returned || 0)); });
 return t;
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
async function mark(o, data) {
 const prev = S.dlv[o.id];
 S.dlv[o.id] = {order_id:o.id, ...data, marked_at:new Date().toISOString()}; S.openForm = null; refresh();
 try { await API.mark(o.id, data); toast(data.status === 'ok' ? 'Отмечено: отдал' : 'Отмечено: не принял'); }
 catch (e) { if (prev) S.dlv[o.id] = prev; else delete S.dlv[o.id]; refresh(); fail(e); }
}
async function unmark(o) { const prev = S.dlv[o.id]; delete S.dlv[o.id]; S.openForm = null; refresh(); try { await API.unmark(o.id); toast('Отметка снята'); } catch (e) { S.dlv[o.id] = prev; refresh(); fail(e); } }

/* ---------------- delivery form (driver card + popup) ---------------- */
const field = (label, input) => { const l = el('label', 'fld', label); l.append(input); return l; };
function dlvText(x) {
 const t = x.marked_at ? new Date(x.marked_at).toLocaleTimeString('ru-RU', {hour:'2-digit', minute:'2-digit'}) : '';
 if (x.status !== 'ok') return '✕ не принял' + (t ? ' · ' + t : '');
 return '✓ отдал' + (t ? ' в ' + t : '') + (x.pay ? ' · ' + PAY[x.pay] : '') + (x.returned ? ' · возврат ' + fmt(x.returned) + ' тг' : '');
}
function dlvForm(o, onDone) {
 const x = S.dlv[o.id]; let st = x ? x.status : 'ok', pay = x ? x.pay || '' : '';
 const box = el('div');
 const acts = el('div', 'dacts'); const bo = btn('bok', '✓ Отдал'), bn = btn('bno', '✕ Не принял');
 const payg = el('div', 'payg'); const ret = el('input', 'inp'); ret.type = 'number'; ret.inputMode = 'numeric'; ret.min = '0'; ret.step = '50'; ret.placeholder = '0'; ret.value = x && x.returned ? x.returned : '';
 const retL = field('Возврат, тг', ret);
 const sync = () => { bo.style.opacity = st === 'ok' ? 1 : .4; bn.style.opacity = st === 'no' ? 1 : .4; payg.hidden = retL.hidden = st !== 'ok'; payg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.p === pay)); };
 bo.onclick = () => { st = 'ok'; sync(); }; bn.onclick = () => { st = 'no'; sync(); };
 Object.entries(PAY).forEach(([k, t]) => { const b = btn('', t, () => { pay = k; sync(); }); b.dataset.p = k; payg.append(b); });
 acts.append(bo, bn); box.append(acts, payg, retL);
 const row = el('div', 'grid2'); row.style.marginTop = '12px';
 row.append(btn('btn', 'Сохранить', () => {
  if (st === 'ok' && !pay) { toast('Выберите оплату: Kaspi, наличные или долг'); return; }
  const r = Math.max(0, Math.round(parseFloat(String(ret.value).replace(',', '.')) || 0));
  if (st === 'ok' && r > o.amount) { toast('Возврат больше суммы заказа'); return; }
  mark(o, st === 'ok' ? {status:'ok', pay, returned:r} : {status:'no'}); onDone && onDone();
 }), btn('btn gh', x ? 'Снять отметку' : 'Отмена', () => { if (x) unmark(o); else { S.openForm = null; refresh(); } onDone && onDone(); }));
 box.append(row); sync();
 return box;
}
function itemsText(o) { const it = o && o.items ? Object.entries(o.items).filter(([, v]) => v > 0) : []; return it.length ? it.map(([k, v]) => k.charAt(0) + k.slice(1).toLowerCase() + ' ' + v).join(' · ') + ' шт' : ''; }
function navLinks(s) {
 const w = el('div', 'links');
 if (s.phone) { const tel = String(s.phone).split(/[,;]/)[0].replace(/[^\d+]/g, ''); const a = el('a', 'mini', '☎ ' + String(s.phone).split(/[,;]/)[0]); a.href = 'tel:' + (tel.startsWith('8') ? '+7' + tel.slice(1) : tel); w.append(a); }
 if (s.lat != null) {
  const g = el('a', 'mini', '2ГИС'); g.href = 'https://2gis.kz/almaty?m=' + s.lon + '%2C' + s.lat + '%2F18'; g.target = '_blank'; g.rel = 'noopener';
  const n = el('a', 'mini', 'Маршрут'); n.href = 'https://www.google.com/maps/dir/?api=1&destination=' + s.lat + ',' + s.lon; n.target = '_blank'; n.rel = 'noopener';
  w.append(g, n);
 }
 return w;
}
function dlvCard(s, i) {
 const o = ord(s), x = o ? S.dlv[o.id] : null;
 const c = el('div', 'dc' + (x ? (x.status === 'ok' ? ' done' : ' rej') : '')); c.id = 'dc-' + s.id;
 const r1 = el('div', 'r1'); r1.append(el('span', 'no', String(i + 1)));
 const mid = el('div'); mid.append(el('h3', '', s.name), el('div', 'ad', s.address || 'адрес не указан'));
 if (s.accept_from || s.early_time) mid.append(el('div', 'ad', (s.early_time ? 'Ранняя доставка к ' + s.early_time : 'Принимают с ' + s.accept_from)));
 if (o && itemsText(o)) mid.append(el('div', 'it', itemsText(o) + (o.invoice_no ? ' · накладная №' + o.invoice_no : '')));
 const rt = el('div', 'rt'); rt.append(el('b', '', o ? fmt(o.amount) + ' тг' : 'нет заказа'), el('small', '', (eta(s) ?? '—') + ' мин от цеха'));
 r1.append(mid, rt); c.append(r1, navLinks(s));
 if (!o) return c;
 if (x && S.openForm !== o.id) {
  const st = el('div', 'stt'); st.append(el('span', 'chip ' + (x.status === 'ok' ? 'ok' : 'no'), dlvText(x))); c.append(st);
  const row = el('div', 'grid2'); row.style.marginTop = '10px';
  row.append(btn('mini', 'Изменить', () => { S.openForm = o.id; refresh(); }), btn('mini', 'На карте', () => showOnMap(s)));
  c.append(row); return c;
 }
 if (S.openForm === o.id) { c.append(dlvForm(o)); return c; }
 const acts = el('div', 'dacts'); acts.append(btn('bok', '✓ Отдал', () => { S.openForm = o.id; refresh(); }), btn('bno', 'На карте', () => showOnMap(s)));
 c.append(acts); return c;
}
function showOnMap(s) { if (isPhone()) setSheet('peek'); setTimeout(() => openCard(s.id, true), isPhone() ? 260 : 0); }

/* ---------------- popup card ---------------- */
function openCard(id, fly) {
 const s = S.shops.find(x => x.id === id); if (!s || s.lat == null) return;
 S.selId = id; renderMarkers();
 const n = el('div', 'card'), d = S.DM[s.driver_id], o = ord(s), x = o ? S.dlv[o.id] : null;
 n.append(el('h3', '', s.name));
 const who = el('div', 'who'); who.append(badge(d), el('span', '', (d ? d.name : 'без водителя') + (eta(s) != null ? ' · ~' + eta(s) + ' мин · ' + km(WS(), s).toFixed(1).replace('.', ',') + ' км' : ''))); n.append(who);
 const dl = el('dl'); const row = (k, v) => { if (v) dl.append(el('dt', '', k), el('dd', '', v)); };
 row('Адрес', s.address || 'не указан'); row('Телефон', s.phone); row('Принимают с', s.accept_from); row('Ранние', s.early_time);
 row('Заказ', o ? fmt(o.amount) + ' тг' + (o.positions ? ' · ' + o.positions + ' поз.' : '') : 'нет'); row('Состав', o ? itemsText(o) : '');
 row('Доставка', o ? (x ? dlvText(x) : 'ещё не отмечено') : ''); row('Статус', s.status); row('Заметка', s.note); row('Точка', CONF[s.geo_conf]);
 n.append(dl);
 if (S.edit && staff()) {
  const sel = el('select'); [['', 'без водителя'], ...S.drivers.map(x => [x.id, x.name])].forEach(([v, t]) => { const op = el('option', '', t); op.value = v; if (v === (s.driver_id || '')) op.selected = true; sel.append(op); });
  const st = el('select'); STATUS.forEach(v => { const op = el('option', '', v); op.value = v; if (v === s.status) op.selected = true; st.append(op); });
  const nm = el('input'); nm.value = s.name; nm.maxLength = 80; const ad = el('input'); ad.value = s.address || ''; const nt = el('input'); nt.value = s.note || ''; nt.placeholder = 'вход со двора, звонить заранее…';
  n.append(field('Название', nm), field('Водитель', sel), field('Статус', st), field('Адрес', ad), field('Заметка', nt), el('div', 'small', 'Место поправляется перетаскиванием метки.'));
  const a = el('div', 'acts'); a.append(btn('btn', 'Сохранить', () => { saveShop(id, {name:nm.value.trim() || s.name, driver_id:sel.value || null, status:st.value, address:ad.value.trim() || null, note:nt.value.trim() || null}); map.closePopup(); toast('Сохранено'); }), btn('btn gh', 'Закрыть', () => map.closePopup()));
  n.append(a);
 } else if (o && (staff() || s.driver_id === S.user.driver_id)) {
  n.append(dlvForm(o, () => map.closePopup()));
 }
 n.append(navLinks(s));
 if (fly) centerOn([s.lat, s.lon], Math.max(map.getZoom(), 15));
 const pp = pads();
 L.popup({maxWidth:320, autoPanPaddingTopLeft:pp.paddingTopLeft, autoPanPaddingBottomRight:pp.paddingBottomRight, offset:[0, -26]}).setLatLng([s.lat, s.lon]).setContent(n).openOn(map);
}
map.on('popupclose', () => { if (S.selId) { S.selId = null; renderMarkers(); } });
map.on('click', async e => {
 if (!S.add) return; S.add = false; mapEl.style.cursor = ''; banner();
 try { const s = await API.addShop({name:'Новый магазин', driver_id:S.selDrv, lat:+e.latlng.lat.toFixed(5), lon:+e.latlng.lng.toFixed(5), geo_conf:'u', status:'активный'}); S.shops.push(s); refresh(); setTimeout(() => openCard(s.id), 30); } catch (x) { fail(x); }
});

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
 [['Kaspi', t.kaspi], ['Наличные', t.cash], ['Долг', t.debt], ['Возвраты', t.returned]].forEach(([k, v]) => { const d = el('div', '', k); d.append(el('b', '', fmt(v) + ' тг')); g.append(d); });
 return g;
}
function legend() {
 const lg = el('div', 'lg'); const st = 'position:static;transform:none;display:inline-flex;--c:#257de0;--t:#fff';
 [['pin o', 'Б', '18 мин', 'заказал сегодня'], ['pin', 'Б', '12 мин', 'не заказывал'], ['pin o done', 'Б', '14 мин', 'водитель отметил «Отдал»'], ['pin q', 'Б', '9 мин ?', 'точка условная']].forEach(([c, l, t, txt]) => {
  const r = el('div'); const w = el('span'); w.style.cssText = 'position:relative;display:inline-block;min-width:80px;height:26px'; w.innerHTML = '<div class="' + c + '" style="' + st + '"><b>' + l + '</b><span>' + t + '</span></div>'; r.append(w, el('span', '', txt)); lg.append(r);
 });
 return lg;
}

/* ---------------- driver screens ---------------- */
function driverView(v) {
 const me = S.DM[S.user.driver_id];
 if (!me) { v.append(header('Нет водителя'), el('p', 'small', 'Ваш логин не привязан к водителю. Попросите диспетчера указать водителя в профиле.'), logoutBtn()); return; }
 const t = dayTotals(me.id);
 const h = header(me.name); const pr = el('div', 'bar'); const i = el('i'); i.style.width = (t.orders ? Math.round((t.delivered + t.rejected) / t.orders * 100) : 0) + '%'; pr.append(i);
 h.append(el('div', 'small', t.orders + ' магазинов · ' + fmt(t.amount) + ' тг'), pr, el('div', 'small', 'Отдал ' + t.delivered + ' из ' + t.orders + (t.rejected ? ' · не приняли ' + t.rejected : '')), sums(t));
 v.append(h, tabs([['orders', 'Заказы'], ['shift', 'Смена']]));
 if (S.tab === 'shift') return shiftView(v, me, t);
 const mine = S.shops.filter(s => s.driver_id === me.id && onMap(s) && s.status === 'активный');
 const list = sortByEta(S.dAll ? mine : mine.filter(s => sum(s) > 0));
 const tl = el('div', 'tools');
 tl.append(btn('mini', S.dAll ? 'Только заказы' : 'Все мои точки (' + mine.length + ')', () => { S.dAll = !S.dAll; refresh(); }),
  btn('mini', 'Мой район на карте', () => { if (isPhone()) setSheet('peek'); setTimeout(() => fitTo(list), isPhone() ? 260 : 0); }),
  btn('mini', 'Обновить', () => loadDay()));
 v.append(tl);
 const lb = el('div', 'dlist');
 const noCoord = S.orders.filter(o => o.driver_id === me.id).map(o => S.shops.find(s => s.id === o.shop_id)).filter(s => s && !onMap(s));
 if (!list.length && !noCoord.length) lb.append(el('div', 'empty', 'На ' + dayRu(S.day) + ' заказов нет. Выберите другой день вверху.'));
 list.forEach((s, k) => lb.append(dlvCard(s, k)));
 noCoord.forEach((s, k) => lb.append(dlvCard(s, list.length + k)));
 v.append(lb);
}
function shiftView(v, me, t) {
 const sh = S.shifts.find(x => x.driver_id === me.id);
 const sec = el('section', 'sec');
 sec.append(el('h2', '', 'Сдача смены за ' + dayRu(S.day)));
 const left = t.orders - t.delivered - t.rejected;
 const big = el('div'); big.style.cssText = 'font-size:34px;font-weight:800;letter-spacing:-.02em;margin:4px 0 2px'; big.textContent = fmt(t.cash) + ' тг';
 sec.append(el('div', 'small', 'Наличные к сдаче'), big, sums(t));
 if (left > 0) sec.append(el('p', 'small', '❗ Не отмечено заказов: ' + left + '. Отметьте их на вкладке «Заказы».'));
 const note = el('input', 'inp'); note.placeholder = 'Комментарий к смене (необязательно)'; note.value = sh && sh.note ? sh.note : '';
 sec.append(field('Комментарий', note));
 if (sh) sec.append(el('p', 'small', 'Смена сдана в ' + new Date(sh.closed_at).toLocaleTimeString('ru-RU', {hour:'2-digit', minute:'2-digit'}) + (sh.accepted_at ? ' · ✓ касса принята диспетчером' : ' · ждёт подтверждения диспетчера')));
 const b = btn('btn', sh ? 'Обновить данные смены' : 'Сдать смену', async () => {
  try { await API.closeShift({day:S.day, driver_id:me.id, kaspi:t.kaspi, cash:t.cash, debt:t.debt, returned:t.returned, delivered:t.delivered, rejected:t.rejected, note:note.value.trim() || null}); toast('Смена сдана'); await loadShifts(); refresh(); } catch (e) { fail(e); }
 });
 b.style.marginTop = '14px'; if (sh && sh.accepted_at) b.disabled = true;
 sec.append(b); v.append(sec);
 const acc = el('section', 'sec'); acc.append(el('div', 'small', 'Вы вошли как ' + (S.user.name || me.name) + '.'), logoutBtn()); v.append(acc);
}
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
  const x = dv(s); mid.append(nm, el('span', 'ad', x ? dlvText(x) : (s.address || 'адрес не указан')));
  const m = el('span', 'm'); m.append(el('b', '', (eta(s) ?? '—') + ' мин')); if (sum(s) > 0) m.append(el('small', '', fmt(sum(s)) + ' тг'));
  b.append(mid, m); b.onclick = () => showOnMap(s); box.append(b);
 });
}
function driversTab(v) {
 const sec = el('section', 'sec'); sec.append(el('h2', '', 'Нажмите на водителя — на карте останутся его район и магазины'));
 S.drivers.filter(d => d.id !== 'САМОВЫВОЗ').forEach(d => {
  const t = dayTotals(d.id), sh = S.shifts.find(x => x.driver_id === d.id);
  const c = el('div', 'card2' + (S.selDrv === d.id ? ' on' : ''));
  const top = btn('dr'); top.append(badge(d)); const mid = el('span'); mid.append(el('span', 'nm', d.name), el('span', 'ds', 'заказов ' + t.orders + ' · отдал ' + t.delivered + (t.rejected ? ' · не приняли ' + t.rejected : ''))); top.append(mid, el('span', 'sm', fmt(t.amount) + ' тг'));
  top.onclick = () => { S.selDrv = S.selDrv === d.id ? null : d.id; refresh(); if (S.selDrv) { if (isPhone()) setSheet('peek'); setTimeout(() => fitTo(S.shops.filter(shown)), isPhone() ? 260 : 0); } };
  const bar = el('div', 'bar'); const i = el('i'); i.style.width = (t.orders ? Math.round((t.delivered + t.rejected) / t.orders * 100) : 0) + '%'; bar.append(i);
  c.append(top, bar, sums(t));
  const foot = el('div', 'links');
  if (sh) {
   foot.append(el('span', 'chip ' + (sh.accepted_at ? 'ok' : 'w'), 'Смена сдана ' + new Date(sh.closed_at).toLocaleTimeString('ru-RU', {hour:'2-digit', minute:'2-digit'}) + ' · наличные ' + fmt(sh.cash) + ' тг' + (sh.accepted_at ? ' · ✓ принята' : '')));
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
 fi.onchange = async () => { const f = fi.files[0]; if (!f) return; try { const rows = parseRegistry(await f.arrayBuffer()); S.imp = {file:f.name, rows, day:di.value}; refresh(); } catch (e) { fail(e); } };
 im.append(field('Дата доставки', di), drop);
 const go = btn('btn', 'Загрузить в базу', async () => {
  if (!S.imp) { toast('Сначала выберите файл'); return; }
  go.disabled = true;
  try { const r = await API.importRegistry(di.value, S.imp.rows); toast('Загружено: ' + r.orders + ' заказов'); S.imp = null; S.day = di.value; await loadAll(); } catch (e) { fail(e); go.disabled = false; }
 });
 go.style.marginTop = '10px'; go.disabled = !S.imp; im.append(go);
 const ed = el('section', 'sec'); ed.append(el('h2', '', 'Карта'));
 const eb = btn('btn' + (S.edit ? ' gh' : ''), S.edit ? '✓ Готово' : '✎ Изменить карту', () => { S.edit = !S.edit; S.add = false; mapEl.classList.toggle('editing', S.edit); map.closePopup(); refresh(); });
 ed.append(eb, el('p', 'small', S.edit ? 'Перетаскивайте метки и квадрат «Ц». Нажмите на метку, чтобы поменять водителя, статус, адрес.' : 'Двигать точки, менять водителя, ставить цех и добавлять магазины.'));
 if (S.edit) {
  ed.append(btn('btn gh', '+ Новый магазин (нажмите на карту)', () => { S.add = true; mapEl.style.cursor = 'crosshair'; banner(); if (isPhone()) setSheet('peek'); }));
  const g = el('div', 'grid3'); g.style.marginTop = '10px';
  [['speed', 'Скорость, км/ч', 10, 90], ['road_k', 'Коэфф. дороги', 1, 2], ['load_min', 'Погрузка, мин', 0, 30]].forEach(([k, l, lo, hi]) => { const i = el('input'); i.type = 'number'; i.step = k === 'road_k' ? '0.05' : '1'; i.value = S.set[k] ?? ''; i.onchange = () => { const x = parseFloat(String(i.value).replace(',', '.')); if (x >= lo && x <= hi) saveSettings({[k]:x}); else toast('От ' + lo + ' до ' + hi); }; g.append(field(l, i)); });
  const wa = el('input'); wa.value = S.set.ws_addr || ''; wa.placeholder = 'адрес цеха'; wa.onchange = () => saveSettings({ws_addr:wa.value.trim() || null});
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
 renderMarkers(); renderZones(); banner();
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
 S.tab = staff() ? 'shops' : 'orders';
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
 g.addEventListener('pointerdown', e => { if (!isPhone()) return; drag = true; moved = false; y0 = e.clientY; t0 = Date.now(); h0 = p.offsetHeight; p.style.transition = 'none'; try { g.setPointerCapture(e.pointerId); } catch (x) {} });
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
 let rT = 0; window.addEventListener('resize', () => { clearTimeout(rT); rT = setTimeout(() => setSheet(SHEET), 120); });
}

/* boot */
(async () => {
 try {
  const r = await fetch('data/map.json'); NapoMap.prepMap(await r.json()); NapoMap.baseLayer.addTo(map);
  map.setMaxBounds([[43.06, 76.62], [43.5, 77.25]]);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => NapoMap.baseLayer.redraw());
 } catch (e) { toast('Карта не загрузилась — проверьте интернет'); }
 try { await start(); } catch (e) { fail(e); showLogin(); }
})();
}

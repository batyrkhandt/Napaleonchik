/* Base map of Almaty (OpenStreetMap data) drawn on a canvas layer. Needs Leaflet. */
function centroid(r) { let a = 0, x = 0, y = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const f = r[j][1]*r[i][0] - r[i][1]*r[j][0]; a += f; x += (r[j][1] + r[i][1]) * f; y += (r[j][0] + r[i][0]) * f; } return a ? [y/(3*a), x/(3*a)] : r[0]; }
/* ---------- base map: full OSM street network drawn on canvas ---------- */
const MC = {
 out:'#f1f1ee', city:'#ffffff', res:'#f6f4f0', ind:'#ece8f1', com:'#f8efe2', con:'#eeeae1', edu:'#f6efd8', hosp:'#f9e3e3', cem:'#dde8d4',
 grass:'#e2f2d5', forest:'#cde7bb', park:'#d3ecc2', sport:'#d6eecd', water:'#aad7f2',
 river:'#8fc9ee', rail:'#b4b4b4', minorC:'#d9d9d9', minorF:'#ffffff', dist:'#b6afca', txt:'#4b4b50', park_t:'#3f7a2d',
 road:[{c:'#de8a24', f:'#ffc65c'}, {c:'#e2962e', f:'#ffcf72'}, {c:'#e6ad48', f:'#ffdf8c'}, {c:'#e2c268', f:'#fff0b5'}, {c:'#cbcbcb', f:'#ffffff'}]
};
const AREA_ORDER = ['res','ind','com','con','edu','hosp','cem','grass','forest','park','sport','water'];
let MAP = null;
const U = lon => 0.5 + lon / 360;
const V = lat => { const s = Math.sin(lat * Math.PI / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
function group(list, withName) {
 let n = 0; for (const a of list) n += (a.length - (withName ? 1 : 0)) / 2;
 const p = new Float64Array(n * 2), off = new Uint32Array(list.length + 1), bb = new Float64Array(list.length * 4), nm = withName ? new Uint16Array(list.length) : null;
 const [la0, lo0] = MAP_BASE, q = 1e-5; let k = 0;
 list.forEach((a, f) => {
  let i = 0; if (withName) { nm[f] = a[0]; i = 1; }
  let la = a[i], lo = a[i + 1]; off[f] = k;
  let x0 = 9, y0 = 9, x1 = -9, y1 = -9;
  for (let j = i; j < a.length; j += 2) {
   if (j > i) { la += a[j]; lo += a[j + 1]; }
   const u = U(lo0 + lo * q), v = V(la0 + la * q);
   p[2 * k] = u; p[2 * k + 1] = v; k++;
   if (u < x0) x0 = u; if (u > x1) x1 = u; if (v < y0) y0 = v; if (v > y1) y1 = v;
  }
  bb[4 * f] = x0; bb[4 * f + 1] = y0; bb[4 * f + 2] = x1; bb[4 * f + 3] = y1;
 });
 off[list.length] = k;
 return {p, off, bb, nm, n:list.length};
}
let MAP_BASE = [43, 76.6];
function prepMap(J) {
 MAP_BASE = J.base;
 MAP = {names:J.names, areas:{}, roads:J.roads.map(r => group(r, true)), minor:group(J.minor), water:J.water.map(w => group(w)), rail:group(J.rail),
  city:group([J.city]), dist:group(J.districts.map(d => d.r)), dnames:J.districts.map(d => ({n:d.n, u:U(d.c[1]), v:V(d.c[0])})),
  parks:J.parks.map(p => ({n:p.n, a:p.a, u:U(p.p[1]), v:V(p.p[0])})), marks:J.marks.map(p => ({n:p.n, u:U(p.p[1]), v:V(p.p[0])}))};
 for (const k of AREA_ORDER) if (J.areas[k]) MAP.areas[k] = group(J.areas[k]);
}
function trace(ctx, G, S, po, vb, closed, minPx) {
 ctx.beginPath();
 for (let f = 0; f < G.n; f++) {
  const k = 4 * f;
  if (G.bb[k] > vb[2] || G.bb[k + 2] < vb[0] || G.bb[k + 1] > vb[3] || G.bb[k + 3] < vb[1]) continue;
  if (minPx && (G.bb[k + 2] - G.bb[k]) * S < minPx && (G.bb[k + 3] - G.bb[k + 1]) * S < minPx) continue;
  const a = G.off[f], e = G.off[f + 1];
  ctx.moveTo(G.p[2 * a] * S - po.x, G.p[2 * a + 1] * S - po.y);
  for (let j = a + 1; j < e; j++) ctx.lineTo(G.p[2 * j] * S - po.x, G.p[2 * j + 1] * S - po.y);
  if (closed) ctx.closePath();
 }
}
const roadW = (c, z) => { const b = [9, 8.5, 7.5, 6.2, 4.6][c]; return Math.max(1, b * Math.pow(2, (z - 15) * 0.8)); };
const minorW = z => Math.max(.6, 3.4 * Math.pow(2, (z - 15) * 0.85));
const tw = {};
function drawBaseMap(ctx, map, bounds) {
 if (!MAP) return;
 const z = map.getZoom(), S = 256 * Math.pow(2, z), po = map.getPixelOrigin();
 const vb = [(bounds.min.x + po.x) / S, (bounds.min.y + po.y) / S, (bounds.max.x + po.x) / S, (bounds.max.y + po.y) / S];
 const sz = bounds.getSize();
 ctx.fillStyle = MC.out; ctx.fillRect(bounds.min.x, bounds.min.y, sz.x, sz.y);
 trace(ctx, MAP.city, S, po, vb, true); ctx.fillStyle = MC.city; ctx.fill('evenodd');
 const minA = z < 12 ? 6 : z < 13.5 ? 3 : 1;
 for (const k of AREA_ORDER) { const G = MAP.areas[k]; if (!G) continue; if (k === 'res' && z < 13) continue; trace(ctx, G, S, po, vb, true, minA); ctx.fillStyle = MC[k]; ctx.fill(); }
 ctx.lineJoin = 'round'; ctx.lineCap = 'round';
 if (z >= 11.5) MAP.water.forEach((G, i) => { trace(ctx, G, S, po, vb, false); ctx.strokeStyle = MC.river; ctx.lineWidth = (i === 0 ? 2.2 : i === 1 ? 1.8 : 1.1) * (z >= 15 ? 1.6 : 1); ctx.stroke(); });
 trace(ctx, MAP.dist, S, po, vb, true); ctx.setLineDash([6, 5]); ctx.strokeStyle = MC.dist; ctx.lineWidth = 1.3; ctx.stroke(); ctx.setLineDash([]);
 trace(ctx, MAP.city, S, po, vb, true); ctx.strokeStyle = '#a8a8a8'; ctx.lineWidth = 1.6; ctx.stroke();
 if (z >= 11) { trace(ctx, MAP.rail, S, po, vb, false); ctx.strokeStyle = MC.rail; ctx.lineWidth = z >= 14 ? 2.6 : 1.4; ctx.stroke();
  if (z >= 14) { ctx.setLineDash([7, 7]); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.2; ctx.stroke(); ctx.setLineDash([]); } }
 if (z >= 12.5) {
  trace(ctx, MAP.minor, S, po, vb, false);
  const w = minorW(z);
  if (z >= 13.5) { ctx.strokeStyle = MC.minorC; ctx.lineWidth = w + 1.6; ctx.stroke(); ctx.strokeStyle = MC.minorF; ctx.lineWidth = w; ctx.stroke(); }
  else { ctx.strokeStyle = '#dedede'; ctx.lineWidth = .8; ctx.stroke(); }
 }
 const cased = z >= 12.5;
 for (let c = 4; c >= 0; c--) {
  if (c === 4 && z < 11.5) continue;
  const G = MAP.roads[c]; trace(ctx, G, S, po, vb, false);
  if (cased) { ctx.strokeStyle = MC.road[c].c; ctx.lineWidth = roadW(c, z) + 2; ctx.stroke(); }
  G._traced = true;
 }
 for (let c = 4; c >= 0; c--) {
  if (c === 4 && z < 11.5) continue;
  const G = MAP.roads[c]; trace(ctx, G, S, po, vb, false);
  ctx.strokeStyle = cased ? MC.road[c].f : (c <= 2 ? MC.road[c].c : c === 3 ? '#efd28a' : '#d6d6d6');
  ctx.lineWidth = cased ? roadW(c, z) : (c <= 2 ? 1.8 : 1); ctx.stroke();
 }
 drawLabels(ctx, z, S, po, vb, bounds);
}
function drawLabels(ctx, z, S, po, vb, bounds) {
 const placed = [], byName = {};
 const free = r => { for (const q of placed) if (r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1]) return false; return true; };
 const halo = (t, x, y) => { ctx.strokeText(t, x, y); ctx.fillText(t, x, y); };
 ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(255,255,255,.95)';
 if (z <= 12.5) {
  ctx.font = '500 14px "Golos Text", system-ui, sans-serif'; ctx.fillStyle = '#958fa8'; ctx.lineWidth = 4;
  for (const d of MAP.dnames) { const x = d.u * S - po.x, y = d.v * S - po.y; halo(d.n, x, y); placed.push([x - 60, y - 10, x + 60, y + 10]); }
 }
 if (z >= 13) {
  ctx.font = '500 12px "Golos Text", system-ui, sans-serif'; ctx.fillStyle = '#2f2f33'; ctx.lineWidth = 3.5;
  for (const m of MAP.marks) { const x = m.u * S - po.x, y = m.v * S - po.y; const w = ctx.measureText(m.n).width; const r = [x - w / 2 - 3, y - 9, x + w / 2 + 3, y + 9]; if (free(r)) { halo(m.n, x, y); placed.push(r); } }
 }
 const minZ = [12, 12, 12.5, 13, 14];
 ctx.font = '500 11.5px "Golos Text", system-ui, sans-serif'; ctx.lineWidth = 3.5; ctx.fillStyle = MC.txt;
 const gap = z >= 16 ? 260 : 380;
 for (let c = 0; c <= 4; c++) {
  if (z < minZ[c]) continue;
  const G = MAP.roads[c];
  for (let f = 0; f < G.n; f++) {
   const nm = G.nm[f]; if (!nm) continue;
   const k = 4 * f; if (G.bb[k] > vb[2] || G.bb[k + 2] < vb[0] || G.bb[k + 1] > vb[3] || G.bb[k + 3] < vb[1]) continue;
   const t = MAP.names[nm]; const w = tw[t] || (tw[t] = ctx.measureText(t).width);
   const a = G.off[f], e = G.off[f + 1];
   let best = 0, bx = 0, by = 0, ba = 0;
   for (let j = a + 1; j < e; j++) {
    const x0 = G.p[2 * j - 2] * S - po.x, y0 = G.p[2 * j - 1] * S - po.y, x1 = G.p[2 * j] * S - po.x, y1 = G.p[2 * j + 1] * S - po.y;
    const L = Math.hypot(x1 - x0, y1 - y0);
    if (L > best) { best = L; bx = (x0 + x1) / 2; by = (y0 + y1) / 2; ba = Math.atan2(y1 - y0, x1 - x0); }
   }
   if (best < w + 8) continue;
   if (bx < bounds.min.x || bx > bounds.max.x || by < bounds.min.y || by > bounds.max.y) continue;
   const prev = byName[t]; if (prev && prev.some(p => Math.hypot(p[0] - bx, p[1] - by) < gap)) continue;
   if (ba > Math.PI / 2) ba -= Math.PI; if (ba < -Math.PI / 2) ba += Math.PI;
   const cs = Math.abs(Math.cos(ba)), sn = Math.abs(Math.sin(ba)), hw = (w / 2) * cs + 7 * sn, hh = (w / 2) * sn + 7 * cs;
   const r = [bx - hw, by - hh, bx + hw, by + hh]; if (!free(r)) continue;
   placed.push(r); (byName[t] = byName[t] || []).push([bx, by]);
   ctx.save(); ctx.translate(bx, by); ctx.rotate(ba); halo(t, 0, 0); ctx.restore();
  }
 }
 if (z >= 14) {
  ctx.font = 'italic 500 12px "Golos Text", system-ui, sans-serif'; ctx.fillStyle = MC.park_t; ctx.lineWidth = 3.5;
  for (const p of MAP.parks) { if (z < 15 && p.a < 60000) continue; const x = p.u * S - po.x, y = p.v * S - po.y; const w = ctx.measureText(p.n).width; const r = [x - w / 2, y - 8, x + w / 2, y + 8]; if (free(r)) { halo(p.n, x, y); placed.push(r); } }
 }
}
const BaseLayer = L.Canvas.extend({
 options:{pane:'base', padding:.3},
 _initContainer() { const c = this._container = document.createElement('canvas'); c.style.pointerEvents = 'none'; this._ctx = c.getContext('2d'); },
 _destroyContainer() { L.DomUtil.remove(this._container); delete this._ctx; delete this._container; },
 onAdd() { L.Renderer.prototype.onAdd.call(this); this._updatePaths(); },
 _updatePaths() { if (this._postponeUpdatePaths || !this._ctx) return; drawBaseMap(this._ctx, this._map, this._bounds); },
 redraw() { if (!this._map) return; this._update(); this._updatePaths(); }
});
const baseLayer = new BaseLayer();
window.NapoMap = {prepMap, baseLayer, centroid};

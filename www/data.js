/* Data layer: one interface, two back ends.
   - Supabase (the shared database) when config.js has url + anonKey
   - Demo (this phone only, localStorage) when it does not */
(function () {
  const CFG = window.APP_CONFIG || {};
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const toEmail = l => (l || '').includes('@') ? l.trim() : (l || '').trim().toLowerCase() + '@' + (CFG.loginDomain || 'napoleonchik.app');

  /* ---------------- Supabase ---------------- */
  function supa() {
    const sb = window.supabase.createClient(CFG.url, CFG.anonKey, {auth:{persistSession:true, autoRefreshToken:true}});
    const NEED = 'База не обновлена: запустите файл update-2.sql в Supabase → SQL Editor.';
    const ok = r => { if (r.error) { const m = r.error.message || ''; throw new Error(/shipped|expenses/.test(m) && /column|schema cache/.test(m) ? NEED : m); } return r.data; };
    let chan = null;
    return {
      mode: 'cloud',
      async session() { const {data} = await sb.auth.getSession(); return data.session ? data.session.user : null; },
      async signIn(login, pass) { ok(await sb.auth.signInWithPassword({email:toEmail(login), password:pass})); },
      async signOut() { await sb.auth.signOut(); },
      async profile() {
        const {data:{user}} = await sb.auth.getUser(); if (!user) return null;
        const p = ok(await sb.from('profiles').select('role, driver_id, name').eq('id', user.id).maybeSingle());
        return p || {role:'driver', driver_id:null, name:user.email};
      },
      async drivers() { return ok(await sb.from('drivers').select('*').eq('active', true).order('sort')); },
      async shops() { return ok(await sb.from('shops').select('*').order('code').limit(5000)); },
      async orders(day) { return ok(await sb.from('orders').select('*').eq('day', day).limit(5000)); },
      async deliveries(day) {
        const rows = ok(await sb.from('deliveries').select('*, orders!inner(day)').eq('orders.day', day).limit(5000));
        return rows.map(r => { const {orders, ...x} = r; return x; });
      },
      async lastDay() { const r = ok(await sb.from('orders').select('day').lte('day', today()).order('day', {ascending:false}).limit(1)); return r[0] ? r[0].day : null; },
      async mark(order_id, d) { ok(await sb.from('deliveries').upsert({order_id, status:d.status, pay:d.pay || null, returned:d.returned || 0, shipped:d.shipped ?? null, comment:d.comment || null})); },
      async unmark(order_id) { ok(await sb.from('deliveries').delete().eq('order_id', order_id)); },
      async settings() { return ok(await sb.from('settings').select('*').eq('id', 1).maybeSingle()) || {}; },
      async saveSettings(p) { ok(await sb.from('settings').update(p).eq('id', 1)); },
      async updateShop(id, p) { ok(await sb.from('shops').update(p).eq('id', id)); },
      async addShop(p) { return ok(await sb.from('shops').insert(p).select().single()); },
      async importRegistry(day, rows) { return ok(await sb.rpc('import_registry', {p_day:day, p_rows:rows})); },
      async debts() { return ok(await sb.from('shop_debts').select('*').order('balance', {ascending:false})); },
      async sleeping() { return ok(await sb.from('sleeping_shops').select('*').neq('status', 'закрыт').order('days_without_order', {ascending:false, nullsFirst:true}).limit(300)); },
      async addPayment(p) { ok(await sb.from('payments').insert(p)); },
      async shifts(day) { return ok(await sb.from('shifts').select('*').eq('day', day)); },
      async closeShift(s) { ok(await sb.from('shifts').upsert(s, {onConflict:'day,driver_id'})); },
      async acceptShift(id) { ok(await sb.from('shifts').update({accepted_at:new Date().toISOString()}).eq('id', id)); },
      subscribe(cb) {
        if (chan) sb.removeChannel(chan);
        chan = sb.channel('live');
        ['deliveries', 'orders', 'shifts'].forEach(t => chan.on('postgres_changes', {event:'*', schema:'public', table:t}, () => cb(t)));
        chan.subscribe();
      }
    };
  }

  /* ---------------- Demo (localStorage) ---------------- */
  function demo() {
    const KEY = 'napo-demo-v1';
    let D = null, user = null;
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch (e) {} };
    const load = async () => {
      if (D) return D;
      try { D = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { D = null; }
      if (!D) { const r = await fetch('data/demo.json'); const j = await r.json(); D = {...j, deliveries:{}, payments:[], shifts:[], session:null}; save(); }
      return D;
    };
    const mine = rows => (user && user.role === 'driver') ? rows.filter(r => r.driver_id === user.driver_id) : rows;
    const LOGINS = {bektas:'БЕКТАС', rinat:'РИНАТ', zhenis:'ЖЕНИС', sultan:'СУЛТАН', afanasiy:'АФАНАСИЙ'};
    let listeners = [];
    const fire = t => listeners.forEach(f => f(t));
    return {
      mode: 'demo',
      async session() { await load(); user = D.session; return user; },
      async signIn(login, pass) {
        await load(); const l = (login || '').trim().toLowerCase().split('@')[0];
        if (pass !== 'demo') throw new Error('В демо-режиме пароль: demo');
        if (l === 'admin') user = {role:'admin', driver_id:null, name:'Диспетчер'};
        else if (LOGINS[l]) user = {role:'driver', driver_id:LOGINS[l], name:D.drivers.find(d => d.id === LOGINS[l]).name};
        else throw new Error('Логин: admin, bektas, rinat, zhenis, sultan или afanasiy');
        D.session = user; save();
      },
      async signOut() { user = null; D.session = null; save(); },
      async profile() { return user; },
      async drivers() { await load(); return D.drivers; },
      async shops() { await load(); return mine(D.shops); },
      async orders(day) { await load(); return mine(D.orders.filter(o => o.day === day)); },
      async deliveries(day) {
        await load(); const ids = new Set(mine(D.orders.filter(o => o.day === day)).map(o => o.id));
        return Object.values(D.deliveries).filter(d => ids.has(d.order_id));
      },
      async lastDay() { await load(); return D.day; },
      async mark(order_id, d) {
        const o = D.orders.find(x => x.id === order_id);
        if (!o || (user.role === 'driver' && o.driver_id !== user.driver_id)) throw new Error('Это не ваш заказ');
        if (d.status === 'ok' && !d.pay) throw new Error('Выберите оплату');
        D.deliveries[order_id] = {order_id, status:d.status, pay:d.status === 'ok' ? d.pay : null, returned:d.status === 'ok' ? (d.returned || 0) : 0, shipped:d.status === 'ok' ? (d.shipped ?? null) : null, comment:d.comment || null, driver_id:o.driver_id, marked_at:new Date().toISOString()};
        save(); fire('deliveries');
      },
      async unmark(order_id) { delete D.deliveries[order_id]; save(); fire('deliveries'); },
      async settings() { await load(); return D.settings || {}; },
      async saveSettings(p) { D.settings = {...D.settings, ...p}; save(); },
      async updateShop(id, p) { const s = D.shops.find(x => x.id === id); if (s) Object.assign(s, p); save(); },
      async addShop(p) { const id = Math.max(...D.shops.map(s => s.id)) + 1; const s = {id, code:null, status:'активный', ...p}; D.shops.push(s); save(); return s; },
      async importRegistry(day, rows) {
        let n = 0;
        rows.forEach(r => {
          let s = D.shops.find(x => x.code === r.code);
          const drv = D.drivers.some(d => d.id === (r.driver || '').toUpperCase()) ? r.driver.toUpperCase() : null;
          if (!s) { s = {id:Math.max(0, ...D.shops.map(x => x.id)) + 1, code:r.code, lat:null, lon:null}; D.shops.push(s); }
          Object.assign(s, {name:r.name, driver_id:drv, address:r.address || s.address, phone:r.phone || s.phone, accept_from:r.accept_from, early_time:r.early_time, status:r.status || 'активный'});
          const ex = D.orders.find(o => o.day === day && o.shop_id === s.id);
          if (r.amount > 0) {
            if (ex) Object.assign(ex, {amount:r.amount, positions:r.positions, invoice_no:r.invoice_no, items:r.items, driver_id:drv});
            else D.orders.push({id:Math.max(0, ...D.orders.map(o => o.id)) + 1, day, shop_id:s.id, driver_id:drv, amount:r.amount, positions:r.positions, invoice_no:r.invoice_no, items:r.items});
            n++;
          } else if (ex && !D.deliveries[ex.id]) D.orders = D.orders.filter(o => o !== ex);
        });
        save(); fire('orders'); return {shops:rows.length, orders:n};
      },
      async debts() {
        const by = {};
        D.orders.forEach(o => { const d = D.deliveries[o.id]; if (d && d.status === 'ok' && d.pay === 'debt') { const b = by[o.shop_id] = by[o.shop_id] || {debt_total:0, paid_total:0, last_debt_day:o.day}; b.debt_total += Math.max(0, (d.shipped ?? o.amount) - d.returned); if (o.day > b.last_debt_day) b.last_debt_day = o.day; } });
        D.payments.forEach(p => { const b = by[p.shop_id] = by[p.shop_id] || {debt_total:0, paid_total:0}; b.paid_total += p.amount; });
        return Object.entries(by).map(([id, b]) => { const s = D.shops.find(x => x.id === +id) || {}; return {shop_id:+id, code:s.code, name:s.name, driver_id:s.driver_id, phone:s.phone, ...b, balance:b.debt_total - b.paid_total}; }).sort((a, b) => b.balance - a.balance);
      },
      async sleeping() {
        const last = {}; D.orders.forEach(o => { if (o.amount > 0 && (!last[o.shop_id] || o.day > last[o.shop_id])) last[o.shop_id] = o.day; });
        const t = new Date(today());
        return D.shops.filter(s => s.status !== 'закрыт').map(s => ({shop_id:s.id, code:s.code, name:s.name, driver_id:s.driver_id, phone:s.phone, status:s.status, last_order_day:last[s.id] || null, days_without_order:last[s.id] ? Math.round((t - new Date(last[s.id])) / 864e5) : null}))
          .sort((a, b) => (b.days_without_order ?? 1e9) - (a.days_without_order ?? 1e9));
      },
      async addPayment(p) { D.payments.push({...p, id:D.payments.length + 1, created_at:new Date().toISOString()}); save(); },
      async shifts(day) { await load(); return D.shifts.filter(s => s.day === day && (!user || user.role !== 'driver' || s.driver_id === user.driver_id)); },
      async closeShift(s) { const i = D.shifts.findIndex(x => x.day === s.day && x.driver_id === s.driver_id); const row = {...(i >= 0 ? D.shifts[i] : {id:D.shifts.length + 1}), ...s, closed_at:new Date().toISOString()}; if (i >= 0) D.shifts[i] = row; else D.shifts.push(row); save(); fire('shifts'); },
      async acceptShift(id) { const s = D.shifts.find(x => x.id === id); if (s) s.accepted_at = new Date().toISOString(); save(); fire('shifts'); },
      subscribe(cb) { listeners = [cb]; window.addEventListener('storage', e => { if (e.key === KEY) { try { D = JSON.parse(e.newValue); } catch (x) {} cb('all'); } }); }
    };
  }

  window.API = (CFG.url && CFG.anonKey && window.supabase) ? supa() : demo();
  window.TODAY = today;
})();

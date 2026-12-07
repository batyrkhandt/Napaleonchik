/* Отчёт водителя за смену — как бумажный бланк.
   Рисуется картинкой (PNG): её можно отправить в WhatsApp или скачать. Есть и текстовая версия. */
(function () {
  const fmt = n => n == null ? '' : new Intl.NumberFormat('ru-RU').format(Math.round(n)).replace(/ /g, ' ');
  const dayRu = d => d ? d.split('-').reverse().join('.') : '';
  const FONT = '"Golos Text", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  const SERIF = '"Playfair Display", Georgia, serif';
  const K = '#0a0a0a', MU = '#6b6b70', G1 = '#f4f4f4', G2 = '#d9d9d9';

  /* колонки как в бланке */
  const COLS = [
    {k:'n', t:'№', w:44, a:'c'},
    {k:'name', t:'Магазин', w:262, a:'l'},
    {k:'inv', t:'Сумма|накладной', w:128, a:'r'},
    {k:'ret', t:'Возврат', w:106, a:'r'},
    {k:'pay', t:'Способ|оплаты', w:104, a:'c'},
    {k:'qr', t:'Оплата|QR', w:118, a:'r'},
    {k:'debt', t:'Не|оплачено', w:132, a:'r'},
    {k:'cash', t:'Наличная|оплата', w:130, a:'r'}
  ];
  const W = 1080, M = 28;

  async function fontsReady() {
    if (!document.fonts || !document.fonts.load) return;
    const t = new Promise(r => setTimeout(r, 1500));
    try { await Promise.race([Promise.all([document.fonts.load('400 20px "Golos Text"'), document.fonts.load('700 20px "Golos Text"'), document.fonts.load('italic 700 30px "Playfair Display"')]), t]); } catch (e) {}
  }
  function fit(ctx, s, w) {
    s = String(s ?? ''); if (ctx.measureText(s).width <= w) return s;
    while (s.length > 1 && ctx.measureText(s + '…').width > w) s = s.slice(0, -1);
    return s + '…';
  }
  function wrap(ctx, s, w) {
    const words = String(s).split(' '), lines = []; let cur = '';
    words.forEach(x => { const t = cur ? cur + ' ' + x : x; if (ctx.measureText(t).width > w && cur) { lines.push(cur); cur = x; } else cur = t; });
    if (cur) lines.push(cur); return lines;
  }

  function draw(R) {
    const RH = 46, HH = 62;
    const c = document.createElement('canvas'), ctx = c.getContext('2d');
    /* высота: шапка + таблица + расходы + итог + примечания */
    ctx.font = '18px ' + FONT;
    const notes = [];
    R.changes.forEach(x => notes.push('* ' + x.name + ': по накладной ' + fmt(x.from) + ' → отгружено ' + fmt(x.to) + (x.why ? ' (' + x.why + ')' : '')));
    if (R.note) notes.push('Комментарий: ' + R.note);
    const noteLines = notes.flatMap(n => wrap(ctx, n, W - 2 * M));
    const expRows = Math.max(1, R.exp.length);
    const H = 150 + HH + RH * (R.rows.length + 1) + 34 + 50 + expRows * 38 + 50 + 30 + 236 + (noteLines.length ? noteLines.length * 26 + 20 : 0) + 60;
    c.width = W; c.height = H;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    ctx.textBaseline = 'middle';

    /* шапка */
    let y = 46;
    ctx.fillStyle = K; ctx.font = 'italic 700 28px ' + SERIF; ctx.textAlign = 'left'; ctx.fillText('Наполеон’чик', M, y);
    ctx.font = '700 38px ' + FONT; ctx.fillText('Отчёт водителя', M, y + 50);
    ctx.font = '400 21px ' + FONT; ctx.fillStyle = MU; ctx.textAlign = 'right';
    ctx.fillText('Дата', W - M - 250, y); ctx.fillText('Водитель', W - M - 250, y + 46);
    ctx.fillStyle = K; ctx.font = '700 26px ' + FONT; ctx.textAlign = 'left';
    ctx.fillText(dayRu(R.day), W - M - 236, y); ctx.fillText(R.driver, W - M - 236, y + 46);
    y = 150;

    /* таблица */
    const x0 = M; let x = x0;
    const colX = COLS.map(col => { const s = x; x += col.w; return s; });
    ctx.fillStyle = K; ctx.fillRect(x0, y, W - 2 * M, HH);
    ctx.fillStyle = '#fff'; ctx.font = '600 16px ' + FONT;
    COLS.forEach((col, i) => {
      const parts = col.t.split('|'), cx = colX[i] + col.w / 2;
      ctx.textAlign = 'center';
      if (parts.length === 1) ctx.fillText(parts[0], cx, y + HH / 2);
      else { ctx.fillText(parts[0], cx, y + HH / 2 - 10); ctx.fillText(parts[1], cx, y + HH / 2 + 10); }
    });
    y += HH;
    const cellText = (col, i, v, yy, bold) => {
      const pad = 10; const small = col.k === 'pay' && /не /.test(String(v)); ctx.font = (bold ? '700 ' : '400 ') + (small ? '15px ' : col.k === 'name' ? '19px ' : '20px ') + FONT;
      const w = col.w - 2 * pad; const s = fit(ctx, v, w);
      if (col.a === 'r') { ctx.textAlign = 'right'; ctx.fillText(s, colX[i] + col.w - pad, yy); }
      else if (col.a === 'c') { ctx.textAlign = 'center'; ctx.fillText(s, colX[i] + col.w / 2, yy); }
      else { ctx.textAlign = 'left'; ctx.fillText(s, colX[i] + pad, yy); }
    };
    R.rows.forEach((r, k) => {
      if (k % 2) { ctx.fillStyle = G1; ctx.fillRect(x0, y, W - 2 * M, RH); }
      const off = r.st !== 'ok';
      COLS.forEach((col, i) => {
        let v = r[col.k];
        if (['inv', 'ret', 'qr', 'debt', 'cash'].includes(col.k)) v = v ? fmt(v) + (col.k === 'inv' && r.ch ? '*' : '') : (off ? '' : '—');
        ctx.fillStyle = off && col.k !== 'n' && col.k !== 'name' ? MU : K;
        cellText(col, i, v, y + RH / 2, col.k === 'inv' && r.ch);
      });
      ctx.fillStyle = G2; ctx.fillRect(x0, y + RH - 1, W - 2 * M, 1);
      y += RH;
    });
    /* ИТОГО */
    ctx.fillStyle = K; ctx.fillRect(x0, y, W - 2 * M, 2);
    const T = R.tot; const tv = {n:'', name:'ИТОГО', inv:fmt(T.inv), ret:T.ret ? fmt(T.ret) : '—', pay:'', qr:T.qr ? fmt(T.qr) : '—', debt:T.debt ? fmt(T.debt) : '—', cash:T.cash ? fmt(T.cash) : '—'};
    COLS.forEach((col, i) => { ctx.fillStyle = K; cellText(col, i, tv[col.k], y + RH / 2 + 1, true); });
    y += RH;
    /* сетка колонок */
    ctx.fillStyle = G2; colX.slice(1).forEach(cx => ctx.fillRect(cx, 150 + HH, 1, y - 150 - HH));
    ctx.strokeStyle = K; ctx.lineWidth = 2; ctx.strokeRect(x0, 150, W - 2 * M, y - 150);
    y += 34;

    /* расходы */
    ctx.textAlign = 'left'; ctx.fillStyle = K; ctx.font = '700 24px ' + FONT; ctx.fillText('Расходы и З/П', M, y + 8); y += 50;
    ctx.font = '400 21px ' + FONT;
    if (!R.exp.length) { ctx.fillStyle = MU; ctx.fillText('нет', M, y); y += 38; }
    R.exp.forEach(e => {
      ctx.fillStyle = K; ctx.textAlign = 'left'; ctx.fillText(fit(ctx, e.label, 520), M, y);
      ctx.textAlign = 'right'; ctx.fillText(fmt(e.amount) + ' тг', M + 760, y);
      ctx.fillStyle = G2; ctx.fillRect(M, y + 18, 760, 1); y += 38;
    });
    ctx.fillStyle = K; ctx.font = '700 21px ' + FONT; ctx.textAlign = 'left'; ctx.fillText('Итого расходы', M, y + 6);
    ctx.textAlign = 'right'; ctx.fillText(fmt(R.expTotal) + ' тг', M + 760, y + 6); y += 50 + 30;

    /* итог смены */
    const bx = M, bw = W - 2 * M, bh = 236;
    ctx.fillStyle = G1; roundRect(ctx, bx, y, bw, bh, 18); ctx.fill();
    const cells = [['Отгружено', T.inv], ['Возвраты', T.ret], ['Оплата QR', T.qr], ['Не оплачено (Б.О.)', T.debt], ['Наличные', T.cash], ['Расходы и З/П', R.expTotal]];
    cells.forEach(([k, v], i) => {
      const cx = bx + 24 + (i % 3) * ((bw - 48) / 3), cy = y + 34 + Math.floor(i / 3) * 70;
      ctx.textAlign = 'left'; ctx.fillStyle = MU; ctx.font = '400 17px ' + FONT; ctx.fillText(k, cx, cy);
      ctx.fillStyle = K; ctx.font = '700 25px ' + FONT; ctx.fillText(fmt(v || 0) + ' тг', cx, cy + 30);
    });
    ctx.fillStyle = K; ctx.fillRect(bx + 24, y + 166, bw - 48, 2);
    ctx.textAlign = 'left'; ctx.font = '700 24px ' + FONT; ctx.fillText(R.hand >= 0 ? 'К сдаче наличными' : 'Цех должен водителю', bx + 24, y + 202);
    ctx.textAlign = 'right'; ctx.font = '800 34px ' + FONT; ctx.fillText(fmt(Math.abs(R.hand)) + ' тг', bx + bw - 24, y + 202);
    y += bh + 20;

    /* примечания */
    if (noteLines.length) { ctx.textAlign = 'left'; ctx.fillStyle = K; ctx.font = '400 18px ' + FONT; noteLines.forEach(l => { ctx.fillText(l, M, y + 10); y += 26; }); y += 20; }

    /* подвал */
    ctx.textAlign = 'left'; ctx.fillStyle = MU; ctx.font = '400 16px ' + FONT;
    const t = R.closedAt ? 'Смена сдана ' + new Date(R.closedAt).toLocaleString('ru-RU', {day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit'}) + (R.accepted ? ' · касса принята' : '') : 'Смена ещё не сдана';
    ctx.fillText(t + ' · приложение «Наполеон’чик»', M, y + 14);
    return c;
  }
  function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

  function text(R) {
    const L = ['Отчёт водителя · ' + R.driver + ' · ' + dayRu(R.day), ''];
    R.rows.forEach(r => {
      if (r.st !== 'ok') { L.push(r.n + '. ' + r.name + ' — ' + r.pay); return; }
      const pay = r.pay + ' ' + fmt(r.qr || r.debt || r.cash || 0);
      L.push(r.n + '. ' + r.name + ' — ' + fmt(r.inv) + (r.ch ? '*' : '') + (r.ret ? ', возврат ' + fmt(r.ret) : '') + ' · ' + pay);
    });
    const T = R.tot;
    L.push('', 'ИТОГО: накладные ' + fmt(T.inv) + ' · возврат ' + fmt(T.ret || 0));
    L.push('QR ' + fmt(T.qr || 0) + ' · не оплачено ' + fmt(T.debt || 0) + ' · наличные ' + fmt(T.cash || 0));
    if (R.exp.length) L.push('Расходы: ' + R.exp.map(e => e.label + ' ' + fmt(e.amount)).join(', ') + ' = ' + fmt(R.expTotal));
    L.push((R.hand >= 0 ? 'К сдаче наличными: ' : 'Цех должен водителю: ') + fmt(Math.abs(R.hand)) + ' тг');
    R.changes.forEach(x => L.push('* ' + x.name + ': накладная ' + fmt(x.from) + ' → отгружено ' + fmt(x.to) + (x.why ? ' (' + x.why + ')' : '')));
    if (R.note) L.push('Комментарий: ' + R.note);
    return L.join('\n');
  }

  /* картинка готовится сразу, без ожиданий — чтобы окно «Поделиться» открылось в том же нажатии */
  const TR = {а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ё:'e',ж:'zh',з:'z',и:'i',й:'y',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'h',ц:'ts',ч:'ch',ш:'sh',щ:'sch',ъ:'',ы:'y',ь:'',э:'e',ю:'yu',я:'ya',қ:'k',ң:'n',ғ:'g',ү:'u',ұ:'u',ө:'o',һ:'h',і:'i',ә:'a'};
  const ascii = t => String(t).toLowerCase().split('').map(c => TR[c] ?? c).join('').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  let url = null;
  function prepare(R) {
    const cv = draw(R);
    const bin = atob(cv.toDataURL('image/png').split(',')[1]), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const blob = new Blob([u8], {type:'image/png'});
    if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(blob);
    const name = 'Отчёт ' + R.driver + ' ' + dayRu(R.day) + '.png';
    const file = new File([blob], 'otchet-' + (ascii(R.driver) || 'voditel') + '-' + R.day + '.png', {type:'image/png', lastModified:Date.now()});
    return {blob, url, file, name, text:text(R), title:'Отчёт ' + R.driver + ' · ' + dayRu(R.day)};
  }
  /* системное окно «Поделиться»: WhatsApp, Telegram, почта… Вызывать прямо из нажатия. null — браузер не умеет */
  function share(pkg) {
    try {
      if (navigator.canShare && navigator.canShare({files:[pkg.file]})) return navigator.share({files:[pkg.file]});
      if (navigator.share) return navigator.share({title:pkg.title, text:pkg.text});
    } catch (e) { return Promise.reject(e); }
    return null;
  }
  const waText = pkg => window.open('https://wa.me/?text=' + encodeURIComponent(pkg.text), '_blank');
  const download = pkg => { const a = document.createElement('a'); a.href = pkg.url; a.download = pkg.name; document.body.append(a); a.click(); a.remove(); };

  async function open(R, opt, pkg, shared) {
    const toast = (opt && opt.toast) || (() => {});
    const box = document.getElementById('rep'), body = document.getElementById('repBody'), acts = document.getElementById('repActs');
    document.getElementById('repT').textContent = 'Отчёт · ' + R.driver + ' · ' + dayRu(R.day);
    box.hidden = false;
    if (!pkg) { body.textContent = 'Готовлю отчёт…'; acts.textContent = ''; await fontsReady(); pkg = prepare(R); }
    body.textContent = ''; acts.textContent = '';
    const img = document.createElement('img'); img.src = pkg.url; img.alt = 'Отчёт водителя ' + R.driver + ' за ' + dayRu(R.day);
    const hint = document.createElement('p'); hint.className = 'rephint';
    hint.textContent = 'Можно также удержать палец на картинке → «Поделиться» или «Сохранить».';
    body.append(img, hint);
    const say = t => { hint.textContent = t; hint.classList.add('on'); };
    const watch = p => {
      if (p === null) { say('Этот браузер не умеет открывать окно «Поделиться». Нажмите «Скачать картинку» и прикрепите её в WhatsApp или откройте приложение через Chrome / Safari.'); return; }
      p.then(() => {}, e => { if (!e || e.name !== 'AbortError') say('Окно отправки не открылось. Нажмите «Отправить в WhatsApp» ещё раз.'); });
    };
    if (shared !== undefined) watch(shared);
    const b = (cls, t, fn) => { const x = document.createElement('button'); x.type = 'button'; x.className = cls; x.textContent = t; x.onclick = fn; acts.append(x); return x; };
    b('btn wa', 'Отправить в WhatsApp', () => { const p = share(pkg); if (p === null) { download(pkg); toast('Картинка скачана — прикрепите её в WhatsApp'); waText(pkg); } else watch(p); });
    b('btn gh', '⬇ Скачать картинку', () => download(pkg));
    b('btn gh', 'Отправить текстом', () => { if (navigator.share) navigator.share({title:pkg.title, text:pkg.text}).catch(() => {}); else waText(pkg); });
    return pkg;
  }
  const warm = () => { fontsReady(); };
  function close() { document.getElementById('rep').hidden = true; }
  const x = document.getElementById('repX'); if (x) x.onclick = close;
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });

  window.NapoReport = {open, close, draw, text, prepare, share, warm};
})();

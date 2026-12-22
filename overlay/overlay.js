// Animated explainer of the F4HWN overlay apps. No dependency.
//
// Each scene keeps its state in plain variables and has a render() that draws
// it whole; an animation only decorates a change of state. So a run can be
// stopped anywhere (key press, language or scene change): render() puts the
// scene back in order.
//
// The figures come from the firmware tree (App/apps/app_overlay.h and the
// UV-K10 Pro v8.0.0 .app files): see README.md before changing them.
{
  'use strict';

  const STR = window.OVERLAY_STRINGS;
  const LCD = window.OVERLAY_SCREENS;
  const DESK = 4096;
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const still = matchMedia('(prefers-reduced-motion: reduce)');

  /* ---- language ---- */
  let lang = 'fr';
  // No line break inside "4 Kio", nor before French : ; ? ! and inside « ».
  const GLUE = / (?=[:;?!»])|(?<=«) |(?<=\d) (?=[KM]i[oB]|octets|bytes)/g;
  const t = (key, ...args) => {
    const v = STR[lang][key];
    const s = typeof v === 'function' ? v(...args) : v;
    return typeof s === 'string' ? s.replace(GLUE, '\u00a0') : s;
  };
  const num = (n) => n.toLocaleString(lang === 'fr' ? 'fr-FR' : 'en-US');
  const kib = (n) => (n / 1024).toLocaleString(lang === 'fr' ? 'fr-FR' : 'en-US',
    { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + (lang === 'fr' ? ' Kio' : ' KiB');

  function firstLanguage() {
    const asked = new URLSearchParams(location.search).get('lang');
    if (STR[asked]) return asked;
    try {
      const kept = localStorage.getItem('f4hwn-overlay-language');
      if (STR[kept]) return kept;
    } catch { /* storage refused: use the browser's language */ }
    return navigator.language.toLowerCase().startsWith('fr') ? 'fr' : 'en';
  }

  /* ---- LCD: 128 x 64, drawn with UV Studio's pixel effect ---- */
  function drawLcd(canvas, name) {
    canvas.width = 640 + 24;
    canvas.height = 384 + 24;
    const c = canvas.getContext('2d');
    c.fillStyle = '#e5e0ec';
    c.fillRect(0, 0, canvas.width, canvas.height);
    canvas.setAttribute('aria-label', name ? name : 'LCD');
    if (!name) return;
    const raw = atob(LCD[name]);
    c.fillStyle = '#2a213f';
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 128; x++) {
        c.globalAlpha = raw.charCodeAt((y >> 3) * 128 + x) >> (y & 7) & 1 ? 1 : 0.05;
        c.fillRect(12 + x * 5, 12 + y * 6, 4, 5);
      }
    }
    c.globalAlpha = 1;
  }

  /* ---- runs: one animation at a time, which can be stopped ---- */
  const STOP = Symbol('stop');
  let run = null;

  function stopRun() {
    if (!run) return;
    run.dead = true;
    run.anims.forEach((a) => a.cancel());
    clearTimeout(run.timer);
    run.wake?.();
    $$('.fly').forEach((el) => el.remove());
    run = null;
  }

  function play(scene, steps) {
    stopRun();
    const me = run = { dead: false, anims: new Set() };
    const check = () => { if (me.dead) throw STOP; };
    const ctx = {
      async wait(ms) {
        check();
        await new Promise((ok) => { me.wake = ok; me.timer = setTimeout(ok, still.matches ? Math.min(ms, 60) : ms); });
        check();
      },
      // A copy of a block travels from one element to another.
      async fly(from, to, html, cls = '', ms = 750) {
        check();
        if (still.matches || !from || !to) return;
        const stage = $('.stage', scene.el), s = stage.getBoundingClientRect();
        const box = (el) => {
          const r = el.getBoundingClientRect();
          return { left: `${r.left - s.left}px`, top: `${r.top - s.top}px`, width: `${r.width}px`, height: `${r.height}px` };
        };
        const el = document.createElement('div');
        el.className = `fly ${cls}`;
        el.innerHTML = html;
        stage.append(el);
        const a = el.animate([box(from), box(to)], { duration: ms, easing: 'cubic-bezier(.5,0,.2,1)', fill: 'both' });
        me.anims.add(a);
        try { await a.finished; } catch { /* cancelled */ }
        el.remove();
        check();
      },
    };
    steps(ctx).catch((e) => { if (e !== STOP) throw e; })
      .finally(() => { if (run === me) { run = null; scene.idle?.(); } });
  }

  /* ---- the caption under each stage ---- */
  function say(scene, key, ...args) {
    scene.said = [key, args];
    // Arguments that are functions depend on the language (numbers, names).
    $('.say', scene.el).innerHTML = t(key, ...args.map((a) => (typeof a === 'function' ? a() : a)));
  }

  const scenes = [];
  const scene = (id, build) => {
    const s = { el: $(`#scene-${id}`), said: null };
    Object.assign(s, build(s));
    scenes.push(s);
  };

  /* ==== 1. Cover ==== */
  scene(1, (me) => {
    const names = ['Tetris', 'FoxHunt', 'Snake', 'SSTV', 'Spectrum3D', 'Beacon', 'APRS', 'Sokoban', 'Cube3D', 'CW Decode',
      'Minesweeper', 'POCSAG RX', 'GPSMap', 'Space Impact', 'AF Scope', 'Hell Maze', 'Sonde', 'ToneCall', 'Plasma', 'RF Log'];
    const tour = [['Tetris', 'tetris'], ['Spectrum3D', 'spectrum3d'], ['APRS', 'aprsrx'], ['Snake', 'snake'], ['FoxHunt', 'foxhunt'], ['Cube3D', 'cube3d'], ['Minesweeper', 'minesweeper']];
    const cab = $('#hero-cabinet'), desk = $('#hero-desk'), lcd = $('#hero-lcd');
    cab.innerHTML = names.map((n) => `<div>${n}</div>`).join('');
    let at = 0;
    const drawer = () => $$('div', cab)[names.indexOf(tour[at][0])];
    const render = () => {
      $$('div', cab).forEach((d) => d.classList.toggle('open', d === drawer()));
      $('div', desk)?.remove();
      desk.insertAdjacentHTML('beforeend', `<div>${tour[at][0]}</div>`);
      drawLcd(lcd, tour[at][1]);
      say(me, 'c.hero', tour[at][0]);
    };
    const demo = () => {
      render();
      if (still.matches) return;
      play(me, async (x) => {
        for (;;) {
          await x.wait(2600);
          at = (at + 1) % tour.length;
          $$('div', cab).forEach((d) => d.classList.toggle('open', d === drawer()));
          $('div', desk)?.remove();
          drawLcd(lcd, null);
          await x.wait(250);
          await x.fly(drawer(), desk, tour[at][0], '', 850);
          render();
        }
      });
    };
    $('#start').onclick = () => go(1, true);
    return { render, demo };
  });

  /* ==== 2. Scale ==== */
  scene(2, (me) => {
    const box = $('#scale-pages'), one = $('#scale-one');
    box.innerHTML = '<i></i>'.repeat(384);
    const tiles = $$('i', box);
    const fill = (n) => tiles.forEach((el, i) => { el.style.background = i < n ? 'var(--log)' : ''; });
    const render = () => { fill(384); say(me, 'c.scale3'); };
    const demo = () => play(me, async (x) => {
      if (still.matches) return render();
      fill(0);
      one.classList.remove('pulse');
      say(me, 'c.scale1');
      void one.offsetWidth;
      one.classList.add('pulse');
      await x.wait(3000);
      for (let n = 8; n <= 384; n += 8) {
        fill(n);
        say(me, 'c.scale2', n);
        await x.wait(45);
      }
      await x.wait(500);
      render();
    });
    return { render, demo };
  });

  /* ==== 3. Launch ==== */
  scene(3, (me) => {
    const apps = [
      { name: 'Tetris', lcd: 'tetris', code: 2668 },
      { name: 'Snake', lcd: 'snake', code: 1860 },
      { name: 'FoxHunt', lcd: 'foxhunt', code: 3008 },
      { name: 'Spectrum3D', lcd: 'spectrum3d', code: 4028 },
    ];
    const shelf = $('#launch-shelf'), desk = $('#launch-desk'), lcd = $('#launch-lcd'), checks = $('#launch-checks');
    const bad = $('#corrupt'), exit = $('#launch-exit');
    let on = null, step = -1, failed = false, picked = null;   // the app that runs, the check reached
    const block = (a, cls = '') => {
      const h = a.code / DESK * 100;
      return `<div class="${cls}" style="bottom:0;height:${h}%">${a.name}<small>${num(a.code)} / ${num(DESK)}</small></div>`;
    };
    const drawChecks = () => {
      checks.innerHTML = t('s3.steps').map((s, i) => {
        const c = i < step ? 'ok' : i > step || step < 0 ? '' : failed ? 'ko' : step === 4 ? 'ok' : 'now';
        return `<li class="${c}">${s}</li>`;
      }).join('');
    };
    const render = () => {
      shelf.innerHTML = apps.map((a, i) => `<button type="button" data-i="${i}" aria-pressed="${a === picked}">${a.name}<small>${kib(a.code)}</small></button>`).join('');
      desk.innerHTML = on ? block(on) : `<div class="empty">${t('free')}</div>`;
      drawLcd(lcd, on && on.lcd);
      exit.disabled = !on;
      drawChecks();
    };
    const reach = (n) => { step = n; drawChecks(); };
    async function launch(x, a) {
      on = null; picked = a; failed = false; step = -1;
      render();
      const broken = bad.checked, n = () => num(a.code);
      reach(0); say(me, 'c.l1', a.name); await x.wait(2300);
      reach(1); say(me, 'c.l2'); await x.wait(2300);
      reach(2); say(me, 'c.l3', a.name, n);
      desk.innerHTML = block(a);
      const target = desk.firstElementChild;
      target.style.visibility = 'hidden';
      await x.fly($(`[data-i="${apps.indexOf(a)}"]`, shelf), target, a.name, '', 1000);
      target.style.visibility = '';
      if (broken) target.className = 'bad';
      await x.wait(1300);
      reach(3); say(me, 'c.l4'); await x.wait(1700);
      if (broken) {
        failed = true; reach(3); say(me, 'c.lbad', a.name);
        await x.wait(2200);
        desk.innerHTML = `<div class="empty">${t('free')}</div>`;
        return;
      }
      on = a; step = 4;
      render(); say(me, 'c.l5', a.name);
    }
    shelf.onclick = (e) => {
      const b = e.target.closest('button');
      if (b) play(me, (x) => launch(x, apps[b.dataset.i]));
    };
    exit.onclick = () => {
      stopRun();
      on = null; picked = null; step = -1; failed = false;
      render(); say(me, 'c.lexit');
    };
    const demo = () => {
      on = picked = null; step = -1; failed = false; bad.checked = false;
      render(); say(me, 'c.l0');
      if (!still.matches) play(me, async (x) => {
        await x.wait(1200);
        await launch(x, apps[0]);
        await x.wait(2800);
        await launch(x, apps[3]);
      });
    };
    return { render, demo };
  });

  /* ==== 4. Pool ==== */
  scene(4, (me) => {
    // Sectors past the label page, from the .app files: code, assets past the
    // first 3840 bytes, log.
    const apps = [
      { name: 'Tetris', c: 1, a: 0, l: 0 },
      { name: 'APRS', c: 4, a: 0, l: 1 },
      { name: 'Spectrum', c: 3, a: 0, l: 0 },
      { name: 'POCSAG RX', c: 1, a: 0, l: 2 },
      { name: 'Bad Apple', c: 29, a: 16, l: 0 },
      { name: 'FM/AM Radio', c: 2, a: 0, l: 2 },
    ];
    const PAGES = 384, SLOTS = 192;
    const box = $('#pool-pages'), list = $('#pool-apps');
    let sel = null;
    box.innerHTML = Array.from({ length: PAGES }, () => '<i></i>').join('');
    const tiles = $$('i', box);
    const need = (a) => a.c + a.a + a.l;
    const kind = (a, i) => (i < a.c ? 'code' : i < a.c + a.a ? 'img' : 'log');
    const taken = () => new Set(apps.flatMap((a) => (a.pages ? [a.slot, ...a.pages] : [])));

    // UV Studio's rule (appPoolPlan): the first free label page, then the free
    // pages past the slots, then the free label pages from the last one down.
    function plan(a) {
      const used = taken();
      let slot = 0;
      while (slot < SLOTS && used.has(slot)) slot++;
      if (slot === SLOTS) return false;
      used.add(slot);
      const order = [...Array(PAGES - SLOTS).keys()].map((i) => SLOTS + i)
        .concat([...Array(SLOTS).keys()].map((i) => SLOTS - 1 - i));
      const pages = order.filter((p) => !used.has(p)).slice(0, need(a));
      if (pages.length < need(a)) return false;
      a.slot = slot; a.pages = pages;
      return true;
    }
    function drawPages() {
      const look = new Map();
      apps.forEach((a) => {
        if (!a.pages) return;
        look.set(a.slot, [a, 'head']);
        a.pages.forEach((p, i) => look.set(p, [a, kind(a, i)]));
      });
      tiles.forEach((el, p) => {
        const u = look.get(p);
        el.className = `${p < SLOTS ? 'lab' : ''} ${u ? `used t-${u[1]}` : ''} ${u && u[0] === sel ? 'mine' : ''}`;
        el.dataset.app = u ? apps.indexOf(u[0]) : '';
      });
      box.classList.toggle('pick', !!sel);
    }
    const render = () => {
      list.innerHTML = apps.map((a, i) => `<div><button type="button" class="${a === sel ? 'sel' : ''}" data-sel="${i}" ${a.pages ? '' : 'disabled'}>${a.name}<small>${t('pool.pages', 1 + need(a))}</small></button><button type="button" class="tog" data-tog="${i}" aria-label="${t(a.pages ? 'pool.del' : 'pool.add')} ${a.name}">${t(a.pages ? 'pool.del' : 'pool.add')}</button></div>`).join('');
      drawPages();
      const free = PAGES - taken().size;
      $('#pool-free').textContent = t('pool.free', free, num(free * 4));
      $('#plan-title').textContent = sel ? t('pool.plan', sel.name, sel.slot) : t('pool.none');
      $('#plan').className = sel && need(sel) > 12 ? 'many' : '';
      $('#plan').innerHTML = sel ? `<li class="t-head">${t('k.head')} ${sel.slot}</li>` +
        sel.pages.map((p, i) => `<li class="t-${kind(sel, i)}">${p}</li>`).join('') : '';
    };
    const remove = (a) => {
      const n = 1 + need(a);
      a.pages = null;
      if (sel === a) sel = null;
      render(); say(me, 'c.pdel', a.name, n);
    };
    async function install(x, a) {
      if (!plan(a)) return say(me, 'c.pfull');
      sel = a;
      render();
      // One gap in the list is enough to tell the pages are scattered.
      const apart = a.pages.some((p, i) => i && p !== a.pages[i - 1] + 1);
      say(me, 'c.padd', a.name, a.slot, 1 + need(a));
      const all = [a.slot, ...a.pages];
      if (!still.matches) {
        all.forEach((p) => { tiles[p].className = p < SLOTS ? 'lab' : ''; });
        for (const [i, p] of all.entries()) {
          tiles[p].className = `${p < SLOTS ? 'lab' : ''} used mine pop t-${i ? kind(a, i - 1) : 'head'}`;
          await x.wait(i ? Math.max(35, 260 - all.length * 6) : 600);
        }
      }
      if (apart) { await x.wait(1200); say(me, 'c.pfrag', a.name); }
    }
    const pick = (a) => { stopRun(); sel = a; render(); say(me, 'c.psel', a.name, a.slot); };
    list.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.sel) return pick(apps[b.dataset.sel]);
      const a = apps[b.dataset.tog];
      const i = b.dataset.tog;
      stopRun(); render();
      if (a.pages) remove(a); else play(me, (x) => install(x, a));
      $(`[data-tog="${i}"]`, list)?.focus();
    };
    box.onclick = (e) => { if (e.target.dataset.app) pick(apps[e.target.dataset.app]); };
    const reset = () => {
      apps.forEach((a) => { a.pages = null; });
      apps.slice(0, 4).forEach(plan);
      sel = apps[1];
    };
    reset();
    const demo = () => {
      reset(); render(); say(me, 'c.p0');
      if (!still.matches) play(me, async (x) => {
        await x.wait(4200);
        say(me, 'c.psel', apps[1].name, apps[1].slot);
        await x.wait(3600);
        remove(apps[1]);
        await x.wait(3800);
        await install(x, apps[4]);
      });
    };
    return { render, demo, idle: render };
  });

  /* ---- the APRS app: sizes in bytes, from APRS.app v0.5 ---- */
  const APRS = { root: 1408, winAt: 1500, win: 2596,
    leaves: { rx: 2572, msg: 2588, tx: 1350, transport: 2432, edit: 1644, render: 1216, digi: 2037 } };
  const pct = (n) => `${n / DESK * 100}%`;
  const rootBlock = () => `<div class="root" style="bottom:0;height:${pct(APRS.root)}">${t('root')}<small>${t('root.role')}</small></div>`;
  const windowBlock = () => `<div class="window" style="top:0;height:${pct(APRS.win)}">${t('window')}<small>${num(APRS.win)}</small></div>`;

  /* ==== 5. Cut ==== */
  scene(5, (me) => {
    const tower = $('#tower'), desk = $('#cut-desk'), btn = $('#cut-btn');
    let cut = false;
    const render = () => {
      tower.innerHTML = Object.entries(APRS.leaves).map(([id, n]) => `<div style="--n:${n}"><span>${t('leaves')[id]}</span><small>${kib(n)}</small></div>`).join('') +
        `<div class="root${cut ? ' gone' : ''}" style="--n:${APRS.root}"><span>${t('root')}</span><small>${kib(APRS.root)}</small></div>`;
      tower.classList.toggle('apart', cut);
      desk.innerHTML = cut ? windowBlock() + rootBlock() : `<div class="empty">${t('free')}</div>`;
      btn.textContent = t(cut ? 's5.glue' : 's5.cut');
      say(me, cut ? 'c.cut2' : 'c.cut0');
    };
    async function doCut(x) {
      cut = true;
      btn.textContent = t('s5.glue');
      tower.classList.add('apart');
      say(me, 'c.cut1');
      await x.wait(2600);
      desk.innerHTML = windowBlock() + rootBlock();
      const target = $('.root', desk);
      target.style.visibility = 'hidden';
      await x.fly($('.root', tower), target, t('root'), 't-head', 1000);
      render();
    }
    btn.onclick = () => {
      if (cut) { stopRun(); cut = false; render(); } else play(me, doCut);
    };
    const demo = () => {
      cut = false; render();
      if (!still.matches) play(me, async (x) => { await x.wait(3400); await doCut(x); });
    };
    return { render, demo };
  });

  /* ==== 6. Leaves: the loads of App/apps/aprs/aprs_app.c ==== */
  scene(6, (me) => {
    const shelf = $('#leaves'), desk = $('#turn-desk'), lcd = $('#turn-lcd'), keys = $('#turn-keys');
    const KEYS = [['ab', 'A/B'], ['band', 'BAND'], ['vm', 'V/M'], ['m', 'M'], ['exit', 'EXIT']];
    const LCDS = { rx: 'aprsrx', tx: 'aprstx', msg: 'aprsmsg', edit: 'aprsedit', digi: 'aprsdigi' };
    let screen = 'rx', back = 'rx', leaf = 'rx', loads = 2;
    const main = () => ['rx', 'tx', 'msg'].includes(screen);
    const usable = (k) => !screen ? k === 'm'
      : k === 'exit' ? true
      : k === 'm' ? screen === 'tx'
      : k === 'vm' ? main() || screen === 'digi' : main();
    const drawKeys = () => {
      keys.innerHTML = KEYS.map(([k, label]) => `<button type="button" data-k="${k}" ${usable(k) ? '' : 'disabled'}>${label}</button>`).join('');
    };
    const leafBlock = (id) => `<div class="leaf" style="top:${pct(APRS.win - APRS.leaves[id])};height:${pct(APRS.leaves[id])}">${t('leaves')[id]}<small>${kib(APRS.leaves[id])}</small></div>`;
    const drawDesk = () => {
      desk.innerHTML = screen ? windowBlock() + (leaf ? leafBlock(leaf) : '') + rootBlock() : `<div class="empty">${t('free')}</div>`;
      shelf.innerHTML = Object.entries(APRS.leaves).map(([id, n]) => `<li data-l="${id}" class="${screen && id === leaf ? 'on' : ''}">${t('leaves')[id]}<small>${kib(n)}</small></li>`).join('');
      $('#turn-count').textContent = t('turn.count', loads);
    };
    const render = () => { drawDesk(); drawKeys(); drawLcd(lcd, screen && LCDS[screen]); };

    async function load(x, id) {
      if (id === leaf) return;
      leaf = id; loads++;
      drawDesk();
      const target = $('.leaf', desk);
      target.style.visibility = 'hidden';
      await x.fly($(`[data-l="${id}"]`, shelf), target, t('leaves')[id], '', 700);
      target.style.visibility = '';
    }
    // open_screen(): the transmit screen has its frame built first.
    async function open(x, to) {
      if (to === 'tx') {
        say(me, 'c.t.build');
        await load(x, 'transport');
        await x.wait(1300);
      }
      say(me, `c.t.${to}`);
      await load(x, to);
      if (to === 'edit') {
        await x.wait(900);
        say(me, 'c.t.render');
        await load(x, 'render');
        drawLcd(lcd, LCDS.edit);
        await x.wait(1300);
        say(me, 'c.t.edit2');
        await load(x, 'edit');
      }
      drawLcd(lcd, LCDS[to]);
    }
    async function launch(x) {
      screen = back = 'rx'; leaf = null; loads = 0;
      render(); drawLcd(lcd, null);
      say(me, 'c.t.start');
      await x.wait(900);
      await load(x, 'transport');
      await x.wait(1500);
      await open(x, 'rx');
    }
    async function press(x, k) {
      const b = $(`[data-k="${k}"]`, keys);
      b?.classList.add('hit');
      await x.wait(180);
      if (!screen) { await launch(x); drawKeys(); return; }
      if (k === 'exit' && main()) {
        screen = null; leaf = null;
        render(); say(me, 'c.t.exit');
        return;
      }
      if (k === 'm') {
        say(me, 'c.t.send');
        await load(x, 'transport');
        await x.wait(1800);
        await load(x, 'tx');
        say(me, 'c.t.sent');
        drawKeys();
        return;
      }
      let to;
      if (k === 'ab') to = { rx: 'tx', tx: 'msg', msg: 'rx' }[screen];
      else if (k === 'exit' || screen === 'digi') to = back;
      else { back = screen; to = k === 'band' ? 'edit' : 'digi'; }
      screen = to;
      drawKeys();
      await open(x, to);
      drawKeys();
    }
    // A press cuts the run in progress short, at its final state.
    const settle = () => {
      stopRun();
      if (screen && leaf !== screen) leaf = screen;
      render();
    };
    keys.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const k = b.dataset.k;
      settle();
      if (!usable(k)) return;
      play(me, async (x) => { await press(x, k); $(`[data-k="${k}"]:not(:disabled)`, keys)?.focus({ preventScroll: true }); });
    };
    const demo = () => {
      if (still.matches) {
        screen = back = leaf = 'rx'; loads = 2;
        render(); say(me, 'c.t.rx');
        return;
      }
      play(me, async (x) => {
        await launch(x);
        await x.wait(2400);
        await press(x, 'ab');
        await x.wait(2600);
        await press(x, 'm');
        await x.wait(2200);
        await press(x, 'ab');
        await x.wait(2000);
        await press(x, 'band');
      });
    };
    return { render: () => { if (screen && leaf !== screen) leaf = screen; render(); }, demo };
  });

  /* ==== 7. Log: the ring of App/apps/app_overlay.c (rec_log) ==== */
  scene(7, (me) => {
    const CAP = 6;   // for the show: a real sector holds about 60 POCSAG pages
    const TEXTS = ['QRV 145.500', 'WX 12C NW', 'DX 14.074', 'ISS 19:42', 'QSY 433.5', 'TEST 123', 'QSO 20:30', '73 GL', 'RDV 18:00', 'BAT 7.9V', 'CQ 40M', 'NET 21:00'];
    const queueEl = $('#queue'), sectorsEl = $('#sectors'), readerEl = $('#reader');
    let sectors, cur, waiting, count;
    const text = () => TEXTS[count++ % TEXTS.length];
    const rec = (r) => `<li class="rec ${r.st}"><b></b><span>${r.st === 'lost' ? t('log.lost') : r.text}</span><i></i></li>`;
    const render = () => {
      queueEl.innerHTML = waiting ? `<div class="rec"><span>${waiting}</span></div>` : `<p>${t('log.empty')}</p>`;
      sectorsEl.innerHTML = sectors.map((s, i) => `<div class="sector ${i === cur ? 'cur' : ''} ${s.wipe ? 'wipe' : ''}"><h3>${t('log.sector', i + 1)}<small>${s.wipe ? t('log.erasing') : t('log.gen', s.gen)}</small></h3><ol>${s.recs.map(rec).join('')}</ol></div>`).join('');
      // Newest first: what still waits in RAM, the current sector, then the other.
      const all = [...sectors[1 - cur].recs, ...sectors[cur].recs].filter((r) => r.st === 'ok').map((r) => r.text);
      if (waiting) all.push(waiting);
      readerEl.innerHTML = all.reverse().map((s, i) => `<li><small>${i + 1}</small>${s}</li>`).join('');
    };
    const reset = () => {
      count = 0; cur = 0; waiting = null;
      const fill = (n) => Array.from({ length: n }, () => ({ text: text(), st: 'ok' }));
      const old = fill(CAP);
      sectors = [{ gen: 4, recs: fill(CAP - 1) }, { gen: 3, recs: old }];
    };
    // What an interrupted run leaves: the message is taken as written.
    const settle = () => {
      stopRun();
      sectors.forEach((s) => { s.wipe = false; s.recs.forEach((r) => { if (r.st !== 'lost') r.st = 'ok'; }); });
      if (waiting) {
        if (sectors[cur].recs.length === CAP) nextSector();
        sectors[cur].recs.push({ text: waiting, st: 'ok' });
        waiting = null;
      }
      render();
    };
    function nextSector() {
      const gen = sectors[cur].gen + 1;
      cur = 1 - cur;
      sectors[cur] = { gen, recs: [] };
    }
    async function receive(x, power) {
      waiting = text();
      render(); say(me, 'c.g1');
      await x.wait(2100);
      if (sectors[cur].recs.length === CAP) {
        say(me, 'c.g3', sectors[1 - cur].recs.length);
        await x.wait(1300);
        sectors[1 - cur].wipe = true;
        render();
        await x.wait(550);
        nextSector();
        sectors[cur].wipe = false;
        render();
        await x.wait(900);
      }
      const r = { text: waiting, st: 'p1' };
      sectors[cur].recs.push(r);
      say(me, 'c.g2');
      render();
      const target = $(`.sector:nth-child(${cur + 1}) li:last-child`, sectorsEl);
      await x.wait(450);
      await x.fly($('.rec', queueEl), target, waiting, 't-log', 650);
      r.st = 'p2';
      render();
      if (power) {
        say(me, 'c.g4');
        await x.wait(1100);
        r.st = 'lost'; waiting = null;
        const v = $('.logview');
        v.classList.remove('dark-out'); void v.offsetWidth; v.classList.add('dark-out');
        await x.wait(500);
        render();
        await x.wait(900);
        say(me, 'c.g5');
        return;
      }
      await x.wait(500);
      r.st = 'ok'; waiting = null;
      render();
    }
    reset();
    $('#log-rx').onclick = () => { settle(); play(me, (x) => receive(x, false)); };
    $('#log-cut').onclick = () => { settle(); play(me, (x) => receive(x, true)); };
    const demo = () => {
      stopRun(); reset(); render(); say(me, 'c.g0');
      if (!still.matches) play(me, async (x) => {
        await x.wait(4200);
        await receive(x, false);
        await x.wait(2400);
        await receive(x, false);
        await x.wait(2400);
        await receive(x, true);
      });
    };
    return { render: () => settle(), demo };
  });

  /* ==== 8. Recap ==== */
  scene(8, () => ({
    render() {
      $('#figures').innerHTML = t('figures').map((row, i) => row.map((c, j) => (j ? `<dd class="${i ? '' : 'h'}">${c}</dd>` : `<dt>${c}</dt>`)).join('')).join('');
      $('#words').innerHTML = t('words').map(([k, w, d]) => `<div class="t-${k}"><dt>${w}</dt><dd>${d}</dd></div>`).join('');
    },
    demo() { this.render(); },
  }));

  /* ---- moving between scenes ---- */
  let at = -1;
  const chapters = $('#chapters');

  function drawNav() {
    $$('button', chapters).forEach((b, i) => {
      b.textContent = t('chapters')[i];
      b.setAttribute('aria-label', `${i + 1}. ${t('chapters')[i]}`);
      b.title = t('chapters')[i];
      b.classList.toggle('done', i < at);
      if (i === at) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    });
    $('#prev').disabled = at === 0;
    $('#next').disabled = at === scenes.length - 1;
  }

  function go(i, focus) {
    i = Math.max(0, Math.min(scenes.length - 1, i));
    if (i === at) return;
    stopRun();
    at = i;
    scenes.forEach((s, k) => { s.el.hidden = k !== i; });
    if (location.hash !== `#${i + 1}`) history.pushState(null, '', `#${i + 1}`);
    scrollTo(0, 0);
    drawNav();
    scenes[i].demo();
    if (focus) $('h1, h2', scenes[i].el).focus({ preventScroll: true });
  }

  function setLanguage(next, keep) {
    lang = next;
    document.documentElement.lang = lang;
    document.title = t('title');
    if (keep) { try { localStorage.setItem('f4hwn-overlay-language', lang); } catch { /* not kept */ } }
    $$('[data-t]').forEach((el) => { el.innerHTML = t(el.dataset.t); });
    $$('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.lang === lang));
    drawNav();
    if (at < 0) return;
    // The scene shown keeps its state; its caption is said again.
    stopRun();
    const s = scenes[at], said = s.said;
    s.render();
    if (said) say(s, said[0], ...said[1]);
    if (at === 0) s.demo();
  }

  chapters.innerHTML = scenes.map(() => '<li><button type="button"></button></li>').join('');
  chapters.onclick = (e) => {
    const b = e.target.closest('button');
    if (b) go($$('button', chapters).indexOf(b), true);
  };
  $('#prev').onclick = () => go(at - 1, true);
  $('#next').onclick = () => go(at + 1, true);
  $$('.replay').forEach((b) => { b.onclick = () => scenes[at].demo(); });
  $$('[data-lang]').forEach((b) => { b.onclick = () => setLanguage(b.dataset.lang, true); });
  addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); go(at + 1, true); }
    if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); go(at - 1, true); }
  });
  const fromHash = () => go((parseInt(location.hash.slice(1), 10) || 1) - 1);
  addEventListener('popstate', fromHash);

  setLanguage(firstLanguage());
  scenes.forEach((s) => s.render());
  fromHash();
}

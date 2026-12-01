// Dictado rítmico: suena un compás de cuenta y luego un ritmo; lo escribes en una cuadrícula (un cuadro por cada golpe posible, los silencios se dejan vacíos).
// Un ritmo que fallas vuelve a salir 3 preguntas después (una vez). La lógica (crear ritmos, comprobar, calendario de sonidos) no usa el DOM ni el audio y se prueba en test/.
// La pantalla se abre desde Practicar (Practicar llama a abrir() y a atras(), igual que con Reconocer acordes).
(function (raiz) {
  'use strict';
  const TIEMPOS = 4;                      // compás de 4/4
  const NIVELES = [
    { id: 1, nombre: 'Negras y silencios', compases: 2, porTiempo: 1, prob: 0.72 },
    { id: 2, nombre: 'Corcheas', compases: 1, porTiempo: 2, prob: 0.62 },
    { id: 3, nombre: 'Corcheas, dos compases', compases: 2, porTiempo: 2, prob: 0.6 },
    { id: 4, nombre: 'Semicorcheas', compases: 1, porTiempo: 4, prob: 0.55 }
  ];
  const nivelDe = id => NIVELES.find(n => n.id === id) || NIVELES[0];
  const celdasDe = n => n.compases * TIEMPOS * n.porTiempo;

  /** Un ritmo al azar: la primera celda siempre suena (así se sabe dónde empieza) y ni muy vacío ni muy lleno. evitar = clave del anterior. */
  function crearPatron(nivel, azar = Math.random, evitar = null) {
    const N = nivelDe(nivel), n = celdasDe(N);
    const hacer = celdas => ({ nivel: N.id, clave: celdas.join(''), celdas, porTiempo: N.porTiempo, compases: N.compases });
    for (let intento = 0; intento < 60; intento++) {
      const celdas = Array.from({ length: n }, (_, i) => (i === 0 || azar() < N.prob ? 1 : 0));
      const golpes = celdas.reduce((s, x) => s + x, 0);
      if (golpes < Math.ceil(n * 0.4) || golpes > Math.floor(n * 0.85) || celdas.join('') === evitar) continue;
      return hacer(celdas);
    }
    return hacer(Array.from({ length: n }, (_, i) => (i % 2 === 0 ? 1 : 0)));
  }

  /** respuesta: lista de 0/1 del mismo largo. Devuelve { bien, fallos: [posiciones distintas], celdasBien }. */
  function comprobar(patron, respuesta) {
    const fallos = [];
    for (let i = 0; i < patron.celdas.length; i++) if ((respuesta && respuesta[i] ? 1 : 0) !== patron.celdas[i]) fallos.push(i);
    return { bien: fallos.length === 0, fallos, celdasBien: patron.celdas.length - fallos.length };
  }

  /** Qué suena y cuándo (en segundos desde el inicio): un compás de cuenta, luego el ritmo, con un pulso suave opcional en cada tiempo. */
  function horario(patron, bpm, conPulso) {
    const tiempo = 60 / bpm, celda = tiempo / patron.porTiempo, eventos = [];
    for (let b = 0; b < TIEMPOS; b++) eventos.push({ t: b * tiempo, tipo: 'entrada', acento: b === 0 });
    const ini = TIEMPOS * tiempo, tiemposTotal = patron.compases * TIEMPOS;
    if (conPulso) for (let b = 0; b < tiemposTotal; b++) eventos.push({ t: ini + b * tiempo, tipo: 'pulso', acento: b % TIEMPOS === 0 });
    patron.celdas.forEach((g, i) => { if (g) eventos.push({ t: ini + i * celda, tipo: 'golpe', acento: false }); });
    return { eventos: eventos.sort((a, b) => a.t - b.t), duracion: ini + tiemposTotal * tiempo };
  }

  /** La siguiente pregunta. ses = { nivel, i (preguntas hechas), pendientes: [{ patron, desde }], previo }. Lo fallado vuelve 3 preguntas después. */
  function siguiente(ses, azar = Math.random) {
    const p = ses.pendientes[0];
    if (p && ses.i - p.desde >= 3) { ses.pendientes.shift(); return { patron: p.patron, repetido: true }; }
    return { patron: crearPatron(ses.nivel, azar, ses.previo), repetido: false };
  }

  // --- estadísticas (solo para este ejercicio): una línea por sesión ---
  const FECHA = /^\d{4}-\d{2}-\d{2}$/;
  const entero = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
  function limpiar(x) {
    const sesiones = [];
    for (const s of (x && Array.isArray(x.sesiones) ? x.sesiones : [])) {
      if (s && typeof s.f === 'string' && FECHA.test(s.f) && entero(s.nivel, 1, NIVELES.length) && entero(s.n, 1, 1000) && entero(s.a, 0, s.n)) sesiones.push({ f: s.f, nivel: s.nivel, n: s.n, a: s.a });
    }
    return { sesiones: sesiones.slice(-120) };
  }
  function registrar(est, s) { est.sesiones.push({ f: s.f, nivel: s.nivel, n: s.n, a: s.a }); est.sesiones = est.sesiones.slice(-120); return est; }
  function resumen(est) {
    const por = {}; let n = 0, a = 0;
    for (const s of est.sesiones) { n += s.n; a += s.a; const p = por[s.nivel] || (por[s.nivel] = { n: 0, a: 0 }); p.n += s.n; p.a += s.a; }
    return { sesiones: est.sesiones.length, n, a, por };
  }

  const api = { TIEMPOS, NIVELES, nivelDe, celdasDe, crearPatron, comprobar, horario, siguiente, limpiar, registrar, resumen };
  raiz.Ritmo = api;
  if (typeof document === 'undefined' || !raiz.RepertorioLocal) return;

  // --- pantalla (dentro de la capa de Practicar) ---
  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) k === 'rol' ? n.setAttribute('role', v) : k.includes('-') ? n.setAttribute(k, v) : (n[k] = v);
    n.append(...kids.flat().filter(k => k != null && k !== false));
    return n;
  };
  const PREF = 'repertorio-ritmo-pref', EST = 'repertorio-ritmo-v1', GUARDIA = 350;
  const { leer, guardar } = raiz.RepertorioLocal;
  const hoy = () => new Date().toLocaleDateString('en-CA');
  const PREF0 = { nivel: 1, bpm: 80, pulso: true };
  let caja = null, volverFn = null, vista = 'menu', ses = null, pref = { ...PREF0 }, est = limpiar(null);

  // Audio propio y mínimo: un "toc" de madera para los golpes y clics suaves para la cuenta y el pulso.
  let ctx = null, bus = null, fin = null;
  function audio() {
    if (!ctx) { const AC = raiz.AudioContext || raiz.webkitAudioContext; if (!AC) return null; try { ctx = new AC(); } catch (e) { return null; } }
    try { if (ctx.state === 'suspended') ctx.resume(); } catch (e) { /* nada */ }
    return ctx;
  }
  function parar() {
    if (fin) { clearTimeout(fin); fin = null; }
    if (bus) { try { bus.gain.cancelScheduledValues(0); bus.gain.value = 0; bus.disconnect(); } catch (e) { /* nada */ } bus = null; }
  }
  function sonido(t, tipo, acento) {
    const o = ctx.createOscillator(), g = ctx.createGain(), golpe = tipo === 'golpe';
    o.type = golpe ? 'triangle' : 'sine';
    o.frequency.value = golpe ? 660 : acento ? 1500 : 1000;
    const vol = golpe ? 0.7 : tipo === 'entrada' ? 0.35 : 0.13;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + (golpe ? 0.16 : 0.05));
    o.connect(g); g.connect(bus); o.start(t); o.stop(t + 0.2);
  }
  function reproducir(patron, bpm, pulso, alFinal) {
    parar();
    const c = audio(); if (!c) return false;
    bus = c.createGain(); bus.gain.value = 1; bus.connect(c.destination);
    const h = horario(patron, bpm, pulso), t0 = c.currentTime + 0.12;
    for (const e of h.eventos) sonido(t0 + e.t, e.tipo, e.acento);
    fin = setTimeout(() => { fin = null; if (alFinal) alFinal(); }, (h.duracion + 0.3) * 1000);
    return true;
  }
  addEventListener('visibilitychange', () => { if (document.hidden) parar(); });

  const barra = (izq, centro) => el('div', { className: 'cbarra' }, izq, el('span', { className: 'ctitulo' }, centro));
  const atrasBtn = (texto, titulo = 'Salir') => el('button', { type: 'button', title: titulo, onclick: () => history.back() }, texto);
  const poner = (...hijos) => { caja.replaceChildren(...hijos); caja.scrollTop = 0; };
  const segmentos = s => el('div', { className: 'rt-avance' },
    el('div', { className: 'rt-seg', 'aria-hidden': 'true' }, ...Array.from({ length: s.total }, (_, k) => el('i', { className: k < s.hechas.length ? (s.hechas[k].bien ? 'ok' : 'mal') : k === s.i - 1 ? 'ahora' : '' }))));

  function menu() {
    parar(); vista = 'menu'; ses = null;
    const opcion = (campo, valor, texto) => el('button', {
      type: 'button', 'data-op': campo + ':' + valor, 'aria-pressed': String(pref[campo] === valor),
      onclick: () => { pref[campo] = valor; guardar(PREF, pref); menu(); const b = caja.querySelector(`[data-op="${campo}:${valor}"]`); if (b) b.focus({ preventScroll: true }); }
    }, texto);
    const r = resumen(est);
    poner(
      barra(el('button', { type: 'button', title: 'Volver a Practicar', onclick: () => { vista = 'fuera'; volverFn(); } }, '← Practicar'), 'Dictado rítmico'),
      el('div', { className: 'ccuerpo', 'data-ritmo': '1' },
        el('p', {}, 'Escuchas un compás de cuenta y luego un ritmo. Escríbelo en la cuadrícula: cada cuadro es un golpe posible y los silencios se dejan vacíos. Necesita sonido.'),
        el('div', { className: 'parte' }, el('h3', {}, 'Nivel'),
          el('div', { className: 'tg', rol: 'group', 'aria-label': 'Nivel' }, ...NIVELES.map(n => opcion('nivel', n.id, n.id + ' · ' + n.nombre)))),
        el('div', { className: 'parte' }, el('h3', {}, 'Tempo (pulsaciones por minuto)'),
          el('div', { className: 'tg', rol: 'group', 'aria-label': 'Tempo' }, opcion('bpm', 60, '60'), opcion('bpm', 80, '80'), opcion('bpm', 100, '100'))),
        el('div', { className: 'parte' }, el('h3', {}, 'Pulso suave mientras suena'),
          el('div', { className: 'tg', rol: 'group', 'aria-label': 'Pulso suave' }, opcion('pulso', true, 'Sí'), opcion('pulso', false, 'No'))),
        el('p', {}, el('button', { type: 'button', className: 'primario', id: 'rd-empezar-6', onclick: () => empezar(6) }, 'Empezar · 6'), ' ',
          el('button', { type: 'button', id: 'rd-empezar-10', onclick: () => empezar(10) }, 'Empezar · 10')),
        el('div', { className: 'parte', id: 'rd-progreso' }, el('h3', {}, 'Tu progreso'),
          r.n ? el('p', {}, `${r.n} ritmos · ${Math.round((r.a / r.n) * 100)}% bien`) : el('p', {}, 'Aún no has hecho este ejercicio.'))));
  }

  function empezar(total) {
    ses = { total, i: 0, hechas: [], pendientes: [], previo: null, patron: null, resp: [], fase: 'pregunta', tRevela: 0, repetido: false, res: null };
    siguientePregunta();
  }
  function siguientePregunta() {
    if (ses.i >= ses.total) return resultado();
    const s = siguiente({ nivel: pref.nivel, i: ses.i, pendientes: ses.pendientes, previo: ses.previo });
    ses.patron = s.patron; ses.repetido = s.repetido; ses.previo = s.patron.clave; ses.i++;
    ses.fase = 'pregunta'; ses.res = null; ses.resp = Array(s.patron.celdas.length).fill(0); vista = 'sesion';
    pintar(); escuchar();
  }
  function escuchar() {
    if (!ses || !ses.patron) return;
    const b = document.getElementById('rd-oir');
    const ok = reproducir(ses.patron, pref.bpm, pref.pulso, () => { const x = document.getElementById('rd-oir'); if (x) { x.disabled = false; x.textContent = '▶ Otra vez'; } });
    if (!ok) { const a = document.getElementById('rd-aviso'); if (a) a.textContent = 'Este navegador no puede reproducir sonido.'; return; }
    if (b) { b.disabled = true; b.textContent = 'Sonando…'; }
  }
  function alternar(i) {
    if (!ses || ses.fase !== 'pregunta') return;
    ses.resp[i] = ses.resp[i] ? 0 : 1;
    const b = caja.querySelector(`[data-i="${i}"]`); if (b) b.setAttribute('aria-pressed', String(!!ses.resp[i]));
  }
  function revisar() {
    if (!ses || ses.fase !== 'pregunta') return;
    parar();
    ses.res = comprobar(ses.patron, ses.resp); ses.fase = 'revisado'; ses.tRevela = performance.now();
    ses.hechas.push({ clave: ses.patron.clave, bien: ses.res.bien, repetido: ses.repetido });
    if (!ses.res.bien && !ses.repetido) ses.pendientes.push({ patron: ses.patron, desde: ses.i });
    if (raiz.RepertorioLocal.contarHoy) raiz.RepertorioLocal.contarHoy();
    pintar();
  }
  function avanzar() { if (!ses || ses.fase !== 'revisado' || performance.now() - ses.tRevela < GUARDIA) return; siguientePregunta(); }

  // Un compás de la cuadrícula por fila; cada tiempo lleva su número y tantos cuadros como partes tenga.
  function rejilla(p, celdaFn) {
    const compases = [];
    for (let c = 0; c < p.compases; c++) {
      const tiempos = [];
      for (let t = 0; t < TIEMPOS; t++) {
        const celdas = [];
        for (let s = 0; s < p.porTiempo; s++) celdas.push(celdaFn((c * TIEMPOS + t) * p.porTiempo + s, c, t, s));
        tiempos.push(el('div', { className: 'rd-tiempo' }, el('span', { className: 'rd-num', 'aria-hidden': 'true' }, String(t + 1)), el('div', { className: 'rd-celdas' }, ...celdas)));
      }
      compases.push(el('div', { className: 'rd-compas' + (p.porTiempo === 4 ? ' rd-denso' : '') }, ...tiempos));
    }
    return el('div', { className: 'rd-rejilla' }, ...compases);
  }
  const fija = (celdas, malas) => p => rejilla(p, i => el('span', { className: 'rd-celda rd-fija' + (celdas[i] ? ' golpe' : '') + (malas && malas.includes(i) ? ' mal' : ''), 'aria-hidden': 'true' }));

  function pintar() {
    const p = ses.patron, rev = ses.fase === 'revisado', ultimo = ses.i >= ses.total;
    let cuerpo;
    if (!rev) {
      const entrada = rejilla(p, (i, c, t, s) => el('button', {
        type: 'button', className: 'rd-celda', 'data-i': String(i), 'aria-pressed': String(!!ses.resp[i]),
        'aria-label': `Compás ${c + 1}, tiempo ${t + 1}` + (p.porTiempo > 1 ? `, parte ${s + 1} de ${p.porTiempo}` : ''), onclick: () => alternar(i)
      }));
      cuerpo = [el('p', { className: 'a rc-q' }, ses.repetido ? 'Este lo fallaste antes. Escribe lo que oyes:' : 'Escribe lo que oyes: un cuadro marcado es un golpe.'), entrada,
        el('p', { className: 'a', id: 'rd-aviso', 'aria-live': 'polite' }),
        el('div', { className: 'rt-botones' }, el('button', { type: 'button', id: 'rd-oir', disabled: true, onclick: escuchar }, 'Sonando…'), ' ',
          el('button', { type: 'button', className: 'primario', id: 'rd-comprobar', onclick: revisar }, 'Comprobar'))];
    } else {
      const ok = ses.res.bien, malas = ses.res.fallos;
      cuerpo = [el('div', { className: 'parte rc-res', id: 'rd-res', 'aria-live': 'polite' },
        el('p', { className: 'rc-veredicto ' + (ok ? 'bien' : 'mal'), id: 'rd-veredicto' }, ok ? 'Bien' : malas.length === 1 ? 'Casi: 1 cuadro distinto' : 'No era ese: ' + malas.length + ' cuadros distintos')),
        el('p', { className: 'a' }, 'Lo que escribiste:'), fija(ses.resp, malas)(p),
        ok ? null : [el('p', { className: 'a' }, 'Lo que sonó:'), fija(p.celdas, null)(p)],
        el('div', { className: 'rt-botones' }, el('button', { type: 'button', id: 'rd-oir', onclick: escuchar }, '▶ Oír el correcto'), ' ',
          el('button', { type: 'button', className: 'primario', id: 'rd-sig', onclick: avanzar }, ultimo ? 'Ver resultado' : 'Siguiente'))];
    }
    poner(barra(atrasBtn('← Salir', 'Salir (Esc)'), `${ses.i} / ${ses.total}`), el('div', { className: 'ccuerpo pr-sesion', 'data-ritmo': '1' }, segmentos(ses), ...cuerpo));
    const primero = caja.querySelector(rev ? '#rd-sig' : '.rd-celda'); if (primero) primero.focus({ preventScroll: true });
  }

  function resultado() {
    parar(); vista = 'resultado';
    const h = ses.hechas, a = h.filter(x => x.bien).length, total = ses.total;
    registrar(est, { f: hoy(), nivel: pref.nivel, n: total, a }); guardar(EST, est);
    poner(barra(atrasBtn('← Salir', 'Salir (Esc)'), 'Resultado'),
      el('div', { className: 'ccuerpo pr-sesion', 'data-ritmo': '1' },
        el('h2', { id: 'rd-resultado', tabIndex: -1 }, `${a} de ${total} bien · ${Math.round((a / total) * 100)}%`),
        el('p', {}, a === total ? '¡Perfecto! Ni un fallo.' : a / total >= 0.7 ? 'Muy bien. Los que fallaste volvieron a salir en la sesión.' : 'Cada intento afina el oído. Prueba con más calma, o baja el tempo.'),
        el('p', {}, el('button', { type: 'button', className: 'primario', id: 'rd-repetir', onclick: () => empezar(total) }, 'Repetir'), ' ',
          el('button', { type: 'button', id: 'rd-opciones', onclick: () => menu() }, 'Opciones'))));
    const t = document.getElementById('rd-resultado'); if (t) t.focus({ preventScroll: true });
  }

  api.abrir = (cajaPracticar, volver) => {
    caja = cajaPracticar; volverFn = volver; ses = null;
    const g = leer(PREF) || {};
    pref = { ...PREF0, ...(typeof g === 'object' && !Array.isArray(g) ? g : {}) };
    if (!NIVELES.some(n => n.id === pref.nivel)) pref.nivel = 1;
    if (![60, 80, 100].includes(pref.bpm)) pref.bpm = 80;
    if (typeof pref.pulso !== 'boolean') pref.pulso = true;
    est = limpiar(leer(EST));
    menu(); caja.focus({ preventScroll: true });
  };
  api.atras = () => {
    parar();
    if (vista === 'sesion' || vista === 'resultado') { menu(); return true; }
    return false;
  };
})(typeof window !== 'undefined' ? window : globalThis);

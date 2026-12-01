// Pruebas de la lógica del dictado rítmico (sin pantalla ni audio). Ejecutar: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
await import('../ritmo.js');
const R = globalThis.Ritmo;

const semilla = s => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };

test('crearPatron: largo por nivel, empieza con golpe, ni vacío ni lleno, y evita repetir el anterior', () => {
  const largos = { 1: 8, 2: 8, 3: 16, 4: 16 };
  for (const nivel of [1, 2, 3, 4]) {
    const rng = semilla(nivel * 7); let previo = null;
    for (let i = 0; i < 200; i++) {
      const p = R.crearPatron(nivel, rng, previo), n = largos[nivel], golpes = p.celdas.reduce((s, x) => s + x, 0);
      assert.equal(p.celdas.length, n, `nivel ${nivel}`); assert.equal(p.celdas[0], 1);
      assert.ok(golpes >= Math.ceil(n * 0.4) && golpes <= Math.floor(n * 0.85), `golpes ${golpes}/${n}`);
      assert.notEqual(p.clave, previo); assert.equal(p.clave, p.celdas.join('')); previo = p.clave;
    }
  }
});

test('crearPatron: con un azar extremo igual devuelve un ritmo válido', () => {
  for (const azar of [() => 0, () => 0.999999]) {
    const p = R.crearPatron(3, azar);
    assert.equal(p.celdas.length, 16); assert.equal(p.celdas[0], 1);
  }
});

test('comprobar: acierta si es igual y lista las posiciones distintas', () => {
  const p = { celdas: [1, 0, 1, 1, 0, 0, 1, 0] };
  assert.deepEqual(R.comprobar(p, [1, 0, 1, 1, 0, 0, 1, 0]), { bien: true, fallos: [], celdasBien: 8 });
  const r = R.comprobar(p, [1, 1, 1, 1, 0, 0, 0, 0]);
  assert.equal(r.bien, false); assert.deepEqual(r.fallos, [1, 6]); assert.equal(r.celdasBien, 6);
  assert.equal(R.comprobar(p, null).bien, false, 'sin respuesta no es acierto');
});

test('horario: cuenta de 4 tiempos, pulso opcional y cada golpe en su celda', () => {
  const p = { celdas: [1, 0, 1, 1, 0, 0, 0, 1], porTiempo: 2, compases: 1 };       // corcheas, 120 pulsaciones/min → tiempo 0.5 s, celda 0.25 s
  const h = R.horario(p, 120, true), por = tipo => h.eventos.filter(e => e.tipo === tipo);
  assert.deepEqual(por('entrada').map(e => e.t), [0, 0.5, 1, 1.5]);
  assert.deepEqual(por('golpe').map(e => e.t), [2, 2.5, 2.75, 3.75]);
  assert.equal(por('pulso').length, 4); assert.equal(por('pulso').filter(e => e.acento).length, 1);
  assert.equal(h.duracion, 4);
  assert.equal(R.horario(p, 120, false).eventos.filter(e => e.tipo === 'pulso').length, 0);
  const ord = h.eventos.map(e => e.t); assert.deepEqual(ord, [...ord].sort((a, b) => a - b));
});

test('siguiente: lo fallado vuelve 3 preguntas después, una sola vez', () => {
  const ses = { nivel: 1, i: 2, pendientes: [], previo: null };
  const fallado = R.crearPatron(1, semilla(3));
  ses.pendientes.push({ patron: fallado, desde: 2 });
  for (const i of [3, 4]) { ses.i = i; assert.equal(R.siguiente(ses, semilla(i)).repetido, false, `i=${i}`); }
  ses.i = 5; const s = R.siguiente(ses, semilla(9));
  assert.equal(s.repetido, true); assert.equal(s.patron.clave, fallado.clave);
  ses.i = 6; assert.equal(R.siguiente(ses, semilla(1)).repetido, false, 'ya no vuelve');
});

test('estadísticas: limpiar descarta lo raro, registrar acota y resumen suma por nivel', () => {
  const est = R.limpiar({ sesiones: [{ f: '2026-11-01', nivel: 1, n: 6, a: 5 }, { f: 'x', nivel: 1, n: 6, a: 5 }, { f: '2026-11-02', nivel: 9, n: 6, a: 5 }, { f: '2026-11-03', nivel: 2, n: 6, a: 7 }, null] });
  assert.equal(est.sesiones.length, 1);
  assert.deepEqual(R.limpiar('basura'), { sesiones: [] });
  for (let i = 0; i < 130; i++) R.registrar(est, { f: '2026-11-04', nivel: 2, n: 10, a: 8 });
  assert.equal(est.sesiones.length, 120);
  const r = R.resumen({ sesiones: [{ f: '2026-11-01', nivel: 1, n: 6, a: 5 }, { f: '2026-11-02', nivel: 1, n: 10, a: 9 }, { f: '2026-11-03', nivel: 2, n: 6, a: 3 }] });
  assert.equal(r.n, 22); assert.equal(r.a, 17); assert.deepEqual(r.por[1], { n: 16, a: 14 });
});

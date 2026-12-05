// Análisis de las progresiones de tus canciones (sin pantalla: se prueba en Node, test/analisis-prueba.mjs):
//  - relacionadas(): qué otras canciones comparten la misma progresión (en números romanos, sin importar el tono)
// Usa romanos.js (el mismo cálculo de números romanos que ves en la canción).
(function (raiz) {
  'use strict';
  const R = raiz.Romanos;
  const clase = R.clase;
  const esc = s => String(s == null ? '' : s);

  // ---------- fichas: grado + calidad de cada acorde (sin extensiones ni bajo) ----------
  function ficha(acorde, tono) {
    const r = R.romano(acorde, tono);
    if (!r) return null;
    const base = r.split('/')[0];
    const m = /^([♭♯]*)([ivIV]+)(°|ø|\+)?/.exec(base);
    if (!m) return null;
    const cal = m[3] === 'ø' ? '°' : (m[3] || '');
    return { f: m[1] + m[2] + cal, romano: r, acorde, extension: base.slice(m[0].length), bajo: r.includes('/') };
  }
  function fichasDeParte(parte, tonoCancion) {
    const tono = (parte && parte.tono) || tonoCancion;
    if (!parte || !parte.prog || !tono) return [];
    const out = [];
    for (const a of R.compases(parte.prog).flat()) { const f = ficha(a, tono); if (f) out.push(f); }
    return out;
  }
  const colapsar = fs => fs.filter((x, i) => i === 0 || x.f !== fs[i - 1].f);
  // Si la secuencia es un bloque que se repite (G D Em C G D Em C), se queda con el bloque.
  function periodo(arr) {
    const n = arr.length;
    for (let p = 1; p <= n / 2; p++) if (n % p === 0 && arr.every((x, i) => x === arr[i % p])) return arr.slice(0, p);
    return arr;
  }
  const firmaDe = fs => periodo(colapsar(fs).map(x => x.f));
  function minRot(arr) {
    let mejor = null;
    for (let i = 0; i < arr.length; i++) { const k = arr.slice(i).concat(arr.slice(0, i)).join('\u0001'); if (mejor === null || k < mejor) mejor = k; }
    return mejor;
  }
  const iguales = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  // 'igual' = misma secuencia; 'ciclo' = mismo ciclo empezando en otro acorde (solo ciclos de 4 a 8 acordes). Hace falta tener al menos 3 acordes distintos de recorrido.
  function relacion(a, b) {
    if (a.length < 3 || b.length < 3 || new Set(a).size < 2 || new Set(b).size < 2) return null;
    if (iguales(a, b)) return 'igual';
    if (a.length === b.length && a.length >= 4 && a.length <= 8 && minRot(a) === minRot(b)) return 'ciclo';
    return null;
  }

  // ---------- canciones con la misma progresión ----------
  const cache = new WeakMap();
  function partesFirmadas(c) {
    if (!c || typeof c !== 'object') return [];
    let v = cache.get(c);
    if (!v) {
      v = [];
      (Array.isArray(c.partes) ? c.partes : []).forEach((p, k) => {
        const fs = fichasDeParte(p, c.tono), firma = firmaDe(fs);
        if (firma.length >= 3) v.push({ nombre: (p.nombre || 'Parte ' + (k + 1)), firma, acordes: periodo(colapsar(fs).map(x => x.acorde)) });
      });
      cache.set(c, v);
    }
    return v;
  }
  function relacionadas(actual, canciones) {
    const mias = partesFirmadas(actual), out = [];
    if (!mias.length) return out;
    for (const c of Array.isArray(canciones) ? canciones : []) {
      if (!c || c === actual || c.borrada) continue;
      const hechas = new Map();
      for (const q of partesFirmadas(c)) for (const p of mias) {
        const tipo = relacion(p.firma, q.firma);
        if (!tipo) continue;
        const k = p.nombre + '\u0001' + q.nombre, previa = hechas.get(k);
        if (!previa || (previa.tipo === 'ciclo' && tipo === 'igual')) hechas.set(k, { tipo, mia: p.nombre, suya: q.nombre, romanos: q.firma.join(' '), acordes: q.acordes.join(' ') });
      }
      if (hechas.size) {
        const coincidencias = [...hechas.values()];
        out.push({ c, coincidencias, tipo: coincidencias.some(m => m.tipo === 'igual') ? 'igual' : 'ciclo' });
      }
    }
    return out.sort((a, b) => (a.tipo === b.tipo ? 0 : a.tipo === 'igual' ? -1 : 1) || b.coincidencias.length - a.coincidencias.length || esc(a.c.titulo).localeCompare(esc(b.c.titulo), 'es'));
  }

  // ---------- tonalidad: ¿los acordes caben en el tono escrito? ----------
  // Cuenta cuántos acordes son de la escala de cada tono (mayor o menor, con la V mayor de la armónica). Si el tono escrito encaja
  // bastante peor que otro, lo sugiere; si empatan (relativo mayor/menor) no dice nada. Solo mira partes sin tono propio.
  const TRIADAS = {
    M: [[0, 'M'], [2, 'm'], [4, 'm'], [5, 'M'], [7, 'M'], [9, 'm'], [11, 'd']],
    m: [[0, 'm'], [2, 'd'], [3, 'M'], [5, 'm'], [7, 'm'], [7, 'M'], [8, 'M'], [10, 'M'], [11, 'd']]
  };
  const NOM_M = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  const NOM_m = ['Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'Abm', 'Am', 'Bbm', 'Bm'];
  // Un nombre de acorde de verdad (así "[Coro]" o "Intro" de la letra no cuentan como acordes).
  const ACORDE_VALIDO = /^[A-G][#♯b♭]?(?:maj|min|dim|aug|sus|add|alt|M|m|o|ø|°|\+|-|\d|[#♯b♭]|[(),])*(?:\/[A-G][#♯b♭]?)?$/;
  function acordeBasico(a) {
    const n = R.nota(String(a).split('/')[0]); if (!n) return null;
    const q = String(a).split('/')[0].slice(n.largo);
    const cal = /^(dim|o|°|m7b5|m7♭5|min7b5|ø)/.test(q) ? 'd' : /^(sus)/.test(q) ? '*' : /^(min|m|-)(?!aj)/.test(q) ? 'm' : 'M';
    return { pc: R.clase(n), cal, alt: n.alt };
  }
  const encaja = (c, pc, menor) => TRIADAS[menor ? 'm' : 'M'].some(([g, q]) => (pc + g) % 12 === c.pc && (c.cal === '*' || q === c.cal));
  function sugerirTono(cancion) {
    if (!cancion || !cancion.tono || !Array.isArray(cancion.partes)) return null;
    const n0 = R.nota(cancion.tono); if (!n0) return null;
    const elegido = { pc: R.clase(n0), menor: cancion.tono.slice(n0.largo).startsWith('m') };
    // Acordes de las partes sin tono propio; si ahí hay pocos (o ninguno), los de la letra con acordes entre corchetes ([Am]Cuando salga…).
    const validos = ts => ts.filter(t => ACORDE_VALIDO.test(t)).map(acordeBasico).filter(Boolean);
    let cs = validos(cancion.partes.filter(p => p && p.prog && !p.tono).flatMap(p => R.compases(p.prog).flat()));
    if (cs.length < 4 && typeof cancion.letra === 'string') cs = validos([...cancion.letra.matchAll(/\[([^\[\]\n]{1,24})\]/g)].map(m => m[1].trim()));
    if (cs.length < 4) return null;
    const base = (pc, menor) => cs.filter(c => encaja(c, pc, menor)).length / cs.length;
    const tonica = (c, pc, menor) => c && c.pc === pc && (c.cal === '*' || c.cal === (menor ? 'm' : 'M')) ? 0.05 : 0;
    const s0 = base(elegido.pc, elegido.menor);
    let mejor = null;
    for (const menor of [false, true]) for (let pc = 0; pc < 12; pc++) {
      const b = base(pc, menor), total = b + tonica(cs[0], pc, menor) + tonica(cs[cs.length - 1], pc, menor);
      if (!mejor || total > mejor.total + 1e-9 || (total > mejor.total - 1e-9 && pc === elegido.pc && menor === elegido.menor)) mejor = { pc, menor, b, total };
    }
    const bemoles = cs.filter(c => c.alt < 0).length, sostenidos = cs.filter(c => c.alt > 0).length;
    const nombre = (pc, menor) => (pc === 1 && sostenidos > bemoles ? 'C#' + (menor ? 'm' : '') : (menor ? NOM_m : NOM_M)[pc]);
    if (mejor.b - s0 >= 0.2 && (mejor.pc !== elegido.pc || mejor.menor !== elegido.menor))
      return { tono: nombre(mejor.pc, mejor.menor), motivo: 'tono', encajan: Math.round(mejor.b * cs.length), total: cs.length };
    // Mismo tono, escrito con la otra grafía (Do♯ y Re♭ suenan igual): se sugiere la que usan los acordes.
    if (elegido.pc === 1 && (sostenidos !== bemoles)) {
      const quiere = nombre(1, elegido.menor);
      const escrito = cancion.tono.replace('♯', '#').replace('♭', 'b');
      if (quiere !== escrito && (sostenidos > bemoles) === quiere.includes('#')) return { tono: quiere, motivo: 'grafia', encajan: cs.length, total: cs.length };
    }
    return null;
  }

  raiz.Analisis = { sugerirTono, ficha, fichasDeParte, firmaDe, periodo, minRot, relacion, relacionadas };
})(typeof window !== 'undefined' ? window : globalThis);

/* =====================================================================
   Punto 10 Fútbol Tenis — pagos de los equipos (solo panel de administración)
   Los pagos se guardan en un repositorio PRIVADO; la página pública nunca los carga.
   ===================================================================== */
(function () {
  'use strict';
  const P = window.P10;

  /* ---------- utilidades ---------- */
  const METODOS = { efectivo: 'Efectivo', transferencia: 'Transferencia' };
  const nombreMetodo = m => METODOS[m] || '—';
  const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

  function fmtMoneda(n) {
    const v = Math.round((Number(n) || 0) * 100) / 100;
    const abs = Math.abs(v).toLocaleString('es-MX', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 });
    return `${v < 0 ? '-' : ''}$${abs}`;
  }
  const fechaRe = /^\d{4}-\d{2}-\d{2}$/;

  /* ---------- modelo ---------- */
  // { version, actualizado, borrados: [ids], torneos: { [torneoId]: { costoPartido, cobrarWO, cobrarLiguilla, ts,
  //   equipos: { [equipoId]: { movimientos: [{ id, tipo: 'abono'|'cargo', fecha, monto, partidoId, nota, creado }] } } } } }
  const vacio = () => ({ version: 1, actualizado: null, borrados: [], torneos: {} });

  function normalizar(d) {
    d = d && typeof d === 'object' ? d : {};
    const out = vacio();
    out.actualizado = d.actualizado || null;
    out.borrados = Array.isArray(d.borrados) ? [...new Set(d.borrados.map(String))] : [];
    const ts = d.torneos && typeof d.torneos === 'object' ? d.torneos : {};
    Object.keys(ts).forEach(tid => {
      const t = ts[tid] || {};
      const o = { costoPartido: Math.max(0, Math.round(P.num(t.costoPartido))), cobrarWO: t.cobrarWO !== false,
        cobrarLiguilla: t.cobrarLiguilla !== false, ts: t.ts || null, equipos: {} };
      const eqs = t.equipos && typeof t.equipos === 'object' ? t.equipos : {};
      Object.keys(eqs).forEach(eid => {
        const movs = eqs[eid] && Array.isArray(eqs[eid].movimientos) ? eqs[eid].movimientos : [];
        o.equipos[eid] = {
          movimientos: movs.filter(m => m && typeof m === 'object').map(m => ({
            id: String(m.id || P.uid()),
            tipo: m.tipo === 'cargo' ? 'cargo' : 'abono',
            fecha: fechaRe.test(m.fecha || '') ? m.fecha : '',
            monto: Math.max(0, Math.round(P.num(m.monto) * 100) / 100),
            partidoId: String(m.partidoId || ''),
            metodo: m.metodo === 'transferencia' || m.metodo === 'efectivo' ? m.metodo : '',
            nota: String(m.nota || '').slice(0, 120),
            creado: m.creado || null
          })).filter(m => m.monto > 0)
        };
      });
      out.torneos[tid] = o;
    });
    return out;
  }

  function torneo(pagos, tid) {
    if (!pagos.torneos[tid]) pagos.torneos[tid] = { costoPartido: 0, cobrarWO: true, cobrarLiguilla: true, ts: null, equipos: {} };
    return pagos.torneos[tid];
  }
  function equipo(pt, eid) {
    if (!pt.equipos[eid]) pt.equipos[eid] = { movimientos: [] };
    return pt.equipos[eid];
  }

  /** Junta dos versiones (por ejemplo, la tuya y la de otro administrador) sin perder abonos de ninguna. */
  function mezclar(a, b) {
    a = normalizar(a); b = normalizar(b);
    const out = vacio();
    out.borrados = [...new Set([...a.borrados, ...b.borrados])];
    const fuera = new Set(out.borrados);
    new Set([...Object.keys(a.torneos), ...Object.keys(b.torneos)]).forEach(tid => {
      const ta = a.torneos[tid], tb = b.torneos[tid];
      const base = !ta ? tb : !tb ? ta : (String(tb.ts || '') > String(ta.ts || '') ? tb : ta);
      const o = { costoPartido: base.costoPartido, cobrarWO: base.cobrarWO, cobrarLiguilla: base.cobrarLiguilla, ts: base.ts, equipos: {} };
      const ids = new Set([...Object.keys((ta && ta.equipos) || {}), ...Object.keys((tb && tb.equipos) || {})]);
      ids.forEach(eid => {
        const mapa = new Map();
        [...((ta && ta.equipos[eid] && ta.equipos[eid].movimientos) || []),
         ...((tb && tb.equipos[eid] && tb.equipos[eid].movimientos) || [])]
          .forEach(m => { if (!fuera.has(m.id)) mapa.set(m.id, m); });
        o.equipos[eid] = { movimientos: [...mapa.values()] };
      });
      out.torneos[tid] = o;
    });
    out.actualizado = [a.actualizado, b.actualizado].filter(Boolean).sort().pop() || null;
    return out;
  }

  /* ---------- estado de cuenta ---------- */
  const porFecha = (x, y) => (x.fecha || '9999').localeCompare(y.fecha || '9999');

  /** Partidos del equipo en el rol y en la liguilla, por fecha y hora. */
  function juegosDe(t, eid) {
    const out = [];
    t.partidos.forEach(p => {
      if (!p.local || !p.visita || p.local === p.visita || (p.local !== eid && p.visita !== eid)) return;
      out.push({ id: p.id, local: p.local, visita: p.visita, fecha: p.fecha, hora: p.hora, estado: p.estado, r: P.resultado(p, t.reglas), fase: '' });
    });
    const lg = P.liguilla(t);
    if (lg) lg.rondas.forEach(rd => rd.partidos.forEach(x => {
      if (x.pase || !x.local || !x.visita || x.local === x.visita || (x.local !== eid && x.visita !== eid)) return;
      out.push({ id: x.m.id, local: x.local, visita: x.visita, fecha: x.m.fecha, hora: x.m.hora, estado: x.m.estado, r: x.res,
        fase: rd.nombre === 'Semifinales' ? 'Semifinal' : rd.nombre });
    }));
    return out.sort((a, b) => (a.fecha || '9999').localeCompare(b.fecha || '9999') || (a.hora || '99').localeCompare(b.hora || '99'));
  }

  /** Cargos (partidos con resultado × costo + cargos extra), abonos y saldo de un equipo.
      Un partido se cobra en cuanto tiene resultado (jugado o defoul); los programados se muestran aparte, sin cobrar. */
  function cuenta(t, pt, e) {
    const costo = pt.costoPartido;
    const cargos = [], programados = [];
    juegosDe(t, e.id).forEach(p => {
      const r = p.r;
      const rival = P.equipoPorId(t, p.local === e.id ? p.visita : p.local);
      const concepto = `vs ${rival ? rival.nombre : 'rival'}${p.fase ? ` · ${p.fase}` : ''}`;
      if (!r.contado) {
        programados.push({ id: p.id, fecha: p.fecha, hora: p.hora, rival: rival ? rival.nombre : 'Rival', concepto, fase: p.fase,
          resultado: p.estado === 'pospuesto' ? 'Pospuesto' : 'Por jugar' });
        return;
      }
      if (r.wo && !pt.cobrarWO) return;
      if (p.fase && pt.cobrarLiguilla === false) return;
      const gano = (r.ganador === 'local') === (p.local === e.id);
      const mis = p.local === e.id ? r.sl : r.sv, suyos = p.local === e.id ? r.sv : r.sl;
      cargos.push({
        id: p.id, tipo: 'partido', fecha: p.fecha, monto: costo, jugado: true, fase: p.fase,
        rival: rival ? rival.nombre : 'Rival', concepto, resultado: `${gano ? 'Ganó' : 'Perdió'} ${mis}-${suyos}${r.wo ? ' (Defoul)' : ''}`
      });
    });
    const partidos = cargos.length;
    const jugados = partidos;
    const movs = (pt.equipos[e.id] && pt.equipos[e.id].movimientos) || [];
    movs.filter(m => m.tipo === 'cargo').forEach(m =>
      cargos.push({ id: m.id, tipo: 'extra', fecha: m.fecha, monto: m.monto, concepto: m.nota || 'Cargo extra', mov: m }));
    cargos.sort(porFecha);
    const abonos = movs.filter(m => m.tipo === 'abono').sort(porFecha);

    // Reparto de lo abonado: primero al partido que se indicó; lo que sobra (o el pago del día)
    // va a lo más antiguo pendiente, y si ya no debe nada queda a favor para los próximos partidos
    const pagado = new Map(cargos.map(c => [c.id, 0]));
    let bolsa = 0;
    abonos.forEach(a => {
      const c = a.partidoId ? cargos.find(x => x.id === a.partidoId) : null;
      if (c) {
        const usa = Math.max(0, Math.min(c.monto - pagado.get(c.id), a.monto));
        pagado.set(c.id, pagado.get(c.id) + usa);
        bolsa += a.monto - usa;
      } else bolsa += a.monto;
    });
    cargos.forEach(c => {
      const usa = Math.max(0, Math.min(c.monto - pagado.get(c.id), bolsa));
      pagado.set(c.id, pagado.get(c.id) + usa);
      bolsa -= usa;
    });
    cargos.forEach(c => {
      c.pagado = pagado.get(c.id);
      c.estado = c.monto <= 0 ? 'sin-costo' : c.pagado >= c.monto ? 'pagado' : c.pagado > 0 ? 'parcial' : 'pendiente';
    });

    const totalCargos = cargos.reduce((s, c) => s + c.monto, 0);
    const totalAbonos = abonos.reduce((s, a) => s + a.monto, 0);
    const extras = cargos.filter(c => c.tipo === 'extra');
    const saldo = Math.round((totalCargos - totalAbonos) * 100) / 100;
    const aFavor = Math.max(0, -saldo);
    const partidosPagados = cargos.filter(c => c.tipo === 'partido' && c.estado === 'pagado').length;
    return {
      costo, partidos, jugados, porJugar: programados.length, programados, cargos, abonos, extras,
      montoPartidos: partidos * costo,
      montoExtras: extras.reduce((s, c) => s + c.monto, 0),
      partidosPagados,
      partidosPorPagar: cargos.filter(c => c.tipo === 'partido' && (c.estado === 'pendiente' || c.estado === 'parcial')).length,
      totalCargos, totalAbonos, saldo, aFavor,
      // con el saldo a favor, cuántos partidos más tiene cubiertos
      partidosAdelantados: costo > 0 ? Math.floor(aFavor / costo) : 0
    };
  }

  /** Qué pasará con un abono antes de registrarlo (para avisar si paga de más). */
  function notaAbono(saldo, falta, monto, ligado) {
    monto = Math.round((Number(monto) || 0) * 100) / 100;
    if (!(monto > 0)) return '';
    const despues = Math.round((saldo - monto) * 100) / 100;
    if (despues < 0) {
      return saldo > 0
        ? `Cubre todo lo que debe (${fmtMoneda(saldo)}) y le quedan ${fmtMoneda(-despues)} a favor para sus próximos partidos.`
        : `Le quedan ${fmtMoneda(-despues)} a favor para sus próximos partidos.`;
    }
    if (ligado && monto > falta) {
      return falta > 0
        ? `Cubre este partido y los ${fmtMoneda(monto - falta)} de más se abonan a lo pendiente. Después debe ${fmtMoneda(despues)}.`
        : `Ese partido ya está pagado: el abono se aplica a lo pendiente. Después debe ${fmtMoneda(despues)}.`;
    }
    return despues > 0 ? `Después de este abono debe ${fmtMoneda(despues)}.` : 'Con este abono queda al corriente.';
  }

  /* ---------- imagen para WhatsApp ---------- */
  function cargarImg(src) {
    return new Promise(res => {
      if (!src) { res(null); return; }
      const i = new Image();
      if (!src.startsWith('data:')) i.crossOrigin = 'anonymous';
      i.onload = () => res(i);
      i.onerror = () => res(null);
      i.src = src;
    });
  }
  async function imagenRepo(ruta) {
    if (!ruta) return null;
    let img = await cargarImg(P.cacheImg[ruta] || ruta);
    if (!img && !ruta.startsWith('data:')) {
      const r = P.detectarRepo();
      if (r.owner && r.repo) img = await cargarImg(`https://raw.githubusercontent.com/${r.owner}/${r.repo}/${r.branch || 'main'}/${ruta}`);
    }
    return img;
  }

  function rect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
    else { ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  }
  function lineas(ctx, texto, ancho) {
    const out = [];
    let actual = '';
    String(texto).split(/\s+/).filter(Boolean).forEach(pal => {
      const prueba = actual ? `${actual} ${pal}` : pal;
      if (ctx.measureText(prueba).width > ancho && actual) { out.push(actual); actual = pal; } else actual = prueba;
    });
    if (actual) out.push(actual);
    return out;
  }

  const C = {
    fondo: '#030a22', panel: 'rgba(18, 44, 120, .55)', borde: 'rgba(110, 160, 255, .35)',
    texto: '#eef3ff', suave: '#a3b4dc', tenue: '#7184b4',
    oro: '#ffc83a', verde: '#3ff06a', rojo: '#ff6b78', azul: '#4a90ff'
  };
  const DISPLAY = '"Barlow Condensed", "Arial Narrow", sans-serif';
  const BODY = '"Barlow", "Segoe UI", sans-serif';

  /** Dibuja el estado de cuenta y devuelve un PNG (Blob). */
  async function generarImagen(d) {
    try {
      await Promise.all([
        document.fonts.load(`italic 800 60px ${DISPLAY}`), document.fonts.load(`700 30px ${DISPLAY}`),
        document.fonts.load(`600 28px ${BODY}`), document.fonts.load(`400 28px ${BODY}`)
      ]);
    } catch (e) { /* se usan fuentes del sistema */ }
    const [logo, logoEq] = await Promise.all([cargarImg('assets/logo.webp'), imagenRepo(d.equipo.logo)]);

    const W = 1080, M = 64, IW = W - M * 2;
    const lienzo = document.createElement('canvas');
    lienzo.width = W; lienzo.height = 4200;
    const ctx = lienzo.getContext('2d');
    ctx.textBaseline = 'alphabetic';
    let y = 56;

    // Encabezado
    if (logo) { const h = 170, w = logo.width * (h / logo.height); ctx.drawImage(logo, M - 8, y, w, h); }
    ctx.textAlign = 'right';
    ctx.fillStyle = C.oro; ctx.font = `italic 800 58px ${DISPLAY}`;
    ctx.fillText('ESTADO DE CUENTA', W - M, y + 62);
    ctx.fillStyle = C.texto; ctx.font = `700 36px ${DISPLAY}`;
    ctx.fillText(d.torneo.toUpperCase(), W - M, y + 110);
    ctx.fillStyle = C.suave; ctx.font = `400 28px ${BODY}`;
    ctx.fillText(`Al ${d.fechaLarga}`, W - M, y + 152);
    ctx.textAlign = 'left';
    y += 210;

    // Equipo
    const bx = M + 70, by = y + 70;
    ctx.save();
    ctx.beginPath(); ctx.arc(bx, by, 66, 0, Math.PI * 2); ctx.closePath();
    ctx.fillStyle = logoEq ? '#ffffff' : '#1f55e0'; ctx.fill();
    ctx.clip();
    if (logoEq) {
      const k = Math.min(124 / logoEq.width, 124 / logoEq.height);
      ctx.drawImage(logoEq, bx - logoEq.width * k / 2, by - logoEq.height * k / 2, logoEq.width * k, logoEq.height * k);
    } else {
      ctx.fillStyle = '#fff'; ctx.font = `italic 800 56px ${DISPLAY}`; ctx.textAlign = 'center';
      ctx.fillText(P.iniciales(d.equipo.nombre), bx, by + 20); ctx.textAlign = 'left';
    }
    ctx.restore();
    ctx.lineWidth = 5; ctx.strokeStyle = C.oro; ctx.beginPath(); ctx.arc(bx, by, 68, 0, Math.PI * 2); ctx.stroke();

    ctx.font = `italic 800 66px ${DISPLAY}`;
    const nom = lineas(ctx, d.equipo.nombre.toUpperCase(), IW - 180).slice(0, 2);
    const nomY = by - (nom.length - 1) * 33 + 22;
    ctx.fillStyle = C.texto;
    nom.forEach((l, i) => ctx.fillText(l, M + 172, nomY + i * 66));
    y += 196;

    // Integrantes
    ctx.fillStyle = C.verde; ctx.font = `700 30px ${DISPLAY}`;
    ctx.fillText('INTEGRANTES', M, y); y += 42;
    ctx.fillStyle = C.texto; ctx.font = `400 30px ${BODY}`;
    const integrantes = d.equipo.jugadores.length ? d.equipo.jugadores.map(j => j.nombre).join('  ·  ') : 'Sin jugadores registrados';
    lineas(ctx, integrantes, IW).slice(0, 4).forEach(l => { ctx.fillText(l, M, y); y += 40; });
    y += 22;

    // Partidos y cargos
    const c = d.cuenta;
    ctx.fillStyle = C.verde; ctx.font = `700 30px ${DISPLAY}`;
    ctx.fillText(`PARTIDOS JUGADOS: ${c.jugados}`, M, y);
    ctx.textAlign = 'right'; ctx.fillStyle = C.suave; ctx.font = `400 26px ${BODY}`;
    ctx.fillText(`${fmtMoneda(c.costo)} por partido`, W - M, y); ctx.textAlign = 'left';
    y += 20;
    const filas = c.cargos.slice(-12);
    const alto = 58, panelH = Math.max(1, filas.length) * alto + 24 + (c.cargos.length > filas.length ? 44 : 0);
    rect(ctx, M, y, IW, panelH, 22); ctx.fillStyle = C.panel; ctx.fill(); ctx.strokeStyle = C.borde; ctx.lineWidth = 2; ctx.stroke();
    let fy = y + 12;
    if (c.cargos.length > filas.length) {
      ctx.fillStyle = C.tenue; ctx.font = `400 24px ${BODY}`;
      ctx.fillText(`… y ${c.cargos.length - filas.length} cargos anteriores`, M + 28, fy + 32); fy += 44;
    }
    if (!filas.length) {
      ctx.fillStyle = C.suave; ctx.font = `400 28px ${BODY}`;
      ctx.fillText(c.programados.length ? 'Todavía no juega: no hay nada que cobrar.' : 'Todavía no tiene partidos.', M + 28, fy + 38);
    }
    filas.forEach((f, i) => {
      const cy = fy + i * alto + 38;
      ctx.fillStyle = C.suave; ctx.font = `600 26px ${BODY}`;
      ctx.fillText(f.fecha ? P.capital(P.fmtFecha(f.fecha)) : 'Sin fecha', M + 28, cy);
      // los partidos programados que aún no se juegan llevan la marca "por jugar"
      const marca = f.tipo === 'partido' && !f.jugado ? ` · ${f.resultado.toLowerCase()}` : '';
      ctx.font = `400 24px ${BODY}`;
      const anchoMarca = marca ? ctx.measureText(marca).width : 0;
      ctx.fillStyle = C.texto; ctx.font = `600 28px ${BODY}`;
      let concepto = f.concepto;
      while (ctx.measureText(concepto).width > 420 - anchoMarca && concepto.length > 4) concepto = concepto.slice(0, -2) + '…';
      ctx.fillText(concepto, M + 230, cy);
      if (marca) {
        const x = M + 230 + ctx.measureText(concepto).width;
        ctx.fillStyle = C.azul; ctx.font = `400 24px ${BODY}`; ctx.fillText(marca, x, cy);
      }
      ctx.textAlign = 'right';
      ctx.fillStyle = C.texto; ctx.font = `600 28px ${BODY}`; ctx.fillText(fmtMoneda(f.monto), M + IW - 190, cy);
      const etiqueta = { pagado: 'PAGADO', parcial: 'PARCIAL', pendiente: 'PENDIENTE', 'sin-costo': '—' }[f.estado];
      ctx.fillStyle = { pagado: C.verde, parcial: C.oro, pendiente: C.rojo, 'sin-costo': C.tenue }[f.estado];
      ctx.font = `700 26px ${DISPLAY}`;
      ctx.fillText(etiqueta, M + IW - 28, cy);
      ctx.textAlign = 'left';
      if (i < filas.length - 1) { ctx.fillStyle = 'rgba(110,155,255,.12)'; ctx.fillRect(M + 24, cy + 18, IW - 48, 1); }
    });
    y += panelH + 40;

    // Partidos programados: se muestran, pero no se cobran hasta que tengan resultado
    if (c.programados.length) {
      ctx.fillStyle = C.verde; ctx.font = `700 30px ${DISPLAY}`;
      ctx.fillText(`PARTIDOS PROGRAMADOS: ${c.programados.length}`, M, y);
      ctx.textAlign = 'right'; ctx.fillStyle = C.suave; ctx.font = `400 26px ${BODY}`;
      ctx.fillText('Se cobran al jugarse', W - M, y); ctx.textAlign = 'left';
      y += 20;
      const prox = c.programados.slice(0, 10), masP = c.programados.length - prox.length;
      const panelP = prox.length * alto + 24 + (masP ? 44 : 0);
      rect(ctx, M, y, IW, panelP, 22); ctx.fillStyle = 'rgba(31, 99, 255, .14)'; ctx.fill(); ctx.strokeStyle = C.borde; ctx.lineWidth = 2; ctx.stroke();
      prox.forEach((f, i) => {
        const cy = y + 12 + i * alto + 38;
        ctx.fillStyle = C.suave; ctx.font = `600 26px ${BODY}`;
        ctx.fillText(f.fecha ? P.capital(P.fmtFecha(f.fecha)) : 'Sin fecha', M + 28, cy);
        ctx.fillStyle = C.texto; ctx.font = `600 28px ${BODY}`;
        let concepto = f.concepto;
        while (ctx.measureText(concepto).width > 470 && concepto.length > 4) concepto = concepto.slice(0, -2) + '…';
        ctx.fillText(concepto, M + 230, cy);
        ctx.textAlign = 'right'; ctx.fillStyle = C.azul; ctx.font = `700 26px ${DISPLAY}`;
        const cuando = f.resultado === 'Pospuesto' ? 'POSPUESTO' : f.hora ? P.fmtHora(f.hora).toUpperCase() : 'POR JUGAR';
        ctx.fillText(cuando, M + IW - 28, cy); ctx.textAlign = 'left';
        if (i < prox.length - 1) { ctx.fillStyle = 'rgba(110,155,255,.12)'; ctx.fillRect(M + 24, cy + 18, IW - 48, 1); }
      });
      if (masP) {
        ctx.fillStyle = C.tenue; ctx.font = `400 24px ${BODY}`;
        ctx.fillText(`… y ${masP} partidos más`, M + 28, y + 12 + prox.length * alto + 32);
      }
      y += panelP + 40;
    }

    // Abonos: todos, en renglones
    ctx.fillStyle = C.verde; ctx.font = `700 30px ${DISPLAY}`;
    ctx.fillText(`ABONOS: ${c.abonos.length}`, M, y);
    y += 20;
    const abonosFilas = c.abonos.slice(-40);
    const altoA = 58, extraA = c.abonos.length > abonosFilas.length ? 44 : 0;
    const panelA = Math.max(1, abonosFilas.length) * altoA + 24 + extraA;
    rect(ctx, M, y, IW, panelA, 22); ctx.fillStyle = C.panel; ctx.fill(); ctx.strokeStyle = C.borde; ctx.lineWidth = 2; ctx.stroke();
    let ay = y + 12;
    if (extraA) {
      ctx.fillStyle = C.tenue; ctx.font = `400 24px ${BODY}`;
      ctx.fillText(`… y ${c.abonos.length - abonosFilas.length} abonos anteriores`, M + 28, ay + 32); ay += 44;
    }
    if (!abonosFilas.length) {
      ctx.fillStyle = C.suave; ctx.font = `400 28px ${BODY}`;
      ctx.fillText('Todavía no hay abonos.', M + 28, ay + 38);
    }
    abonosFilas.forEach((a, i) => {
      const cy = ay + i * altoA + 38;
      ctx.fillStyle = C.suave; ctx.font = `600 26px ${BODY}`;
      ctx.fillText(a.fecha ? P.capital(P.fmtFecha(a.fecha)) : 'Sin fecha', M + 28, cy);
      ctx.fillStyle = C.suave; ctx.font = `400 26px ${BODY}`;
      ctx.fillText(nombreMetodo(a.metodo), M + 230, cy);
      const cargo = a.partidoId ? (c.cargos.find(x => x.id === a.partidoId) || c.programados.find(x => x.id === a.partidoId)) : null;
      let destino = cargo ? cargo.concepto : 'Pago del día';
      ctx.fillStyle = C.texto; ctx.font = `600 26px ${BODY}`;
      while (ctx.measureText(destino).width > 330 && destino.length > 4) destino = destino.slice(0, -2) + '…';
      ctx.fillText(destino, M + 420, cy);
      ctx.textAlign = 'right'; ctx.fillStyle = C.verde; ctx.font = `700 28px ${BODY}`;
      ctx.fillText(fmtMoneda(a.monto), M + IW - 28, cy);
      ctx.textAlign = 'left';
      if (i < abonosFilas.length - 1) { ctx.fillStyle = 'rgba(110,155,255,.12)'; ctx.fillRect(M + 24, cy + 18, IW - 48, 1); }
    });
    y += panelA + 40;

    // Resumen (discreto: el saldo es un renglón más)
    const renglones = [[`Cargos · ${plural(c.partidos, 'partido jugado', 'partidos jugados')}`, fmtMoneda(c.montoPartidos), C.texto]];
    if (c.extras.length) {
      let etq = `Cargos extra (${c.extras.map(x => x.concepto).join(', ')})`;
      ctx.font = `400 28px ${BODY}`;
      while (ctx.measureText(etq).width > IW - 260 && etq.length > 6) etq = etq.slice(0, -3) + '…)';
      renglones.push([etq, fmtMoneda(c.montoExtras), C.texto]);
    }
    renglones.push([`Abonado · ${plural(c.partidosPagados, 'partido pagado', 'partidos pagados')}`, fmtMoneda(c.totalAbonos), C.verde]);
    const notaFavor = c.aFavor > 0
      ? (c.partidosAdelantados ? `Pagado por adelantado: alcanza para ${plural(c.partidosAdelantados, 'partido más', 'partidos más')}` : 'Se aplicará a sus próximos partidos')
      : '';
    const altoR = 48, resH = 30 + renglones.length * altoR + 66 + (notaFavor ? 38 : 0);
    rect(ctx, M, y, IW, resH, 22); ctx.fillStyle = C.panel; ctx.fill(); ctx.strokeStyle = C.borde; ctx.lineWidth = 2; ctx.stroke();
    let ry = y + 30 + 30;
    renglones.forEach(([etq, val, color]) => {
      ctx.fillStyle = C.suave; ctx.font = `400 28px ${BODY}`; ctx.fillText(etq, M + 28, ry);
      ctx.textAlign = 'right'; ctx.fillStyle = color; ctx.font = `600 28px ${BODY}`; ctx.fillText(val, M + IW - 28, ry); ctx.textAlign = 'left';
      ry += altoR;
    });
    ctx.fillStyle = 'rgba(255,255,255,.15)'; ctx.fillRect(M + 28, ry - 26, IW - 56, 2);
    const saldo = c.saldo;
    const [tSaldo, cSaldo] = saldo > 0 ? ['Saldo pendiente', C.oro] : saldo < 0 ? ['Saldo a favor', C.verde] : ['Al corriente', C.verde];
    ctx.fillStyle = cSaldo; ctx.font = `700 30px ${BODY}`; ctx.fillText(tSaldo, M + 28, ry + 14);
    ctx.textAlign = 'right'; ctx.font = `700 32px ${BODY}`;
    ctx.fillText(fmtMoneda(Math.abs(saldo)), M + IW - 28, ry + 14); ctx.textAlign = 'left';
    if (notaFavor) { ctx.fillStyle = C.suave; ctx.font = `400 24px ${BODY}`; ctx.fillText(notaFavor, M + 28, ry + 52); }
    y += resH + 40;

    // Pie
    ctx.fillStyle = 'rgba(110,155,255,.2)'; ctx.fillRect(M, y, IW, 2); y += 46;
    ctx.fillStyle = C.tenue; ctx.font = `400 24px ${BODY}`; ctx.textAlign = 'center';
    ctx.fillText(`Punto 10 Fútbol Tenis · by Fit & work · Generado el ${d.generado}`, W / 2, y);
    y += 44;

    // Fondo con la red de la cancha y recorte al alto real
    const fin = document.createElement('canvas');
    fin.width = W; fin.height = Math.ceil(y);
    const f = fin.getContext('2d');
    f.fillStyle = C.fondo; f.fillRect(0, 0, W, fin.height);
    const g = f.createRadialGradient(W / 2, -100, 50, W / 2, -100, 900);
    g.addColorStop(0, 'rgba(31,99,255,.55)'); g.addColorStop(1, 'rgba(31,99,255,0)');
    f.fillStyle = g; f.fillRect(0, 0, W, fin.height);
    f.strokeStyle = 'rgba(63,240,106,.06)'; f.lineWidth = 1;
    for (let x = 0; x < W; x += 30) { f.beginPath(); f.moveTo(x + .5, 0); f.lineTo(x + .5, 420); f.stroke(); }
    for (let yy = 0; yy < 420; yy += 30) { f.beginPath(); f.moveTo(0, yy + .5); f.lineTo(W, yy + .5); f.stroke(); }
    f.drawImage(lienzo, 0, 0);
    return new Promise(res => fin.toBlob(b => res(b), 'image/png'));
  }

  window.P10Pagos = { fmtMoneda, nombreMetodo, vacio, normalizar, torneo, equipo, mezclar, juegosDe, cuenta, notaAbono, generarImagen };
})();

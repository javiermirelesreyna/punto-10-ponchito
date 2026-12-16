/* =====================================================================
   Punto 10 Fútbol Tenis — panel de administración
   Edita equipos, rol, resultados y estadística; publica en GitHub.
   ===================================================================== */
(function () {
  'use strict';
  const P = window.P10;
  const esc = P.esc;
  const $ = (s, r) => (r || document).querySelector(s);

  const PG = window.P10Pagos;
  const SECCIONES = [['equipos', 'Equipos'], ['rol', 'Rol y resultados'], ['liguilla', 'Liguilla'], ['estadistica', 'Estadística'],
    ['pagos', 'Pagos'], ['galerias', 'Galerías'], ['info', 'Información'], ['config', 'Configuración']];

  const S = {
    data: null, conn: null, sha: null, torneoId: null, seccion: 'equipos',
    dirty: false, version: 0, publicando: false, ocultarJugadas: false,
    prog: null, irA: null, foco: null, abiertos: new Set(),
    // pagos (privados)
    pagos: null, pagosEstado: 'cargando', pagosError: '', pagosVersion: 0, guardandoPagos: false, otraVezPagos: false,
    abiertosPagos: new Set(), imgCuenta: {},
    // galerías
    abiertosGal: new Set(), subiendoGal: {}
  };
  let TONOS = new Map();
  const bdg = e => P.badge(e, '', e ? TONOS.get(e.id) : null);

  const svg = d => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICO = {
    mas: svg('<path d="M12 5v14M5 12h14"/>'),
    basura: svg('<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>'),
    ojo: svg('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
    subir: svg('<path d="M12 16V4M6 10l6-6 6 6M4 20h16"/>'),
    bajar: svg('<path d="M12 4v12M6 10l6 6 6-6M4 20h16"/>'),
    link: svg('<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>'),
    recargar: svg('<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>'),
    salir: svg('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>'),
    calendario: svg('<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/>'),
    foto: svg('<path d="M4 7h3l2-3h6l2 3h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="4"/>'),
    chev: svg('<path d="M6 9l6 6 6-6"/>'),
    estrella: svg('<path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z"/>'),
    trofeo: svg('<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>')
  };

  /* ---------- utilidades ---------- */
  const modoPrueba = () => !!(S.conn && S.conn.modo === 'prueba');
  const torneo = () => (S.data ? (S.data.torneos.find(t => t.id === S.torneoId) || S.data.torneos[0] || null) : null);
  const repoDe = c => ({ owner: c.owner, repo: c.repo, branch: c.branch || 'main', dataPath: c.dataPath || P.CFG.dataPath });
  const separar = s => String(s || '').split(/[,\n;]/).map(x => x.trim()).filter(Boolean);
  const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  const ordenados = t => t.equipos.slice().sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

  function buscar(t, ds) {
    const p = ds.pid ? t.partidos.find(x => x.id === ds.pid) || t.liguilla.partidos.find(x => x.id === ds.pid) || null : null;
    const e = ds.id ? t.equipos.find(x => x.id === ds.id) || null : null;
    return { p, e };
  }

  function mensajeError(e) {
    if (!e) return 'Ocurrió un error.';
    if (e.status === 401) return 'GitHub no aceptó el token (es incorrecto o ya expiró). Genera uno nuevo y vuelve a conectar.';
    if (e.status === 403) return 'GitHub rechazó la operación. Revisa que el token tenga el permiso "Contents: Read and write" sobre este repositorio.';
    if (e.status === 404) return 'No encontré el repositorio o el token no tiene acceso a él. Revisa el usuario y el nombre del repositorio.';
    if (e.status === 422) return 'GitHub rechazó el archivo: ' + e.message;
    if (e.name === 'TypeError') return 'No hay conexión a internet o GitHub no respondió. Intenta de nuevo.';
    return e.message || 'Ocurrió un error.';
  }

  /* ---------- avisos y diálogos ---------- */
  function toast(msg, tipo) {
    let el = $('#toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.className = `toast ${tipo || 'ok'}`;
    void el.offsetWidth;
    el.classList.add('show');
    clearTimeout(toast.t);
    toast.t = setTimeout(() => el.classList.remove('show'), tipo === 'err' ? 6000 : 3800);
  }

  /** Diálogo modal. Devuelve true/false, o FormData si `campos` es true. */
  function dialogo(o) {
    return new Promise(res => {
      const d = document.createElement('dialog');
      d.innerHTML = `<form method="dialog">
        <div class="dlg-b"><h3>${esc(o.titulo)}</h3>${o.texto ? `<p>${esc(o.texto)}</p>` : ''}${o.html || ''}</div>
        <div class="dlg-f">
          ${o.cancelar === false ? '' : `<button class="btn ghost" value="no" formnovalidate>${esc(o.cancelar || 'Cancelar')}</button>`}
          <button class="btn ${o.peligro ? 'danger' : 'primary'}" value="si">${esc(o.ok || 'Aceptar')}</button>
        </div></form>`;
      document.body.appendChild(d);
      d.addEventListener('close', () => {
        const si = d.returnValue === 'si';
        const out = si ? (o.campos ? new FormData(d.querySelector('form')) : true) : false;
        d.remove();
        res(out);
      });
      d.showModal();
      const foco = d.querySelector('[autofocus]');
      if (foco) foco.focus();
    });
  }

  /* ---------- render con foco preservado ---------- */
  let ptrAbajo = false, renderPend = false, ptrTimer = null;
  document.addEventListener('pointerdown', ev => {
    if (ev.target.closest && ev.target.closest('select')) return;
    ptrAbajo = true;
    clearTimeout(ptrTimer);
    ptrTimer = setTimeout(() => { ptrAbajo = false; flush(); }, 900);
  }, true);
  const soltar = () => { if (!ptrAbajo) return; ptrAbajo = false; clearTimeout(ptrTimer); setTimeout(flush, 0); };
  document.addEventListener('pointerup', soltar, true);
  document.addEventListener('pointercancel', soltar, true);

  function programarRender() { renderPend = true; if (!ptrAbajo) setTimeout(flush, 0); }
  function flush() { if (renderPend && !ptrAbajo) render(); }

  function render() {
    renderPend = false;
    if (!S.data) return;
    const a = document.activeElement;
    const fk = S.foco || (a && a.dataset ? a.dataset.fk : null);
    let s0 = null, s1 = null;
    if (!S.foco) { try { s0 = a.selectionStart; s1 = a.selectionEnd; } catch (e) { /* sin selección */ } }
    S.foco = null;
    const y = window.scrollY;

    $('#app').innerHTML = vistaApp();
    if (S.seccion === 'pagos') setTimeout(prepararImagenesAbiertas, 0);

    if (fk) {
      const el = document.querySelector(`[data-fk="${CSS.escape(fk)}"]`);
      if (el) {
        el.focus({ preventScroll: true });
        try { if (s0 != null) el.setSelectionRange(s0, s1); else if (el.select && el.tagName === 'INPUT') el.select(); } catch (e) { /* no aplica */ }
      }
    }
    if (S.irA) {
      const el = document.getElementById(S.irA);
      S.irA = null;
      if (el) { el.scrollIntoView({ block: 'start' }); return; }
    }
    window.scrollTo(0, y);
  }

  function cambio(inmediato) {
    S.dirty = true;
    S.version++;
    P.guardarBorrador({ data: S.data, fecha: new Date().toISOString() });
    if (inmediato) render(); else programarRender();
  }

  /* ---------- pantallas ---------- */
  function renderSetup(error, prev) {
    S.data = null;
    const d = prev || P.detectarRepo();
    $('#app').innerHTML = `<main class="wrap"><section class="card setup">
      <img class="logo" src="assets/logo.webp" alt="Punto 10 Fútbol Tenis">
      <h1 class="display"><span class="gold-text">Panel de administración</span></h1>
      <p class="muted">Conecta el panel con tu repositorio de GitHub para que cada cambio que publiques se vea en la página pública. Solo se hace una vez en cada dispositivo.</p>
      ${error ? `<div class="error-box">${esc(error)}</div>` : ''}
      <form id="form-conexion" autocomplete="off">
        <div class="campos">
          <label class="f">Usuario de GitHub<input type="text" name="owner" required value="${esc(d.owner || '')}" placeholder="tu-usuario" autocapitalize="off" spellcheck="false"></label>
          <label class="f">Repositorio<input type="text" name="repo" required value="${esc(d.repo || '')}" placeholder="torneos" autocapitalize="off" spellcheck="false"></label>
          <label class="f">Rama<input type="text" name="branch" value="${esc(d.branch || 'main')}" autocapitalize="off" spellcheck="false"></label>
          <label class="f full">Token de acceso de GitHub<input type="password" name="token" required placeholder="github_pat_…" autocomplete="off" spellcheck="false"></label>
        </div>
        <p class="muted small">El token funciona como tu contraseña para publicar: se guarda solo en este navegador y nunca se sube al sitio. Si aún no tienes uno, sigue el paso 4 de la guía (README).</p>
        <div class="acc">
          <button class="btn primary" type="submit">Conectar</button>
          <button class="btn ghost" type="button" data-act="modo-prueba">Probar sin conectar</button>
        </div>
      </form>
    </section></main>`;
  }

  function barra() {
    const t = torneo();
    const prueba = modoPrueba();
    const estado = prueba
      ? '<span class="estado-pub pend" title="Modo prueba"><span class="dot"></span><span class="txt">Modo prueba</span></span>'
      : S.dirty
        ? '<span class="estado-pub pend" title="Cambios sin publicar"><span class="dot"></span><span class="txt">Cambios sin publicar</span></span>'
        : '<span class="estado-pub" title="Todo publicado"><span class="dot"></span><span class="txt">Todo publicado</span></span>';
    const hash = t ? '#' + encodeURIComponent(t.id) : '';
    const desactivado = S.publicando || (!prueba && !S.dirty);
    return `<header class="barra"><div class="wrap barra-in">
      <a class="marca" href="index.html${hash}" target="_blank" rel="noopener" title="Abrir la página pública">
        <img src="assets/logo.webp" alt=""><span><b>Punto 10</b><small>Panel de administración</small></span></a>
      <div class="barra-acc">
        ${estado}
        <a class="btn sm ghost" href="index.html?borrador=1${hash}" target="_blank" rel="noopener" title="Ver cómo quedará la página antes de publicar">${ICO.ojo} Vista previa</a>
        <button class="btn primary" data-act="publicar" ${desactivado ? 'disabled' : ''}>${prueba ? ICO.bajar : ICO.subir} ${S.publicando ? 'Publicando…' : prueba ? 'Descargar' : 'Publicar'}</button>
      </div>
    </div></header>`;
  }

  function vistaApp() {
    const t = torneo();
    if (t) { S.torneoId = t.id; TONOS = P.tonosEquipos(t); }
    const boton = x => `<button type="button" data-act="torneo" data-id="${esc(x.id)}" aria-pressed="${!!t && x.id === t.id}">${esc(x.nombre)}${x.visible ? '' : ' · oculto'}</button>`;
    const terminados = S.data.torneos.filter(x => x.finalizado);
    const torneos = S.data.torneos.filter(x => !x.finalizado).map(boton).join('') +
      (terminados.length ? `<span class="seg-sep">Historial</span>${terminados.map(boton).join('')}` : '');
    let cuerpo;
    if (!t) {
      cuerpo = `<div class="card vacio" style="margin-top:20px"><p>No hay torneos. Crea uno con el botón <b>+ Torneo</b>.</p></div><div style="margin-top:16px">${secConexion()}</div>`;
    } else {
      const sec = S.seccion === 'rol' ? secRol(t) : S.seccion === 'liguilla' ? secLiguilla(t) : S.seccion === 'estadistica' ? secEstadistica(t)
        : S.seccion === 'pagos' ? secPagos(t) : S.seccion === 'galerias' ? secGalerias(t) : S.seccion === 'info' ? secInfo(t)
        : S.seccion === 'config' ? secConfig(t) : secEquipos(t);
      cuerpo = `<nav class="tabs" role="tablist" aria-label="Secciones">${SECCIONES.map(([id, n]) =>
        `<button type="button" role="tab" data-act="seccion" data-sec="${id}" aria-selected="${S.seccion === id}">${n}</button>`).join('')}</nav>${sec}`;
    }
    return `${barra()}<main class="wrap admin-main">
      <nav class="seg" aria-label="Torneos">${torneos}<button type="button" class="add" data-act="nuevo-torneo">+ Torneo</button></nav>
      ${cuerpo}
    </main>`;
  }

  /* ---------- sección: equipos ---------- */
  function campoImagen(e, tipo, etiqueta) {
    const id = esc(e.id), valor = e[tipo];
    const vacio = tipo === 'logo' ? esc(P.iniciales(e.nombre)) : 'Sin foto';
    return `<div class="img-campo">
      <span class="f-label">${etiqueta}</span>
      <div class="img-prev ${tipo}">${valor ? P.imgTag(valor, '') : `<span>${vacio}</span>`}</div>
      <div class="img-acc">
        <label class="btn sm">${ICO.foto} ${valor ? 'Cambiar' : 'Subir'}<input type="file" accept="image/*" hidden data-img="${tipo}" data-id="${id}"></label>
        ${valor ? `<button class="btn sm ghost" data-act="quitar-img" data-tipo="${tipo}" data-id="${id}">Quitar</button>` : ''}
      </div>
    </div>`;
  }

  function editorEquipo(e, partidos) {
    const id = esc(e.id);
    const plantel = e.jugadores.map(j => {
      const pl = esc(j.id);
      return `<li>
        <label class="jug-foto" title="${j.foto ? 'Cambiar foto' : 'Subir foto'} de ${esc(j.nombre)}">${esc(P.iniciales(j.nombre))}${j.foto ? P.imgTag(j.foto, '') : ''}
          <input type="file" accept="image/*" hidden data-img="jugador" data-id="${id}" data-pl="${pl}"></label>
        <input type="text" value="${esc(j.nombre)}" data-ch="jugador" data-id="${id}" data-pl="${pl}" data-fk="j:${pl}" maxlength="40" aria-label="Nombre del jugador">
        ${j.foto ? `<button class="btn sm ghost" data-act="quitar-img" data-tipo="jugador" data-id="${id}" data-pl="${pl}" title="Quitar foto">Quitar foto</button>` : '<span></span>'}
        <button class="btn icon danger" data-act="borrar-jugador" data-id="${id}" data-pl="${pl}" title="Eliminar jugador" aria-label="Eliminar a ${esc(j.nombre)}">${ICO.basura}</button>
      </li>`;
    }).join('');

    return `<details class="eq-ed" data-eq="${id}" ${S.abiertos.has(e.id) ? 'open' : ''}>
      <summary>
        ${bdg(e)}<span class="eq-ed-nom">${esc(e.nombre)}</span>
        <span class="muted small">${plural(e.jugadores.length, 'jugador', 'jugadores')} · ${plural(partidos, 'partido', 'partidos')}</span>
        <span class="chev">${ICO.chev}</span>
      </summary>
      <div class="eq-ed-body">
        <div class="eq-ed-fila">
          <label class="f">Nombre del equipo<input type="text" value="${esc(e.nombre)}" data-ch="equipo" data-k="nombre" data-id="${id}" data-fk="e:${id}:nombre" maxlength="40"></label>
          <button class="btn sm danger" data-act="borrar-equipo" data-id="${id}">${ICO.basura} Eliminar equipo</button>
        </div>
        <div class="eq-ed-imgs">
          ${campoImagen(e, 'logo', 'Logo del equipo')}
          ${campoImagen(e, 'foto', 'Foto del equipo')}
        </div>
        <div>
          <span class="f-label">Jugadores · toca el círculo para subir la foto de cada uno</span>
          ${plantel ? `<ul class="plantel-ed">${plantel}</ul>` : '<p class="muted small" style="margin:0 0 8px">Todavía no hay jugadores.</p>'}
        </div>
        <form class="agregar-jug" data-form="jugador" data-id="${id}" autocomplete="off">
          <input type="text" name="nombre" maxlength="40" placeholder="Nombre del jugador" data-fk="nj:${id}" aria-label="Nombre del nuevo jugador">
          <button class="btn sm green" type="submit">${ICO.mas} Agregar jugador</button>
        </form>
      </div>
    </details>`;
  }

  function secEquipos(t) {
    const conteo = id => t.partidos.filter(p => p.local === id || p.visita === id).length;
    const otros = S.data.torneos.filter(x => x.id !== t.id && x.equipos.length);

    return `<section class="card">
        <div class="card-h"><h2>Agregar equipo</h2></div>
        <form class="form-eq" data-form="equipo" autocomplete="off">
          <label class="f">Nombre del equipo<input type="text" name="nombre" required maxlength="40" placeholder="Ej. Los Galácticos" data-fk="nuevo-equipo"></label>
          <label class="f">Jugadores (separados por coma)<input type="text" name="jugadores" placeholder="Juan, Pedro, Luis"></label>
          <button class="btn green" type="submit">${ICO.mas} Agregar</button>
        </form>
        <details class="mas"><summary>Agregar varios equipos a la vez</summary>
          <form data-form="lote">
            <p class="muted small" style="margin:0">Un equipo por renglón. Para incluir jugadores, escríbelos después de dos puntos: <code>Los Tigres: Juan, Pedro</code></p>
            <textarea name="lista" rows="5" placeholder="Los Tigres: Juan, Pedro&#10;Galácticos&#10;Real Fit"></textarea>
            <button class="btn" type="submit">${ICO.mas} Agregar lista</button>
          </form>
        </details>
        ${otros.length ? `<details class="mas"><summary>Copiar equipos de otro torneo</summary>
          <form data-form="copiar" style="grid-template-columns:auto auto;align-items:center">
            <select name="origen">${otros.map(x => `<option value="${esc(x.id)}">${esc(x.nombre)} (${x.equipos.length})</option>`).join('')}</select>
            <button class="btn" type="submit">Copiar equipos</button>
          </form></details>` : ''}
      </section>
      <section class="card">
        <div class="card-h"><h2>Equipos · ${t.equipos.length}</h2></div>
        <p class="ayuda">Toca un equipo para cambiar su nombre, subir su <b>logo</b>, la <b>foto del equipo</b> y la foto de cada <b>jugador</b>. Las imágenes se reducen solas para que carguen rápido. El aro del logo cambia de color según la tabla: <b>dorado</b> el primer lugar, <b>blanco</b> el último y <b>azul</b> los demás.</p>
        ${t.equipos.length ? t.equipos.map(e => editorEquipo(e, conteo(e.id))).join('') : '<p class="muted">Todavía no hay equipos en este torneo.</p>'}
      </section>`;
  }

  /* ---------- sección: rol y resultados ---------- */
  function fechaSugerida(t) {
    const d = new Date();
    if (/s[aá]bad/i.test(`${t.nombre} ${t.descripcion}`)) d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7));
    return P.isoFecha(d);
  }
  const filasVacias = t => Array.from({ length: Math.max(1, Math.floor(t.equipos.length / 2)) }, () => ({ l: '', v: '', h: '' }));
  function prog(t) {
    if (!S.prog || S.prog.torneoId !== t.id) S.prog = { torneoId: t.id, fecha: fechaSugerida(t), filas: filasVacias(t) };
    return S.prog;
  }

  function chipSemana(est) {
    return est === 'jugada' ? '<span class="chip ok">Jornada jugada</span>'
      : est === 'en-curso' ? '<span class="chip next">En curso</span>'
      : est === 'pospuesta' ? '<span class="chip warn">Pospuesta</span>'
      : est === 'pendiente' ? '<span class="chip">Por jugar</span>' : '';
  }

  function secRol(t) {
    if (t.equipos.length < 2) return '<div class="card vacio"><p>Agrega al menos 2 equipos para armar el rol.</p></div>';
    const lista = ordenados(t);
    const opciones = sel => '<option value="">Equipo…</option>' +
      lista.map(e => `<option value="${esc(e.id)}" ${e.id === sel ? 'selected' : ''}>${esc(e.nombre)}</option>`).join('');

    const pr = prog(t);
    const filas = pr.filas.map((f, i) => `<div class="prog-fila">
        <span class="n">${i + 1}</span>
        <select data-ch="prog" data-k="l" data-i="${i}" data-fk="prog:${i}:l" aria-label="Enfrentamiento ${i + 1}, primer equipo">${opciones(f.l)}</select>
        <span class="vs-txt">VS</span>
        <select data-ch="prog" data-k="v" data-i="${i}" data-fk="prog:${i}:v" aria-label="Enfrentamiento ${i + 1}, segundo equipo">${opciones(f.v)}</select>
        <input type="time" value="${esc(f.h || '')}" data-ch="prog" data-k="h" data-i="${i}" data-fk="prog:${i}:h" aria-label="Hora del enfrentamiento ${i + 1}" title="Hora (opcional)">
        <button class="btn icon ghost quitar" data-act="prog-quitar" data-i="${i}" ${pr.filas.length === 1 ? 'disabled' : ''} title="Quitar renglón" aria-label="Quitar enfrentamiento ${i + 1}">${ICO.basura}</button>
      </div>`).join('');

    let ocultas = 0;
    const grupos = P.agruparSemanas(t, null, true).map(g => {
      const est = P.estadoGrupo(t, g.partidos);
      if (S.ocultarJugadas && est === 'jugada') { ocultas++; return ''; }
      return `<section class="card" id="s-${esc(g.clave || 'sin-fecha')}">
        <div class="card-h"><h2>${esc(g.titulo)}</h2><div class="semana-h">${chipSemana(est)}<span class="muted small">${plural(g.partidos.length, 'partido', 'partidos')}</span></div></div>
        <div class="pe-lista">${g.partidos.map(p => partidoEd(t, p, opciones)).join('')}</div>
      </section>`;
    }).join('');

    let vacio = '';
    if (!t.partidos.length) vacio = '<div class="card vacio"><p>Aún no hay partidos. Programa la primera jornada arriba.</p></div>';
    else if (!grupos) vacio = `<div class="card vacio"><p>${plural(ocultas, 'jornada jugada oculta', 'jornadas jugadas ocultas')}.</p></div>`;

    return `<section class="card">
        <div class="card-h"><h2>Programar jornada</h2></div>
        <p class="ayuda">Elige el día de juego, los equipos que se enfrentan y, si quieres, la hora de cada partido. Al agregarlos aparecen abajo, agrupados por semana, para capturar los sets.</p>
        <div class="prog">
          <label class="f dia">Día de juego<input type="date" value="${esc(pr.fecha)}" data-ch="prog" data-k="fecha" data-fk="prog:fecha"></label>
          <div class="prog-filas">${filas}</div>
          <div class="toolbar" style="margin:0">
            <button class="btn" data-act="prog-mas">${ICO.mas} Enfrentamiento</button>
            <span class="sep"></span>
            <button class="btn green" data-act="prog-agregar">${ICO.calendario} Agregar al rol</button>
          </div>
        </div>
      </section>
      <div class="toolbar" style="margin-top:22px">
        <h2 class="titulo-sec" style="margin:0">Rol y resultados</h2>
        <span class="sep"></span>
        <label class="check"><input type="checkbox" data-ch="ui" data-k="ocultarJugadas" ${S.ocultarJugadas ? 'checked' : ''}> Ocultar jornadas jugadas</label>
      </div>
      <p class="ayuda">Escribe los sets de cada equipo (se gana con ${t.reglas.setsParaGanar}): el partido pasa a <b>Jugado</b> y la tabla se actualiza sola. Si un equipo no se presenta, cambia el estado a <b>Defoul</b>.</p>
      ${vacio}${grupos}`;
  }

  /** Editor de un partido del rol o, con `lg` (cruce ya resuelto), de la liguilla. */
  function partidoEd(t, p, opciones, lg) {
    const ef = lg ? { local: lg.local, visita: lg.visita } : p;
    const r = lg ? (lg.res || P.resultado(null, t.reglas)) : P.resultado(p, t.reglas);
    const g = t.reglas.setsParaGanar;
    const L = P.equipoPorId(t, ef.local), V = P.equipoPorId(t, ef.visita);
    const nomL = L ? L.nombre : 'equipo 1', nomV = V ? V.nombre : 'equipo 2';
    const pase = !!(lg && lg.pase);
    const id = esc(p.id);
    const ids = `data-pid="${id}"`;
    const fk = k => `data-fk="p:${id}:${k}"`;
    const wo = r.wo || pase;
    const valL = wo ? r.sl : (p.sl == null ? '' : p.sl);
    const valV = wo ? r.sv : (p.sv == null ? '' : p.sv);

    const estados = [['pendiente', 'Pendiente'], ['jugado', 'Jugado'], ['wo_local', `Defoul · gana ${nomL}`],
      ['wo_visita', `Defoul · gana ${nomV}`], ['pospuesto', 'Pospuesto']];

    let res;
    if (pase) res = lg.ganador ? `<span class="chip ok">Pasa directo: ${esc(nomL === 'equipo 1' ? nomV : nomL)}</span>` : '<span class="chip warn">Sin equipos</span>';
    else if (ef.local && ef.local === ef.visita) res = '<span class="chip warn">Elige equipos distintos</span>';
    else if (r.contado) res = `<span class="chip ok">Gana ${esc(r.ganador === 'local' ? nomL : nomV)} ${Math.max(r.sl, r.sv)}-${Math.min(r.sl, r.sv)}${wo ? ' (Defoul)' : ''}</span>`;
    else if (r.invalido) res = `<span class="chip warn">El ganador debe llevar ${g} sets</span>`;
    else if (p.estado === 'jugado') res = '<span class="chip warn">Falta el marcador</span>';
    else if (p.estado === 'pospuesto') res = '<span class="chip warn">Pospuesto</span>';
    else if (!ef.local || !ef.visita) res = `<span class="chip">${lg ? 'Esperando a los ganadores' : 'Elige los equipos'}</span>`;
    else res = '<span class="chip">Por jugar</span>';

    return `<div class="pe ${r.contado || (pase && lg.ganador) ? 'hecho' : r.invalido ? 'mal' : ''}" id="p-${id}">
      ${lg ? `<div class="pe-tit">${esc(P.capital(lg.nombre))}</div>` : ''}
      <div class="pe-match">
        <select data-ch="partido" data-k="local" ${ids} ${fk('local')} aria-label="Primer equipo">${opciones(p.local, 'l')}</select>
        <input type="number" inputmode="numeric" min="0" max="${g}" value="${valL}" data-ch="marcador" data-k="sl" ${ids} ${fk('sl')} ${wo ? 'disabled' : ''} aria-label="Sets de ${esc(nomL)}">
        <span class="muted">-</span>
        <input type="number" inputmode="numeric" min="0" max="${g}" value="${valV}" data-ch="marcador" data-k="sv" ${ids} ${fk('sv')} ${wo ? 'disabled' : ''} aria-label="Sets de ${esc(nomV)}">
        <select data-ch="partido" data-k="visita" ${ids} ${fk('visita')} aria-label="Segundo equipo">${opciones(p.visita, 'v')}</select>
      </div>
      <div class="pe-row">
        <input type="date" value="${esc(p.fecha)}" data-ch="partido" data-k="fecha" ${ids} ${fk('fecha')} aria-label="Día del partido">
        <input type="time" value="${esc(p.hora)}" data-ch="partido" data-k="hora" ${ids} ${fk('hora')} aria-label="Hora del partido" title="Hora (opcional)">
        <select class="estado-sel" data-ch="partido" data-k="estado" ${ids} ${fk('estado')} ${pase ? 'disabled' : ''} aria-label="Estado del partido">
          ${estados.map(([v, nombre]) => `<option value="${v}" ${p.estado === v ? 'selected' : ''}>${esc(nombre)}</option>`).join('')}
        </select>
        ${res}
        ${lg ? '' : `<button class="btn icon danger borrar" data-act="borrar-partido" ${ids} title="Eliminar partido" aria-label="Eliminar partido">${ICO.basura}</button>`}
      </div>
    </div>`;
  }

  /* ---------- sección: liguilla ---------- */
  const FORMATOS = [[0, 'Sin liguilla'], [2, 'Final directa · 2 equipos'], [4, 'Semifinales · 4 equipos'],
    [8, 'Cuartos de final · 8 equipos'], [16, 'Octavos de final · 16 equipos']];

  function tarjetaCampeon(t, lg) {
    if (!lg || !lg.campeon) return '';
    const C = P.equipoPorId(t, lg.campeon), Sc = P.equipoPorId(t, lg.subcampeon);
    return `<section class="card campeon">
      <div class="trofeo">${ICO.trofeo}</div>
      <div class="campeon-txt"><p class="eyebrow">Campeón</p><h2 class="display gold-text">${esc(C ? C.nombre : '')}</h2>
        ${Sc ? `<p class="muted">Subcampeón: <b>${esc(Sc.nombre)}</b></p>` : ''}</div>
    </section>`;
  }

  function secLiguilla(t) {
    const N = t.liguilla.equipos;
    const lg = P.liguilla(t);
    const hash = encodeURIComponent(t.id);
    const cl = t.reglas.clasifican;
    const cab = `<section class="card">
        <div class="card-h"><h2>Liguilla</h2>${N ? `<a class="btn sm ghost" href="index.html?borrador=1#${hash}/liguilla" target="_blank" rel="noopener">${ICO.ojo} Ver en la página</a>` : ''}</div>
        <p class="ayuda">Elige el formato y los cruces se acomodan con la tabla (el 1.º contra el último que califica, el 2.º contra el penúltimo…); puedes cambiar cualquier equipo a mano.
          Los ganadores pasan solos a la siguiente ronda. Si califican menos equipos que lugares (por ejemplo 6 en cuartos), elige <b>Pasa directo</b> como rival de los mejores lugares.
          Al capturar el resultado de la final aparecen el <b>campeón</b> y el <b>subcampeón</b> en la página.${cl ? ` En la tabla califican <b>${cl}</b> (se cambia en Configuración).` : ''}</p>
        <div class="toolbar" style="margin:0">
          <label class="f">Formato<select data-ch="liguilla" data-k="equipos" data-fk="lg:formato">
            ${FORMATOS.map(([v, n]) => `<option value="${v}" ${v === N ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
          ${N ? `<button class="btn" data-act="lig-acomodar" style="align-self:flex-end">${ICO.recargar} Acomodar con la tabla</button>` : ''}
        </div>
      </section>`;
    if (!lg) return cab;
    const enLlave = new Set(lg.rondas[0].partidos.flatMap(x => [x.local, x.visita]).filter(id => id && id !== P.PASE));
    const candidatos = enLlave.size ? ordenados(t).filter(e => enLlave.has(e.id)) : ordenados(t);
    const lista = (arr, sel) => arr.map(e => `<option value="${esc(e.id)}" ${e.id === sel ? 'selected' : ''}>${esc(e.nombre)}</option>`).join('');
    const opciones0 = sel => '<option value="">Equipo…</option>' + lista(ordenados(t), sel) +
      `<option value="${P.PASE}" ${sel === P.PASE ? 'selected' : ''}>Pasa directo (sin rival)</option>`;
    const opcionesN = x => (sel, lado) => {
      const de = lado === 'l' ? x.deL : x.deV;
      const quien = !sel && P.equipoPorId(t, lado === 'l' ? x.local : x.visita);
      return `<option value="">${quien ? `${esc(quien.nombre)} · ganó ${esc(de)}` : `Ganador de ${esc(de)}`}</option>` + lista(candidatos, sel);
    };
    const rondas = lg.rondas.map(rd => {
      const hechos = rd.partidos.filter(x => x.ganador).length;
      return `<section class="card">
        <div class="card-h"><h2>${esc(rd.nombre)}</h2><span class="muted small">${hechos === rd.partidos.length ? 'Ronda terminada' : `${hechos} de ${rd.partidos.length} definidos`}</span></div>
        <div class="pe-lista">${rd.partidos.map(x => partidoEd(t, x.m, rd.ronda === 0 ? opciones0 : opcionesN(x), x)).join('')}</div>
      </section>`;
    }).join('');
    return cab + tarjetaCampeon(t, lg) + rondas;
  }

  /** Acomoda la primera ronda con la tabla (1.º vs último que califica…) y deja automáticas las siguientes. */
  function acomodarLiguilla(t) {
    const N = t.liguilla.equipos;
    const filas = P.calcularTabla(t);
    const q = t.reglas.clasifican > 0 ? Math.min(t.reglas.clasifican, N) : N;
    const de = lugar => (lugar <= q && filas[lugar - 1] ? filas[lugar - 1].equipo.id : P.PASE);
    const s = P.siembra(N);
    t.liguilla.partidos.forEach(m => {
      if (m.ronda === 0) { m.local = de(s[2 * m.n]); m.visita = de(s[2 * m.n + 1]); }
      else { m.local = ''; m.visita = ''; }
    });
  }

  const ligConDatos = t => t.liguilla.partidos.some(m => m.sl != null || m.sv != null || m.estado !== 'pendiente' || m.fecha || m.hora);

  async function cambiarFormatoLiguilla(t, n) {
    if (n === t.liguilla.equipos) return;
    if (t.liguilla.equipos && ligConDatos(t)) {
      const ok = await dialogo({
        titulo: n ? 'Armar una llave nueva' : 'Quitar la liguilla',
        texto: n ? 'Se arma una llave nueva y se pierden las fechas y los resultados que capturaste en la liguilla.' : 'Se quita la liguilla con sus fechas y resultados.',
        ok: n ? 'Armar llave nueva' : 'Quitar liguilla', peligro: true
      });
      if (!ok) { render(); return; }
    }
    t.liguilla = P.armarLiguilla({ equipos: n, partidos: [] });
    if (n) acomodarLiguilla(t);
    cambio(true);
    if (n) toast('Llave armada con la tabla. Revisa los cruces y captura fechas y resultados.');
  }

  /* ---------- sección: estadística editable ---------- */
  function secEstadistica(t) {
    const filas = P.calcularTabla(t);
    if (!filas.length) return '<div class="card vacio"><p>Agrega equipos para ver la estadística.</p></div>';
    const hayAjustes = filas.some(f => f.tieneAjuste);
    const celda = (f, k) => {
      const auto = k === 'pts' ? f.ptsSinAjuste : f.auto[k];
      const adj = P.num(f.equipo.ajustes[k]);
      const id = esc(f.equipo.id);
      const titulo = `Calculado con resultados: ${auto}${adj ? ` · Ajuste manual: ${adj > 0 ? '+' : ''}${adj}` : ''}`;
      return `<td class="${adj ? 'ajustado' : ''}" title="${titulo}"><input type="number" step="1" value="${f.final[k]}" data-ch="stat" data-k="${k}" data-id="${id}" data-fk="st:${id}:${k}" aria-label="${k.toUpperCase()} de ${esc(f.equipo.nombre)}"></td>`;
    };
    const filasHtml = filas.map(f => {
      const F = f.final, e = f.equipo, id = esc(e.id);
      return `<tr>
        <td class="c-eq sticky"><div class="eq-cell"><span class="pos">${f.pos}</span>${bdg(e)}<span class="nom">${esc(e.nombre)}</span></div></td>
        <td class="ro">${F.pj}</td>${celda(f, 'pg')}${celda(f, 'pp')}
        ${celda(f, 'sg')}${celda(f, 'sp')}<td class="ro">${F.ds > 0 ? '+' : ''}${F.ds}</td>
        ${celda(f, 'pts')}
        <td class="nota"><input type="text" value="${esc(e.notaAjuste)}" data-ch="nota" data-id="${id}" data-fk="st:${id}:nota" maxlength="80" placeholder="Ej. -3 pts por sanción" aria-label="Nota pública de ${esc(e.nombre)}"></td>
        <td>${f.tieneAjuste ? `<button class="btn sm ghost" data-act="reset-ajuste" data-id="${id}" title="Volver a los valores calculados">Restablecer</button>` : ''}</td>
      </tr>`;
    }).join('');

    return `<section class="card">
      <div class="card-h"><h2>Estadística</h2>${hayAjustes ? '<button class="btn sm danger" data-act="reset-todos">Quitar todos los ajustes</button>' : ''}</div>
      <p class="ayuda">Los números se calculan solos con los resultados del rol. Si escribes otro valor, se guarda como <b>ajuste manual</b> (casilla dorada) y se respeta aunque captures más resultados; pasa el cursor sobre una casilla para ver el valor calculado. <b>PJ</b> y <b>DS</b> se calculan solos; <b>PTS</b> se recalcula con PG y PP, y también lo puedes ajustar (por ejemplo, por una sanción). La nota aparece debajo de la tabla pública.</p>
      <div class="tabla-wrap">
        <table class="tabla editable">
          <thead><tr>
            <th class="c-eq sticky">Equipo</th><th>PJ</th><th>PG</th><th>PP</th><th>SG</th><th>SP</th><th>DS</th><th>PTS</th><th>Nota pública</th><th></th>
          </tr></thead>
          <tbody>${filasHtml}</tbody>
        </table>
      </div>
    </section>`;
  }

  /* ---------- sección: pagos (privada) ---------- */
  const KEY_PAGOS = 'punto10_pagos';
  const money = n => PG.fmtMoneda(n);
  const repoPagos = () => ({
    owner: S.conn.owner, repo: P.CFG.pagosRepo || `${S.conn.repo}-pagos`, branch: 'main', dataPath: 'pagos.json'
  });
  function leerPagosLocal() { try { return JSON.parse(localStorage.getItem(KEY_PAGOS) || 'null'); } catch (e) { return null; } }
  function guardarPagosLocal(pendiente) {
    try { localStorage.setItem(KEY_PAGOS, JSON.stringify({ pagos: S.pagos, pendiente: !!pendiente })); } catch (e) { /* sin espacio */ }
  }

  function textoEstadoPagos() {
    switch (S.pagosEstado) {
      case 'local': return ['pend', 'Modo prueba: los pagos se guardan solo en este navegador'];
      case 'cargando': return ['', 'Cargando pagos…'];
      case 'pendiente': case 'guardando': return ['pend', 'Guardando…'];
      case 'guardado': case 'listo': return ['ok', 'Guardado en privado ✓'];
      case 'sin-repo': return ['err', 'Falta el repositorio privado de pagos'];
      case 'error': return ['err', 'No se pudo guardar. Se reintentará con el siguiente cambio.'];
      default: return ['', ''];
    }
  }
  function pintarEstadoPagos() {
    const el = $('#estado-pagos');
    if (!el) return;
    const [cls, txt] = textoEstadoPagos();
    el.className = `estado-pagos ${cls}`;
    el.textContent = txt;
  }

  async function cargarPagos() {
    const local = leerPagosLocal();
    const versionInicio = S.pagosVersion;
    S.pagos = PG.normalizar(local && local.pagos);
    if (modoPrueba()) { S.pagosEstado = 'local'; if (S.seccion === 'pagos') render(); return; }
    S.pagosEstado = 'cargando';
    try {
      await P.verificarRepo(repoPagos(), S.conn.token);
    } catch (e) {
      S.pagosEstado = (e.status === 404 || e.status === 403) ? 'sin-repo' : 'error';
      S.pagosError = mensajeError(e);
      if (S.seccion === 'pagos') render();
      return;
    }
    let remoto = null;
    try { remoto = (await P.leerGitHub(repoPagos(), S.conn.token)).data; }
    catch (e) {
      if (e.status !== 404) { S.pagosEstado = 'error'; S.pagosError = mensajeError(e); if (S.seccion === 'pagos') render(); return; }
    }
    S.pagos = PG.mezclar(remoto, S.pagos);
    S.pagosEstado = 'listo';
    const pendiente = !!(local && local.pendiente) || S.pagosVersion !== versionInicio;
    guardarPagosLocal(pendiente);
    if (pendiente) programarGuardadoPagos();
    if (S.seccion === 'pagos') render();
  }

  let tPagos = null;
  function programarGuardadoPagos() {
    if (modoPrueba() || S.pagosEstado === 'sin-repo' || S.pagosEstado === 'cargando') return;
    S.pagosEstado = 'pendiente';
    pintarEstadoPagos();
    clearTimeout(tPagos);
    tPagos = setTimeout(guardarPagosRemoto, 900);
  }

  async function guardarPagosRemoto() {
    if (S.guardandoPagos) { S.otraVezPagos = true; return; }
    S.guardandoPagos = true;
    S.pagosEstado = 'guardando';
    pintarEstadoPagos();
    const version = S.pagosVersion;
    try {
      for (let intento = 0; intento < 3; intento++) {
        let remoto = null, sha = null;
        try { const r = await P.leerGitHub(repoPagos(), S.conn.token); remoto = r.data; sha = r.sha; }
        catch (e) { if (e.status !== 404) throw e; }
        const mezcla = PG.mezclar(remoto, S.pagos);
        mezcla.actualizado = new Date().toISOString();
        try {
          await P.escribirGitHub(repoPagos(), S.conn.token, JSON.stringify(mezcla, null, 2) + '\n', sha,
            `Pagos (${new Date().toLocaleString('es-MX')})`);
          S.pagos = PG.mezclar(mezcla, S.pagos);
          break;
        } catch (e) {
          if ((e.status === 409 || e.status === 422) && intento < 2) continue;
          throw e;
        }
      }
      S.pagosEstado = 'guardado';
      guardarPagosLocal(S.pagosVersion !== version);
    } catch (e) {
      S.pagosEstado = 'error';
      S.pagosError = mensajeError(e);
      toast(`No se pudieron guardar los pagos: ${S.pagosError}`, 'err');
    } finally {
      S.guardandoPagos = false;
      pintarEstadoPagos();
      if (S.otraVezPagos) { S.otraVezPagos = false; programarGuardadoPagos(); }
    }
  }

  function cambioPagos() {
    S.pagosVersion++;
    guardarPagosLocal(true);
    programarGuardadoPagos();
    render();
  }

  function avisoRepoPagos() {
    if (S.pagosEstado !== 'sin-repo') return '';
    const r = repoPagos();
    return `<div class="error-box">
      <b>Para guardar los pagos en privado falta un paso.</b> Crea en GitHub el repositorio <b>privado</b>
      <code>${esc(r.repo)}</code> y, en la configuración de tu token, agrégalo en <i>Repository access</i>.
      Mientras tanto, lo que registres aquí se queda guardado en este dispositivo y se subirá en cuanto exista el repositorio.
      <div style="margin-top:10px"><button class="btn sm" data-act="reintentar-pagos">${ICO.recargar} Ya lo hice, reintentar</button></div>
    </div>`;
  }

  function secPagos(t) {
    if (!S.pagos) return '<div class="card vacio"><p>Cargando pagos…</p></div>';
    const pt = PG.torneo(S.pagos, t.id);
    const cuentas = t.equipos.map(e => ({ e, c: PG.cuenta(t, pt, e) }));
    const totalCargos = cuentas.reduce((s, x) => s + x.c.totalCargos, 0);
    const totalAbonos = cuentas.reduce((s, x) => s + x.c.totalAbonos, 0);
    const pendiente = cuentas.reduce((s, x) => s + Math.max(0, x.c.saldo), 0);
    const aFavor = cuentas.reduce((s, x) => s + x.c.aFavor, 0);
    const partidos = cuentas.reduce((s, x) => s + x.c.partidos, 0);
    const porJugar = cuentas.reduce((s, x) => s + x.c.porJugar, 0);
    const [cls, txt] = textoEstadoPagos();
    return `<section class="card">
        <div class="card-h"><h2>Pagos</h2><span id="estado-pagos" class="estado-pagos ${cls}">${esc(txt)}</span></div>
        <p class="ayuda"><b>Solo tú ves esta sección.</b> Los pagos se guardan solos en tu repositorio privado y nunca aparecen en la página pública.
          Cada equipo debe el costo por partido de cada partido que <b>ya tiene resultado</b> (jugado o defoul). Los partidos programados aparecen en su cuenta, pero se cobran hasta que se juegan. Si cambias el costo, todos los adeudos se recalculan.</p>
        ${avisoRepoPagos()}
        <div class="pagos-config">
          <label class="f">Costo por partido (cada equipo)
            <span class="moneda"><span>$</span><input type="number" min="0" step="10" inputmode="numeric" value="${pt.costoPartido}" data-ch="pago-cfg" data-k="costoPartido" data-fk="pg:costo"></span></label>
          <label class="check"><input type="checkbox" data-ch="pago-cfg" data-k="cobrarWO" ${pt.cobrarWO ? 'checked' : ''}> Cobrar también los partidos de defoul</label>
          ${t.liguilla.equipos ? `<label class="check"><input type="checkbox" data-ch="pago-cfg" data-k="cobrarLiguilla" ${pt.cobrarLiguilla !== false ? 'checked' : ''}> Cobrar también los partidos de liguilla</label>` : ''}
        </div>
        <div class="pagos-resumen cuatro">
          <div><span>Cargos</span><b>${money(totalCargos)}</b><small>${plural(partidos, 'partido jugado', 'partidos jugados')}${porJugar ? ` · ${porJugar} programados sin cobrar` : ''}</small></div>
          <div><span>Abonado</span><b class="verde">${money(totalAbonos)}</b><small>${plural(cuentas.reduce((s, x) => s + x.c.partidosPagados, 0), 'partido pagado', 'partidos pagados')}</small></div>
          <div><span>Por cobrar</span><b class="${pendiente > 0 ? 'oro' : 'verde'}">${money(pendiente)}</b><small>${plural(cuentas.filter(x => x.c.saldo > 0).length, 'equipo debe', 'equipos deben')}</small></div>
          <div><span>A favor</span><b class="verde">${money(aFavor)}</b><small>${plural(cuentas.filter(x => x.c.aFavor > 0).length, 'equipo pagó de más', 'equipos pagaron de más')}</small></div>
        </div>
        <p class="ayuda" style="margin:12px 0 0">El cargo de cada partido aparece en cuanto capturas su resultado en <b>Rol y resultados</b> (o en la <b>Liguilla</b>); si borras el partido o le quitas el resultado, su cargo se quita.
          Si un equipo abona de más, lo que sobra se aplica a lo que deba y, si no debe nada, queda <b>a favor</b> para sus próximos partidos.</p>
      </section>
      <section class="card">
        <div class="card-h"><h2>Estado de cuenta por equipo</h2></div>
        ${cuentas.length ? cuentas.map(x => cuentaEd(t, pt, x.e, x.c)).join('') : '<p class="muted">Todavía no hay equipos en este torneo.</p>'}
      </section>`;
  }

  const ESTADO_CARGO = { pagado: ['ok', 'Pagado'], parcial: ['next', 'Parcial'], pendiente: ['warn', 'Pendiente'], 'sin-costo': ['', 'Sin costo'] };

  function cuentaEd(t, pt, e, c) {
    const id = esc(e.id);
    const hoy = P.isoFecha(new Date());
    const chip = c.saldo > 0 ? `<span class="chip warn">Debe ${money(c.saldo)}</span>`
      : c.saldo < 0 ? `<span class="chip ok">Saldo a favor ${money(c.aFavor)}</span>`
      : c.totalCargos > 0 ? '<span class="chip ok">Al corriente</span>' : '<span class="chip">Sin cargos</span>';
    const sugerido = c.saldo > 0 ? Math.min(c.saldo, pt.costoPartido || c.saldo) : (pt.costoPartido || '');
    const opciones = c.cargos.filter(x => x.tipo === 'partido').map(x => {
      const falta = Math.max(0, x.monto - x.pagado);
      return `<option value="${esc(x.id)}" data-falta="${falta}">${esc(x.fecha ? P.fmtFecha(x.fecha) : 'Sin fecha')} · ${esc(x.concepto)}${x.jugado ? '' : ` · ${esc(x.resultado.toLowerCase())}`}${falta > 0 ? ` (falta ${money(falta)})` : ' (pagado)'}</option>`;
    }).reverse().join('');
    const [tSaldo, cSaldo, nSaldo] = c.saldo > 0
      ? ['Debe', 'oro', c.partidosPorPagar ? `${plural(c.partidosPorPagar, 'partido', 'partidos')} por pagar` : 'Cargos extra por pagar']
      : c.saldo < 0
        ? ['Saldo a favor', 'verde', c.partidosAdelantados
          ? `Pagó de más: alcanza para ${plural(c.partidosAdelantados, 'partido más', 'partidos más')}`
          : 'Pagó de más: se aplica a sus próximos partidos']
        : ['Saldo', 'verde', 'Al corriente'];
    const filasCargos = c.cargos.slice().reverse().map(x => {
      const [ec, et] = ESTADO_CARGO[x.estado];
      return `<tr><td class="m-fecha">${esc(x.fecha ? P.capital(P.fmtFecha(x.fecha)) : '—')}</td>
        <td class="izq m-concepto">${esc(x.concepto)}${x.resultado ? `<span class="muted small"> · ${esc(x.resultado)}</span>` : ''}</td>
        <td class="m-cargo" data-l="Cargo">${money(x.monto)}</td><td class="m-pagado" data-l="Pagado">${money(x.pagado)}</td><td class="m-estado"><span class="chip ${ec}">${et}</span></td>
        <td class="m-acc">${x.tipo === 'extra' ? `<button class="btn icon danger sm" data-act="borrar-mov" data-id="${id}" data-mov="${esc(x.id)}" title="Quitar cargo" aria-label="Quitar cargo">${ICO.basura}</button>` : ''}</td></tr>`;
    }).join('');
    const nombrePartido = pid => {
      const x = c.cargos.find(k => k.id === pid), y = c.programados.find(k => k.id === pid);
      if (x) return `${x.fecha ? P.fmtFecha(x.fecha) + ' · ' : ''}${x.concepto}`;
      if (y) return `${y.fecha ? P.fmtFecha(y.fecha) + ' · ' : ''}${y.concepto} (por jugar: se aplicó a lo pendiente)`;
      return 'Partido eliminado (se aplicó a lo pendiente)';
    };
    const filasAbonos = c.abonos.slice().reverse().map(a => `<tr>
        <td class="m-fecha">${esc(a.fecha ? P.capital(P.fmtFecha(a.fecha)) : '—')}</td>
        <td class="verde m-monto"><b>${money(a.monto)}</b></td>
        <td class="m-forma">${esc(PG.nombreMetodo(a.metodo))}</td>
        <td class="izq m-dest" data-l="Abono a">${a.partidoId ? esc(nombrePartido(a.partidoId)) : 'Pago del día'}</td>
        <td class="izq m-nota" data-l="Nota">${esc(a.nota)}</td>
        <td class="muted small m-reg" data-l="Registrado">${a.creado ? esc(new Date(a.creado).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })) : ''}</td>
        <td class="m-acc"><button class="btn icon danger sm" data-act="borrar-mov" data-id="${id}" data-mov="${esc(a.id)}" title="Borrar abono" aria-label="Borrar abono">${ICO.basura}</button></td>
      </tr>`).join('');
    const img = S.imgCuenta[e.id];

    return `<details class="eq-ed cuenta" data-cuenta="${id}" ${S.abiertosPagos.has(e.id) ? 'open' : ''}>
      <summary>${bdg(e)}<span class="eq-ed-nom">${esc(e.nombre)}</span>
        <span class="muted small">${plural(c.partidos, 'jugado', 'jugados')}${c.porJugar ? ` · ${c.porJugar} por jugar` : ''}</span>${chip}<span class="chev">${ICO.chev}</span></summary>
      <div class="eq-ed-body">
        <div class="pagos-resumen chico">
          <div><span>Cargos</span><b>${money(c.totalCargos)}</b>
            <small>${plural(c.partidos, 'partido jugado', 'partidos jugados')}${c.extras.length ? ` + ${plural(c.extras.length, 'extra', 'extras')}` : ''}</small></div>
          <div><span>Abonado</span><b class="verde">${money(c.totalAbonos)}</b>
            <small>${plural(c.partidosPagados, 'partido pagado', 'partidos pagados')}</small></div>
          <div><span>${tSaldo}</span><b class="${cSaldo}">${money(Math.abs(c.saldo))}</b><small>${nSaldo}</small></div>
        </div>
        ${c.programados.length ? `<div class="prog-cuenta"><span class="f-label">${plural(c.programados.length, 'partido programado', 'partidos programados')} · se cobran cuando tengan resultado</span>
          <ul>${c.programados.map(x => `<li><b>${esc(x.fecha ? P.capital(P.fmtFecha(x.fecha)) : 'Sin fecha')}</b><span>${esc(x.concepto)}</span><span class="muted small">${esc(x.resultado === 'Pospuesto' ? 'Pospuesto' : x.hora ? P.fmtHora(x.hora) : 'Por jugar')}</span></li>`).join('')}</ul></div>` : ''}

        <form class="form-pago" data-form="abono" data-id="${id}" data-saldo="${c.saldo}" autocomplete="off">
          <label class="f">Fecha del abono<input type="date" name="fecha" value="${hoy}" required></label>
          <label class="f">Monto<span class="moneda"><span>$</span><input type="number" name="monto" min="1" step="any" inputmode="decimal" value="${sugerido}" required></span></label>
          <label class="f ancho">Abono a<select name="partido" data-autofill="1">
            <option value="" data-falta="${Math.max(0, c.saldo)}">Pago del día (se aplica a lo que deba)</option>${opciones}</select></label>
          <label class="f">Forma de pago<select name="metodo" required>
            <option value="efectivo">Efectivo</option><option value="transferencia">Transferencia</option></select></label>
          <label class="f ancho">Nota (opcional)<input type="text" name="nota" maxlength="120" placeholder="Ej. pagó el capitán"></label>
          <p class="ayuda nota-abono" data-nota-abono>${esc(PG.notaAbono(c.saldo, Math.max(0, c.saldo), sugerido, false))}</p>
          <button class="btn green" type="submit">${ICO.mas} Registrar abono</button>
        </form>
        <details class="mas"><summary>Agregar un cargo extra (inscripción, multa…)</summary>
          <form class="form-pago" data-form="cargo" data-id="${id}" autocomplete="off">
            <label class="f ancho">Concepto<input type="text" name="nota" required maxlength="120" placeholder="Ej. Inscripción"></label>
            <label class="f">Monto<span class="moneda"><span>$</span><input type="number" name="monto" min="1" step="any" inputmode="decimal" required></span></label>
            <label class="f">Fecha<input type="date" name="fecha" value="${hoy}"></label>
            <button class="btn" type="submit">${ICO.mas} Agregar cargo</button>
          </form>
        </details>

        <div><span class="f-label">Partidos y cargos</span>
          ${filasCargos ? `<div class="tabla-wrap"><table class="tabla mini movs cargos"><thead><tr><th>Fecha</th><th class="izq">Concepto</th><th>Cargo</th><th>Pagado</th><th>Estado</th><th></th></tr></thead><tbody>${filasCargos}</tbody></table></div>`
            : `<p class="muted small" style="margin:0">${c.programados.length ? 'Todavía no juega ningún partido: no hay nada que cobrar.' : 'Sin partidos todavía.'}</p>`}</div>
        <div><span class="f-label">Abonos registrados</span>
          ${filasAbonos ? `<div class="tabla-wrap"><table class="tabla mini movs abonos"><thead><tr><th>Fecha</th><th>Monto</th><th>Forma</th><th class="izq">Abono a</th><th class="izq">Nota</th><th>Registrado</th><th></th></tr></thead><tbody>${filasAbonos}</tbody></table></div>`
            : '<p class="muted small" style="margin:0">Todavía no hay abonos.</p>'}</div>

        <div class="cuenta-img">
          <span class="f-label">Imagen para enviar por WhatsApp</span>
          <div class="img-cuenta" id="img-cuenta-${id}">${img && img.url ? `<img src="${img.url}" alt="Estado de cuenta de ${esc(e.nombre)}">` : '<span class="muted small">Generando imagen…</span>'}</div>
          <div class="img-acc">
            <button class="btn green" data-act="compartir-cuenta" data-id="${id}">${ICO.subir} Enviar por WhatsApp</button>
            <button class="btn" data-act="copiar-cuenta" data-id="${id}">Copiar imagen</button>
            <button class="btn ghost" data-act="descargar-cuenta" data-id="${id}">${ICO.bajar} Descargar</button>
          </div>
        </div>
      </div>
    </details>`;
  }

  /* Imagen del estado de cuenta: se prepara al abrir el equipo para poder compartirla al instante */
  function datosImagen(t, e) {
    const pt = PG.torneo(S.pagos, t.id);
    const ahora = new Date();
    return {
      torneo: t.nombre,
      equipo: { nombre: e.nombre, logo: e.logo, jugadores: e.jugadores },
      cuenta: PG.cuenta(t, pt, e),
      fechaLarga: ahora.toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' }),
      generado: ahora.toLocaleString('es-MX', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
    };
  }
  const claveImagen = d => JSON.stringify([d.torneo, d.equipo, d.cuenta.costo, d.cuenta.cargos.map(c => [c.id, c.fecha, c.monto, c.pagado, c.concepto, c.resultado]),
    d.cuenta.programados.map(x => [x.id, x.fecha, x.hora, x.concepto, x.resultado]),
    d.cuenta.abonos.map(a => [a.id, a.monto, a.metodo, a.partidoId]), d.fechaLarga]);

  async function prepararImagen(e) {
    const t = torneo();
    if (!t || !S.pagos) return null;
    const d = datosImagen(t, e);
    const clave = claveImagen(d);
    const previa = S.imgCuenta[e.id];
    if (previa && previa.clave === clave) return previa;
    if (previa && previa.generando === clave) return previa.promesa;
    const promesa = PG.generarImagen(d).then(blob => {
      if (!blob) return null;
      if (S.imgCuenta[e.id] && S.imgCuenta[e.id].url) URL.revokeObjectURL(S.imgCuenta[e.id].url);
      const r = { clave, blob, url: URL.createObjectURL(blob), nombre: `estado-de-cuenta-${P.slug(e.nombre)}.png`, texto: `Estado de cuenta de ${e.nombre} · ${t.nombre}` };
      S.imgCuenta[e.id] = r;
      const caja = document.getElementById(`img-cuenta-${e.id}`);
      if (caja) caja.innerHTML = `<img src="${r.url}" alt="Estado de cuenta de ${esc(e.nombre)}">`;
      return r;
    });
    S.imgCuenta[e.id] = Object.assign({}, previa || {}, { generando: clave, promesa });
    return promesa;
  }
  function prepararImagenesAbiertas() {
    if (S.seccion !== 'pagos' || !S.pagos) return;
    const t = torneo();
    if (!t) return;
    S.abiertosPagos.forEach(id => { const e = t.equipos.find(x => x.id === id); if (e) prepararImagen(e); });
  }

  function descargarBlob(blob, nombre) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nombre;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  async function accionImagen(tipo, e) {
    let r = S.imgCuenta[e.id];
    const t = torneo();
    const listo = r && r.blob && r.clave === claveImagen(datosImagen(t, e));
    if (!listo) { toast('Preparando la imagen…'); r = await prepararImagen(e); }
    if (!r || !r.blob) { toast('No se pudo generar la imagen.', 'err'); return; }
    if (tipo === 'descargar') { descargarBlob(r.blob, r.nombre); return; }
    if (tipo === 'copiar') {
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': r.blob })]);
        toast('Imagen copiada. Pégala en el chat de WhatsApp (Ctrl + V).');
      } catch (err) { descargarBlob(r.blob, r.nombre); toast('No se pudo copiar; se descargó la imagen para que la adjuntes.'); }
      return;
    }
    const file = new File([r.blob], r.nombre, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: r.texto, text: r.texto }); }
      catch (err) { if (err && err.name !== 'AbortError') { descargarBlob(r.blob, r.nombre); toast('Se descargó la imagen; adjúntala en WhatsApp.'); } }
    } else {
      descargarBlob(r.blob, r.nombre);
      toast('Imagen descargada. En computadora usa “Copiar imagen” y pégala en WhatsApp Web.');
    }
  }

  function registrarMovimiento(f, tipo) {
    const t = torneo();
    if (!t || !S.pagos) return;
    const e = t.equipos.find(x => x.id === f.dataset.id);
    if (!e) return;
    const fd = new FormData(f);
    const monto = Math.round(P.num(fd.get('monto')) * 100) / 100;
    if (!(monto > 0)) { toast('Escribe un monto mayor a cero.', 'err'); return; }
    const pt = PG.torneo(S.pagos, t.id);
    PG.equipo(pt, e.id).movimientos.push({
      id: P.uid(), tipo, fecha: String(fd.get('fecha') || P.isoFecha(new Date())), monto,
      partidoId: tipo === 'abono' ? String(fd.get('partido') || '') : '',
      metodo: tipo === 'abono' ? (fd.get('metodo') === 'transferencia' ? 'transferencia' : 'efectivo') : '',
      nota: String(fd.get('nota') || '').trim().slice(0, 120), creado: new Date().toISOString()
    });
    S.abiertosPagos.add(e.id);
    cambioPagos();
    const c = PG.cuenta(t, pt, e);
    toast(tipo === 'abono'
      ? `Abono de ${money(monto)} registrado a ${e.nombre}.${c.aFavor > 0 ? ` Le quedan ${money(c.aFavor)} a favor.` : ''}`
      : `Cargo de ${money(monto)} agregado a ${e.nombre}.`);
  }

  /** Avisa, antes de registrar, qué pasará con el abono (si paga de más, cuánto queda a favor). */
  function pintarNotaAbono(f) {
    const nota = f.querySelector('[data-nota-abono]');
    if (!nota) return;
    const sel = f.elements.partido, opt = sel && sel.selectedOptions[0];
    nota.textContent = PG.notaAbono(P.num(f.dataset.saldo), opt ? P.num(opt.dataset.falta) : 0,
      P.num(f.elements.monto && f.elements.monto.value), !!(sel && sel.value));
  }

  /* ---------- sección: galerías ---------- */
  const galeriasOrdenadas = t => t.galerias.slice().sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));

  /** Títulos sugeridos: los partidos del torneo (los más recientes primero). */
  function titulosSugeridos(t) {
    const out = [];
    const lg = P.liguilla(t);
    if (lg) lg.rondas.slice().reverse().forEach(rd => rd.partidos.forEach(x => {
      const A = P.equipoPorId(t, x.local), B = P.equipoPorId(t, x.visita);
      if (A && B) out.push({ titulo: `${rd.nombre === 'Final' ? 'Final' : P.capital(x.nombre)}: ${A.nombre} vs ${B.nombre}`, fecha: x.m.fecha });
    }));
    P.partidosOrdenados(t, null, true).forEach(p => {
      const A = P.equipoPorId(t, p.local), B = P.equipoPorId(t, p.visita);
      if (A && B && A !== B) out.push({ titulo: `${A.nombre} vs ${B.nombre}`, fecha: p.fecha });
    });
    return out.slice(0, 60);
  }

  function galeriaEd(g) {
    const id = esc(g.id);
    const subiendo = S.subiendoGal[g.id];
    const fotos = g.fotos.map((f, i) => `<li>
        ${P.imgTag(f.mini, '')}
        <div class="gal-ed-acc">
          ${i ? `<button class="btn icon sm" data-act="portada-foto" data-gal="${id}" data-foto="${esc(f.id)}" title="Usar como portada" aria-label="Usar como portada">${ICO.estrella}</button>` : '<span class="chip ok">Portada</span>'}
          <button class="btn icon sm danger" data-act="borrar-foto" data-gal="${id}" data-foto="${esc(f.id)}" title="Quitar foto" aria-label="Quitar foto">${ICO.basura}</button>
        </div>
      </li>`).join('');
    return `<details class="eq-ed gal-ed" data-gal="${id}" ${S.abiertosGal.has(g.id) ? 'open' : ''}>
      <summary>
        <span class="gal-portada">${g.fotos[0] ? P.imgTag(g.fotos[0].mini, '') : ICO.foto}</span>
        <span class="eq-ed-nom">${esc(g.titulo)}</span>
        <span class="muted small">${g.fecha ? esc(P.fmtFecha(g.fecha)) + ' · ' : ''}${plural(g.fotos.length, 'foto', 'fotos')}</span>
        <span class="chev">${ICO.chev}</span>
      </summary>
      <div class="eq-ed-body">
        <div class="eq-ed-fila">
          <label class="f">Título<input type="text" value="${esc(g.titulo)}" data-ch="galeria" data-k="titulo" data-gal="${id}" data-fk="g:${id}:titulo" maxlength="80"></label>
          <label class="f gal-fecha">Fecha<input type="date" value="${esc(g.fecha)}" data-ch="galeria" data-k="fecha" data-gal="${id}" data-fk="g:${id}:fecha"></label>
        </div>
        <div class="toolbar" style="margin:0">
          <label class="btn green${subiendo ? ' subiendo' : ''}">${ICO.foto} Subir fotos<input type="file" accept="image/*" multiple hidden data-galeria="${id}"></label>
          <span class="muted small" id="gal-prog-${id}">${esc(subiendo || '')}</span>
          <span class="sep"></span>
          <button class="btn sm danger" data-act="borrar-galeria" data-gal="${id}">${ICO.basura} Eliminar galería</button>
        </div>
        ${fotos ? `<ul class="gal-ed-fotos">${fotos}</ul>` : '<p class="muted small" style="margin:0">Sin fotos todavía. Puedes elegir varias a la vez.</p>'}
      </div>
    </details>`;
  }

  function secGalerias(t) {
    const hoy = P.isoFecha(new Date());
    const hash = encodeURIComponent(t.id);
    const sug = titulosSugeridos(t);
    const lista = galeriasOrdenadas(t);
    return `<section class="card">
        <div class="card-h"><h2>Nueva galería</h2>
          <a class="btn sm ghost" href="index.html?borrador=1#${hash}/galerias" target="_blank" rel="noopener">${ICO.ojo} Ver en la página</a></div>
        <p class="ayuda">Crea una galería para cada ocasión: un partido, la premiación de la final… Ponle título y fecha, súbele las fotos y presiona <b>Publicar</b>:
          aparecen en la pestaña <b>Galerías</b> de la página pública. Las fotos se reducen solas para que carguen rápido.</p>
        <form class="form-gal" data-form="galeria" autocomplete="off">
          <label class="f">Título<input type="text" name="titulo" required maxlength="80" placeholder="Ej. Premiación de la final" data-fk="gal-nueva"></label>
          <label class="f">Fecha<input type="date" name="fecha" value="${hoy}"></label>
          ${sug.length ? `<label class="f">O toma el título de un partido<select data-gal-sugerido="1"><option value="">Elige un partido…</option>
            ${sug.map(x => `<option data-titulo="${esc(x.titulo)}" data-fecha="${esc(x.fecha)}">${esc(x.fecha ? P.capital(P.fmtFecha(x.fecha)) + ' · ' : '')}${esc(x.titulo)}</option>`).join('')}</select></label>` : ''}
          <button class="btn green" type="submit">${ICO.mas} Crear galería</button>
        </form>
      </section>
      <section class="card">
        <div class="card-h"><h2>Galerías · ${lista.length}</h2></div>
        ${lista.length ? lista.map(galeriaEd).join('') : '<p class="muted" style="margin:0">Todavía no hay galerías en este torneo.</p>'}
      </section>`;
  }

  async function subirFotos(input) {
    const files = [...(input.files || [])];
    input.value = '';
    const t = torneo();
    const g = t && t.galerias.find(x => x.id === input.dataset.galeria);
    if (!g || !files.length) return;
    if (S.subiendoGal[g.id]) { toast('Espera a que terminen de subirse las fotos anteriores.', 'err'); return; }
    const avance = txt => {
      S.subiendoGal[g.id] = txt;
      const el = document.getElementById('gal-prog-' + g.id);
      if (el) el.textContent = txt;
    };
    S.abiertosGal.add(g.id);
    avance('Preparando fotos…');
    render();
    const LOTE = 8;                       // cada lote se sube en un solo cambio del repositorio
    let n = 0, fallos = 0;
    try {
      for (let i = 0; i < files.length; i += LOTE) {
        const listas = [];
        for (const [j, file] of files.slice(i, i + LOTE).entries()) {
          avance(`Preparando foto ${i + j + 1} de ${files.length}…`);
          try {
            const img = await cargarImagen(file);
            const grande = await procesarImagen(file, OPC_IMG.galeria, img);
            const mini = await procesarImagen(file, OPC_IMG.mini, img);
            if (img.close) img.close();
            listas.push({ id: P.uid(), grande, mini });
          } catch (err) { fallos++; }
        }
        if (!listas.length) continue;
        if (modoPrueba()) {
          listas.forEach(x => g.fotos.push({ id: x.id, ruta: x.mini.url, mini: x.mini.url }));
        } else {
          const carpeta = `media/${P.slug(t.id)}/galerias/${g.id}`;
          const archivos = [];
          listas.forEach(x => {
            x.ruta = `${carpeta}/${x.id}.${x.grande.ext}`;
            x.rutaMini = `${carpeta}/${x.id}-mini.${x.mini.ext}`;
            archivos.push({ ruta: x.ruta, base64: x.grande.base64 }, { ruta: x.rutaMini, base64: x.mini.base64 });
          });
          const antes = n;
          await P.subirArchivosGitHub(repoDe(S.conn), S.conn.token, archivos, `Galería: ${g.titulo} (${plural(listas.length, 'foto', 'fotos')})`,
            h => avance(`Subiendo a GitHub… ${Math.min(files.length, antes + Math.ceil(h / 2))} de ${files.length}`));
          listas.forEach(x => { P.cacheImg[x.rutaMini] = x.mini.url; g.fotos.push({ id: x.id, ruta: x.ruta, mini: x.rutaMini }); });
        }
        n += listas.length;
        cambio(true);                    // lo que ya subió queda guardado aunque falle el siguiente lote
      }
    } catch (err) {
      toast(`No se pudieron subir todas las fotos: ${mensajeError(err)}`, 'err');
    } finally {
      delete S.subiendoGal[g.id];
      render();
    }
    if (n) toast(`${plural(n, 'foto agregada', 'fotos agregadas')} a “${g.titulo}”${fallos ? ` (${fallos} no se pudieron leer)` : ''}. Presiona Publicar para que todos las vean.`);
    else if (fallos) toast('No pude leer esas fotos. Prueba con JPG o PNG.', 'err');
  }

  /* ---------- sección: información y reglamento ---------- */
  const EJEMPLO_INFO = '# Reglamento\n- Los partidos son a ganar 3 de 5 sets.\n- **Tolerancia:** 10 minutos; después se pierde por defoul.\n\n# Premios\n1. Primer lugar: trofeo y medallas\n2. Segundo lugar: medallas\n\nInscripciones e informes: https://wa.me/...';

  function secInfo(t) {
    const adjuntos = t.infoAdjuntos.map(a => {
      const id = esc(a.id);
      return `<li>
        <span class="adj-prev ${a.tipo}">${a.tipo === 'img' ? P.imgTag(a.ruta, '') : 'PDF'}</span>
        <input type="text" value="${esc(a.nombre)}" data-ch="adjunto" data-adj="${id}" data-fk="adj:${id}" maxlength="80" aria-label="Nombre del archivo">
        <button class="btn icon danger" data-act="borrar-adj" data-adj="${id}" title="Quitar" aria-label="Quitar ${esc(a.nombre)}">${ICO.basura}</button>
      </li>`;
    }).join('');
    const hash = encodeURIComponent(t.id);
    return `<section class="card">
        <div class="card-h"><h2>Reglamento e información</h2>
          <a class="btn sm ghost" href="index.html?borrador=1#${hash}/info" target="_blank" rel="noopener">${ICO.ojo} Ver en la página</a></div>
        <p class="ayuda">Lo que escribas aquí aparece en la pestaña <b>Información</b> de la página pública, con el título “Reglamento e información del torneo”.
          Formato sencillo: una línea que empiece con <code>#</code> es un título, con <code>-</code> es una viñeta, con <code>1.</code> es una lista numerada,
          <code>**texto**</code> va en negritas y los enlaces (https://…) se pueden tocar.</p>
        <div class="info-ed">
          <label class="f">Texto<textarea rows="18" data-ch="torneo" data-k="info" data-vivo="info" data-fk="t:info" placeholder="${esc(EJEMPLO_INFO)}">${esc(t.info)}</textarea></label>
          <div><span class="f-label">Así se verá</span>
            <div class="info-prev info-texto" id="info-prev">${P.formatoInfo(t.info) || '<p class="muted">Escribe a la izquierda para ver cómo queda.</p>'}</div></div>
        </div>
      </section>
      <section class="card">
        <div class="card-h"><h2>Imágenes y documentos</h2></div>
        <p class="ayuda">Opcional: sube el cartel del torneo, fotos o el reglamento en PDF. Se muestran debajo del texto. Las imágenes se reducen solas.</p>
        ${adjuntos ? `<ul class="adjuntos-ed">${adjuntos}</ul>` : ''}
        <label class="btn green">${ICO.mas} Subir imagen o PDF<input type="file" accept="image/*,application/pdf,.pdf" multiple hidden data-adjunto="1"></label>
      </section>`;
  }

  let tInfo = null;
  function escribiendoInfo(el) {
    const t = torneo();
    if (!t) return;
    t.info = el.value;
    S.version++;
    if (!S.dirty) { S.dirty = true; const h = $('.barra'); if (h) h.outerHTML = barra(); }
    clearTimeout(tInfo);
    tInfo = setTimeout(() => {
      const prev = $('#info-prev');
      if (prev) prev.innerHTML = P.formatoInfo(t.info) || '<p class="muted">Escribe a la izquierda para ver cómo queda.</p>';
      P.guardarBorrador({ data: S.data, fecha: new Date().toISOString() });
    }, 250);
  }

  const leerDataURL = file => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = rej;
    r.readAsDataURL(file);
  });

  async function subirAdjuntos(input) {
    const files = [...(input.files || [])];
    input.value = '';
    const t = torneo();
    if (!t || !files.length) return;
    let n = 0;
    for (const file of files) {
      const esPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
      const nombre = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 80) || (esPdf ? 'Reglamento' : 'Imagen');
      let url, ext;
      if (esPdf) {
        const maxMB = modoPrueba() ? 1.5 : 15;
        if (file.size > maxMB * 1024 * 1024) { toast(`“${nombre}” pesa más de ${maxMB} MB.`, 'err'); continue; }
        url = (await leerDataURL(file)).replace(/^data:[^;]*;base64,/, 'data:application/pdf;base64,');
        ext = 'pdf';
      } else {
        toast('Preparando imagen…');
        try { const img = await procesarImagen(file, OPC_IMG.info); url = img.url; ext = img.ext; }
        catch (err) { toast(`No pude leer “${nombre}”. Prueba con JPG o PNG.`, 'err'); continue; }
      }
      let ruta = url;
      if (!modoPrueba()) {
        ruta = `media/${P.slug(t.id)}/info-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}.${ext}`;
        toast(`Subiendo “${nombre}” a GitHub…`);
        try {
          await P.escribirArchivoGitHub(repoDe(S.conn), S.conn.token, ruta, url.slice(url.indexOf(',') + 1), null, `Información del torneo: ${nombre}`);
        } catch (err) { toast(mensajeError(err), 'err'); continue; }
        if (!esPdf) P.cacheImg[ruta] = url;
      }
      t.infoAdjuntos.push({ id: P.uid(), nombre, tipo: esPdf ? 'pdf' : 'img', ruta });
      n++;
    }
    if (!n) return;
    cambio(true);
    toast(`${n === 1 ? 'Archivo agregado' : `${n} archivos agregados`}. Presiona Publicar para que todos lo vean.`);
  }

  /* ---------- sección: configuración ---------- */
  function secConexion() {
    const c = S.conn || {};
    const info = modoPrueba()
      ? 'Estás en <b>modo prueba</b>: los cambios se guardan solo en este navegador. Usa “Descargar” para obtener el archivo de datos, o conecta GitHub para publicar.'
      : `Conectado a <b>${esc(c.owner)}/${esc(c.repo)}</b> (rama ${esc(c.branch || 'main')}). El token está guardado solo en este navegador.`;
    return `<section class="card full">
      <div class="card-h"><h2>Conexión y respaldo</h2></div>
      <p class="muted">${info}</p>
      <div class="toolbar" style="margin-bottom:0">
        ${modoPrueba()
          ? `<button class="btn primary" data-act="desconectar">Conectar con GitHub</button>`
          : `<button class="btn" data-act="recargar">${ICO.recargar} Recargar desde GitHub</button>
             <button class="btn ghost" data-act="desconectar">${ICO.salir} Cambiar conexión</button>`}
        <button class="btn ghost" data-act="exportar">${ICO.bajar} Descargar respaldo</button>
        <button class="btn ghost" data-act="importar">${ICO.subir} Importar respaldo</button>
      </div>
    </section>`;
  }

  function secConfig(t) {
    const base = location.href.replace(/[#?].*$/, '').replace(/admin\.html$/, '');
    const enlace = `${base}#${encodeURIComponent(t.id)}`;
    const r = t.reglas;
    const regla = (k, label, ayuda, min, max) => `<label class="f">${label}
      <input type="number" step="1" value="${r[k]}" data-ch="regla" data-k="${k}" data-fk="r:${k}" ${min != null ? `min="${min}"` : ''} ${max != null ? `max="${max}"` : ''}>
      ${ayuda ? `<span class="small" style="color:var(--dim)">${ayuda}</span>` : ''}</label>`;
    return `<div class="config-grid">
      <section class="card">
        <div class="card-h"><h2>Datos del torneo</h2></div>
        <div class="campos-form">
          <label class="f">Nombre<input type="text" value="${esc(t.nombre)}" data-ch="torneo" data-k="nombre" data-fk="t:nombre" maxlength="40"></label>
          <label class="f">Descripción (días, sede)<input type="text" value="${esc(t.descripcion)}" data-ch="torneo" data-k="descripcion" data-fk="t:desc" maxlength="120" placeholder="Martes y jueves"></label>
          <label class="f">Aviso para el público (opcional)<textarea rows="3" data-ch="torneo" data-k="aviso" data-fk="t:aviso" maxlength="400" placeholder="Ej. Esta semana no hay jornada por día festivo.">${esc(t.aviso)}</textarea></label>
          <label class="check"><input type="checkbox" data-ch="torneo" data-k="visible" ${t.visible ? 'checked' : ''}> Mostrar este torneo en la página pública</label>
          <div class="fila-fechas">
            <label class="f">Inicio del torneo<input type="date" value="${esc(t.fechaInicio)}" data-ch="torneo" data-k="fechaInicio" data-fk="t:ini"></label>
            <label class="f">Fin del torneo<input type="date" value="${esc(t.fechaFin)}" data-ch="torneo" data-k="fechaFin" data-fk="t:fin"></label>
          </div>
          <span class="small" style="color:var(--dim);margin-top:-6px">${t.fechaInicio || t.fechaFin ? `En la página se verá: “${esc(P.rangoFechas(t))}”.` : 'Las fechas se muestran en la página y en el historial.'}</span>
          <label class="check"><input type="checkbox" data-ch="torneo" data-k="finalizado" ${t.finalizado ? 'checked' : ''}> Torneo terminado: pasa al Historial con su campeón y subcampeón</label>
          <div><span class="small muted">Enlace directo a este torneo</span>
            <div class="enlace"><code>${esc(enlace)}</code><button class="btn sm" data-act="copiar-enlace" data-url="${esc(enlace)}">${ICO.link} Copiar</button></div></div>
        </div>
      </section>
      <section class="card">
        <div class="card-h"><h2>Reglas y puntuación</h2></div>
        <div class="reglas">
          ${regla('ptsVictoria', 'Puntos por ganar')}
          ${regla('ptsDerrota', 'Puntos por perder')}
          ${regla('ptsDerrotaWO', 'Puntos por perder por defoul', 'Puede ser negativo')}
          ${regla('setsParaGanar', 'Sets para ganar', '3 = a ganar 3 de 5', 1, 9)}
          ${regla('clasifican', 'Equipos que clasifican', 'Se marcan en verde y entran a la liguilla · 0 = ninguno', 0, 99)}
        </div>
        <p class="ayuda" style="margin:12px 0 0">No hay empates. Un defoul cuenta como victoria ${r.setsParaGanar}-0 en sets.</p>
      </section>
      ${secConexion()}
      <section class="card full">
        <div class="card-h"><h2>Eliminar torneo</h2></div>
        <p class="muted">Borra el torneo con sus equipos, rol y resultados. Después de publicar, solo se puede recuperar desde el historial de GitHub o un respaldo.</p>
        <button class="btn danger" data-act="borrar-torneo">${ICO.basura} Eliminar “${esc(t.nombre)}”</button>
      </section>
    </div>`;
  }

  /* ---------- carga y conexión ---------- */
  async function conectar(form) {
    const fd = new FormData(form);
    let owner = String(fd.get('owner') || '').trim();
    let repo = String(fd.get('repo') || '').trim();
    const m = /github\.com\/([^/\s]+)\/([^/\s#?]+)/i.exec(owner) || /github\.com\/([^/\s]+)\/([^/\s#?]+)/i.exec(repo);
    if (m) { owner = m[1]; repo = m[2]; }
    const c = {
      owner: owner.replace(/^@/, ''),
      repo: repo.replace(/\.git$/i, ''),
      branch: String(fd.get('branch') || '').trim() || 'main',
      dataPath: P.CFG.dataPath,
      token: String(fd.get('token') || '').trim()
    };
    const btn = form.querySelector('[type="submit"]');
    btn.disabled = true;
    btn.textContent = 'Conectando…';
    try {
      await P.verificarRepo(c, c.token);
    } catch (e) {
      renderSetup(mensajeError(e), c);
      return;
    }
    S.conn = c;
    P.guardarConexion(c);
    await cargarDatos();
  }

  async function cargarDatos() {
    $('#app').innerHTML = '<div class="cargando">Cargando torneos…</div>';
    let base = null, nuevo = false;
    S.sha = null;
    if (modoPrueba()) {
      base = await P.leerArchivoLocal();
    } else {
      try {
        const r = await P.leerGitHub(repoDe(S.conn), S.conn.token);
        base = r.data;
        S.sha = r.sha;
      } catch (e) {
        if (e.status === 404) { base = await P.leerArchivoLocal(); nuevo = true; }
        else { renderSetup(mensajeError(e), S.conn); return; }
      }
    }
    S.data = P.normalizar(base || P.datosIniciales());
    S.dirty = nuevo;
    S.version = 0;
    S.prog = null;

    const b = P.leerBorrador();
    if (b && b.data) {
      const bd = P.normalizar(b.data);
      if (JSON.stringify(bd) !== JSON.stringify(S.data)) {
        let usar = modoPrueba();
        if (!usar) {
          const cuando = b.fecha ? new Date(b.fecha).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
          usar = await dialogo({
            titulo: 'Cambios sin publicar',
            texto: `En este dispositivo hay cambios que no se publicaron${cuando ? ` (último cambio: ${cuando})` : ''}. ¿Quieres recuperarlos?`,
            ok: 'Recuperar', cancelar: 'Descartar'
          });
        }
        if (usar) { S.data = bd; S.dirty = true; } else P.borrarBorrador();
      } else {
        P.borrarBorrador();
      }
    }
    if (!S.data.torneos.some(t => t.id === S.torneoId)) S.torneoId = S.data.torneos[0] ? S.data.torneos[0].id : null;
    S.pagos = null;
    S.imgCuenta = {};
    render();
    if (nuevo) toast('El archivo de datos aún no existe en GitHub: se creará la primera vez que publiques.');
    cargarPagos().catch(() => { S.pagosEstado = 'error'; pintarEstadoPagos(); });
  }

  async function publicar() {
    if (S.publicando) return;
    if (modoPrueba()) { exportar(); return; }
    S.publicando = true;
    render();
    const versionInicio = S.version;
    const copia = JSON.parse(JSON.stringify(S.data));
    copia.actualizado = new Date().toISOString();
    const contenido = JSON.stringify(copia, null, 2) + '\n';
    const repo = repoDe(S.conn);
    const msg = `Actualizar torneos (${new Date().toLocaleString('es-MX')})`;
    try {
      let sha;
      try {
        sha = await P.escribirGitHub(repo, S.conn.token, contenido, S.sha, msg);
      } catch (e) {
        if (e.status === 409 || (e.status === 422 && /sha/i.test(e.message))) {
          const ok = await dialogo({
            titulo: 'Hay una versión más nueva',
            texto: 'Alguien (o tú desde otro dispositivo) publicó cambios después de que abriste este panel. Si continúas, tus cambios reemplazarán esa versión.',
            ok: 'Publicar mis cambios', cancelar: 'Cancelar', peligro: true
          });
          if (!ok) { const c = new Error('cancelado'); c.cancelado = true; throw c; }
          const actual = await P.leerGitHub(repo, S.conn.token);
          sha = await P.escribirGitHub(repo, S.conn.token, contenido, actual.sha, msg);
        } else throw e;
      }
      S.sha = sha;
      S.data.actualizado = copia.actualizado;
      if (S.version === versionInicio) { S.dirty = false; P.borrarBorrador(); }
      else P.guardarBorrador({ data: S.data, fecha: new Date().toISOString() });
      toast('¡Publicado! La página pública se actualiza en unos segundos.');
    } catch (e) {
      if (!e.cancelado) toast(mensajeError(e), 'err');
    } finally {
      S.publicando = false;
      render();
    }
  }

  function exportar() {
    const copia = JSON.parse(JSON.stringify(S.data));
    if (modoPrueba()) copia.actualizado = new Date().toISOString();
    const blob = new Blob([JSON.stringify(copia, null, 2) + '\n'], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = modoPrueba() ? 'torneos.json' : `respaldo-punto10-${P.isoFecha(new Date())}.json`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    if (modoPrueba()) toast('Se descargó torneos.json. Súbelo a la carpeta data/ de tu repositorio para publicarlo.');
  }

  async function importar(input) {
    const f = input.files && input.files[0];
    input.value = '';
    if (!f) return;
    let json;
    try { json = JSON.parse(await f.text()); } catch (e) { toast('El archivo no es un respaldo válido (JSON).', 'err'); return; }
    if (!json || !Array.isArray(json.torneos)) { toast('El archivo no tiene el formato de torneos de Punto 10.', 'err'); return; }
    const ok = await dialogo({
      titulo: 'Importar respaldo',
      texto: `El respaldo tiene ${plural(json.torneos.length, 'torneo', 'torneos')}. Reemplazará todo lo que hay ahora en el panel (no se publica hasta que presiones Publicar).`,
      ok: 'Reemplazar', peligro: true
    });
    if (!ok) return;
    S.data = P.normalizar(json);
    S.torneoId = S.data.torneos[0] ? S.data.torneos[0].id : null;
    S.prog = null;
    cambio(true);
    toast('Respaldo importado.');
  }

  /* ---------- imágenes: logo, foto del equipo y fotos de jugadores ---------- */
  const OPC_IMG = {
    logo: { modo: 'contener', lado: 256, alfa: true },      // cuadrado, sin recortar el logo
    foto: { modo: 'ajustar', ancho: 1280, alto: 960 },       // foto del equipo
    jugador: { modo: 'recortar', lado: 320 },               // cuadrada, centrada
    info: { modo: 'ajustar', ancho: 1600, alto: 2400 },      // carteles e imágenes del reglamento
    galeria: { modo: 'ajustar', ancho: 1600, alto: 1600, calidad: 0.82 },   // foto de galería
    mini: { modo: 'ajustar', ancho: 480, alto: 480, calidad: 0.78 }          // miniatura de galería
  };

  async function cargarImagen(file) {
    if (window.createImageBitmap) {
      try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { /* se intenta abajo */ }
    }
    return new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = rej;
      img.src = URL.createObjectURL(file);
    });
  }

  /** Reduce y comprime la imagen en el dispositivo antes de subirla. */
  async function procesarImagen(file, o, cargada) {
    const img = cargada || await cargarImagen(file);
    const w = img.width, h = img.height;
    if (!w || !h) throw new Error('imagen vacía');
    let sx = 0, sy = 0, sw = w, sh = h, cw, ch, dx = 0, dy = 0, dw, dh;
    if (o.modo === 'recortar') {
      const lado = Math.min(w, h);
      sx = (w - lado) / 2; sy = (h - lado) / 2; sw = sh = lado;
      cw = ch = dw = dh = Math.min(o.lado, lado);
    } else if (o.modo === 'contener') {
      cw = ch = o.lado;
      const k = Math.min(o.lado / w, o.lado / h);
      dw = Math.round(w * k); dh = Math.round(h * k);
      dx = Math.round((cw - dw) / 2); dy = Math.round((ch - dh) / 2);
    } else {
      const k = Math.min(1, o.ancho / w, o.alto / h);
      cw = dw = Math.round(w * k); ch = dh = Math.round(h * k);
    }
    const canvas = document.createElement('canvas');
    canvas.width = cw; canvas.height = ch;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
    const q = o.calidad || 0.85;
    let url = canvas.toDataURL('image/webp', q), ext = 'webp';
    if (!url.startsWith('data:image/webp')) {
      if (o.alfa) { url = canvas.toDataURL('image/png'); ext = 'png'; }
      else { url = canvas.toDataURL('image/jpeg', q); ext = 'jpg'; }
    }
    return { url, ext, base64: url.slice(url.indexOf(',') + 1) };
  }

  async function subirImagen(input) {
    const file = input.files && input.files[0];
    const tipo = input.dataset.img;
    input.value = '';
    if (!file || !OPC_IMG[tipo]) return;
    const t = torneo();
    const e = t && t.equipos.find(x => x.id === input.dataset.id);
    const j = tipo === 'jugador' && e ? e.jugadores.find(x => x.id === input.dataset.pl) : null;
    if (!e || (tipo === 'jugador' && !j)) return;

    toast('Preparando imagen…');
    let img;
    try { img = await procesarImagen(file, OPC_IMG[tipo]); }
    catch (err) { toast('No pude leer esa imagen. Prueba con otra en JPG o PNG.', 'err'); return; }

    let valor = img.url;                       // en modo prueba la imagen va dentro del archivo de datos
    if (!modoPrueba()) {
      const nombre = tipo === 'jugador' ? `jugador-${j.id}` : `${tipo}-${e.id}`;
      const ruta = `media/${P.slug(t.id)}/${nombre}-${Date.now().toString(36)}.${img.ext}`;
      toast('Subiendo imagen a GitHub…');
      try {
        await P.escribirArchivoGitHub(repoDe(S.conn), S.conn.token, ruta, img.base64, null,
          `Imagen de ${tipo === 'jugador' ? j.nombre : e.nombre} (${tipo})`);
      } catch (err) { toast(mensajeError(err), 'err'); return; }
      P.cacheImg[ruta] = img.url;
      valor = ruta;
    }
    if (j) j.foto = valor; else e[tipo] = valor;
    S.abiertos.add(e.id);
    cambio(true);
    toast('Imagen lista. Presiona Publicar para que todos la vean.');
  }

  /* ---------- acciones ---------- */
  async function nuevoTorneo() {
    const fd = await dialogo({
      titulo: 'Nuevo torneo',
      html: `<div class="campos">
        <label class="f full">Nombre del torneo<input type="text" name="nombre" required maxlength="40" placeholder="Ej. Nocturno, Relámpago, Copa Punto 10" autofocus></label>
        <label class="f full">Descripción (opcional)<input type="text" name="descripcion" maxlength="120" placeholder="Ej. Domingos"></label>
        <label class="f">Inicia<input type="date" name="fechaInicio"></label>
        <label class="f">Termina (opcional)<input type="date" name="fechaFin"></label>
        ${S.data.torneos.some(x => x.equipos.length) ? `<label class="f full">Equipos<select name="copiar"><option value="">Empezar sin equipos</option>
          ${S.data.torneos.filter(x => x.equipos.length).map(x => `<option value="${esc(x.id)}">Copiar los de ${esc(x.nombre)} (${x.equipos.length})</option>`).join('')}</select></label>` : ''}
      </div>`,
      ok: 'Crear torneo', campos: true
    });
    if (!fd) return;
    const nombre = String(fd.get('nombre') || '').trim();
    if (!nombre) return;
    const raiz = P.slug(nombre);
    let id = raiz, n = 2;
    while (S.data.torneos.some(t => t.id === id)) id = `${raiz}-${n++}`;
    const t = P.nuevoTorneo(nombre, id);
    t.descripcion = String(fd.get('descripcion') || '').trim();
    t.fechaInicio = String(fd.get('fechaInicio') || '');
    t.fechaFin = String(fd.get('fechaFin') || '');
    const origen = S.data.torneos.find(x => x.id === fd.get('copiar'));
    if (origen) {
      t.equipos = origen.equipos.map(x => ({ id: P.uid(), nombre: x.nombre, logo: x.logo, foto: x.foto, ajustes: {}, notaAjuste: '',
        jugadores: x.jugadores.map(j => ({ id: P.uid(), nombre: j.nombre, foto: j.foto })) }));
    }
    S.data.torneos.push(t);
    S.torneoId = id;
    S.seccion = 'equipos';
    cambio(true);
    toast(`Torneo “${nombre}” creado.`);
  }

  function agregarJornada(t) {
    const pr = prog(t);
    if (!pr.fecha) { toast('Elige el día de juego.', 'err'); return; }
    const existe = id => t.equipos.some(e => e.id === id);
    const medias = pr.filas.filter(f => (f.l && !f.v) || (!f.l && f.v));
    if (medias.length) { toast('Hay un enfrentamiento con un solo equipo elegido.', 'err'); return; }
    const completas = pr.filas.filter(f => f.l && f.v && existe(f.l) && existe(f.v));
    if (!completas.length) { toast('Elige los equipos de al menos un enfrentamiento.', 'err'); return; }
    if (completas.some(f => f.l === f.v)) { toast('Un equipo no puede jugar contra sí mismo.', 'err'); return; }
    completas.forEach(f => t.partidos.push({ id: P.uid(), local: f.l, visita: f.v, fecha: pr.fecha, hora: f.h || '', estado: 'pendiente', sl: null, sv: null }));
    pr.filas = filasVacias(t);
    S.ocultarJugadas = false;
    S.irA = 's-' + P.lunesDe(pr.fecha);
    cambio(true);
    toast(`Se ${completas.length === 1 ? 'agregó 1 partido' : `agregaron ${completas.length} partidos`} al rol.`);
  }

  async function accion(b) {
    const act = b.dataset.act;
    if (act === 'modo-prueba') {
      S.conn = { modo: 'prueba' };
      P.guardarConexion(S.conn);
      await cargarDatos();
      return;
    }
    if (!S.data) return;
    const t = torneo();
    const { p, e } = t ? buscar(t, b.dataset) : {};

    switch (act) {
      case 'publicar': return publicar();
      case 'torneo': S.torneoId = b.dataset.id; render(); window.scrollTo(0, 0); return;
      case 'seccion': S.seccion = b.dataset.sec; render(); return;
      case 'nuevo-torneo': return nuevoTorneo();

      case 'borrar-equipo': {
        if (!e) return;
        const n = t.partidos.filter(x => x.local === e.id || x.visita === e.id).length;
        const ok = await dialogo({
          titulo: `Eliminar “${e.nombre}”`,
          texto: n ? `Este equipo tiene ${plural(n, 'partido', 'partidos')} en el rol. Si lo eliminas, también se borran esos partidos y sus resultados.` : '¿Seguro que quieres eliminar este equipo?',
          ok: 'Eliminar', peligro: true
        });
        if (!ok) return;
        t.equipos = t.equipos.filter(x => x.id !== e.id);
        t.partidos = t.partidos.filter(x => x.local !== e.id && x.visita !== e.id);
        t.liguilla.partidos.forEach(m => { if (m.local === e.id) m.local = ''; if (m.visita === e.id) m.visita = ''; });
        cambio(true);
        return;
      }

      case 'prog-mas': {
        const pr = prog(t);
        pr.filas.push({ l: '', v: '', h: '' });
        S.foco = `prog:${pr.filas.length - 1}:l`;
        render();
        return;
      }
      case 'prog-quitar': {
        const pr = prog(t);
        if (pr.filas.length > 1) pr.filas.splice(+b.dataset.i, 1);
        render();
        return;
      }
      case 'prog-agregar': agregarJornada(t); return;

      case 'borrar-partido': {
        if (!p) return;
        if (P.resultado(p, t.reglas).contado) {
          const ok = await dialogo({ titulo: 'Eliminar partido', texto: 'Este partido ya tiene resultado. Si lo eliminas, la tabla se recalcula sin él y su cargo se quita de los pagos de los dos equipos.', ok: 'Eliminar', peligro: true });
          if (!ok) return;
        }
        t.partidos = t.partidos.filter(x => x !== p);
        cambio(true);
        return;
      }

      case 'borrar-mov': {
        if (!e || !S.pagos) return;
        const pt = PG.torneo(S.pagos, t.id);
        const movs = PG.equipo(pt, e.id).movimientos;
        const m = movs.find(x => x.id === b.dataset.mov);
        if (!m) return;
        const ok = await dialogo({
          titulo: m.tipo === 'abono' ? 'Borrar abono' : 'Quitar cargo',
          texto: `${m.tipo === 'abono' ? 'Abono' : 'Cargo'} de ${money(m.monto)}${m.fecha ? ` del ${P.fmtFecha(m.fecha)}` : ''} de ${e.nombre}. El saldo se recalcula.`,
          ok: 'Borrar', peligro: true
        });
        if (!ok) return;
        PG.equipo(pt, e.id).movimientos = movs.filter(x => x.id !== m.id);
        S.pagos.borrados.push(m.id);
        cambioPagos();
        return;
      }
      case 'compartir-cuenta': if (e) accionImagen('compartir', e); return;
      case 'copiar-cuenta': if (e) accionImagen('copiar', e); return;
      case 'descargar-cuenta': if (e) accionImagen('descargar', e); return;
      case 'reintentar-pagos': await cargarPagos(); render(); return;

      case 'lig-acomodar': {
        if (ligConDatos(t)) {
          const ok = await dialogo({ titulo: 'Acomodar con la tabla', texto: 'Los cruces de la primera ronda se vuelven a acomodar con la tabla y las siguientes rondas quedan automáticas. Las fechas y resultados capturados se conservan en su lugar de la llave.', ok: 'Acomodar' });
          if (!ok) return;
        }
        acomodarLiguilla(t);
        cambio(true);
        toast('Cruces acomodados con la tabla.');
        return;
      }

      case 'borrar-galeria': {
        const g = t.galerias.find(x => x.id === b.dataset.gal);
        if (!g) return;
        const ok = await dialogo({ titulo: `Eliminar “${g.titulo}”`, texto: `Se quita la galería con sus ${plural(g.fotos.length, 'foto', 'fotos')} de la página (al publicar).`, ok: 'Eliminar', peligro: true });
        if (!ok) return;
        t.galerias = t.galerias.filter(x => x !== g);
        cambio(true);
        return;
      }
      case 'borrar-foto': case 'portada-foto': {
        const g = t.galerias.find(x => x.id === b.dataset.gal);
        const f = g && g.fotos.find(x => x.id === b.dataset.foto);
        if (!f) return;
        g.fotos = g.fotos.filter(x => x !== f);
        if (act === 'portada-foto') g.fotos.unshift(f);
        cambio(true);
        return;
      }

      case 'borrar-adj': {
        t.infoAdjuntos = t.infoAdjuntos.filter(a => a.id !== b.dataset.adj);
        cambio(true);
        return;
      }
      case 'borrar-jugador': {
        if (!e) return;
        e.jugadores = e.jugadores.filter(j => j.id !== b.dataset.pl);
        cambio(true);
        return;
      }
      case 'quitar-img': {
        if (!e) return;
        if (b.dataset.tipo === 'jugador') {
          const j = e.jugadores.find(x => x.id === b.dataset.pl);
          if (j) j.foto = '';
        } else if (b.dataset.tipo === 'logo' || b.dataset.tipo === 'foto') {
          e[b.dataset.tipo] = '';
        }
        cambio(true);
        return;
      }

      case 'reset-ajuste': if (e) { e.ajustes = {}; cambio(true); } return;
      case 'reset-todos': {
        const ok = await dialogo({ titulo: 'Quitar todos los ajustes', texto: 'La estadística de todos los equipos volverá a ser la calculada con los resultados. Las notas públicas se conservan.', ok: 'Quitar ajustes', peligro: true });
        if (!ok) return;
        t.equipos.forEach(x => { x.ajustes = {}; });
        cambio(true);
        return;
      }

      case 'copiar-enlace': {
        const url = b.dataset.url;
        try { await navigator.clipboard.writeText(url); toast('Enlace copiado.'); }
        catch (err) { window.prompt('Copia el enlace:', url); }
        return;
      }
      case 'borrar-torneo': {
        const ok = await dialogo({ titulo: `Eliminar “${t.nombre}”`, texto: 'Se borrará el torneo con sus equipos, rol y resultados. Esta acción no se puede deshacer desde el panel.', ok: 'Eliminar torneo', peligro: true });
        if (!ok) return;
        S.data.torneos = S.data.torneos.filter(x => x !== t);
        S.torneoId = S.data.torneos[0] ? S.data.torneos[0].id : null;
        S.seccion = 'equipos';
        cambio(true);
        return;
      }

      case 'exportar': exportar(); return;
      case 'importar': $('#archivo-importar').click(); return;
      case 'recargar': {
        if (S.dirty) {
          const ok = await dialogo({ titulo: 'Recargar desde GitHub', texto: 'Se descartarán los cambios que no has publicado.', ok: 'Descartar y recargar', peligro: true });
          if (!ok) return;
        }
        P.borrarBorrador();
        await cargarDatos();
        return;
      }
      case 'desconectar': {
        if (!modoPrueba()) {
          const ok = await dialogo({ titulo: 'Cambiar conexión', texto: 'Se borrará el token guardado en este navegador. Tus cambios sin publicar se conservan en este dispositivo.', ok: 'Continuar' });
          if (!ok) return;
        }
        const prev = modoPrueba() ? null : Object.assign({}, S.conn, { token: '' });
        P.borrarConexion();
        S.conn = null;
        renderSetup(null, prev);
        return;
      }
      default:
    }
  }

  function enviar(f) {
    const t = torneo();
    if (!t) return;
    if (f.dataset.form === 'abono' || f.dataset.form === 'cargo') { registrarMovimiento(f, f.dataset.form); return; }
    const fd = new FormData(f);
    const existe = nombre => t.equipos.some(x => x.nombre.trim().toLowerCase() === nombre.trim().toLowerCase());
    const jugadoresDe = nombres => nombres.map(n => ({ id: P.uid(), nombre: n.slice(0, 40), foto: '' }));
    const nuevo = (nombre, jugadores, extra) => Object.assign(
      { id: P.uid(), nombre: nombre.slice(0, 40), logo: '', foto: '', jugadores, ajustes: {}, notaAjuste: '' }, extra || {});

    if (f.dataset.form === 'galeria') {
      const titulo = String(fd.get('titulo') || '').trim();
      if (!titulo) return;
      const g = { id: P.uid(), titulo: titulo.slice(0, 80), fecha: String(fd.get('fecha') || ''), fotos: [] };
      t.galerias.unshift(g);
      S.abiertosGal.add(g.id);
      cambio(true);
      toast(`Galería “${g.titulo}” creada. Ábrela abajo y sube las fotos.`);
    } else if (f.dataset.form === 'jugador') {
      const e = t.equipos.find(x => x.id === f.dataset.id);
      const nombre = String(fd.get('nombre') || '').trim();
      if (!e || !nombre) return;
      if (e.jugadores.some(j => j.nombre.toLowerCase() === nombre.toLowerCase())) { toast('Ese jugador ya está en el equipo.', 'err'); return; }
      e.jugadores.push({ id: P.uid(), nombre: nombre.slice(0, 40), foto: '' });
      S.foco = `nj:${e.id}`;
      cambio(true);
    } else if (f.dataset.form === 'equipo') {
      const nombre = String(fd.get('nombre') || '').trim();
      if (!nombre) return;
      if (existe(nombre)) { toast('Ya hay un equipo con ese nombre.', 'err'); return; }
      const e = nuevo(nombre, jugadoresDe(separar(fd.get('jugadores'))));
      t.equipos.push(e);
      S.abiertos.add(e.id);
      S.foco = 'nuevo-equipo';
      cambio(true);
      toast(`“${nombre}” agregado. Ábrelo abajo para subir su logo y fotos.`);
    } else if (f.dataset.form === 'lote') {
      let n = 0;
      String(fd.get('lista') || '').split('\n').forEach(linea => {
        const [nom, jug] = linea.split(/:(.*)/s);
        const nombre = String(nom || '').trim();
        if (!nombre || existe(nombre)) return;
        t.equipos.push(nuevo(nombre, jugadoresDe(separar(jug))));
        n++;
      });
      if (!n) { toast('No se agregó ningún equipo (vacío o repetidos).', 'err'); return; }
      cambio(true);
      toast(`Se agregaron ${plural(n, 'equipo', 'equipos')}.`);
    } else if (f.dataset.form === 'copiar') {
      const origen = S.data.torneos.find(x => x.id === fd.get('origen'));
      if (!origen) return;
      let n = 0;
      origen.equipos.forEach(x => {
        if (existe(x.nombre)) return;
        t.equipos.push(nuevo(x.nombre, x.jugadores.map(j => ({ id: P.uid(), nombre: j.nombre, foto: j.foto })), { logo: x.logo, foto: x.foto }));
        n++;
      });
      if (!n) { toast('Esos equipos ya están en este torneo.', 'err'); return; }
      cambio(true);
      toast(`Se copiaron ${plural(n, 'equipo', 'equipos')}.`);
    }
  }

  function editar(el) {
    const t = torneo();
    if (!t) return;
    const ch = el.dataset.ch, k = el.dataset.k;
    const val = el.type === 'checkbox' ? el.checked : el.value;
    const { p, e } = buscar(t, el.dataset);

    switch (ch) {
      case 'ui': S[k] = val; render(); return;

      case 'pago-cfg': {
        if (!S.pagos) return;
        const pt = PG.torneo(S.pagos, t.id);
        if (k === 'costoPartido') pt.costoPartido = Math.max(0, Math.round(P.num(val)));
        else if (k === 'cobrarWO') pt.cobrarWO = !!val;
        else if (k === 'cobrarLiguilla') pt.cobrarLiguilla = !!val;
        pt.ts = new Date().toISOString();
        cambioPagos();
        return;
      }

      case 'prog': {
        const pr = prog(t);
        if (k === 'fecha') pr.fecha = String(val);
        else if (pr.filas[+el.dataset.i]) pr.filas[+el.dataset.i][k] = String(val);
        programarRender();
        return;
      }

      case 'torneo':
        if (k === 'nombre') { const v = String(val).trim(); if (!v) { render(); return; } t.nombre = v; }
        else if (k === 'visible' || k === 'finalizado') t[k] = !!val;
        else t[k] = String(val).trim();
        if (k === 'finalizado' && val) {           // al terminarlo, se llenan las fechas con los días de juego
          const d = P.diasDeJuego(t);
          const antes = !t.fechaInicio || !t.fechaFin;
          if (!t.fechaInicio) t.fechaInicio = d.inicio;
          if (!t.fechaFin) t.fechaFin = d.fin;
          if (antes && (t.fechaInicio || t.fechaFin)) toast(`Fechas del torneo: ${P.rangoFechas(t)}. Puedes cambiarlas aquí.`);
        }
        break;

      case 'liguilla':
        if (k === 'equipos') cambiarFormatoLiguilla(t, Number(val));
        return;

      case 'galeria': {
        const g = t.galerias.find(x => x.id === el.dataset.gal);
        if (!g) return;
        if (k === 'titulo') { const v = String(val).trim(); if (!v) { render(); return; } g.titulo = v.slice(0, 80); }
        else if (k === 'fecha') g.fecha = String(val);
        break;
      }

      case 'regla': {
        let v = Math.round(P.num(val));
        if (k === 'setsParaGanar') v = Math.min(9, Math.max(1, v));
        if (k === 'clasifican') v = Math.max(0, v);
        t.reglas[k] = v;
        break;
      }

      case 'equipo':
        if (!e) return;
        if (k === 'nombre') { const v = String(val).trim(); if (!v) { render(); return; } e.nombre = v.slice(0, 40); }
        break;

      case 'adjunto': {
        const a = t.infoAdjuntos.find(x => x.id === el.dataset.adj);
        if (!a) return;
        a.nombre = String(val).trim().slice(0, 80) || a.nombre;
        break;
      }

      case 'jugador': {
        const j = e && e.jugadores.find(x => x.id === el.dataset.pl);
        if (!j) return;
        const v = String(val).trim();
        if (!v) { render(); return; }
        j.nombre = v.slice(0, 40);
        break;
      }

      case 'partido':
        if (!p) return;
        p[k] = String(val);
        break;

      case 'marcador': {
        if (!p) return;
        p[k] = P.numONulo(val);
        const hay = p.sl != null || p.sv != null;
        if (hay && (p.estado === 'pendiente' || p.estado === 'pospuesto')) p.estado = 'jugado';
        if (!hay && p.estado === 'jugado') p.estado = 'pendiente';
        break;
      }

      case 'stat': {
        if (!e) return;
        const f = P.calcularTabla(t).find(x => x.equipo.id === e.id);
        if (!f) return;
        const v = Math.round(P.num(val));
        const auto = k === 'pts' ? f.ptsSinAjuste : f.auto[k];
        const adj = v - auto;
        if (adj) e.ajustes[k] = adj; else delete e.ajustes[k];
        break;
      }

      case 'nota':
        if (!e) return;
        e.notaAjuste = String(val).trim();
        break;

      default: return;
    }
    cambio(false);
  }

  /* ---------- eventos ---------- */
  document.addEventListener('click', ev => {
    const b = ev.target.closest('[data-act]');
    if (!b || b.disabled) return;
    if (b.tagName === 'A') return;
    ev.preventDefault();
    accion(b);
  });
  document.addEventListener('change', ev => {
    const el = ev.target;
    if (el.id === 'archivo-importar') { importar(el); return; }
    if (el.dataset && el.dataset.img && S.data) { subirImagen(el); return; }
    if (el.dataset && el.dataset.adjunto && S.data) { subirAdjuntos(el); return; }
    if (el.dataset && el.dataset.galeria && S.data) { subirFotos(el); return; }
    if (el.dataset && el.dataset.galSugerido) {     // llena el título y la fecha con el partido elegido
      const opt = el.selectedOptions[0], f = el.form;
      if (opt && opt.dataset.titulo && f) { f.elements.titulo.value = opt.dataset.titulo; if (opt.dataset.fecha) f.elements.fecha.value = opt.dataset.fecha; }
      return;
    }
    if (el.dataset && el.dataset.autofill) {   // al elegir un partido, sugiere lo que falta pagar de él
      const opt = el.selectedOptions[0], monto = el.form && el.form.elements.monto;
      const falta = opt ? P.num(opt.dataset.falta) : 0;
      if (monto && falta > 0) monto.value = falta;
      if (el.form) pintarNotaAbono(el.form);
      return;
    }
    if (el.dataset && el.dataset.ch && S.data) editar(el);
  });
  // El reglamento se guarda mientras escribes (no solo al salir del campo)
  document.addEventListener('input', ev => {
    if (ev.target.dataset && ev.target.dataset.vivo === 'info' && S.data) escribiendoInfo(ev.target);
    const f = ev.target.form;
    if (f && f.dataset.form === 'abono' && ev.target.name === 'monto') pintarNotaAbono(f);
  });
  // Recuerda qué equipos están abiertos en el editor
  document.addEventListener('toggle', ev => {
    const d = ev.target;
    if (d && d.matches && d.matches('details.cuenta')) {
      if (d.open) {
        S.abiertosPagos.add(d.dataset.cuenta);
        const t = torneo(), e = t && t.equipos.find(x => x.id === d.dataset.cuenta);
        if (e) prepararImagen(e);
      } else S.abiertosPagos.delete(d.dataset.cuenta);
    } else if (d && d.matches && d.matches('details.gal-ed')) {
      if (d.open) S.abiertosGal.add(d.dataset.gal); else S.abiertosGal.delete(d.dataset.gal);
    } else if (d && d.matches && d.matches('details.eq-ed')) {
      if (d.open) S.abiertos.add(d.dataset.eq); else S.abiertos.delete(d.dataset.eq);
    }
  }, true);
  document.addEventListener('submit', ev => {
    const f = ev.target;
    if (f.id === 'form-conexion') { ev.preventDefault(); conectar(f); return; }
    if (f.dataset && f.dataset.form) { ev.preventDefault(); enviar(f); }
  });
  document.addEventListener('keydown', ev => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 's') {
      ev.preventDefault();
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      setTimeout(() => { if (S.data && (S.dirty || modoPrueba())) publicar(); }, 0);
    }
  });
  window.addEventListener('beforeunload', ev => {
    if (S.dirty && !modoPrueba()) { ev.preventDefault(); ev.returnValue = ''; }
  });

  /* ---------- inicio ---------- */
  S.conn = P.leerConexion();
  if (S.conn && (S.conn.modo === 'prueba' || S.conn.token)) cargarDatos();
  else renderSetup();
})();

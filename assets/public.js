/* =====================================================================
   Punto 10 Fútbol Tenis — página pública (también funciona como app instalable)
   ===================================================================== */
(function () {
  'use strict';
  const P = window.P10;
  const esc = P.esc;
  const $ = s => document.querySelector(s);

  const VISTAS = [['tabla', 'Tabla'], ['rol', 'Rol de juegos'], ['liguilla', 'Liguilla'], ['equipos', 'Equipos'],
    ['galerias', 'Galerías'], ['info', 'Información']];
  const vistasDe = t => VISTAS.filter(([id]) => id !== 'liguilla' || t.liguilla.equipos);
  const SEMANAS_VISIBLES = 3;
  const st = {
    data: null, firma: '', torneoId: '', vista: 'tabla', filtro: '', todosRes: false, historial: false, galeria: '',
    preview: new URLSearchParams(location.search).has('borrador'), error: null
  };
  let TONOS = new Map();
  const bdg = (e, cls) => P.badge(e, cls, e ? TONOS.get(e.id) : null);

  const ICO = {
    aviso: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l18-8v18L3 13z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></svg>',
    ojo: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    balon: '<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7l4 3-1.5 4.5h-5L8 10z"/><path d="M12 3v4M16 10l4.5-1.5M14.5 14.5l2.5 4M9.5 14.5L7 18.5M8 10L3.5 8.5"/></svg>',
    trofeo: '<svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/></svg>',
    doc: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/></svg>',
    foto: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h3l2-3h6l2 3h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="4"/></svg>',
    bajar: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v12M6 10l6 6 6-6M4 20h16"/></svg>',
    cerrar: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    compartir: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>'
  };

  /* ---------- datos ---------- */
  const torneosVisibles = () => (st.data ? st.data.torneos.filter(t => t.visible) : []);
  function torneo() {
    const ts = torneosVisibles();
    return ts.find(t => t.id === st.torneoId) || ts.find(t => !t.finalizado) || null;
  }

  function leerHash() {
    const [t, v, g] = decodeURIComponent(location.hash.replace(/^#/, '')).split('/');
    st.historial = t === 'historial';
    if (st.historial) return;
    if (t) st.torneoId = t;
    if (v && VISTAS.some(x => x[0] === v)) st.vista = v;
    st.galeria = st.vista === 'galerias' ? (g || '') : '';
  }
  function ponerHash() {
    const t = st.historial ? null : torneo();
    if (!st.historial && !t) return;
    const h = st.historial ? '#historial' : `#${t.id}/${st.vista}${st.vista === 'galerias' && st.galeria ? '/' + st.galeria : ''}`;
    if (location.hash !== h) history.replaceState(null, '', location.pathname + location.search + h);
  }

  async function cargar() {
    try {
      let data = null;
      if (st.preview) {
        const b = P.leerBorrador();
        data = b && b.data;
      }
      if (!data) data = await P.cargarDatosPublicos();
      st.error = null;
      const firma = JSON.stringify(data);
      if (firma !== st.firma) {
        st.firma = firma;
        st.data = P.normalizar(JSON.parse(firma));
        render();
      } else {
        pintarActualizado();
      }
    } catch (e) {
      st.error = e;
      if (!st.data) render(); else pintarActualizado();
    }
  }

  /* ---------- piezas ---------- */
  const vacio = texto => `<div class="card vacio">${ICO.balon}<p>${esc(texto)}</p></div>`;

  function filaPartido(t, p) {
    const L = P.equipoPorId(t, p.local), V = P.equipoPorId(t, p.visita);
    const r = P.resultado(p, t.reglas);
    const gL = r.ganador === 'local', gV = r.ganador === 'visita';
    let centro;
    if (r.contado) {
      centro = `<div class="sc"><b class="${gL ? 'win' : ''}">${r.sl}</b><span>-</span><b class="${gV ? 'win' : ''}">${r.sv}</b></div>` +
        (r.wo ? '<div class="sets">Defoul</div>' : '');
    } else if (p.estado === 'pospuesto') {
      centro = '<span class="chip warn">Pospuesto</span>';
    } else {
      centro = `<div class="vs">VS</div>${p.hora ? `<div class="hora">${P.fmtHora(p.hora)}</div>` : ''}`;
    }
    const meta = [
      p.fecha ? P.capital(P.fmtFecha(p.fecha)) : 'Fecha por definir',
      r.contado && p.hora ? P.fmtHora(p.hora) : ''
    ].filter(Boolean).join(' · ');
    const cls = (gana, pierde) => (gana ? 'gana' : pierde ? 'pierde' : '');
    return `<div class="partido">
      <div class="p-eq l ${cls(gL, gV)}"><span class="nom">${esc(L ? L.nombre : 'Por definir')}</span>${bdg(L)}</div>
      <div class="marcador">${centro}</div>
      <div class="p-eq v ${cls(gV, gL)}">${bdg(V)}<span class="nom">${esc(V ? V.nombre : 'Por definir')}</span></div>
      <div class="p-meta">${meta}</div>
    </div>`;
  }

  function chipSemana(est, esProxima) {
    if (est === 'jugada') return '<span class="chip ok">Jornada jugada</span>';
    if (est === 'en-curso') return '<span class="chip next">En curso</span>';
    if (est === 'pospuesta') return '<span class="chip warn">Pospuesta</span>';
    if (esProxima) return '<span class="chip next">Próxima</span>';
    return est === 'pendiente' ? '<span class="chip">Por jugar</span>' : '';
  }

  function tarjetaSemana(t, g, chip, extraCls) {
    return `<section class="card jornada ${extraCls || ''}" id="semana-${esc(g.clave || 'sin-fecha')}">
      <div class="card-h"><h2>${esc(g.titulo)}</h2><div class="j-info">${chip || ''}</div></div>
      ${g.partidos.map(p => filaPartido(t, p)).join('')}
    </section>`;
  }

  function racha(arr) {
    if (!arr.length) return '<span class="muted">—</span>';
    return `<span class="racha">${arr.map(x => `<i class="${x}" title="${x === 'G' ? 'Ganó' : 'Perdió'}">${x}</i>`).join('')}</span>`;
  }

  const signo = n => (n > 0 ? '+' + n : String(n));
  const claseDif = n => (n > 0 ? 'posit' : n < 0 ? 'neg' : '');

  /* ---------- vistas ---------- */
  function vistaTabla(t, filas) {
    if (!filas.length) return vacio('Aún no hay equipos registrados en este torneo.');
    const cl = t.reglas.clasifican;
    const jugados = t.partidos.filter(p => P.resultado(p, t.reglas).contado);

    const filasHtml = filas.map(f => {
      const F = f.final, e = f.equipo;
      const clases = [TONOS.get(e.id) === 'oro' ? 'top1' : '', cl && f.pos <= cl ? 'clasifica' : ''].join(' ');
      return `<tr class="${clases}">
        <td class="c-eq sticky"><div class="eq-cell"><span class="pos">${f.pos}</span>${bdg(e)}<span class="nom">${esc(e.nombre)}${e.notaAjuste ? ' *' : ''}</span></div></td>
        <td>${F.pj}</td><td>${F.pg}</td><td>${F.pp}</td>
        <td>${F.sg}</td><td>${F.sp}</td><td class="${claseDif(F.ds)}">${signo(F.ds)}</td>
        <td>${racha(f.racha)}</td>
        <td class="c-pts sticky-r">${F.pts}</td>
      </tr>`;
    }).join('');

    const notas = filas.filter(f => f.equipo.notaAjuste)
      .map(f => `<li><b>${esc(f.equipo.nombre)}:</b> ${esc(f.equipo.notaAjuste)}</li>`).join('');


    const grupos = P.agruparSemanas(t, jugados, true);
    const visibles = st.todosRes ? grupos : grupos.slice(0, SEMANAS_VISIBLES);
    const resultados = grupos.length
      ? visibles.map(g => {
        const toda = t.partidos.filter(p => P.lunesDe(p.fecha) === g.clave);
        return tarjetaSemana(t, g, chipSemana(P.estadoGrupo(t, toda), false));
      }).join('') +
        (grupos.length > SEMANAS_VISIBLES
          ? `<div style="text-align:center;margin-top:14px"><button class="btn" data-act="todos-res">${st.todosRes ? 'Ver solo las más recientes' : `Ver resultados anteriores (${grupos.length - SEMANAS_VISIBLES})`}</button></div>`
          : '')
      : '<div class="card"><p class="muted" style="margin:0">Todavía no hay partidos jugados.</p></div>';

    return `${tarjetaCampeon(t, filas)}
      <section class="card tabla-card">
        <div class="card-h">
          <h2>${t.finalizado ? 'Tabla final' : 'Tabla de posiciones'}</h2>
          <span class="muted small">${jugados.length} ${jugados.length === 1 ? 'partido jugado' : 'partidos jugados'}</span>
        </div>
        <p class="desliza">Desliza la tabla hacia los lados para ver todas las columnas →</p>
        <div class="tabla-wrap">
          <table class="tabla">
            <thead><tr>
              <th class="c-eq sticky">Equipo</th><th title="Partidos jugados">PJ</th><th title="Partidos ganados">PG</th><th title="Partidos perdidos">PP</th>
              <th title="Sets ganados">SG</th><th title="Sets perdidos">SP</th><th title="Diferencia de sets">DS</th>
              <th>Últimos</th><th class="c-pts sticky-r" title="Puntos en la tabla">PTS</th>
            </tr></thead>
            <tbody>${filasHtml}</tbody>
          </table>
        </div>
        <p class="leyenda">PJ jugados · PG ganados · PP perdidos · SG sets ganados · SP sets perdidos · DS diferencia de sets · PTS ${t.reglas.ptsVictoria} por partido ganado${cl ? ` · <span class="marca-cl"></span> Zona de clasificación (${cl})` : ''}</p>
        ${notas ? `<ul class="notas-aj">${notas}</ul>` : ''}
      </section>
      <h2 class="titulo-sec">Resultados</h2>
      ${resultados}`;
  }

  /** Campeón y subcampeón (de la final de liguilla o, sin liguilla, de la tabla final). */
  function tarjetaCampeon(t, filas) {
    const c = P.campeones(t, filas);
    if (!c.campeon) return '';
    const f = c.via === 'tabla' && filas ? filas.find(x => x.equipo === c.campeon) : null;
    return `<section class="card campeon">
        <div class="trofeo">${ICO.trofeo}</div>
        <div class="campeon-txt"><p class="eyebrow">Campeón</p><h2 class="display gold-text">${esc(c.campeon.nombre)}</h2>
          ${f ? `<p class="muted small">${f.final.pts} puntos · ${f.final.pg} ganados · ${signo(f.final.ds)} en sets</p>` : ''}
          ${c.subcampeon ? `<p class="subcampeon">${bdg(c.subcampeon)}<span>Subcampeón: <b>${esc(c.subcampeon.nombre)}</b></span></p>` : ''}</div>
        ${bdg(c.campeon, 'xl')}
      </section>`;
  }

  /* ---------- liguilla ---------- */
  function vistaLiguilla(t) {
    const lg = P.liguilla(t);
    if (!lg) return vacio('Este torneo no tiene liguilla.');
    const ultima = lg.rondas.length - 1;
    const lado = (id, de) => {
      if (id === P.PASE) return { nombre: 'Pasa directo', cls: 'pend' };
      const e = P.equipoPorId(t, id);
      return e ? { e, nombre: e.nombre } : { nombre: de ? `Ganador de ${de}` : 'Por definir', cls: 'pend' };
    };
    const cruce = x => {
      const r = x.res && x.res.contado ? x.res : null;
      const fila = (L, id, sc) => `<div class="cr-eq ${x.ganador && x.ganador === id ? 'gana' : x.ganador && id !== P.PASE ? 'pierde' : ''} ${L.cls || ''}">
          ${L.e ? bdg(L.e) : '<span class="badge hueco"></span>'}<span class="nom">${esc(L.nombre)}</span>${r ? `<b class="sc">${sc}</b>` : ''}</div>`;
      const meta = x.pase ? (x.ganador ? 'Pasa directo a la siguiente ronda' : '')
        : [x.m.fecha ? P.capital(P.fmtFecha(x.m.fecha)) : '', x.m.hora ? P.fmtHora(x.m.hora) : '',
          x.m.estado === 'pospuesto' ? 'Pospuesto' : '', r && r.wo ? 'Defoul' : ''].filter(Boolean).join(' · ') || 'Fecha por definir';
      return `<div class="cruce${x.ronda === ultima ? ' final' : ''}">
          <div class="cr-tit">${esc(P.capital(x.nombre))}</div>
          ${fila(lado(x.local, x.deL), x.local, r ? r.sl : '')}
          ${fila(lado(x.visita, x.deV), x.visita, r ? r.sv : '')}
          ${meta ? `<div class="cr-meta">${esc(meta)}</div>` : ''}
        </div>`;
    };
    const estado = lg.campeon ? 'Liguilla terminada' : `${lg.rondas.find(rd => rd.partidos.some(x => !x.ganador)) ? lg.rondas.find(rd => rd.partidos.some(x => !x.ganador)).nombre : ''}`;
    return `${tarjetaCampeon(t)}
      <section class="card">
        <div class="card-h"><h2>Liguilla</h2><span class="chip ${lg.campeon ? 'ok' : 'next'}">${esc(estado)}</span></div>
        <div class="llave" style="--rondas:${lg.rondas.length}">
          ${lg.rondas.map(rd => `<div class="ronda"><h3>${esc(rd.nombre)}</h3><div class="cruces">${rd.partidos.map(cruce).join('')}</div></div>`).join('')}
        </div>
      </section>`;
  }

  /* ---------- galerías ---------- */
  const galeriasOrdenadas = t => t.galerias.filter(g => g.fotos.length).sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
  const fechaLarga = f => (f ? P.capital(P.fmtFecha(f, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })) : '');

  function vistaGalerias(t) {
    const gs = galeriasOrdenadas(t);
    const g = st.galeria ? gs.find(x => x.id === st.galeria) : null;
    if (g) {
      return `<div class="gal-cab"><button class="btn sm ghost" data-act="galerias">← Todas las galerías</button></div>
        <section class="card">
          <div class="card-h"><h2>${esc(g.titulo)}</h2><span class="muted small">${esc([fechaLarga(g.fecha), g.fotos.length === 1 ? '1 foto' : `${g.fotos.length} fotos`].filter(Boolean).join(' · '))}</span></div>
          <div class="gal-fotos">${g.fotos.map((f, i) => `<button type="button" class="gal-foto" data-act="foto" data-i="${i}" aria-label="Ver foto ${i + 1}">${P.imgTag(f.mini, `${g.titulo}, foto ${i + 1}`)}</button>`).join('')}</div>
        </section>`;
    }
    st.galeria = '';
    if (!gs.length) return vacio('Pronto publicaremos las fotos de los partidos.');
    return `<div class="galerias">${gs.map(x => `<button type="button" class="card gal-card" data-act="ver-galeria" data-gal="${esc(x.id)}">
        <span class="gal-cover">${P.imgTag(x.fotos[0].mini, '')}<span class="gal-n">${ICO.foto} ${x.fotos.length}</span></span>
        <span class="gal-info"><b>${esc(x.titulo)}</b>${x.fecha ? `<span class="muted small">${esc(fechaLarga(x.fecha))}</span>` : ''}</span>
      </button>`).join('')}</div>`;
  }

  /** Visor de fotos a pantalla completa: flechas, deslizar con el dedo y descargar. */
  function abrirVisor(g, inicio) {
    const d = document.createElement('dialog');
    d.className = 'visor';
    d.innerHTML = `<div class="visor-top"><span class="visor-n"></span><span class="visor-tit">${esc(g.titulo)}</span>
        <a class="btn icon ghost" data-v="bajar" title="Descargar foto" aria-label="Descargar foto">${ICO.bajar}</a>
        <button type="button" class="btn icon ghost" data-v="cerrar" title="Cerrar" aria-label="Cerrar">${ICO.cerrar}</button></div>
      <div class="visor-img"><img alt=""></div>
      ${g.fotos.length > 1 ? `<button type="button" class="visor-nav prev" data-v="prev" aria-label="Foto anterior">‹</button>
      <button type="button" class="visor-nav next" data-v="next" aria-label="Foto siguiente">›</button>` : ''}`;
    document.body.appendChild(d);
    const img = d.querySelector('img'), n = d.querySelector('.visor-n'), bajar = d.querySelector('[data-v="bajar"]');
    let k = inicio;
    const url = f => P.srcImg(f.ruta);
    img.onerror = () => {             // si el sitio aún no tiene la foto, se toma directo del repositorio
      const f = g.fotos[k];
      if (!img.dataset.raw && !f.ruta.startsWith('data:') && P.urlRaw(f.ruta)) { img.dataset.raw = '1'; img.src = P.urlRaw(f.ruta); }
    };
    const mostrar = () => {
      const f = g.fotos[k];
      delete img.dataset.raw;
      img.style.backgroundImage = `url("${P.srcImg(f.mini)}")`;
      img.src = url(f);
      img.alt = `${g.titulo}, foto ${k + 1}`;
      n.textContent = `${k + 1} / ${g.fotos.length}`;
      bajar.href = url(f);
      bajar.setAttribute('download', `${P.slug(g.titulo)}-${k + 1}.${(/\.(\w+)$/.exec(f.ruta) || [0, 'jpg'])[1]}`);
      const sig = g.fotos[k + 1];
      if (sig) new Image().src = url(sig);
    };
    const mover = paso => { if (g.fotos.length < 2) return; k = (k + paso + g.fotos.length) % g.fotos.length; mostrar(); };
    d.addEventListener('click', ev => {
      const b = ev.target.closest('[data-v]');
      if (b && b.dataset.v === 'cerrar') d.close();
      else if (b && b.dataset.v === 'prev') mover(-1);
      else if (b && b.dataset.v === 'next') mover(1);
      else if (!b && (ev.target === d || ev.target.classList.contains('visor-img'))) d.close();
    });
    d.addEventListener('keydown', ev => {
      if (ev.key === 'ArrowLeft') { ev.preventDefault(); mover(-1); }
      if (ev.key === 'ArrowRight') { ev.preventDefault(); mover(1); }
    });
    let x0 = null;
    d.addEventListener('touchstart', ev => { x0 = ev.touches[0].clientX; }, { passive: true });
    d.addEventListener('touchend', ev => {
      if (x0 == null) return;
      const dx = ev.changedTouches[0].clientX - x0;
      x0 = null;
      if (Math.abs(dx) > 50) mover(dx < 0 ? 1 : -1);
    });
    d.addEventListener('close', () => d.remove());
    d.showModal();
    mostrar();
  }

  /* ---------- historial ---------- */
  function vistaHistorial(anteriores) {
    if (!anteriores.length) return vacio('Todavía no hay torneos terminados.');
    const clave = x => x.fechaFin || x.fechaInicio || P.diasDeJuego(x).fin || '';
    const orden = anteriores.slice().sort((a, b) => clave(b).localeCompare(clave(a)));
    return `<div class="historial">${orden.map(x => {
      const c = P.campeones(x);
      const lg = P.liguilla(x);
      const jugados = x.partidos.filter(p => P.resultado(p, x.reglas).contado).length +
        (lg ? lg.rondas.reduce((s, rd) => s + rd.partidos.filter(m => m.res && m.res.contado).length, 0) : 0);
      const podio = c.campeon
        ? `<div class="hist-podio">
            <div class="hp oro">${P.badge(c.campeon, 'lg', 'oro')}<span><small>Campeón</small><b>${esc(c.campeon.nombre)}</b></span></div>
            ${c.subcampeon ? `<div class="hp">${P.badge(c.subcampeon, '', 'azul')}<span><small>Subcampeón</small><b>${esc(c.subcampeon.nombre)}</b></span></div>` : ''}
          </div>`
        : '<p class="muted small" style="margin:0">Sin campeón registrado.</p>';
      return `<article class="card hist-card">
          <div class="hist-top"><span class="trofeo">${ICO.trofeo}</span>
            <div><h3>${esc(x.nombre)}</h3><p class="muted small">${esc(P.rangoFechas(x) || x.descripcion || 'Torneo terminado')}</p></div></div>
          ${podio}
          <p class="muted small" style="margin:0">${x.equipos.length} ${x.equipos.length === 1 ? 'equipo' : 'equipos'} · ${jugados} ${jugados === 1 ? 'partido jugado' : 'partidos jugados'}${lg ? ' · con liguilla' : ''}</p>
          <div><button type="button" class="btn sm" data-torneo="${esc(x.id)}">Ver cómo quedó</button></div>
        </article>`;
    }).join('')}</div>`;
  }

  function vistaRol(t) {
    if (!t.partidos.length) return vacio('El rol de juegos se publicará pronto.');
    const lista = st.filtro ? t.partidos.filter(p => p.local === st.filtro || p.visita === st.filtro) : t.partidos;
    const grupos = P.agruparSemanas(t, lista, true);
    const proxima = grupos.filter(g => g.clave).reverse()
      .find(g => { const e = P.estadoGrupo(t, g.partidos); return e === 'pendiente' || e === 'en-curso'; });
    const opciones = t.equipos.slice().sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
      .map(e => `<option value="${esc(e.id)}" ${e.id === st.filtro ? 'selected' : ''}>${esc(e.nombre)}</option>`).join('');

    const html = grupos.map(g => tarjetaSemana(t, g, chipSemana(P.estadoGrupo(t, g.partidos), g === proxima), g === proxima ? 'es-proxima' : '')).join('');

    return `<div class="filtros">
        <label for="filtro">Ver partidos de:</label>
        <select id="filtro"><option value="">Todos los equipos</option>${opciones}</select>
        ${proxima ? `<a class="btn sm ghost" href="#semana-${esc(proxima.clave || 'sin-fecha')}" data-act="ir-proxima">Ir a la próxima jornada</a>` : ''}
      </div>
      ${html || vacio('Ese equipo todavía no tiene partidos en el rol.')}`;
  }

  function vistaEquipos(t, filas) {
    if (!filas.length) return vacio('Aún no hay equipos registrados en este torneo.');
    return `<div class="equipos">${filas.map(f => {
      const e = f.equipo, F = f.final;
      const plantel = e.jugadores.map(j => `<li>
          <span class="jug-foto">${esc(P.iniciales(j.nombre))}${j.foto ? P.imgTag(j.foto, j.nombre) : ''}</span>
          <span class="jug-nom">${esc(j.nombre)}</span>
        </li>`).join('');
      return `<article class="card eq-card${e.foto ? ' con-foto' : ''}">
        ${e.foto ? `<div class="eq-foto">${P.imgTag(e.foto, `Foto de ${e.nombre}`)}</div>` : ''}
        <div class="eq-top">${bdg(e, 'lg')}<div><h3>${esc(e.nombre)}</h3><span class="muted">Lugar ${f.pos} de ${filas.length}</span></div></div>
        <div class="eq-stats">
          <div class="pts"><b>${F.pts}</b><span>Pts</span></div>
          <div><b>${F.pg}</b><span>PG</span></div>
          <div><b>${F.pp}</b><span>PP</span></div>
          <div><b>${signo(F.ds)}</b><span>DS</span></div>
        </div>
        ${plantel ? `<ul class="plantel">${plantel}</ul>` : ''}
        <div><button class="btn sm" data-act="ver-equipo" data-id="${esc(e.id)}">Ver sus partidos</button></div>
      </article>`;
    }).join('')}</div>`;
  }

  function vistaInfo(t) {
    const texto = P.formatoInfo(t.info);
    const imgs = t.infoAdjuntos.filter(a => a.tipo === 'img');
    const pdfs = t.infoAdjuntos.filter(a => a.tipo === 'pdf');
    if (!texto && !t.infoAdjuntos.length) return vacio('Pronto publicaremos el reglamento y la información del torneo.');
    const docs = pdfs.map(a => `<a class="btn" href="${esc(a.ruta)}" target="_blank" rel="noopener"${a.ruta.startsWith('data:') ? ` download="${esc(a.nombre)}.pdf"` : ''}>
        ${ICO.doc} ${esc(a.nombre)} <span class="muted small">PDF</span></a>`).join('');
    const figuras = imgs.map(a => `<figure>
        ${a.ruta.startsWith('data:') ? P.imgTag(a.ruta, a.nombre) : `<a href="${esc(a.ruta)}" target="_blank" rel="noopener">${P.imgTag(a.ruta, a.nombre)}</a>`}
        <figcaption>${esc(a.nombre)}</figcaption>
      </figure>`).join('');
    return `<section class="card info">
      <div class="card-h"><h2>Reglamento e información del torneo</h2></div>
      ${docs ? `<div class="info-docs">${docs}</div>` : ''}
      ${texto ? `<div class="info-texto">${texto}</div>` : ''}
      ${figuras ? `<div class="info-imgs">${figuras}</div>` : ''}
    </section>`;
  }

  /* ---------- render ---------- */
  function pintarActualizado() {
    const el = $('#actualizado'), dot = $('#dot');
    if (st.preview) {
      el.textContent = 'Vista previa · cambios sin publicar';
      dot.className = 'dot prev';
      return;
    }
    if (st.error && !st.data) { el.textContent = 'Sin conexión'; dot.className = 'dot off'; return; }
    const a = st.data && st.data.actualizado;
    const sinRed = st.error || navigator.onLine === false;
    el.textContent = sinRed ? `Sin conexión · datos ${a ? 'de ' + P.haceCuanto(a).replace(/^el /, '') : 'guardados'}`
      : a ? `En vivo · actualizado ${P.haceCuanto(a)}` : 'En vivo';
    dot.className = sinRed ? 'dot off' : 'dot';
  }

  function botonTorneo(x, t) {
    return `<button type="button" data-torneo="${esc(x.id)}" aria-pressed="${x === t}">${esc(x.nombre)}</button>`;
  }

  function render() {
    if (!st.data) {
      $('#contenido').innerHTML = st.error
        ? `<div class="card vacio">${ICO.balon}<p>No se pudieron cargar los datos. Revisa tu conexión.</p><p style="margin-top:12px"><button class="btn" data-act="reintentar">Reintentar</button></p></div>`
        : '<div class="cargando">Cargando…</div>';
      pintarActualizado();
      return;
    }
    const ts = torneosVisibles();
    const activos = ts.filter(x => !x.finalizado), anteriores = ts.filter(x => x.finalizado);
    if (!st.historial && !torneo() && anteriores.length) st.historial = true;   // sin torneos en juego: se abre el historial
    const t = st.historial ? null : torneo();
    $('#torneos').innerHTML = activos.length > 1 || anteriores.length
      ? activos.map(x => botonTorneo(x, t)).join('') +
        (anteriores.length ? `<button type="button" class="hist" data-act="historial" aria-pressed="${st.historial || !!(t && t.finalizado)}">Historial</button>` : '')
      : '';

    if (st.historial) {
      document.title = 'Historial · Punto 10 Fútbol Tenis';
      $('#titulo').innerHTML = '<span class="gold-text">Historial</span>';
      $('#desc').textContent = 'Los torneos que ya se jugaron: cómo quedaron y quién fue campeón.';
      $('#vistas').innerHTML = '';
      $('#aviso').innerHTML = '';
      $('#contenido').innerHTML = vistaHistorial(anteriores);
      pintarActualizado();
      ponerHash();
      return;
    }
    if (!t) {
      $('#titulo').innerHTML = '<span class="gold-text">Torneos</span>';
      $('#desc').textContent = '';
      $('#vistas').innerHTML = '';
      $('#aviso').innerHTML = '';
      $('#contenido').innerHTML = vacio('Muy pronto publicaremos los torneos.');
      pintarActualizado();
      return;
    }
    st.torneoId = t.id;
    if (st.filtro && !P.equipoPorId(t, st.filtro)) st.filtro = '';
    const filas = P.calcularTabla(t);
    TONOS = P.tonosEquipos(t, filas);

    document.title = `${t.nombre} · Punto 10 Fútbol Tenis`;
    $('#titulo').innerHTML = `<span class="gold-text">${esc(t.nombre)}</span>`;
    $('#desc').textContent = [t.descripcion, P.rangoFechas(t), t.finalizado ? 'Torneo finalizado' : ''].filter(Boolean).join(' · ');

    let aviso = '';
    if (t.finalizado && anteriores.length) aviso += '<div class="volver"><button type="button" class="btn sm ghost" data-act="historial">← Volver al historial</button></div>';
    if (st.preview) aviso += `<div class="aviso prev">${ICO.ojo}<div>Estás viendo una <b>vista previa</b> con cambios que aún no se publican. El público todavía no los ve.</div></div>`;
    if (t.aviso.trim()) aviso += `<div class="aviso">${ICO.aviso}<div>${esc(t.aviso.trim())}</div></div>`;
    $('#aviso').innerHTML = aviso;

    const vistas = vistasDe(t);
    if (!vistas.some(([id]) => id === st.vista)) st.vista = 'tabla';
    $('#vistas').innerHTML = vistas.map(([id, nombre]) =>
      `<button type="button" role="tab" data-vista="${id}" aria-selected="${st.vista === id}">${nombre}</button>`).join('');
    const pestana = $('#vistas [aria-selected="true"]'), barraTabs = $('#vistas');
    if (pestana && barraTabs.scrollWidth > barraTabs.clientWidth) barraTabs.scrollLeft = Math.max(0, pestana.offsetLeft - 24);

    $('#contenido').innerHTML = st.vista === 'rol' ? vistaRol(t) : st.vista === 'liguilla' ? vistaLiguilla(t)
      : st.vista === 'equipos' ? vistaEquipos(t, filas) : st.vista === 'galerias' ? vistaGalerias(t)
      : st.vista === 'info' ? vistaInfo(t) : vistaTabla(t, filas);
    pintarActualizado();
    ponerHash();
  }

  /* ---------- app instalable ---------- */
  let promptInstalar = null;
  const esApp = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const esIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  function actualizarBotonInstalar() {
    const b = $('#instalar');
    if (b) b.hidden = esApp() || !(promptInstalar || esIOS);
  }

  function ayudaIOS() {
    const d = document.createElement('dialog');
    d.innerHTML = `<form method="dialog"><div class="dlg-b">
        <h3>Instalar en iPhone</h3>
        <ol class="pasos">
          <li>Abre esta página en <b>Safari</b>.</li>
          <li>Toca el botón <b>Compartir</b> ${ICO.compartir} (abajo en la pantalla).</li>
          <li>Elige <b>Agregar a inicio</b> y luego <b>Agregar</b>.</li>
        </ol>
        <p>Aparecerá el ícono de Punto 10 en tu pantalla de inicio, como cualquier app.</p>
      </div><div class="dlg-f"><button class="btn primary" value="ok">Entendido</button></div></form>`;
    document.body.appendChild(d);
    d.addEventListener('close', () => d.remove());
    d.showModal();
  }

  async function instalar() {
    if (promptInstalar) {
      promptInstalar.prompt();
      try { await promptInstalar.userChoice; } catch (e) { /* cancelado */ }
      promptInstalar = null;
      actualizarBotonInstalar();
    } else if (esIOS) {
      ayudaIOS();
    }
  }

  window.addEventListener('beforeinstallprompt', ev => { ev.preventDefault(); promptInstalar = ev; actualizarBotonInstalar(); });
  window.addEventListener('appinstalled', () => { promptInstalar = null; actualizarBotonInstalar(); });

  const usarSW = 'serviceWorker' in navigator &&
    (location.protocol === 'https:' || new URLSearchParams(location.search).has('sw'));
  if (usarSW) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => { /* sin modo sin conexión */ }); });
  }

  /* ---------- eventos ---------- */
  document.addEventListener('click', ev => {
    const b = ev.target.closest('[data-torneo],[data-vista],[data-act]');
    if (!b) return;
    if (b.dataset.torneo) {
      const desdeHistorial = st.historial;
      Object.assign(st, { torneoId: b.dataset.torneo, filtro: '', todosRes: false, historial: false, galeria: '' });
      if (desdeHistorial) st.vista = 'tabla';
      render();
      if (desdeHistorial) window.scrollTo(0, 0);
      return;
    }
    if (b.dataset.vista) {
      st.vista = b.dataset.vista;
      st.galeria = '';
      render();
      const tabs = $('#vistas');
      if (tabs.getBoundingClientRect().top < 0) tabs.scrollIntoView();
      return;
    }
    const act = b.dataset.act;
    if (act === 'todos-res') { st.todosRes = !st.todosRes; render(); }
    else if (act === 'historial') { st.historial = true; render(); window.scrollTo(0, 0); }
    else if (act === 'galerias') { st.galeria = ''; render(); $('#vistas').scrollIntoView(); }
    else if (act === 'ver-galeria') { st.galeria = b.dataset.gal; render(); $('#vistas').scrollIntoView(); }
    else if (act === 'foto') {
      const t = torneo(), g = t && t.galerias.find(x => x.id === st.galeria);
      if (g) abrirVisor(g, +b.dataset.i || 0);
    }
    else if (act === 'instalar') { instalar(); }
    else if (act === 'ver-equipo') { st.filtro = b.dataset.id; st.vista = 'rol'; render(); $('#vistas').scrollIntoView(); }
    else if (act === 'reintentar') { st.error = null; render(); cargar(); }
    else if (act === 'ir-proxima') {
      ev.preventDefault();
      const el = document.querySelector(b.getAttribute('href'));
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });
  document.addEventListener('change', ev => {
    if (ev.target.id === 'filtro') { st.filtro = ev.target.value; render(); }
  });
  window.addEventListener('hashchange', () => { leerHash(); render(); });
  window.addEventListener('storage', ev => { if (st.preview && ev.key === P.KEY_BORRADOR) cargar(); });
  window.addEventListener('online', cargar);
  window.addEventListener('offline', pintarActualizado);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') cargar(); });

  leerHash();
  render();
  cargar();
  actualizarBotonInstalar();
  const cada = Math.max(15, Number(P.CFG.refreshSeconds) || 60) * 1000;
  setInterval(() => { if (document.visibilityState === 'visible') cargar(); }, cada);
  setInterval(pintarActualizado, 30000);
})();

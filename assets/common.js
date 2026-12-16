/* =====================================================================
   Punto 10 Fútbol Tenis — lógica compartida
   Datos, cálculo de la tabla, semanas, fechas y lectura/escritura en GitHub.
   ===================================================================== */
(function () {
  'use strict';

  const CFG = Object.assign(
    { owner: '', repo: '', branch: 'main', dataPath: 'data/torneos.json', refreshSeconds: 60 },
    window.PUNTO10_CONFIG || {}
  );

  const KEY_BORRADOR = 'punto10_borrador';
  const KEY_CONEXION = 'punto10_conexion';

  const REGLAS_DEF = {
    ptsVictoria: 3,    // puntos por partido ganado
    ptsDerrota: 0,     // puntos por partido perdido
    ptsDerrotaWO: 0,   // puntos por perder por defoul (puede ser negativo)
    setsParaGanar: 3,  // 3 = se juega a ganar 3 de 5 sets
    clasifican: 0      // equipos marcados en zona de clasificación (0 = ninguno)
  };

  // Columnas de la tabla que se pueden ajustar a mano
  const CAMPOS = ['pg', 'pp', 'sg', 'sp'];
  const ESTADOS = ['pendiente', 'jugado', 'wo_local', 'wo_visita', 'pospuesto'];

  /* ---------- utilidades ---------- */
  const uid = () => Math.random().toString(36).slice(2, 7) + Date.now().toString(36).slice(-4);
  const num = v => { const n = Number(v); return isFinite(n) ? n : 0; };
  const numONulo = v => (v === '' || v == null || !isFinite(Number(v)) ? null : Math.max(0, Math.round(Number(v))));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const capital = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

  function slug(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'torneo';
  }

  function iniciales(nombre) {
    const p = String(nombre || '?').trim().split(/\s+/).filter(Boolean);
    if (!p.length) return '?';
    return (p.length === 1 ? p[0].slice(0, 2) : p[0][0] + p[1][0]).toUpperCase();
  }

  /* ---------- imágenes (logos y fotos) ---------- */
  // Solo se aceptan rutas del propio repositorio (media/...) o imágenes incrustadas (modo prueba).
  function imagenValida(v) {
    if (typeof v !== 'string') return '';
    if (/^media\/[A-Za-z0-9_\-/]+\.(webp|png|jpe?g)$/.test(v) && !v.includes('..')) return v;
    if (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v)) return v;
    return '';
  }
  function pdfValido(v) {
    if (typeof v !== 'string') return '';
    if (/^media\/[A-Za-z0-9_\-/]+\.pdf$/.test(v) && !v.includes('..')) return v;
    if (/^data:application\/pdf;base64,[A-Za-z0-9+/=]+$/.test(v)) return v;
    return '';
  }

  /** Texto del reglamento con formato sencillo: # título, - viñetas, 1. listas, **negritas** y enlaces. */
  function formatoInfo(texto) {
    const enLinea = s => esc(s)
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
    const out = [];
    let parrafo = [], lista = null;
    const cerrarParrafo = () => { if (parrafo.length) { out.push(`<p>${parrafo.join('<br>')}</p>`); parrafo = []; } };
    const cerrarLista = () => { if (lista) { out.push(`<${lista.tipo}>${lista.items.map(i => `<li>${i}</li>`).join('')}</${lista.tipo}>`); lista = null; } };
    String(texto || '').replace(/\r/g, '').split('\n').forEach(linea => {
      const l = linea.trim();
      let m;
      if (!l) { cerrarParrafo(); cerrarLista(); return; }
      if ((m = /^(#{1,3})\s+(.+)$/.exec(l))) {
        cerrarParrafo(); cerrarLista();
        out.push(`<h${m[1].length + 2}>${enLinea(m[2])}</h${m[1].length + 2}>`);
      } else if ((m = /^[-*•]\s+(.+)$/.exec(l)) || (m = /^(\d+)[.)]\s+(.+)$/.exec(l))) {
        cerrarParrafo();
        const tipo = /^\d/.test(l) ? 'ol' : 'ul';
        if (!lista || lista.tipo !== tipo) { cerrarLista(); lista = { tipo, items: [] }; }
        lista.items.push(enLinea(m[m.length - 1]));
      } else {
        cerrarLista();
        parrafo.push(enLinea(l));
      }
    });
    cerrarParrafo(); cerrarLista();
    return out.join('\n');
  }

  const cacheImg = {};                     // imágenes recién subidas (se ven antes de que GitHub Pages actualice)
  const srcImg = v => cacheImg[v] || v;
  function urlRaw(ruta) {
    const r = detectarRepo();
    return r.owner && r.repo ? `https://raw.githubusercontent.com/${r.owner}/${r.repo}/${r.branch || 'main'}/${ruta}` : '';
  }
  /** Si la imagen aún no está en el sitio, se intenta directo del repositorio; si tampoco, se quita. */
  function imgFallo(img) {
    const ruta = img.getAttribute('data-src') || '';
    if (!img.dataset.raw && ruta && !ruta.startsWith('data:')) {
      const u = urlRaw(ruta);
      if (u) { img.dataset.raw = '1'; img.src = u; return; }
    }
    img.remove();
  }
  function imgTag(src, alt, cls) {
    if (!src) return '';
    return `<img src="${esc(srcImg(src))}" data-src="${esc(src)}" alt="${esc(alt || '')}"${cls ? ` class="${cls}"` : ''} loading="lazy" decoding="async" onerror="P10.imgFallo(this)">`;
  }

  /** Circulito del equipo (logo o iniciales). tono: 'oro' (1.º), 'blanco' (último) o 'azul'. */
  function badge(e, cls, tono) {
    const logo = e && e.logo ? imgTag(e.logo, '') : '';
    return `<span class="badge ${tono || 'azul'}${logo ? ' con-logo' : ''} ${cls || ''}" aria-hidden="true">${esc(e ? iniciales(e.nombre) : '?')}${logo}</span>`;
  }

  /* ---------- fechas ---------- */
  function fechaLocal(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
  }
  function isoFecha(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function fmtFecha(s, opts) {
    const d = fechaLocal(s);
    if (!d) return '';
    return d.toLocaleDateString('es-MX', opts || { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '');
  }
  function fmtHora(h) {
    const m = /^(\d{1,2}):(\d{2})/.exec(h || '');
    if (!m) return '';
    const H = +m[1];
    return `${H % 12 || 12}:${m[2]} ${H >= 12 ? 'pm' : 'am'}`;
  }
  function haceCuanto(iso) {
    if (!iso) return '';
    const t = new Date(iso).getTime();
    if (!isFinite(t)) return '';
    const s = (Date.now() - t) / 1000;
    if (s < 60) return 'hace un momento';
    const m = Math.round(s / 60);
    if (m < 60) return `hace ${m} min`;
    const h = Math.round(m / 60);
    if (h < 24) return `hace ${h} h`;
    return 'el ' + new Date(t).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  }

  /** "Del 3 de agosto al 30 de noviembre de 2026", "Inicia el 10 de enero de 2027"… */
  function rangoFechas(t) {
    const a = fechaLocal(t.fechaInicio), b = fechaLocal(t.fechaFin);
    const largo = (d, anio) => d.toLocaleDateString('es-MX', anio ? { day: 'numeric', month: 'long', year: 'numeric' } : { day: 'numeric', month: 'long' });
    if (a && b) return `Del ${largo(a, a.getFullYear() !== b.getFullYear())} al ${largo(b, true)}`;
    const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
    if (a) return `${a > hoy ? 'Inicia el' : 'Desde el'} ${largo(a, true)}`;
    if (b) return `${t.finalizado || b < hoy ? 'Terminó el' : 'Termina el'} ${largo(b, true)}`;
    return '';
  }

  /* ---------- modelo de datos ---------- */
  const PASE = '-';                  // en la liguilla: "pasa directo" (sin rival)
  const TAMANOS_LIGUILLA = [2, 4, 8, 16];

  function nuevoTorneo(nombre, id) {
    return { id: id || uid(), nombre: nombre || 'Torneo', descripcion: '', aviso: '', visible: true, finalizado: false,
      fechaInicio: '', fechaFin: '', info: '', infoAdjuntos: [], galerias: [],
      reglas: Object.assign({}, REGLAS_DEF), equipos: [], partidos: [], liguilla: { equipos: 0, partidos: [] } };
  }

  const fechaOk = s => (/^\d{4}-\d{2}-\d{2}$/.test(s || '') ? s : '');

  function normPartido(p) {
    let sl = numONulo(p.sl), sv = numONulo(p.sv);
    if (sl == null && sv == null && Array.isArray(p.sets) && p.sets.length) {
      sl = 0; sv = 0;
      p.sets.forEach(s => { if (Array.isArray(s) && num(s[0]) > num(s[1])) sl++; else if (Array.isArray(s) && num(s[1]) > num(s[0])) sv++; });
    }
    return {
      id: String(p.id || uid()),
      local: String(p.local || ''),
      visita: String(p.visita || ''),
      fecha: fechaOk(p.fecha),
      hora: /^\d{2}:\d{2}$/.test(p.hora || '') ? p.hora : '',
      estado: ESTADOS.includes(p.estado) ? p.estado : 'pendiente',
      sl, sv
    };
  }

  /** Arma (o completa) los partidos de la liguilla para el número de equipos elegido. */
  function armarLiguilla(lg) {
    lg = lg && typeof lg === 'object' ? lg : {};
    const equipos = TAMANOS_LIGUILLA.includes(Number(lg.equipos)) ? Number(lg.equipos) : 0;
    const previos = Array.isArray(lg.partidos) ? lg.partidos.filter(x => x && typeof x === 'object') : [];
    const partidos = [];
    for (let r = 0, cuantos = equipos / 2; equipos && cuantos >= 1; r++, cuantos /= 2) {
      for (let i = 0; i < cuantos; i++) {
        const x = previos.find(m => Number(m.ronda) === r && Number(m.n) === i) || {};
        partidos.push(Object.assign(normPartido(x), { ronda: r, n: i }));
      }
    }
    return { equipos, partidos };
  }

  function datosIniciales() {
    const a = nuevoTorneo('Intersemanal', 'intersemanal');
    a.descripcion = 'Torneo entre semana';
    const b = nuevoTorneo('Sabatino', 'sabatino');
    b.descripcion = 'Torneo de los sábados';
    return normalizar({ version: 2, actualizado: null, torneos: [a, b] });
  }

  function normalizar(d) {
    d = d && typeof d === 'object' ? d : {};
    d.version = 2;
    d.actualizado = d.actualizado || null;
    d.torneos = Array.isArray(d.torneos) ? d.torneos.filter(t => t && typeof t === 'object') : [];
    d.torneos.forEach(t => {
      t.id = String(t.id || uid());
      t.nombre = String(t.nombre || 'Torneo');
      t.descripcion = String(t.descripcion || '');
      t.aviso = String(t.aviso || '');
      t.visible = t.visible !== false;
      t.finalizado = !!t.finalizado;
      t.fechaInicio = fechaOk(t.fechaInicio);
      t.fechaFin = fechaOk(t.fechaFin);
      t.info = String(t.info || '');
      t.galerias = (Array.isArray(t.galerias) ? t.galerias : [])
        .filter(g => g && typeof g === 'object')
        .map(g => ({
          id: String(g.id || uid()),
          titulo: String(g.titulo || 'Galería').slice(0, 80),
          fecha: fechaOk(g.fecha),
          fotos: (Array.isArray(g.fotos) ? g.fotos : []).filter(f => f && typeof f === 'object').map(f => {
            const ruta = imagenValida(f.ruta), mini = imagenValida(f.mini);
            return { id: String(f.id || uid()), ruta: ruta || mini, mini: mini || ruta };
          }).filter(f => f.ruta)
        }));
      t.infoAdjuntos = (Array.isArray(t.infoAdjuntos) ? t.infoAdjuntos : [])
        .filter(a => a && typeof a === 'object')
        .map(a => {
          const tipo = a.tipo === 'pdf' ? 'pdf' : 'img';
          const ruta = tipo === 'pdf' ? pdfValido(a.ruta) : imagenValida(a.ruta);
          return { id: String(a.id || uid()), nombre: String(a.nombre || (tipo === 'pdf' ? 'Documento' : 'Imagen')).slice(0, 80), tipo, ruta };
        })
        .filter(a => a.ruta);

      const r = Object.assign({}, REGLAS_DEF, t.reglas || {});
      const reglas = {};
      Object.keys(REGLAS_DEF).forEach(k => { reglas[k] = Math.round(num(r[k])); });
      reglas.setsParaGanar = Math.min(9, Math.max(1, reglas.setsParaGanar || 3));
      reglas.clasifican = Math.max(0, reglas.clasifican);
      t.reglas = reglas;

      t.equipos = (Array.isArray(t.equipos) ? t.equipos : []).filter(Boolean).map(e => {
        const viejo = e.ajustes && typeof e.ajustes === 'object' ? e.ajustes : {};
        const fuente = { pg: viejo.pg, pp: viejo.pp, sg: viejo.sg != null ? viejo.sg : viejo.sf, sp: viejo.sp != null ? viejo.sp : viejo.sc, pts: viejo.pts };
        const ajustes = {};
        CAMPOS.concat('pts').forEach(k => { const v = Math.round(num(fuente[k])); if (v) ajustes[k] = v; });
        const jugadores = (Array.isArray(e.jugadores) ? e.jugadores : [])
          .map(j => (typeof j === 'string' ? { nombre: j } : j))
          .filter(j => j && typeof j === 'object' && String(j.nombre || '').trim())
          .map(j => ({ id: String(j.id || uid()), nombre: String(j.nombre).trim(), foto: imagenValida(j.foto) }));
        return {
          id: String(e.id || uid()),
          nombre: String(e.nombre || 'Equipo'),
          logo: imagenValida(e.logo),
          foto: imagenValida(e.foto),
          jugadores,
          ajustes,
          notaAjuste: String(e.notaAjuste || '')
        };
      });

      // Formato anterior (jornadas numeradas) → lista de partidos por fecha
      const crudos = Array.isArray(t.partidos) ? t.partidos.slice() : [];
      if (Array.isArray(t.jornadas)) {
        t.jornadas.forEach(j => (j && Array.isArray(j.partidos) ? j.partidos : []).forEach(p => {
          crudos.push(Object.assign({}, p, { fecha: p.fecha || j.fecha }));
        }));
      }
      delete t.jornadas;

      t.partidos = crudos.filter(p => p && typeof p === 'object').map(normPartido);
      t.liguilla = armarLiguilla(t.liguilla);
    });
    return d;
  }

  /* ---------- resultados y tabla ---------- */
  function resultado(p, reglas) {
    const out = { contado: false, wo: false, invalido: false, sl: 0, sv: 0, ganador: null };
    if (!p || !p.local || !p.visita || p.local === p.visita) return out;
    const g = reglas.setsParaGanar || 3;

    if (p.estado === 'wo_local' || p.estado === 'wo_visita') {
      const gL = p.estado === 'wo_local';
      return Object.assign(out, { contado: true, wo: true, ganador: gL ? 'local' : 'visita', sl: gL ? g : 0, sv: gL ? 0 : g });
    }
    if (p.estado !== 'jugado' || p.sl == null || p.sv == null) return out;
    const valido = (p.sl === g && p.sv < g) || (p.sv === g && p.sl < g);
    if (!valido) { out.invalido = true; return out; }
    return Object.assign(out, { contado: true, sl: p.sl, sv: p.sv, ganador: p.sl > p.sv ? 'local' : 'visita' });
  }

  /** Partidos ordenados por fecha; con `recientes` el día más reciente va primero.
      Dentro del mismo día, por hora. Sin fecha, al final. */
  function partidosOrdenados(t, lista, recientes) {
    return (lista || t.partidos).map((p, i) => [p, i]).sort((a, b) => {
      const fa = a[0].fecha, fb = b[0].fecha;
      if (!fa !== !fb) return !fa ? 1 : -1;
      const c = (fa || '').localeCompare(fb || '');
      if (c) return recientes ? -c : c;
      const ha = a[0].hora || '99:99', hb = b[0].hora || '99:99';
      return ha.localeCompare(hb) || a[1] - b[1];
    }).map(x => x[0]);
  }

  const equipoPorId = (t, id) => t.equipos.find(e => e.id === id) || null;

  /** Tabla: resultados capturados + ajustes manuales. */
  function calcularTabla(t) {
    const r = t.reglas;
    const filas = t.equipos.map(e => ({ equipo: e, auto: { pg: 0, pp: 0, sg: 0, sp: 0, woPerdidos: 0 }, racha: [] }));
    const idx = new Map(filas.map(f => [f.equipo.id, f]));

    partidosOrdenados(t).forEach(p => {
      const res = resultado(p, r);
      if (!res.contado) return;
      const L = idx.get(p.local), V = idx.get(p.visita);
      if (!L || !V) return;
      L.auto.sg += res.sl; L.auto.sp += res.sv;
      V.auto.sg += res.sv; V.auto.sp += res.sl;
      const [G, X] = res.ganador === 'local' ? [L, V] : [V, L];
      G.auto.pg++; X.auto.pp++;
      G.racha.push('G'); X.racha.push('P');
      if (res.wo) X.auto.woPerdidos++;
    });

    filas.forEach(f => {
      const a = f.equipo.ajustes || {};
      const fin = {};
      CAMPOS.forEach(k => { fin[k] = f.auto[k] + num(a[k]); });
      fin.pj = fin.pg + fin.pp;
      fin.ds = fin.sg - fin.sp;
      f.ptsSinAjuste = fin.pg * r.ptsVictoria + fin.pp * r.ptsDerrota + f.auto.woPerdidos * (r.ptsDerrotaWO - r.ptsDerrota);
      fin.pts = f.ptsSinAjuste + num(a.pts);
      f.final = fin;
      f.racha = f.racha.slice(-5);
      f.tieneAjuste = CAMPOS.concat('pts').some(k => num(a[k]) !== 0);
    });

    filas.sort((x, y) =>
      y.final.pts - x.final.pts ||
      y.final.ds - x.final.ds ||
      y.final.sg - x.final.sg ||
      y.final.pg - x.final.pg ||
      x.equipo.nombre.localeCompare(y.equipo.nombre, 'es'));
    filas.forEach((f, i) => { f.pos = i + 1; });
    return filas;
  }

  /** Color del circulito según la posición: 1.º dorado, último blanco, los demás azules. */
  function tonosEquipos(t, filas) {
    filas = filas || calcularTabla(t);
    const arranco = filas.some(f => f.final.pj || f.final.pts);
    const m = new Map();
    filas.forEach((f, i) => {
      let tono = 'azul';
      if (arranco && i === 0) tono = 'oro';
      else if (arranco && i === filas.length - 1 && filas.length > 1) tono = 'blanco';
      m.set(f.equipo.id, tono);
    });
    return m;
  }

  /* ---------- liguilla ---------- */
  const nombreRonda = cuantos => (cuantos === 1 ? 'Final' : cuantos === 2 ? 'Semifinales' : cuantos === 4 ? 'Cuartos de final'
    : cuantos === 8 ? 'Octavos de final' : `Ronda de ${cuantos * 2}`);
  const nombreCruce = (cuantos, i) => (cuantos === 1 ? 'la final' : cuantos === 2 ? `Semifinal ${i + 1}` : cuantos === 4 ? `Cuartos ${i + 1}`
    : cuantos === 8 ? `Octavos ${i + 1}` : `Partido ${i + 1}`);

  /** Orden de la llave para que los mejores lugares se encuentren al final: 8 → 1-8, 4-5, 2-7, 3-6. */
  function siembra(n) {
    let s = [1];
    while (s.length < n) { const m = s.length * 2 + 1; s = s.flatMap(x => [x, m - x]); }
    return s;
  }

  /** Resuelve la liguilla: quién juega cada cruce (los ganadores pasan solos), ganadores, campeón y subcampeón.
      En la primera ronda se eligen los equipos; en las siguientes, un lado vacío toma al ganador del cruce anterior. */
  function liguilla(t) {
    const lg = t.liguilla;
    if (!lg || !lg.equipos) return null;
    const existe = id => !!equipoPorId(t, id);
    const rondas = [];
    for (let r = 0, cuantos = lg.equipos / 2; cuantos >= 1; r++, cuantos /= 2) {
      const partidos = [];
      for (let i = 0; i < cuantos; i++) {
        const m = lg.partidos.find(x => x.ronda === r && x.n === i);
        if (!m) continue;
        const lado = (valor, previo) => {
          if (r === 0 && valor === PASE) return { id: PASE, de: '' };
          if (valor && existe(valor)) return { id: valor, de: '' };
          if (previo) return { id: previo.ganador || '', de: previo.nombre };
          return { id: '', de: '' };
        };
        const ant = r ? rondas[r - 1].partidos : [];
        const A = lado(m.local, ant[2 * i]), B = lado(m.visita, ant[2 * i + 1]);
        const x = { m, ronda: r, n: i, nombre: nombreCruce(cuantos, i), local: A.id, visita: B.id, deL: A.de, deV: B.de,
          ganador: '', perdedor: '', pase: false, res: null };
        if (A.id === PASE || B.id === PASE) {
          x.pase = true;
          const otro = A.id === PASE ? B.id : A.id;
          if (otro && otro !== PASE) x.ganador = otro;
        } else if (A.id && B.id && A.id !== B.id) {
          x.res = resultado({ local: A.id, visita: B.id, estado: m.estado, sl: m.sl, sv: m.sv }, t.reglas);
          if (x.res.contado) {
            x.ganador = x.res.ganador === 'local' ? A.id : B.id;
            x.perdedor = x.res.ganador === 'local' ? B.id : A.id;
          }
        }
        partidos.push(x);
      }
      rondas.push({ ronda: r, nombre: nombreRonda(cuantos), partidos });
    }
    const final = rondas.length ? rondas[rondas.length - 1].partidos[0] : null;
    const listo = !!(final && final.res && final.res.contado);
    return { rondas, final, campeon: listo ? final.ganador : '', subcampeon: listo ? final.perdedor : '' };
  }

  /** Campeón y subcampeón: los de la final de liguilla; sin liguilla, el 1.º y 2.º de la tabla al terminar el torneo. */
  function campeones(t, filas) {
    const lg = liguilla(t);
    if (lg) return { campeon: equipoPorId(t, lg.campeon), subcampeon: equipoPorId(t, lg.subcampeon), via: 'liguilla' };
    if (!t.finalizado || !t.partidos.some(p => resultado(p, t.reglas).contado)) return { campeon: null, subcampeon: null, via: 'tabla' };
    filas = filas || calcularTabla(t);
    return { campeon: filas[0] ? filas[0].equipo : null, subcampeon: filas[1] ? filas[1].equipo : null, via: 'tabla', filas };
  }

  /** Primer y último día con partidos (rol y liguilla). */
  function diasDeJuego(t) {
    const fechas = t.partidos.concat(t.liguilla ? t.liguilla.partidos : []).map(p => p.fecha).filter(Boolean).sort();
    return { inicio: fechas[0] || '', fin: fechas[fechas.length - 1] || '' };
  }

  /* ---------- jornadas por semana ---------- */
  function lunesDe(s) {
    const d = fechaLocal(s);
    if (!d) return '';
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return isoFecha(d);
  }

  /** ¿Todos los partidos del torneo caen en el mismo día de la semana? (ej. sabatino) */
  function unSoloDia(t) {
    const dias = new Set(t.partidos.map(p => fechaLocal(p.fecha)).filter(Boolean).map(d => d.getDay()));
    return dias.size === 1;
  }

  function tituloSemana(clave, ps, mismoDia) {
    if (!clave) return 'Fecha por definir';
    const fechas = [...new Set(ps.map(p => p.fecha).filter(Boolean))].sort();
    if (mismoDia && fechas.length === 1) return capital(fmtFecha(fechas[0], { weekday: 'long', day: 'numeric', month: 'long' }));
    const ini = fechaLocal(clave), fin = fechaLocal(clave);
    const finde = fechas.some(f => { const g = fechaLocal(f).getDay(); return g === 0 || g === 6; });
    fin.setDate(fin.getDate() + (finde ? 6 : 4));
    const mes = d => d.toLocaleDateString('es-MX', { month: 'long' });
    return mes(ini) === mes(fin)
      ? `Semana del ${ini.getDate()} al ${fin.getDate()} de ${mes(fin)}`
      : `Semana del ${ini.getDate()} de ${mes(ini)} al ${fin.getDate()} de ${mes(fin)}`;
  }

  /** Agrupa los partidos por semana (lunes a domingo). Con `recientes`, la semana y el partido más recientes van primero. */
  function agruparSemanas(t, lista, recientes) {
    const ps = partidosOrdenados(t, lista, recientes);
    const mapa = new Map();
    ps.forEach(p => { const k = lunesDe(p.fecha); if (!mapa.has(k)) mapa.set(k, []); mapa.get(k).push(p); });
    const mismoDia = unSoloDia(t);
    return [...mapa.keys()]
      .sort((a, b) => (!a ? 1 : !b ? -1 : recientes ? b.localeCompare(a) : a.localeCompare(b)))
      .map(k => ({ clave: k, partidos: mapa.get(k), titulo: tituloSemana(k, mapa.get(k), mismoDia) }));
  }

  function estadoGrupo(t, ps) {
    const validos = ps.filter(p => p.local && p.visita && p.estado !== 'pospuesto');
    if (!validos.length) return ps.length ? 'pospuesta' : 'vacia';
    const hechos = validos.filter(p => resultado(p, t.reglas).contado).length;
    if (hechos === validos.length) return 'jugada';
    return hechos ? 'en-curso' : 'pendiente';
  }

  /* ---------- base64 con acentos ---------- */
  function b64Encode(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  function b64Decode(b64) {
    const bin = atob(String(b64 || '').replace(/\s/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  /* ---------- GitHub ---------- */
  function detectarRepo() {
    let owner = CFG.owner, repo = CFG.repo;
    const host = location.hostname;
    if (host.endsWith('.github.io')) {
      if (!owner) owner = host.slice(0, -'.github.io'.length);
      if (!repo) {
        const seg = location.pathname.split('/').filter(Boolean)[0];
        repo = seg && !seg.includes('.') ? seg : host;
      }
    }
    return { owner: owner || '', repo: repo || '', branch: CFG.branch || 'main', dataPath: CFG.dataPath };
  }

  function urlContenido(repo, archivo) {
    const ruta = String(archivo || repo.dataPath || CFG.dataPath).split('/').map(encodeURIComponent).join('/');
    return `https://api.github.com/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}/contents/${ruta}`;
  }

  async function errorDe(r) {
    let msg = `Error ${r.status}`;
    try { const j = await r.json(); if (j && j.message) msg = j.message; } catch (e) { /* sin cuerpo */ }
    const e = new Error(msg);
    e.status = r.status;
    return e;
  }

  let apiPublicaDisponible = true;

  async function leerGitHub(repo, token) {
    const headers = { Accept: 'application/vnd.github+json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const r = await fetch(`${urlContenido(repo)}?ref=${encodeURIComponent(repo.branch || 'main')}`,
      { headers, cache: token ? 'no-store' : 'no-cache' });
    const rest = r.headers.get('x-ratelimit-remaining');
    if (!token && rest !== null && Number(rest) < 5) apiPublicaDisponible = false;
    if (!r.ok) throw await errorDe(r);
    const j = await r.json();
    return { sha: j.sha, data: JSON.parse(b64Decode(j.content)) };
  }

  function escribirGitHub(repo, token, contenido, sha, mensaje) {
    return escribirArchivoGitHub(repo, token, null, b64Encode(contenido), sha, mensaje);
  }

  /** Crea o reemplaza un archivo del repositorio. `base64` ya viene codificado (sirve para imágenes). */
  async function escribirArchivoGitHub(repo, token, archivo, base64, sha, mensaje) {
    const body = { message: mensaje, content: base64, branch: repo.branch || 'main' };
    if (sha) body.sha = sha;
    const r = await fetch(urlContenido(repo, archivo), {
      method: 'PUT',
      headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!r.ok) throw await errorDe(r);
    const j = await r.json();
    return j.content && j.content.sha;
  }

  /** Sube varios archivos en un solo cambio (commit) del repositorio, con la API de Git.
      `archivos`: [{ ruta, base64 }]. `progreso(hechos, total)` avisa cuántos van. */
  async function subirArchivosGitHub(repo, token, archivos, mensaje, progreso) {
    const base = `https://api.github.com/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}/git`;
    const rama = repo.branch || 'main';
    const api = async (metodo, ruta, cuerpo) => {
      const r = await fetch(base + ruta, {
        method: metodo, cache: 'no-store',
        headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: cuerpo ? JSON.stringify(cuerpo) : undefined
      });
      if (!r.ok) throw await errorDe(r);
      return r.json();
    };
    const shas = new Array(archivos.length);
    let siguiente = 0, hechos = 0;
    const trabajador = async () => {
      while (siguiente < archivos.length) {
        const i = siguiente++;
        shas[i] = (await api('POST', '/blobs', { content: archivos[i].base64, encoding: 'base64' })).sha;
        hechos++;
        if (progreso) progreso(hechos, archivos.length);
      }
    };
    await Promise.all([trabajador(), trabajador(), trabajador()]);
    for (let intento = 0; ; intento++) {
      const ref = await api('GET', `/ref/heads/${encodeURIComponent(rama)}`);
      const padre = ref.object.sha;
      const commit = await api('GET', `/commits/${padre}`);
      const arbol = await api('POST', '/trees', {
        base_tree: commit.tree.sha,
        tree: archivos.map((a, i) => ({ path: a.ruta, mode: '100644', type: 'blob', sha: shas[i] }))
      });
      const nuevo = await api('POST', '/commits', { message: mensaje, tree: arbol.sha, parents: [padre] });
      try {
        await api('PATCH', `/refs/heads/${encodeURIComponent(rama)}`, { sha: nuevo.sha });
        return nuevo.sha;
      } catch (e) {
        if (e.status === 422 && intento < 2) continue;   // alguien publicó al mismo tiempo: se reintenta
        throw e;
      }
    }
  }

  async function verificarRepo(repo, token) {
    const r = await fetch(`https://api.github.com/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}`, {
      headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token }, cache: 'no-store'
    });
    if (!r.ok) throw await errorDe(r);
    return r.json();
  }

  async function leerArchivoLocal() {
    try {
      const r = await fetch(`${CFG.dataPath}?t=${Date.now()}`, { cache: 'no-store' });
      return r.ok ? await r.json() : null;
    } catch (e) { return null; }
  }

  /** Página pública: toma la versión más reciente entre el sitio y la API de GitHub. */
  async function cargarDatosPublicos() {
    const tareas = [leerArchivoLocal()];
    const repo = detectarRepo();
    if (repo.owner && repo.repo && apiPublicaDisponible) {
      tareas.push(leerGitHub(repo).then(x => x.data).catch(() => null));
    }
    const res = (await Promise.all(tareas)).filter(Boolean);
    if (!res.length) throw new Error('No se pudieron cargar los datos.');
    res.sort((a, b) => String(b.actualizado || '').localeCompare(String(a.actualizado || '')));
    return res[0];
  }

  /* ---------- almacenamiento local ---------- */
  function leerLS(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function guardarLS(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function borrarLS(k) { try { localStorage.removeItem(k); } catch (e) { /* nada */ } }

  window.P10 = {
    CFG, REGLAS_DEF, CAMPOS, KEY_BORRADOR, KEY_CONEXION,
    uid, num, numONulo, esc, capital, slug, iniciales, badge,
    imagenValida, pdfValido, formatoInfo, cacheImg, srcImg, urlRaw, imgTag, imgFallo,
    fechaLocal, isoFecha, fmtFecha, fmtHora, haceCuanto, rangoFechas,
    PASE, TAMANOS_LIGUILLA, nuevoTorneo, datosIniciales, normalizar, armarLiguilla,
    resultado, partidosOrdenados, equipoPorId, calcularTabla, tonosEquipos,
    nombreRonda, siembra, liguilla, campeones, diasDeJuego,
    lunesDe, agruparSemanas, estadoGrupo,
    b64Encode, b64Decode,
    detectarRepo, leerGitHub, escribirGitHub, escribirArchivoGitHub, subirArchivosGitHub, verificarRepo, leerArchivoLocal, cargarDatosPublicos,
    leerBorrador: () => leerLS(KEY_BORRADOR),
    guardarBorrador: v => guardarLS(KEY_BORRADOR, v),
    borrarBorrador: () => borrarLS(KEY_BORRADOR),
    leerConexion: () => leerLS(KEY_CONEXION),
    guardarConexion: v => guardarLS(KEY_CONEXION, v),
    borrarConexion: () => borrarLS(KEY_CONEXION)
  };
})();

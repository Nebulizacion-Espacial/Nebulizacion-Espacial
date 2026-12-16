/* =========================================================
   Nebulizaci\u00f3n espacial 2026 - Producci\u00f3n por fumigador (produccion.js)
   - Lee los Excel "Formato 11" (consolidado diario) que se descargan de Aedes360.
   - Corrige sus fallas comunes: filas repetidas, nombres con caracteres raros,
     filas sin nebulizador, planillas sin mezcla/gasolina.
   - Guarda las filas en la hoja PRODUCCION y muestra la producci\u00f3n de cada fumigador
     por fecha, turno, localidad, sector y vuelta.
   Usa las funciones de script.js: api, $, esc, avisar, cargando, fmt, fechaCorta, ordV.
   ========================================================= */
var PR = { filas: [], cargado: false, previa: [], sub: 'resumen', modo: 'fum', abiertos: {} };
var PR_NUM = ['MANZANAS', 'PISOS', 'RESIDENTES', 'NEBULIZADAS', 'CERRADAS', 'RENUENTES', 'DESHABITADAS', 'MEZCLA_L', 'GASOLINA_L'];
var PR_HUELLA = ['FECHA', 'TURNO', 'LOCALIDAD', 'SECTOR', 'VUELTA', 'NEBULIZADOR', 'REGISTRADOR', 'EQUIPO', 'TIPO',
  'MANZANAS', 'NEBULIZADAS', 'CERRADAS', 'RENUENTES', 'DESHABITADAS', 'MEZCLA_L', 'GASOLINA_L'];
var PR_ROMANO = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V', 6: 'VI' };
var PR_SIN_NEB = 'AEDES360 NO REGISTRO EL NEBULIZADOR';

function prN(v) { var x = Number(v); return isFinite(x) ? x : 0; }
function prSinTildes(s) { return String(s === null || s === undefined ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
function prClaveTxt(s) { return prSinTildes(s).toUpperCase().replace(/\s+/g, ' ').trim(); }
/* Igual que prNombre() de Codigo.gs */
function prNombre(v) { return String(v || '').toUpperCase().replace(/[^A-Z\u00c1\u00c9\u00cd\u00d3\u00da\u00dc\u00d1 ]/g, '').replace(/\s+/g, ' ').trim(); }
function prNumCelda(v) {
  if (v === '' || v === null || v === undefined) return '';
  var x = Number(String(v).replace(',', '.'));
  return isFinite(x) ? x : '';
}
function prHuella(o) { return PR_HUELLA.map(function (c) { return String(o[c] === undefined || o[c] === null ? '' : o[c]); }).join('|'); }
function prVerNombre(n) { return n || '(Sin nebulizador)'; }
function prDec(v) { return v === '' || v === null || v === undefined ? '' : fmt(v, 2); }

/* ---------- Lectura del Excel de Aedes360 ---------- */
function prFecha(v) {
  if (typeof v === 'number' && v > 20000) { // fecha de Excel
    var d = new Date(Math.round((v - 25569) * 86400000));
    return d.toISOString().slice(0, 10);
  }
  var m = String(v || '').trim().match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
  if (m) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  m = String(v || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? m[0] : '';
}
function prVuelta(v) {
  var t = String(v || '').trim().toUpperCase();
  return /^\d+$/.test(t) && PR_ROMANO[+t] ? PR_ROMANO[+t] : t;
}
/* "Localidad: X \u00b7 Sector: Y \u00b7 Fecha: dd/mm/aaaa \u00b7 Turno: T \u00b7 Vuelta: N" -> { LOCALIDAD: 'X', ... } */
function prDatosCabecera(textos) {
  var o = {};
  textos.forEach(function (t) {
    String(t).split(/\s*[\u00b7\u2022|]\s*/).forEach(function (parte) {
      var i = parte.indexOf(':'); if (i < 0) return;
      var k = prClaveTxt(parte.slice(0, i)), v = parte.slice(i + 1).trim();
      if (k && v && !o[k]) o[k] = v;
    });
  });
  return o;
}
function prColumnas(fila) {
  var m = {};
  fila.forEach(function (c, i) {
    var t = prClaveTxt(c);
    if (/^N\s*[\u00b0\u00baO.]?$/.test(t) || t === 'NRO' || t === 'NUMERO') m.N = i;
    else if (t.indexOf('NEBULIZADOR') === 0) m.NEBULIZADOR = i;
    else if (t.indexOf('REGISTRADOR') === 0) m.REGISTRADOR = i;
    else if (t.indexOf('CODIGO') === 0) m.EQUIPO = i;
    else if (t.indexOf('TIPO') === 0) m.TIPO = i;
    else if (t.indexOf('MANZANA') === 0) m.MANZANAS = i;
    else if (t.indexOf('PISO') === 0) m.PISOS = i;
    else if (t.indexOf('RESIDENTE') === 0) m.RESIDENTES = i;
    else if (t.indexOf('NEBULIZADA') === 0) m.NEBULIZADAS = i;
    else if (t.indexOf('CERRADA') === 0) m.CERRADAS = i;
    else if (t.indexOf('RENUENTE') === 0) m.RENUENTES = i;
    else if (t.indexOf('DESHABITADA') === 0) m.DESHABITADAS = i;
    else if (t.indexOf('MEZCLA') === 0) m.MEZCLA_L = i;
    else if (t.indexOf('GASOLINA') === 0) m.GASOLINA_L = i;
    else if (t.indexOf('OBSERVACION') === 0) m.OBS = i;
  });
  return m;
}
function prLeerLibro(wb, archivo) {
  var salida = [];
  wb.SheetNames.forEach(function (nombre) {
    var aoa = XLSX.utils.sheet_to_json(wb.Sheets[nombre], { header: 1, defval: '', raw: true });
    var ih = -1;
    for (var i = 0; i < Math.min(aoa.length, 25); i++) {
      if (aoa[i].some(function (c) { return prClaveTxt(c).indexOf('NEBULIZADOR') === 0; }) &&
          aoa[i].some(function (c) { return prClaveTxt(c).indexOf('NEBULIZADA') === 0; })) { ih = i; break; }
    }
    if (ih < 0) return;
    var cab = prDatosCabecera(aoa.slice(0, ih).map(function (f) { return f.filter(String).join(' \u00b7 '); }));
    var col = prColumnas(aoa[ih]);
    var base = {
      ORIGEN: 'AEDES360', FECHA: prFecha(cab.FECHA), TURNO: String(cab.TURNO || '').toUpperCase(),
      LOCALIDAD: String(cab.LOCALIDAD || '').toUpperCase().trim(), SECTOR: String(cab.SECTOR || '').toUpperCase().replace(/\s+/g, ' ').trim(),
      VUELTA: prVuelta(cab.VUELTA), MOTIVO: String(cab.MOTIVO || '').toUpperCase(), INSECTICIDA: String(cab.INSECTICIDA || '').toUpperCase(),
      ARCHIVO: archivo
    };
    for (var r = ih + 1; r < aoa.length; r++) {
      var f = aoa[r];
      var v = (function (fila) { return function (c) { return col[c] === undefined ? '' : fila[col[c]]; }; })(f);
      if (/TOTAL/i.test(String(v('N')) + String(v('NEBULIZADOR')))) continue;
      var nums = {}; PR_NUM.forEach(function (c) { nums[c] = prNumCelda(v(c)); });
      var hayDatos = ['NEBULIZADAS', 'CERRADAS', 'RENUENTES', 'DESHABITADAS'].some(function (c) { return nums[c] !== ''; });
      if (!hayDatos && !String(v('NEBULIZADOR')).trim()) continue;
      var o = Object.assign({}, base, nums);
      var obs = [];
      var crudo = String(v('NEBULIZADOR') || '').toUpperCase().replace(/\s+/g, ' ').trim();
      o.NEBULIZADOR = prNombre(crudo);
      if (crudo && crudo !== o.NEBULIZADOR) obs.push('NOMBRE CORREGIDO (EN AEDES360: "' + crudo + '")');
      if (!o.NEBULIZADOR) obs.push(PR_SIN_NEB);
      o.REGISTRADOR = prNombre(v('REGISTRADOR'));
      o.EQUIPO = String(v('EQUIPO') || '').toUpperCase().trim();
      o.TIPO = String(v('TIPO') || '').toUpperCase().trim();
      if (o.MEZCLA_L === '' && o.GASOLINA_L === '') obs.push('SIN MEZCLA NI GASOLINA EN AEDES360');
      if (String(v('OBS')).trim()) obs.push(String(v('OBS')).trim());
      o.OBSERVACIONES = obs.join('; ');
      o.N = v('N');
      salida.push(o);
    }
  });
  return salida;
}

async function prSubir(ev) {
  var archivos = Array.prototype.slice.call(ev.target.files || []); ev.target.value = '';
  if (!archivos.length) return;
  if (typeof XLSX === 'undefined') { avisar('No se pudo cargar la librer\u00eda de Excel. Revisa tu conexi\u00f3n.', true); return; }
  cargando(true);
  var filas = [], sinFormato = [];
  try {
    for (var i = 0; i < archivos.length; i++) {
      var wb = XLSX.read(await archivos[i].arrayBuffer(), { type: 'array' });
      var l = prLeerLibro(wb, archivos[i].name);
      if (!l.length) sinFormato.push(archivos[i].name); else filas = filas.concat(l);
    }
  } catch (e) { cargando(false); avisar('No se pudo leer el archivo: ' + e.message, true); return; }
  cargando(false);
  // Se compara con los nombres tal como vinieron de Aedes360 (no con los nombres unidos)
  var yaHay = {}; PR.filas.forEach(function (r) {
    yaHay[prHuella(r.NEB_ORIGINAL === undefined ? r : Object.assign({}, r, { NEBULIZADOR: r.NEB_ORIGINAL, REGISTRADOR: r.REG_ORIGINAL }))] = 1;
  });
  var vistos = {};
  filas.forEach(function (o) {
    var k = prHuella(o);
    if (!o.FECHA) o.estado = 'SIN_FECHA';
    else if (yaHay[k]) o.estado = 'YA';
    else if (vistos[k]) { o.estado = 'REPETIDA'; }
    else o.estado = 'NUEVA';
    vistos[k] = 1;
  });
  PR.previa = filas;
  prPintarPrevia(sinFormato);
}

function prPintarPrevia(sinFormato) {
  var f = PR.previa, c = { NUEVA: 0, YA: 0, REPETIDA: 0, SIN_FECHA: 0 };
  f.forEach(function (o) { c[o.estado]++; });
  var etiqueta = { NUEVA: '<span class="pr-est nueva">Nueva</span>', YA: '<span class="pr-est ya">Ya estaba cargada</span>',
    REPETIDA: '<span class="pr-est rep">Repetida en Aedes360 \u2014 se omite</span>', SIN_FECHA: '<span class="pr-est rep">Sin fecha \u2014 se omite</span>' };
  var html = '<div class="resumen-tarea">' +
    '<span>Filas le\u00eddas: <b>' + f.length + '</b></span><span>Nuevas: <b>' + c.NUEVA + '</b></span>' +
    (c.YA ? '<span>Ya cargadas antes: <b>' + c.YA + '</b></span>' : '') +
    (c.REPETIDA ? '<span class="mal">Repetidas por Aedes360: ' + c.REPETIDA + '</span>' : '') +
    (c.SIN_FECHA ? '<span class="mal">Sin fecha: ' + c.SIN_FECHA + '</span>' : '') + '</div>';
  if (sinFormato.length) html += '<p class="error">No tienen el Formato 11 de Aedes360 y se ignoran: ' + sinFormato.map(esc).join(', ') + '</p>';
  if (!f.length) html += '<p class="vacio-fum">No se encontraron planillas para subir.</p>';
  else html += '<div class="tabla-envoltura"><table><thead><tr><th>Archivo</th><th>Fecha</th><th>Turno</th><th>Sector</th><th>Vuelta</th><th>Nebulizador</th><th>Registrador</th>' +
    '<th class="num">Neb.</th><th class="num">Cerr.</th><th class="num">Ren.</th><th class="num">Mezcla</th><th class="num">Gasolina</th><th>Estado</th><th>Observaci\u00f3n</th></tr></thead><tbody>' +
    f.map(function (o) {
      return '<tr class="' + (o.estado === 'NUEVA' ? '' : 'pr-gris') + (o.OBSERVACIONES && o.estado === 'NUEVA' ? ' revisar' : '') + '"><td>' + esc(o.ARCHIVO) + '</td><td>' + fechaCorta(o.FECHA) + '</td><td>' + esc(o.TURNO) + '</td><td>' + esc(o.SECTOR) + '</td><td>' + esc(o.VUELTA) +
        '</td><td>' + esc(prVerNombre(o.NEBULIZADOR)) + '</td><td>' + esc(o.REGISTRADOR) + '</td><td class="num">' + fmt(o.NEBULIZADAS) + '</td><td class="num">' + fmt(o.CERRADAS) +
        '</td><td class="num">' + fmt(o.RENUENTES) + '</td><td class="num">' + prDec(o.MEZCLA_L) + '</td><td class="num">' + prDec(o.GASOLINA_L) + '</td><td>' + etiqueta[o.estado] + '</td><td class="pr-obs">' + esc(o.OBSERVACIONES) + '</td></tr>';
    }).join('') + '</tbody></table></div>';
  $('prPrevia').innerHTML = html;
  $('prGuardar').disabled = !c.NUEVA;
  $('prGuardar').textContent = c.NUEVA ? 'Guardar ' + c.NUEVA + ' fila' + (c.NUEVA === 1 ? '' : 's') : 'Nada nuevo que guardar';
  $('prModal').hidden = false;
}

async function prGuardar() {
  var nuevas = PR.previa.filter(function (o) { return o.estado === 'NUEVA'; }).map(function (o) {
    var x = Object.assign({}, o); delete x.estado; delete x.N; return x;
  });
  if (!nuevas.length) return;
  if (!navigator.onLine) { avisar('Para guardar necesitas internet.', true); return; }
  cargando(true);
  try {
    var imp = 0, omi = 0;
    for (var i = 0; i < nuevas.length; i += 200) {
      var j = await api('prImportar', { filas: nuevas.slice(i, i + 200) });
      imp += j.importados; omi += j.omitidos + (j.invalidos || 0);
    }
    $('prModal').hidden = true; PR.previa = [];
    await prCargar(true);
    avisar(imp + ' fila' + (imp === 1 ? '' : 's') + ' guardada' + (imp === 1 ? '' : 's') + (omi ? ', ' + omi + ' ya exist\u00edan' : '') + '.');
  } catch (e) { avisar(e.message, true); }
  cargando(false);
}

/* ---------- carga ---------- */
async function prCargar(silencioso) {
  if (!navigator.onLine) { $('prSinRed').hidden = false; return; }
  $('prSinRed').hidden = true;
  if (!silencioso) cargando(true);
  try {
    var j = await api('prListar');
    PR.filas = (j.filas || []).map(function (r) { PR_NUM.forEach(function (c) { r[c] = prNumCelda(r[c]); }); return r; });
    PR.cargado = true;
    if (typeof vnAplicar === 'function') vnAplicar(PR.filas, j.alias); // nombres unidos (validaciones.js)
    if (typeof pcCargarMapa === 'function') pcCargarMapa(j.mapa);      // localidades de Aedes360 (pasar-consolidado.js)
    prFiltros(); prPintar();
  } catch (e) { avisar(e.message, true); }
  if (!silencioso) cargando(false);
}

/* ---------- filtros ---------- */
function prOpciones(id, valores, todos, orden) {
  var sel = $(id), actual = sel.value;
  valores = valores.filter(function (v, i) { return valores.indexOf(v) === i; }).sort(orden);
  sel.innerHTML = '<option value="">' + todos + '</option>' + valores.map(function (v) { return '<option value="' + esc(v) + '">' + esc(v === '' ? '(vac\u00edo)' : v) + '</option>'; }).join('');
  if (valores.indexOf(actual) >= 0) sel.value = actual;
}
function prFiltros() {
  var f = PR.filas;
  prOpciones('prLocalidad', f.map(function (r) { return r.LOCALIDAD; }).filter(String), 'Todas');
  var loc = $('prLocalidad').value;
  prOpciones('prSector', f.filter(function (r) { return !loc || r.LOCALIDAD === loc; }).map(function (r) { return r.SECTOR; }).filter(String), 'Todos');
  prOpciones('prVuelta', f.map(function (r) { return r.VUELTA; }).filter(String), 'Todas', function (a, b) { return ordV(a) - ordV(b); });
  prOpciones('prTurno', f.map(function (r) { return r.TURNO; }).filter(String), 'Todos');
  prOpciones('prFumigador', f.map(function (r) { return prVerNombre(r.NEBULIZADOR); }), 'Todos');
}
function prFiltradas() {
  var d = $('prDesde').value, h = $('prHasta').value, loc = $('prLocalidad').value, sec = $('prSector').value,
    vu = $('prVuelta').value, tu = $('prTurno').value, fu = $('prFumigador').value, og = $('prOrigen').value;
  return PR.filas.filter(function (r) {
    return (!d || r.FECHA >= d) && (!h || r.FECHA <= h) && (!loc || r.LOCALIDAD === loc) && (!sec || r.SECTOR === sec) &&
      (!vu || r.VUELTA === vu) && (!tu || r.TURNO === tu) && (!fu || prVerNombre(r.NEBULIZADOR) === fu) && (!og || r.ORIGEN === og);
  });
}

/* ---------- c\u00e1lculos ---------- */
function prSumar(lista) {
  var s = { n: lista.length, neb: 0, cer: 0, ren: 0, desh: 0, mez: 0, gas: 0, sinConsumo: 0, dias: {}, turnos: {} };
  lista.forEach(function (r) {
    s.neb += prN(r.NEBULIZADAS); s.cer += prN(r.CERRADAS); s.ren += prN(r.RENUENTES); s.desh += prN(r.DESHABITADAS);
    s.mez += prN(r.MEZCLA_L); s.gas += prN(r.GASOLINA_L);
    if (r.ORIGEN === 'AEDES360' && r.MEZCLA_L === '' && r.GASOLINA_L === '') s.sinConsumo++;
    s.dias[r.FECHA] = 1; s.turnos[r.FECHA + '|' + r.TURNO] = 1;
  });
  s.total = s.neb + s.cer + s.ren + s.desh;
  s.nDias = Object.keys(s.dias).length; s.nTurnos = Object.keys(s.turnos).length;
  s.prom = s.nDias ? s.neb / s.nDias : 0;
  return s;
}
function prAgrupar(lista, fnClave) {
  var g = {}, orden = [];
  lista.forEach(function (r) { var k = fnClave(r); if (!g[k]) { g[k] = []; orden.push(k); } g[k].push(r); });
  return { g: g, orden: orden };
}
function prOrdenFila(a, b) {
  return (a.FECHA || '').localeCompare(b.FECHA || '') || (a.TURNO === 'MA\u00d1ANA' ? 0 : 1) - (b.TURNO === 'MA\u00d1ANA' ? 0 : 1) ||
    (a.LOCALIDAD || '').localeCompare(b.LOCALIDAD || '') || (a.SECTOR || '').localeCompare(b.SECTOR || '') || ordV(a.VUELTA) - ordV(b.VUELTA);
}
function prResumenFumigadores(lista) {
  var a = prAgrupar(lista, function (r) { return prVerNombre(r.NEBULIZADOR); });
  return a.orden.map(function (k) { var s = prSumar(a.g[k]); s.nombre = k; return s; })
    .sort(function (x, y) { return (x.nombre.charAt(0) === '(') - (y.nombre.charAt(0) === '(') || y.neb - x.neb; });
}
/* Filas del detalle: una por fumigador + fecha + turno + localidad + sector + vuelta */
function prDetalle(lista, porFecha) {
  var a = prAgrupar(lista, function (r) { return [prVerNombre(r.NEBULIZADOR), r.FECHA, r.TURNO, r.LOCALIDAD, r.SECTOR, r.VUELTA].join('|'); });
  var filas = a.orden.map(function (k) {
    var r0 = a.g[k][0], s = prSumar(a.g[k]);
    return Object.assign(s, { nombre: prVerNombre(r0.NEBULIZADOR), FECHA: r0.FECHA, TURNO: r0.TURNO, LOCALIDAD: r0.LOCALIDAD, SECTOR: r0.SECTOR, VUELTA: r0.VUELTA, MOTIVO: r0.MOTIVO });
  });
  var resumen = prResumenFumigadores(lista), rango = {};
  resumen.forEach(function (s, i) { rango[s.nombre] = i; });
  filas.sort(function (x, y) {
    return porFecha ? prOrdenFila(x, y) || rango[x.nombre] - rango[y.nombre] : rango[x.nombre] - rango[y.nombre] || prOrdenFila(x, y);
  });
  return filas;
}

/* ---------- pintar ---------- */
function prKpi(valor, etiqueta, dest) { return '<div class="pr-kpi' + (dest ? ' dest' : '') + '"><b>' + valor + '</b><span>' + etiqueta + '</span></div>'; }
function prLugar(r) { return esc(r.SECTOR || '-') + ' <span class="sec">' + esc(r.LOCALIDAD || '') + '</span>'; }
var PR_CAB_NUM = '<th class="num">Neb.</th><th class="num">Cerr.</th><th class="num">Ren.</th><th class="num">Desh.</th><th class="num">Total</th><th class="num">Mezcla</th><th class="num">Gasol.</th>';
function prNums(s) {
  return '<td class="num">' + fmt(s.neb) + '</td><td class="num">' + fmt(s.cer) + '</td><td class="num">' + fmt(s.ren) + '</td><td class="num">' + fmt(s.desh) +
    '</td><td class="num"><b>' + fmt(s.total) + '</b></td><td class="num">' + (s.mez ? fmt(s.mez, 2) : '-') + '</td><td class="num">' + (s.gas ? fmt(s.gas, 2) : '-') + '</td>';
}

function prSub(sub) {
  PR.sub = sub;
  document.querySelectorAll('#prSubs [data-prsub]').forEach(function (b) { b.classList.toggle('activa', b.dataset.prsub === sub); });
  ['resumen', 'detalle', 'planillas'].forEach(function (x) { $('prsub-' + x).hidden = x !== sub; });
}

function prPintar() {
  var lista = prFiltradas(), t = prSumar(lista), res = prResumenFumigadores(lista);
  var avisos = PR.filas.filter(function (r) { return r.ORIGEN === 'AEDES360' && /NO REGISTRO EL NEBULIZADOR/.test(r.OBSERVACIONES); }).length;
  $('prCuentaObs').textContent = avisos ? avisos : '';

  if (!PR.filas.length) {
    $('prTarjetas').innerHTML = '';
    $('prTablaResumen').innerHTML = '<tr><td class="vacio-fum">Todav\u00eda no hay planillas. Pulsa <b>Subir Excel de Aedes360</b>.</td></tr>';
    $('prTablaDetalle').innerHTML = ''; $('prTablaFilas').innerHTML = ''; return;
  }

  /* --- Resumen --- */
  $('prTarjetas').innerHTML =
    prKpi(fmt(t.neb), 'nebulizadas \u00b7 ' + fmt(t.total) + ' intervenidas', true) +
    prKpi(res.filter(function (s) { return s.nombre.charAt(0) !== '('; }).length, 'fumigadores') +
    prKpi(t.nDias, 'd\u00edas \u00b7 ' + t.nTurnos + ' turnos') +
    prKpi(fmt(t.mez, 1) + ' L', 'mezcla \u00b7 ' + fmt(t.gas, 1) + ' L gasolina');
  var maxNeb = res.reduce(function (m, s) { return Math.max(m, s.neb); }, 1);
  $('prTablaResumen').innerHTML = '<thead><tr><th>Nebulizador</th><th class="num">D\u00edas</th><th class="num">Turnos</th>' + PR_CAB_NUM + '<th class="num">Neb./d\u00eda</th><th></th></tr></thead><tbody>' +
    res.map(function (s) {
      return '<tr><td><button class="pr-nombre" data-fum="' + esc(s.nombre) + '" title="' + s.n + ' planillas \u2014 ver detalle">' + esc(s.nombre) + '</button>' +
        '<span class="pr-barra-neb" style="width:' + Math.round(60 * s.neb / maxNeb) + 'px"></span></td><td class="num">' + s.nDias + '</td><td class="num">' + s.nTurnos + '</td>' +
        prNums(s) + '<td class="num">' + fmt(s.prom, 1) + '</td><td>' + (s.sinConsumo ? '<span class="pr-aviso" title="' + s.sinConsumo + ' planilla(s) sin mezcla ni gasolina en Aedes360">sin consumo</span>' : '') + '</td></tr>';
    }).join('') +
    '<tr class="total"><td>Total</td><td class="num">' + t.nDias + '</td><td class="num">' + t.nTurnos + '</td>' + prNums(t) + '<td class="num">' + fmt(t.prom, 1) + '</td><td></td></tr></tbody>';

  /* --- Detalle plegable --- */
  var porDia = PR.modo === 'dia', det = prDetalle(lista, porDia), grupos = [], gi = {};
  det.forEach(function (d) {
    var k = porDia ? d.FECHA : d.nombre;
    if (gi[k] === undefined) { gi[k] = grupos.length; grupos.push({ k: k, filas: [] }); }
    grupos[gi[k]].filas.push(d);
  });
  var abrirTodo = !!$('prFumigador').value;
  var html = grupos.map(function (g) {
    var s = g.filas.reduce(function (m, x) { ['neb', 'cer', 'ren', 'desh', 'total', 'mez', 'gas', 'n'].forEach(function (c) { m[c] += x[c]; }); return m; },
      { neb: 0, cer: 0, ren: 0, desh: 0, total: 0, mez: 0, gas: 0, n: 0 });
    var abierto = abrirTodo || PR.abiertos[g.k];
    var cab = '<tr class="pr-grupo' + (abierto ? ' abierto' : '') + '" data-grupo="' + esc(g.k) + '"><td colspan="4"><span class="flecha">&#9656;</span> ' +
      esc(porDia ? fechaCorta(g.k) : g.k) + ' <span class="sec">' + g.filas.length + (porDia ? ' fumigador(es)' : ' jornada(s)') + '</span></td>' + prNums(s) + '</tr>';
    return cab + g.filas.map(function (d) {
      return '<tr class="pr-hijo"' + (abierto ? '' : ' hidden') + ' data-de="' + esc(g.k) + '"><td>' + (porDia ? esc(d.nombre) : fechaCorta(d.FECHA)) + '</td><td>' + esc(d.TURNO || '-') +
        '</td><td>' + prLugar(d) + '</td><td>' + esc(d.VUELTA) + '</td>' + prNums(d) + '</tr>';
    }).join('');
  }).join('');
  $('prTablaDetalle').innerHTML = '<thead><tr><th>' + (porDia ? 'Nebulizador' : 'Fecha') + '</th><th>Turno</th><th>Sector / localidad</th><th>Vuelta</th>' + PR_CAB_NUM + '</tr></thead><tbody>' + html +
    '<tr class="total"><td colspan="4">Total</td>' + prNums(t) + '</tr></tbody>';

  /* --- Planillas --- */
  var filas = lista.slice().sort(prOrdenFila);
  if ($('prSoloObs').checked) filas = filas.filter(function (r) { return r.OBSERVACIONES && r.ORIGEN === 'AEDES360'; });
  $('prTablaFilas').innerHTML = '<thead><tr><th>Fecha</th><th>Turno</th><th>Sector / localidad</th><th>V.</th><th>Nebulizador / registrador</th>' +
    '<th class="num">Neb.</th><th class="num">Cerr.</th><th class="num">Ren.</th><th class="num">Desh.</th><th class="num">Mezcla</th><th class="num">Gasol.</th><th></th><th></th></tr></thead><tbody>' +
    (filas.length ? filas.map(function (r) {
      var aedes = r.ORIGEN === 'AEDES360', sinNeb = aedes && /NO REGISTRO EL NEBULIZADOR/.test(r.OBSERVACIONES);
      return '<tr class="' + (sinNeb ? 'revisar' : '') + '"><td>' + fechaCorta(r.FECHA) + '</td><td>' + esc(r.TURNO || '-') + '</td><td>' + prLugar(r) + '</td><td>' + esc(r.VUELTA) +
        '</td><td><b>' + esc(prVerNombre(r.NEBULIZADOR)) + '</b><br><span class="sec">Reg. ' + esc(r.REGISTRADOR || '-') + (r.TIPO ? ' \u00b7 Tipo ' + esc(r.TIPO) : '') + '</span></td>' +
        '<td class="num">' + fmt(r.NEBULIZADAS) + '</td><td class="num">' + fmt(r.CERRADAS) + '</td><td class="num">' + fmt(r.RENUENTES) + '</td><td class="num">' + fmt(r.DESHABITADAS) +
        '</td><td class="num">' + prDec(r.MEZCLA_L) + '</td><td class="num">' + prDec(r.GASOLINA_L) + '</td><td>' +
        (aedes ? '' : '<span class="pr-org" title="Planilla aprobada en este sistema">Sistema</span> ') +
        (r.OBSERVACIONES && aedes ? '<span class="pr-aviso" title="' + esc(r.OBSERVACIONES) + '">aviso</span>' : '') + '</td><td class="acc">' +
        (aedes ? '<button class="btn btn-claro btn-mini" data-pr-editar="' + esc(r.ID) + '" title="Corregir nebulizador o registrador">&#9998;</button> <button class="btn btn-peligro btn-mini" data-pr-borrar="' + esc(r.ID) + '" title="Eliminar">&#10005;</button>' : '') + '</td></tr>';
    }).join('') : '<tr><td colspan="13" class="vacio-fum">No hay filas con estos filtros.</td></tr>') + '</tbody>';
}

/* ---------- correcciones ---------- */
async function prEditar(id) {
  var r = PR.filas.filter(function (x) { return x.ID === id; })[0]; if (!r) return;
  var neb = prompt('Nebulizador (quien manej\u00f3 el equipo):', r.NEBULIZADOR || '');
  if (neb === null) return;
  var reg = prompt('Registrador:', r.REGISTRADOR || '');
  if (reg === null) return;
  var obs = String(r.OBSERVACIONES || '').split('; ').filter(function (x) { return x && x !== PR_SIN_NEB && !/^CORREGIDO POR EL JEFE/.test(x); });
  if (prNombre(neb) !== r.NEBULIZADOR || prNombre(reg) !== r.REGISTRADOR) obs.push('CORREGIDO POR EL JEFE');
  else if (!prNombre(neb)) obs.push(PR_SIN_NEB);
  cargando(true);
  try { await api('prEditar', { id: id, cambios: { NEBULIZADOR: neb, REGISTRADOR: reg, OBSERVACIONES: obs.join('; ') } }); await prCargar(true); avisar('Fila corregida.'); }
  catch (e) { avisar(e.message, true); }
  cargando(false);
}
async function prBorrar(id) {
  var r = PR.filas.filter(function (x) { return x.ID === id; })[0]; if (!r) return;
  if (!confirm('\u00bfEliminar la fila de ' + prVerNombre(r.NEBULIZADOR) + ' del ' + fechaCorta(r.FECHA) + ' (' + fmt(r.NEBULIZADAS) + ' nebulizadas)?')) return;
  cargando(true);
  try { await api('prEliminar', { ids: [id] }); await prCargar(true); avisar('Fila eliminada.'); }
  catch (e) { avisar(e.message, true); }
  cargando(false);
}

/* ---------- descarga en Excel ---------- */
async function prDescargar() {
  if (typeof ExcelJS === 'undefined') { avisar('No se pudo cargar la librer\u00eda de Excel. Revisa tu conexi\u00f3n.', true); return; }
  var lista = prFiltradas();
  if (!lista.length) { avisar('No hay filas para descargar con estos filtros.', true); return; }
  var wb = new ExcelJS.Workbook(), VERDE = 'FF14352A', SUB = 'FFDCEBE1', TOT = 'FFCFDAD3';
  var fechas = lista.map(function (r) { return r.FECHA; }).sort();
  var periodo = 'Del ' + fechaCorta(fechas[0]) + ' al ' + fechaCorta(fechas[fechas.length - 1]);
  function fechaX(f) { return f ? new Date(Date.UTC(+f.slice(0, 4), +f.slice(5, 7) - 1, +f.slice(8, 10))) : null; }
  function hoja(nombre, titulo, cols, anchos) {
    var ws = wb.addWorksheet(nombre, { views: [{ state: 'frozen', ySplit: 3 }] });
    ws.getCell('A1').value = titulo; ws.getCell('A1').font = { bold: true, size: 14, color: { argb: VERDE } };
    ws.getCell('A2').value = periodo + ' \u00b7 Fuente: planillas Formato 11 de Aedes360' + (lista.some(function (r) { return r.ORIGEN === 'SISTEMA'; }) ? ' y planillas aprobadas del sistema' : '');
    ws.getCell('A2').font = { italic: true, size: 9, color: { argb: 'FF5D6B64' } };
    var h = ws.getRow(3); h.values = cols; h.height = 30;
    h.eachCell(function (c) { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: VERDE } }; c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }; });
    anchos.forEach(function (w, i) { ws.getColumn(i + 1).width = w; });
    return ws;
  }
  function estilo(row, fill, bold) {
    row.eachCell({ includeEmpty: true }, function (c) {
      c.border = { top: { style: 'thin', color: { argb: 'FFCFDAD3' } }, bottom: { style: 'thin', color: { argb: 'FFCFDAD3' } }, left: { style: 'thin', color: { argb: 'FFCFDAD3' } }, right: { style: 'thin', color: { argb: 'FFCFDAD3' } } };
      if (fill) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } };
      if (bold) c.font = { bold: true };
      if (c.value instanceof Date) c.numFmt = 'dd/mm/yyyy';
    });
  }
  var t = prSumar(lista), res = prResumenFumigadores(lista);
  // 1. Resumen
  var w1 = hoja('Resumen por fumigador', 'PRODUCCI\u00d3N POR FUMIGADOR (NEBULIZADOR)',
    ['Nebulizador', 'D\u00edas', 'Turnos', 'Planillas', 'Nebulizadas', 'Cerradas', 'Renuentes', 'Deshabitadas', 'Total intervenidas', 'Nebulizadas por d\u00eda', 'Mezcla (L)', 'Gasolina (L)', 'Planillas sin consumo'],
    [34, 8, 8, 10, 12, 10, 10, 12, 13, 13, 11, 11, 13]);
  res.forEach(function (s) { estilo(w1.addRow([s.nombre, s.nDias, s.nTurnos, s.n, s.neb, s.cer, s.ren, s.desh, s.total, Math.round(s.prom * 10) / 10, s.mez, s.gas, s.sinConsumo])); });
  estilo(w1.addRow(['TOTAL', t.nDias, t.nTurnos, t.n, t.neb, t.cer, t.ren, t.desh, t.total, Math.round(t.prom * 10) / 10, t.mez, t.gas, t.sinConsumo]), TOT, true);
  // 2. Detalle por fumigador
  function detalle(nombre, porFecha) {
    var ws = hoja(nombre, porFecha ? 'PRODUCCI\u00d3N POR D\u00cdA Y FUMIGADOR' : 'PRODUCCI\u00d3N POR FUMIGADOR \u2014 DETALLE POR FECHA, TURNO, LOCALIDAD, SECTOR Y VUELTA',
      ['Nebulizador', 'Fecha', 'Turno', 'Localidad', 'Sector', 'Vuelta', 'Control de', 'Planillas', 'Nebulizadas', 'Cerradas', 'Renuentes', 'Deshabitadas', 'Total intervenidas', 'Mezcla (L)', 'Gasolina (L)'],
      [34, 11, 9, 22, 12, 7, 12, 9, 11, 10, 10, 11, 12, 10, 10]);
    var grupo = null, acc = null;
    function cerrar() { if (acc) estilo(ws.addRow(['Subtotal ' + (porFecha ? fechaCorta(grupo) : grupo), '', '', '', '', '', '', acc.n, acc.neb, acc.cer, acc.ren, acc.desh, acc.total, acc.mez, acc.gas]), SUB, true); }
    prDetalle(lista, porFecha).forEach(function (d) {
      var g = porFecha ? d.FECHA : d.nombre;
      if (g !== grupo) { cerrar(); grupo = g; acc = { n: 0, neb: 0, cer: 0, ren: 0, desh: 0, total: 0, mez: 0, gas: 0 }; }
      Object.keys(acc).forEach(function (c) { acc[c] += d[c]; });
      estilo(ws.addRow([d.nombre, fechaX(d.FECHA), d.TURNO, d.LOCALIDAD, d.SECTOR, d.VUELTA, d.MOTIVO, d.n, d.neb, d.cer, d.ren, d.desh, d.total, d.mez || null, d.gas || null]));
    });
    cerrar();
    estilo(ws.addRow(['TOTAL', '', '', '', '', '', '', t.n, t.neb, t.cer, t.ren, t.desh, t.total, t.mez, t.gas]), TOT, true);
  }
  detalle('Detalle por fumigador', false);
  detalle('Detalle por d\u00eda', true);
  // 3. Planillas
  var w3 = hoja('Planillas', 'PLANILLAS CARGADAS (UNA FILA POR NEBULIZADOR Y PLANILLA)',
    ['Fecha', 'Turno', 'Localidad', 'Sector', 'Vuelta', 'Control de', 'Insecticida', 'Nebulizador', 'Registrador', 'Tipo', 'Manzanas', 'Nebulizadas', 'Cerradas', 'Renuentes', 'Deshabitadas', 'Mezcla (L)', 'Gasolina (L)', 'Origen', 'Archivo', 'Observaciones'],
    [11, 9, 22, 12, 7, 12, 20, 34, 34, 6, 9, 11, 10, 10, 11, 10, 10, 9, 16, 50]);
  lista.slice().sort(prOrdenFila).forEach(function (r) {
    function nv(v) { return v === '' ? null : v; }
    estilo(w3.addRow([fechaX(r.FECHA), r.TURNO, r.LOCALIDAD, r.SECTOR, r.VUELTA, r.MOTIVO, r.INSECTICIDA, prVerNombre(r.NEBULIZADOR), r.REGISTRADOR, r.TIPO, nv(r.MANZANAS),
      nv(r.NEBULIZADAS), nv(r.CERRADAS), nv(r.RENUENTES), nv(r.DESHABITADAS), nv(r.MEZCLA_L), nv(r.GASOLINA_L), r.ORIGEN === 'AEDES360' ? 'Aedes360' : 'Sistema', r.ARCHIVO, r.OBSERVACIONES]));
  });
  w3.autoFilter = { from: 'A3', to: 'T3' };
  var buf = await wb.xlsx.writeBuffer();
  var a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = 'Produccion_fumigadores_' + fechas[0] + '_al_' + fechas[fechas.length - 1] + '.xlsx';
  document.body.appendChild(a); a.click(); a.remove();
}

/* ---------- navegaci\u00f3n: la pesta\u00f1a "Producci\u00f3n" ---------- */
(function () {
  var anterior = mostrarVista;
  mostrarVista = function (v) {
    anterior(v);
    $('vista-produccion').hidden = v !== 'produccion';
    if (v === 'produccion') prCargar(PR.cargado);
  };
})();

document.addEventListener('DOMContentLoaded', function () {
  $('prArchivos').addEventListener('change', prSubir);
  $('prGuardar').addEventListener('click', prGuardar);
  $('prCancelar').addEventListener('click', function () { $('prModal').hidden = true; PR.previa = []; });
  $('prCerrarModal').addEventListener('click', function () { $('prModal').hidden = true; PR.previa = []; });
  $('prActualizar').addEventListener('click', function () { prCargar(false); });
  $('prDescargar').addEventListener('click', prDescargar);
  ['prDesde', 'prHasta', 'prSector', 'prVuelta', 'prTurno', 'prFumigador', 'prOrigen'].forEach(function (id) { $(id).addEventListener('change', prPintar); });
  $('prLocalidad').addEventListener('change', function () { $('prSector').value = ''; prFiltros(); prPintar(); });
  $('prLimpiar').addEventListener('click', function () {
    ['prDesde', 'prHasta', 'prLocalidad', 'prSector', 'prVuelta', 'prTurno', 'prFumigador', 'prOrigen'].forEach(function (id) { $(id).value = ''; });
    prFiltros(); prPintar();
  });
  $('prSoloObs').addEventListener('change', prPintar);
  $('prSubs').addEventListener('click', function (e) { var b = e.target.closest('[data-prsub]'); if (b) prSub(b.dataset.prsub); });
  $('prModo').addEventListener('click', function (e) {
    var b = e.target.closest('[data-modo]'); if (!b) return;
    PR.modo = b.dataset.modo; PR.abiertos = {};
    document.querySelectorAll('#prModo button').forEach(function (x) { x.classList.toggle('activa', x === b); });
    prPintar();
  });
  $('prTablaDetalle').addEventListener('click', function (e) {
    var tr = e.target.closest('tr.pr-grupo'); if (!tr) return;
    var k = tr.dataset.grupo, abrir = !tr.classList.contains('abierto');
    PR.abiertos[k] = abrir; tr.classList.toggle('abierto', abrir);
    this.querySelectorAll('tr.pr-hijo').forEach(function (h) { if (h.dataset.de === k) h.hidden = !abrir; });
  });
  $('prAbrirTodo').addEventListener('click', function () {
    document.querySelectorAll('#prTablaDetalle tr.pr-grupo').forEach(function (tr) { PR.abiertos[tr.dataset.grupo] = true; }); prPintar();
  });
  $('prCerrarTodo').addEventListener('click', function () { PR.abiertos = {}; if ($('prFumigador').value) $('prFumigador').value = ''; prPintar(); });
  $('prTablaResumen').addEventListener('click', function (e) {
    var b = e.target.closest('[data-fum]'); if (!b) return;
    $('prFumigador').value = b.dataset.fum;
    if (PR.modo !== 'fum') $('prModo').querySelector('[data-modo="fum"]').click();
    prPintar(); prSub('detalle');
  });
  $('prTablaFilas').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.prEditar) prEditar(b.dataset.prEditar);
    if (b.dataset.prBorrar) prBorrar(b.dataset.prBorrar);
  });
});

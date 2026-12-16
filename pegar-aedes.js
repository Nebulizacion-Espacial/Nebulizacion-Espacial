/* =========================================================
   Nebulizacion espacial 2026 - pegar-aedes.js
   "Pegar desde Aedes360": en vez de descargar un Formato 11 por cada dia, turno y sector,
   se copia la ventana "Reportes de la intervencion" de Aedes360 (una por intervencion) y se pega aqui.
   - Lee las filas: fecha, turno, vuelta, nebulizador, N, C, R, D, mezcla y hora.
   - Si tambien se pega la fila de la intervencion ("Cerco . Morales / Sector 4 . 86 viv. por vuelta . Malathion..."),
     llena solo la localidad, el sector, el "Control de", las programadas y el insecticida.
   - Las filas que ya estaban (por Formato 11 o por otra pegada) no se duplican.
   Usa funciones de script.js y produccion.js (PR, prVuelta, prNombre, prPintarPrevia, prClaveTxt...).
   ========================================================= */
var PG = { info: null };

function pgNum(v) { var x = Number(String(v || '').replace(',', '.')); return isFinite(x) ? x : ''; }
function pgFecha(d) { var m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(d); return m ? m[3] + '-' + m[2] + '-' + m[1] : ''; }

/* Datos de la intervencion, si se pego su fila de la tabla principal de Aedes360 */
function pgCabecera(texto) {
  var lineas = String(texto).split(/\r?\n/).map(function (l) { return l.replace(/\t+/g, ' ').trim(); }).filter(String);
  var heads = [];
  lineas.forEach(function (l, i) {
    var m = /^(.*?)\s*\u00b7\s*([\d\s.,]+?)\s*viv\.?\s*por\s*vuelta(?:\s*\u00b7\s*([^\u00b7]*?%))?/i.exec(l);
    if (!m) return;
    var h = { SECTOR: prClaveTxt(m[1]), PRO: Math.round(pgNum(String(m[2]).replace(/[\s.]/g, ''))) || '', INSECTICIDA: m[3] ? String(m[3]).toUpperCase().trim() : '' };
    for (var j = i - 1; j >= 0 && j >= i - 3; j--) {
      var p = /^([^\u00b7]+?)\s*\u00b7\s*(.+)$/.exec(lineas[j]);
      if (p && !/viv\.?\s*por/i.test(lineas[j]) && !/\d{2}\/\d{2}\/\d{4}/.test(lineas[j])) { h.MOTIVO = /BROTE/i.test(p[1]) ? 'BROTE' : prClaveTxt(p[1]); h.LOCALIDAD = prClaveTxt(p[2]); break; }
    }
    // Totales de cada vuelta que muestra Aedes360 en la fila ("94 N \u00b7 39 C \u00b7 20 R \u00b7 0 D"), hasta la siguiente intervencion
    h.totales = [];
    for (var k = i + 1; k < lineas.length && !/viv\.?\s*por\s*vuelta/i.test(lineas[k]); k++) {
      var re = /(\d+)\s*N\s*\u00b7\s*(\d+)\s*C\s*\u00b7\s*(\d+)\s*R\s*\u00b7\s*(\d+)\s*D/g, t;
      while ((t = re.exec(lineas[k]))) h.totales.push([+t[1], +t[2], +t[3], +t[4]]);
    }
    heads.push(h);
  });
  return heads;
}

/* Si se copio toda la pagina (Ctrl+A), elige la intervencion cuyos totales por vuelta
   coinciden con la suma de las filas de "Reportes de la intervencion" */
function pgElegir(heads, filas) {
  if (heads.length <= 1) return heads[0] || null;
  var suma = {};
  filas.forEach(function (f) {
    var i = ordV(f.VUELTA); if (i >= 99) return;
    var x = suma[i] = suma[i] || [0, 0, 0, 0];
    x[0] += f.NEBULIZADAS; x[1] += f.CERRADAS; x[2] += f.RENUENTES; x[3] += f.DESHABITADAS;
  });
  var vs = Object.keys(suma); if (!vs.length) return null;
  var mejores = [], minDif = Infinity;
  heads.forEach(function (h) {
    var dif = 0;
    vs.forEach(function (i) {
      var t = h.totales[+i];
      if (!t) { dif += 100000; return; }
      for (var c = 0; c < 4; c++) dif += Math.abs(t[c] - suma[i][c]);
    });
    if (dif < minDif) { minDif = dif; mejores = [h]; } else if (dif === minDif) mejores.push(h);
  });
  if (mejores.length !== 1) return null;
  var totalN = vs.reduce(function (a, i) { return a + suma[i][0]; }, 0);
  return minDif <= Math.max(2, totalN * 0.05) ? Object.assign({ aproximado: minDif > 0 }, mejores[0]) : null;
}

/* Filas de "Reportes de la intervencion" (sirve si se pegan con tabulaciones o una celda por linea) */
function pgFilas(texto) {
  var t = ' ' + String(texto).replace(/\s+/g, ' ') + ' ';
  var re = /(\d{2}\/\d{2}\/\d{4})\s+(M|T|MA\u00d1ANA|TARDE|N|NOCHE)\s+(\d)\s+(?:([A-Za-z\u00c0-\u00ff'.\- ]+?)\s+)?(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+(?:[.,]\d+)?)(?:\s+(\d{1,2}:\d{2})\s*a\s*(\d{1,2}:\d{2}))?/gi;
  var out = [], m;
  while ((m = re.exec(t))) {
    var tu = m[2].toUpperCase();
    out.push({
      FECHA: pgFecha(m[1]), TURNO: tu === 'M' || tu === 'MA\u00d1ANA' ? 'MA\u00d1ANA' : tu === 'T' || tu === 'TARDE' ? 'TARDE' : 'NOCHE',
      VUELTA: prVuelta(m[3]), NEB_CRUDO: (m[4] || '').trim(),
      NEBULIZADAS: +m[5], CERRADAS: +m[6], RENUENTES: +m[7], DESHABITADAS: +m[8], MEZCLA_L: pgNum(m[9]),
      HORA: m[10] ? m[10] + ' A ' + m[11] : ''
    });
  }
  return out;
}

function pgClaveSuelta(r, neb) {
  return [r.FECHA, r.TURNO, prClaveTxt(r.LOCALIDAD), prClaveTxt(r.SECTOR), r.VUELTA, vnClaveSegura(neb), r.NEBULIZADAS, r.CERRADAS, r.RENUENTES, r.DESHABITADAS].join('|');
}
function vnClaveSegura(s) { return typeof vnClave === 'function' ? vnClave(s) : prClaveTxt(s); }

function pgLeer() {
  var txt = $('pgTexto').value;
  var filas = pgFilas(txt), heads = pgCabecera(txt), h = pgElegir(heads, filas);
  if (h) {
    if (h.LOCALIDAD) $('pgLocalidad').value = h.LOCALIDAD;
    if (h.SECTOR) $('pgSector').value = h.SECTOR;
    if (h.MOTIVO) $('pgMotivo').value = h.MOTIVO;
    if (h.PRO) $('pgPro').value = h.PRO;
    if (h.INSECTICIDA) $('pgInsect').value = h.INSECTICIDA;
  }
  var msg = filas.length ? 'Se encontraron <b>' + filas.length + '</b> fila' + (filas.length === 1 ? '' : 's') + ' de reportes' : '<span class="mal">No se encontraron filas de reportes en lo pegado.</span>';
  if (h && heads.length === 1) msg += ' y los datos de la intervenci\u00f3n.';
  else if (h) msg += '. Son de <b>' + esc(h.LOCALIDAD || '') + ' \u00b7 ' + esc(h.SECTOR) + '</b> (sus totales coinciden con los de Aedes360' + (h.aproximado ? ' casi exactos: rev\u00edsalo' : '') + ').';
  else if (heads.length > 1) msg += '. No se pudo saber de qu\u00e9 intervenci\u00f3n son: escribe abajo la localidad y el sector.';
  else msg += '. Escribe abajo la localidad y el sector (o pega tambi\u00e9n la fila de la intervenci\u00f3n).';
  if (!filas.length && txt.trim()) msg += '<br><small>Si copiaste la ventana y no lee nada, env\u00eda una captura de lo pegado para ajustarlo.</small>';
  $('pgEstado').innerHTML = msg;
  $('pgSeguir').disabled = !filas.length;
  return filas;
}

function pgSeguir() {
  var filas = pgLeer();
  var loc = prClaveTxt($('pgLocalidad').value), sec = prClaveTxt($('pgSector').value);
  var mot = prClaveTxt($('pgMotivo').value), pro = Math.round(pgNum($('pgPro').value)) || '', ins = String($('pgInsect').value || '').toUpperCase().trim();
  if (!filas.length) return;
  if (!loc || !sec) { avisar('Escribe la localidad y el sector de esta intervenci\u00f3n.', true); return; }
  var base = { ORIGEN: 'AEDES360', LOCALIDAD: loc, SECTOR: sec, MOTIVO: mot, INSECTICIDA: ins, ARCHIVO: 'PEGADO DE REPORTES',
    REGISTRADOR: '', EQUIPO: '', TIPO: '', MANZANAS: '', PISOS: '', RESIDENTES: '', GASOLINA_L: '' };
  var previa = filas.map(function (f) {
    var o = Object.assign({}, base, f);
    var obs = [];
    o.NEBULIZADOR = prNombre(f.NEB_CRUDO);
    if (f.NEB_CRUDO && f.NEB_CRUDO.toUpperCase() !== o.NEBULIZADOR) obs.push('NOMBRE CORREGIDO (EN AEDES360: "' + f.NEB_CRUDO.toUpperCase() + '")');
    if (!o.NEBULIZADOR) obs.push(PR_SIN_NEB);
    if (f.HORA) obs.push('HORA ' + f.HORA);
    o.OBSERVACIONES = obs.join('; ');
    delete o.NEB_CRUDO; delete o.HORA;
    return o;
  });
  // Ya cargadas (por Formato 11 o por otra pegada): se comparan fecha, turno, lugar, vuelta, nebulizador y N C R D
  var ya = {};
  PR.filas.forEach(function (r) { ya[pgClaveSuelta(r, r.NEB_ORIGINAL !== undefined ? r.NEB_ORIGINAL : r.NEBULIZADOR)] = 1; });
  var vistos = {};
  previa.forEach(function (o) {
    var k = pgClaveSuelta(o, o.NEBULIZADOR);
    o.estado = !o.FECHA ? 'SIN_FECHA' : ya[k] ? 'YA' : vistos[k] ? 'REPETIDA' : 'NUEVA';
    vistos[k] = 1;
  });
  PR.previa = previa;
  // Las programadas quedan guardadas para "Pasar al consolidado"
  if (pro && typeof pcLeerMapa === 'function') {
    var m = pcLeerMapa(), x = m[loc] = m[loc] || {};
    x.PRO = x.PRO || {}; x.PRO[sec] = pro;
    pcGuardarMapa(m);
  }
  $('pgModal').hidden = true;
  prPintarPrevia([]);
}

function pgAbrir() {
  $('pgTexto').value = ''; $('pgEstado').innerHTML = ''; $('pgSeguir').disabled = true;
  ['pgLocalidad', 'pgSector', 'pgPro'].forEach(function (id) { $(id).value = ''; });
  $('pgMotivo').value = 'CERCO';
  if (!$('pgInsect').value) $('pgInsect').value = 'MALATHION 57 EC 2 %';
  var locs = {}, secs = {};
  PR.filas.forEach(function (r) { if (r.LOCALIDAD) locs[r.LOCALIDAD] = 1; if (r.SECTOR) secs[r.SECTOR] = 1; });
  $('pgLLoc').innerHTML = Object.keys(locs).sort().map(function (v) { return '<option value="' + esc(v) + '">'; }).join('');
  $('pgLSec').innerHTML = Object.keys(secs).sort().map(function (v) { return '<option value="' + esc(v) + '">'; }).join('');
  $('pgModal').hidden = false;
  setTimeout(function () { $('pgTexto').focus(); }, 50);
}

document.addEventListener('DOMContentLoaded', function () {
  if (!$('pgAbrir')) return;
  $('pgAbrir').addEventListener('click', pgAbrir);
  $('pgCerrar').addEventListener('click', function () { $('pgModal').hidden = true; });
  $('pgCancelar').addEventListener('click', function () { $('pgModal').hidden = true; });
  $('pgTexto').addEventListener('input', function () { clearTimeout(PG.t); PG.t = setTimeout(pgLeer, 300); });
  $('pgSeguir').addEventListener('click', pgSeguir);
  // Al cargar la localidad, propone las programadas que ya se usaron
  $('pgSector').addEventListener('change', function () {
    if ($('pgPro').value || typeof pcLeerMapa !== 'function') return;
    var x = pcLeerMapa()[prClaveTxt($('pgLocalidad').value)];
    if (x && x.PRO && x.PRO[prClaveTxt($('pgSector').value)]) $('pgPro').value = x.PRO[prClaveTxt($('pgSector').value)];
  });
});

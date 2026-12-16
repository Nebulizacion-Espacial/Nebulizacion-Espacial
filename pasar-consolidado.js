/* =========================================================
   Nebulizacion espacial 2026 - pasar-consolidado.js
   Pasa las planillas Formato 11 de Aedes360 (pestana Produccion) al consolidado (hoja REGISTROS),
   para que salgan en el Panel, en el Control de vueltas y en el consolidado descargado.
   - Junta las planillas de la misma localidad + sector + vuelta (dias seguidos, hasta DIAS_CORTE de diferencia)
     en una sola intervencion: suma nebulizadas, cerradas, renuentes y deshabitadas.
   - Lo que Aedes360 no trae (distrito, establecimiento, viviendas programadas) lo pones una vez;
     el sistema lo recuerda para la siguiente vuelta.
   - Cada intervencion tiene un codigo fijo (AED-...): si la vuelves a pasar, se ACTUALIZA, no se duplica.
   Usa funciones de script.js y produccion.js: api, $, esc, avisar, cargando, fmt, fechaCorta, ordV,
   diasEntre, DIAS_CORTE, ESTADO, recargar, prFiltradas, prClaveTxt, prN.
   ========================================================= */
var PC = { grupos: [], mapaSrv: null }; // mapaSrv: localidades guardadas en Google Sheets (null = Codigo.gs antiguo)
var PC_MAPA_KEY = 'neb_mapa_localidades';

function pcTxt(s) { return prClaveTxt(s); } // mayusculas, sin tildes, espacios simples
function pcCod(s) { return pcTxt(s).replace(/[^A-Z0-9]+/g, ''); }
function pcSinArticulo(s) { return pcTxt(s).replace(/^(LA|EL|LOS|LAS) /, ''); }
function pcId(loc, sec, v, ini) { return 'AED-' + pcCod(loc) + '-' + pcCod(sec) + '-' + pcCod(v) + '-' + String(ini || '').replace(/-/g, ''); }
function pcEsAedes(r) { return /^AED-/.test(String(r.ID || '')); }
function pcLeerLocal() { try { return JSON.parse(localStorage.getItem(PC_MAPA_KEY)) || {}; } catch (e) { return {}; } }
/* Lo guardado en Google Sheets manda; lo que solo estaba en este equipo se suma */
function pcLeerMapa() {
  var m = JSON.parse(JSON.stringify(PC.mapaSrv || {})), loc = pcLeerLocal();
  Object.keys(loc).forEach(function (k) { if (!m[k]) m[k] = loc[k]; });
  return m;
}
function pcCargarMapa(json) {
  if (json === undefined) { PC.mapaSrv = null; return; }
  try { PC.mapaSrv = JSON.parse(json || '{}') || {}; } catch (e) { PC.mapaSrv = {}; }
}
async function pcGuardarMapa(m) {
  try { localStorage.setItem(PC_MAPA_KEY, JSON.stringify(m)); } catch (e) {}
  if (PC.mapaSrv === null) return; // Codigo.gs antiguo: queda solo en este equipo
  try { var j = await api('prMapa', { datos: JSON.stringify(m) }); pcCargarMapa(j.mapa); }
  catch (e) { if (/no reconocida/i.test(e.message || '')) PC.mapaSrv = null; }
}

/* ---------- Agrupar las planillas en intervenciones ---------- */
function pcAgrupar(filas) {
  var lista = filas.filter(function (r) { return r.ORIGEN === 'AEDES360' && r.FECHA && r.LOCALIDAD && r.VUELTA; })
    .sort(function (a, b) { return a.FECHA.localeCompare(b.FECHA); });
  var abiertos = {}, grupos = [];
  lista.forEach(function (r) {
    var k = [pcTxt(r.LOCALIDAD), pcTxt(r.SECTOR), pcTxt(r.VUELTA)].join('|');
    var g = abiertos[k];
    if (!g || diasEntre(g.fin, r.FECHA) > DIAS_CORTE) {
      g = { k: k, LOCALIDAD: pcTxt(r.LOCALIDAD), SECTOR: pcTxt(r.SECTOR), VUELTA: pcTxt(r.VUELTA), ini: r.FECHA, fin: r.FECHA,
        n: 0, neb: 0, cer: 0, ren: 0, desh: 0, mez: 0, gas: 0, dias: {}, motivos: {}, insect: {} };
      abiertos[k] = g; grupos.push(g);
    }
    g.n++; g.fin = r.FECHA > g.fin ? r.FECHA : g.fin;
    g.neb += prN(r.NEBULIZADAS); g.cer += prN(r.CERRADAS); g.ren += prN(r.RENUENTES); g.desh += prN(r.DESHABITADAS);
    g.mez += prN(r.MEZCLA_L); g.gas += prN(r.GASOLINA_L);
    if (r.MOTIVO) g.motivos[pcTxt(r.MOTIVO)] = 1;
    if (r.INSECTICIDA) g.insect[pcTxt(r.INSECTICIDA)] = 1;
    // Equipos: por dia, cuantos nebulizadores distintos usaron equipo T (termico = caliente) o M (frio)
    var d = g.dias[r.FECHA] = g.dias[r.FECHA] || { T: {}, M: {} };
    var tipo = pcTxt(r.TIPO) === 'T' ? 'T' : 'M';
    d[tipo][pcTxt(r.NEBULIZADOR) || ('FILA' + g.n)] = 1;
  });
  grupos.forEach(function (g) {
    g.nDias = Object.keys(g.dias).length;
    g.eqFrio = 0; g.eqCal = 0;
    Object.keys(g.dias).forEach(function (f) {
      g.eqFrio = Math.max(g.eqFrio, Object.keys(g.dias[f].M).length);
      g.eqCal = Math.max(g.eqCal, Object.keys(g.dias[f].T).length);
    });
    g.motivo = Object.keys(g.motivos).join(' / ');
    g.vis = g.neb + g.cer + g.ren + g.desh;
    g.ID = pcId(g.LOCALIDAD, g.SECTOR, g.VUELTA, g.ini);
  });
  return grupos.sort(function (a, b) { return a.LOCALIDAD.localeCompare(b.LOCALIDAD) || a.SECTOR.localeCompare(b.SECTOR, 'es', { numeric: true }) || ordV(a.VUELTA) - ordV(b.VUELTA) || a.ini.localeCompare(b.ini); });
}

/* ---------- Datos que Aedes360 no trae: se proponen con lo que ya hay ---------- */
function pcPrefijoLoc(loc) { return 'AED-' + pcCod(loc) + '-'; }
function pcPrefijoSec(loc, sec) { return 'AED-' + pcCod(loc) + '-' + pcCod(sec) + '-'; }

function pcPropuesta(g, mapa) {
  var regs = ESTADO.registros;
  var exist = regs.filter(function (r) { return r.ID === g.ID; })[0] || null;
  if (!exist) {
    // Si despues se agrego un dia ANTERIOR de la misma vuelta, el codigo cambia: se busca la fila ya pasada
    // de la misma localidad, sector y vuelta con fechas cercanas (como mucho DIAS_CORTE dias de diferencia)
    var pref = pcPrefijoSec(g.LOCALIDAD, g.SECTOR) + pcCod(g.VUELTA) + '-';
    exist = regs.filter(function (r) {
      if (String(r.ID || '').indexOf(pref) !== 0 || !r.FECHA_INICIO) return false;
      var fin = r.FECHA_TERMINO || r.FECHA_INICIO;
      return diasEntre(fin, g.ini) <= DIAS_CORTE && diasEntre(g.fin, r.FECHA_INICIO) <= DIAS_CORTE;
    })[0] || null;
    if (exist) g.ID = exist.ID; // se actualiza esa misma fila
  }
  var deLoc = regs.filter(function (r) { return String(r.ID || '').indexOf(pcPrefijoLoc(g.LOCALIDAD)) === 0; })[0] || null;
  var deSec = regs.filter(function (r) { return String(r.ID || '').indexOf(pcPrefijoSec(g.LOCALIDAD, g.SECTOR)) === 0 && n(r.VIV_PRO) > 0; })[0] || null;
  var m = mapa[g.LOCALIDAD] || {};
  var disAuto = '';
  unicos('DISTRITO').forEach(function (d) { if (!disAuto && pcSinArticulo(d) === pcSinArticulo(g.LOCALIDAD)) disAuto = d; });
  var proMapa = m.PRO ? m.PRO[g.SECTOR] : '';
  return {
    exist: exist,
    DISTRITO: (exist && exist.DISTRITO) || (deLoc && deLoc.DISTRITO) || m.DISTRITO || disAuto || g.LOCALIDAD,
    ESTABLECIMIENTO: (exist && exist.ESTABLECIMIENTO) || (deLoc && deLoc.ESTABLECIMIENTO) || m.ESTABLECIMIENTO || '',
    ZONA: (exist && exist.ZONA) || (m.ZONAS && m.ZONAS[g.SECTOR]) || g.SECTOR,
    VIV_PRO: (exist && n(exist.VIV_PRO)) || (deSec && n(deSec.VIV_PRO)) || proMapa || ''
  };
}

/* Registros hechos a mano (o por planillas del sistema) de la misma localidad en esas fechas: podrian ser la misma intervencion */
function pcPosiblesDuplicados(g) {
  var loc = pcSinArticulo(g.LOCALIDAD);
  return ESTADO.registros.filter(function (r) {
    if (pcEsAedes(r) || noRealizada(r) || !r.FECHA_INICIO) return false;
    var txt = pcTxt([r.DISTRITO, r.ESTABLECIMIENTO, r.ZONA].join(' '));
    if (txt.indexOf(loc) < 0) return false;
    var fin = r.FECHA_TERMINO || r.FECHA_INICIO;
    return diasEntre(fin, g.ini) <= DIAS_CORTE && diasEntre(g.fin, r.FECHA_INICIO) <= DIAS_CORTE;
  });
}

/* ---------- Ventana ---------- */
function pcAbrir() {
  if (!PR.cargado) { avisar('Primero espera a que cargue la pesta\u00f1a Producci\u00f3n.', true); return; }
  var filas = prFiltradas();
  var grupos = pcAgrupar(filas);
  var mapa = pcLeerMapa();
  PC.grupos = grupos.map(function (g) {
    var p = pcPropuesta(g, mapa), dups = pcPosiblesDuplicados(g);
    g.prop = p; g.dups = dups;
    g.marcar = !!p.exist || !dups.length;
    return g;
  });
  pcPintar();
  $('pcModal').hidden = false;
}

function pcPintar() {
  var gs = PC.grupos;
  var eess = unicos('ESTABLECIMIENTO'), dis = unicos('DISTRITO');
  var html = '<datalist id="pcLDis">' + dis.map(function (v) { return '<option value="' + esc(v) + '">'; }).join('') + '</datalist>' +
    '<datalist id="pcLEess">' + eess.map(function (v) { return '<option value="' + esc(v) + '">'; }).join('') + '</datalist>';
  var nuevas = gs.filter(function (g) { return !g.prop.exist; }).length, dupl = gs.filter(function (g) { return g.dups.length && !g.prop.exist; }).length;
  html += '<p class="nota pc-nota">Se toman las planillas de Aedes360 que est\u00e1n en los <b>filtros</b> de la pesta\u00f1a Producci\u00f3n (fechas, localidad, sector...). ' +
    'Las de la misma localidad, sector y vuelta en d\u00edas seguidos se suman en una sola fila. Completa lo que Aedes360 no trae: <b>distrito, establecimiento y viviendas programadas</b>; ' +
    'el sistema lo recuerda para la pr\u00f3xima vez. Si la vuelves a pasar, se actualiza la misma fila.</p>' +
    '<div class="resumen-tarea"><span>Intervenciones: <b>' + gs.length + '</b></span><span>Nuevas: <b>' + nuevas + '</b></span>' +
    '<span>Ya pasadas (se actualizan): <b>' + (gs.length - nuevas) + '</b></span>' +
    (dupl ? '<span class="mal">Para revisar (ya tienen registros a mano): ' + dupl + '</span>' : '') + '</div>';
  if (!gs.length) {
    html += '<p class="vacio-fum">No hay planillas de Aedes360 con estos filtros.</p>';
  } else {
    html += '<div class="tabla-envoltura"><table class="pr-tabla pc-tabla"><thead><tr><th><input type="checkbox" id="pcTodos" title="Marcar todas"></th>' +
      '<th>Localidad \u00b7 sector</th><th>Vuelta</th><th>Fechas</th><th class="num">N</th><th class="num">C</th><th class="num">R</th><th class="num">D</th>' +
      '<th>Distrito</th><th>Establecimiento</th><th>Zona (como sale en el consolidado)</th><th class="num">Programadas</th><th class="num">% Neb.</th><th>Aviso</th></tr></thead><tbody>' +
      gs.map(function (g, i) {
        var p = g.prop, avisos = [];
        if (p.exist) avisos.push('<span class="pr-est ya">Ya pasada: se actualiza</span>');
        if (g.dups.length && !p.exist) avisos.push('<span class="pr-est rep" title="' + esc(g.dups.map(function (r) { return r.ESTABLECIMIENTO + ' \u00b7 ' + r.ZONA + ' \u00b7 vuelta ' + r.VUELTA + ' \u00b7 ' + fechaCorta(r.FECHA_INICIO); }).join('\n')) + '">Ya hay ' + g.dups.length + ' registro(s) a mano de esta localidad en esas fechas: revisa</span>');
        return '<tr data-i="' + i + '" class="' + (g.marcar ? '' : 'pr-gris') + '">' +
          '<td><input type="checkbox" class="pc-sel"' + (g.marcar ? ' checked' : '') + '></td>' +
          '<td><b>' + esc(g.LOCALIDAD) + '</b><br><small>' + esc(g.SECTOR) + (g.motivo ? ' \u00b7 ' + esc(g.motivo) : '') + '</small></td>' +
          '<td>' + esc(g.VUELTA) + '</td>' +
          '<td>' + fechaCorta(g.ini).slice(0, 5) + (g.fin !== g.ini ? ' al ' + fechaCorta(g.fin).slice(0, 5) : '') + '<br><small>' + g.nDias + ' d\u00eda' + (g.nDias === 1 ? '' : 's') + ' \u00b7 ' + g.n + ' planilla' + (g.n === 1 ? '' : 's') + '</small></td>' +
          '<td class="num">' + fmt(g.neb) + '</td><td class="num">' + fmt(g.cer) + '</td><td class="num">' + fmt(g.ren) + '</td><td class="num">' + fmt(g.desh) + '</td>' +
          '<td><input class="pc-in pc-dis" list="pcLDis" value="' + esc(p.DISTRITO) + '"></td>' +
          '<td><input class="pc-in pc-eess" list="pcLEess" value="' + esc(p.ESTABLECIMIENTO) + '" placeholder="Escribe el EESS"></td>' +
          '<td><input class="pc-in pc-zona" value="' + esc(p.ZONA) + '"></td>' +
          '<td class="num"><input class="pc-in pc-pro" type="number" min="1" step="1" placeholder="N\u00b0" value="' + esc(p.VIV_PRO) + '"></td>' +
          '<td class="num pc-pct"></td><td class="pc-aviso">' + avisos.join(' ') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  $('pcContenido').innerHTML = html;
  document.querySelectorAll('#pcContenido tr[data-i]').forEach(pcPintarPct);
  pcContar();
}

function pcFila(tr) { return PC.grupos[+tr.dataset.i]; }
function pcPintarPct(tr) {
  var g = pcFila(tr), pro = n(tr.querySelector('.pc-pro').value);
  var c = tr.querySelector('.pc-pct');
  if (!pro) { c.innerHTML = '-'; return; }
  var html = fmtPct(pct(g.neb, pro));
  if (g.vis > pro) html += '<br><small class="pc-mal" title="Nebulizadas + cerradas + renuentes + deshabitadas superan las programadas">visitadas ' + fmt(g.vis) + ' &gt; ' + fmt(pro) + '</small>';
  c.innerHTML = html;
}
function pcContar() {
  var n2 = document.querySelectorAll('#pcContenido .pc-sel:checked').length;
  $('pcGuardar').disabled = !n2;
  $('pcGuardar').textContent = n2 ? 'Pasar ' + n2 + ' al consolidado' : 'Marca las que quieres pasar';
}

/* Al escribir distrito / establecimiento se copia a las demas filas de la misma localidad;
   las programadas, a las otras vueltas del mismo sector que esten vacias. */
function pcAlEscribir(e) {
  var inp = e.target; if (!inp.classList.contains('pc-in')) return;
  if (inp.value) inp.classList.remove('pc-falta');
  var tr = inp.closest('tr'), g = pcFila(tr);
  document.querySelectorAll('#pcContenido tr[data-i]').forEach(function (o) {
    if (o === tr) return;
    var h = pcFila(o);
    if (h.LOCALIDAD !== g.LOCALIDAD) return;
    if (inp.classList.contains('pc-dis')) o.querySelector('.pc-dis').value = inp.value;
    if (inp.classList.contains('pc-eess')) o.querySelector('.pc-eess').value = inp.value;
    if (inp.value) ['.pc-dis', '.pc-eess'].forEach(function (c) { if (inp.classList.contains(c.slice(1))) o.querySelector(c).classList.remove('pc-falta'); });
    if (h.SECTOR === g.SECTOR) {
      if (inp.classList.contains('pc-zona')) o.querySelector('.pc-zona').value = inp.value;
      if (inp.classList.contains('pc-pro') && e.type === 'change' && !o.querySelector('.pc-pro').value) { o.querySelector('.pc-pro').value = inp.value; o.querySelector('.pc-pro').classList.remove('pc-falta'); pcPintarPct(o); }
    }
  });
  if (inp.classList.contains('pc-pro')) pcPintarPct(tr);
}

/* ---------- Guardar ---------- */
function pcGasto(pro) {
  var cfg = ESTADO.cfg, ml = pro * n(cfg.ML_INSECTICIDA_POR_VIV);
  return { INSECTICIDA_ML: +ml.toFixed(2), INSECTICIDA_L: +(ml / 1000).toFixed(2),
    PETROLEO_GAL: +(pro * n(cfg.GAL_PETROLEO_POR_VIV)).toFixed(5), GASOLINA_GAL: +(pro * n(cfg.GAL_GASOLINA_POR_VIV)).toFixed(6) };
}

async function pcGuardar() {
  if (!navigator.onLine) { avisar('Para pasar al consolidado necesitas internet.', true); return; }
  var filas = Array.prototype.slice.call(document.querySelectorAll('#pcContenido tr[data-i]')).filter(function (tr) { return tr.querySelector('.pc-sel').checked; });
  var faltan = [], nuevos = [], cambios = [], mapa = pcLeerMapa();
  document.querySelectorAll('#pcContenido .pc-falta').forEach(function (x) { x.classList.remove('pc-falta'); });
  filas.forEach(function (tr) {
    var g = pcFila(tr), p = g.prop;
    var dis = normTxt(tr.querySelector('.pc-dis').value), ee = normTxt(tr.querySelector('.pc-eess').value);
    var zona = normTxt(tr.querySelector('.pc-zona').value) || g.SECTOR, pro = Math.round(n(tr.querySelector('.pc-pro').value));
    var nombre = g.LOCALIDAD + ' ' + g.SECTOR + ' vuelta ' + g.VUELTA;
    if (!dis || !ee || pro <= 0) {
      if (!dis) tr.querySelector('.pc-dis').classList.add('pc-falta');
      if (!ee) tr.querySelector('.pc-eess').classList.add('pc-falta');
      if (pro <= 0) tr.querySelector('.pc-pro').classList.add('pc-falta');
      faltan.push(tr); return;
    }
    var ex = p.exist || {};
    var obsPropias = String(ex.OBSERVACIONES || '').split('; ').filter(function (s) { return s && !/^AEDES360 F11/.test(s); });
    var obs = ['AEDES360 F11: ' + (g.motivo || 'SIN MOTIVO') + ', ' + g.n + ' planilla' + (g.n === 1 ? '' : 's') + ', mezcla ' + g.mez.toFixed(2) + ' L, gasolina ' + g.gas.toFixed(2) + ' L'].concat(obsPropias).join('; ');
    var o = Object.assign({
      ID: g.ID, TIPO: '', CREADO: ex.CREADO || 'AEDES360',
      PROVINCIA: ex.PROVINCIA || ESTADO.cfg.PROVINCIA_DEFECTO || '', UNGETS: ex.UNGETS || ESTADO.cfg.UNGETS_DEFECTO || '',
      DISTRITO: dis, ESTABLECIMIENTO: ee, ZONA: zona, VUELTA: g.VUELTA,
      VIV_PRO: pro, VIV_NEB: g.neb, VIV_CER: g.cer, VIV_REN: g.ren, VIV_DESH: g.desh,
      MZ_PRO: ex.MZ_PRO === undefined ? '' : ex.MZ_PRO, MZ_NEB: ex.MZ_NEB === undefined ? '' : ex.MZ_NEB,
      EQ_PORT_FRIO: g.eqFrio || '', EQ_PORT_CALIENTE: g.eqCal || '', EQ_PESADO_FRIO: '', EQ_PESADO_CALIENTE: '',
      FECHA_INICIO: g.ini, FECHA_TERMINO: g.fin, OBSERVACIONES: obs,
      CONTROL_DE: ex.CONTROL_DE || (typeof vaMapControl === 'function' ? vaMapControl(g.motivo) : normTxt(g.motivo))
    }, pcGasto(pro));
    Object.keys(o).forEach(function (c) { if (o[c] === null) o[c] = ''; });
    (p.exist ? cambios : nuevos).push(o);
    var m = mapa[g.LOCALIDAD] = mapa[g.LOCALIDAD] || {};
    m.DISTRITO = dis; m.ESTABLECIMIENTO = ee;
    m.PRO = m.PRO || {}; m.PRO[g.SECTOR] = pro;
    m.ZONAS = m.ZONAS || {}; m.ZONAS[g.SECTOR] = zona;
  });
  if (faltan.length) {
    faltan[0].scrollIntoView({ block: 'center', behavior: 'smooth' });
    var primera = faltan[0].querySelector('.pc-falta'); if (primera) setTimeout(function () { primera.focus(); }, 300);
    avisar('Faltan datos en ' + faltan.length + ' fila' + (faltan.length === 1 ? '' : 's') + ' (casillas en rojo): escribe el establecimiento y las viviendas programadas, o desmarca las filas que no quieres pasar.', true);
    return;
  }
  if (!nuevos.length && !cambios.length) return;
  cargando(true);
  try {
    var imp = 0;
    if (nuevos.length) { var j = await api('importar', { registros: nuevos }); imp = j.importados !== undefined ? j.importados : nuevos.length; }
    for (var i = 0; i < cambios.length; i++) await api('guardar', { registro: cambios[i] });
    await pcGuardarMapa(mapa);
    $('pcModal').hidden = true;
    await recargar();
    avisar((nuevos.length ? nuevos.length + ' intervenci\u00f3n(es) nueva(s)' : '') + (nuevos.length && cambios.length ? ' y ' : '') +
      (cambios.length ? cambios.length + ' actualizada(s)' : '') + ' en el consolidado. Ya salen en el Panel.');
  } catch (e) { avisar(e.message, true); }
  cargando(false);
}

document.addEventListener('DOMContentLoaded', function () {
  if (!$('pcAbrir')) return;
  $('pcAbrir').addEventListener('click', pcAbrir);
  $('pcGuardar').addEventListener('click', pcGuardar);
  $('pcCancelar').addEventListener('click', function () { $('pcModal').hidden = true; });
  $('pcCerrar').addEventListener('click', function () { $('pcModal').hidden = true; });
  var c = $('pcContenido');
  c.addEventListener('input', pcAlEscribir);
  c.addEventListener('change', function (e) {
    if (e.target.id === 'pcTodos') {
      c.querySelectorAll('.pc-sel').forEach(function (x) { x.checked = e.target.checked; x.closest('tr').classList.toggle('pr-gris', !x.checked); });
      pcContar(); return;
    }
    if (e.target.classList.contains('pc-sel')) { e.target.closest('tr').classList.toggle('pr-gris', !e.target.checked); pcContar(); return; }
    pcAlEscribir(e);
  });
});

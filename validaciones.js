/* =========================================================
   Nebulizacion espacial 2026 - validaciones.js
   1) Fechas: avisa (sin impedir guardar) si la fecha es posterior a hoy o si una vuelta
      queda con fecha anterior a la vuelta previa de la misma zona.
   2) Panel: alerta de intervenciones con visitadas (N + C + R + D) mayores que las programadas
      y de registros con fecha posterior a hoy, con boton "Corregir".
   3) Produccion: unir los nombres del mismo fumigador escritos de distintas formas en Aedes360.
      Las uniones se guardan en la hoja CONFIG (clave ALIAS_FUMIGADORES); las filas originales no se tocan.
   Se carga despues de script.js, produccion.js y pasar-consolidado.js.
   ========================================================= */

/* ---------- utilidades ---------- */
function vaHoy() { return hoyISO(); }
function vaMesAntes(f) {
  // misma fecha un mes antes (26/12/2026 -> 26/11/2026); '' si no existe ese dia
  var a = +f.slice(0, 4), m = +f.slice(5, 7) - 1, d = +f.slice(8, 10);
  if (m < 1) { m = 12; a--; }
  var dt = new Date(a, m - 1, d);
  if (dt.getMonth() !== m - 1) return '';
  return a + '-' + ('0' + m).slice(-2) + '-' + ('0' + d).slice(-2);
}
function vaFutura(f) { return !!f && f > vaHoy(); }

/* Vuelta anterior de la misma zona con fecha posterior a esta (o vuelta siguiente con fecha anterior) */
function vaOrdenVueltas(o) {
  if (!o.ESTABLECIMIENTO || !o.VUELTA || !o.FECHA_INICIO) return '';
  var ks = claveSector(o), vi = ordV(o.VUELTA);
  if (vi >= 99) return '';
  var msg = '';
  ESTADO.registros.forEach(function (r) {
    if (msg || r.ID === o.ID || noRealizada(r) || !r.FECHA_INICIO || claveSector(r) !== ks) return;
    var vr = ordV(r.VUELTA);
    if (vr >= 99 || vr === vi) return;
    if (vr < vi && r.FECHA_INICIO > o.FECHA_INICIO && diasEntre(o.FECHA_INICIO, r.FECHA_INICIO) <= 60)
      msg = 'La vuelta ' + normTxt(r.VUELTA) + ' de esta zona tiene fecha ' + fechaCorta(r.FECHA_INICIO) + ', posterior a esta vuelta ' + normTxt(o.VUELTA) + ' (' + fechaCorta(o.FECHA_INICIO) + '). Revisa cu\u00e1l fecha est\u00e1 mal.';
    else if (vr > vi && r.FECHA_INICIO < o.FECHA_INICIO && diasEntre(r.FECHA_INICIO, o.FECHA_INICIO) <= 60)
      msg = 'La vuelta ' + normTxt(r.VUELTA) + ' de esta zona tiene fecha ' + fechaCorta(r.FECHA_INICIO) + ', anterior a esta vuelta ' + normTxt(o.VUELTA) + ' (' + fechaCorta(o.FECHA_INICIO) + '). Revisa cu\u00e1l fecha est\u00e1 mal.';
  });
  return msg;
}

/* =========================================================
   1) AVISO DE FECHAS EN EL FORMULARIO (no impide guardar)
   ========================================================= */
function vaCaja() {
  var b = $('avisoFecha'); if (b) return b;
  var ref = $('FECHA_INICIO'); if (!ref) return null;
  var cont = ref.closest('.rejilla') || ref.parentElement.parentElement;
  b = document.createElement('div');
  b.id = 'avisoFecha'; b.className = 'va-aviso'; b.hidden = true; b.setAttribute('role', 'status');
  cont.parentElement.insertBefore(b, cont.nextSibling);
  b.addEventListener('click', function (e) {
    var x = e.target.closest('button[data-usar]'); if (!x) return;
    $(x.dataset.campo).value = x.dataset.usar;
    $(x.dataset.campo).dispatchEvent(new Event('input', { bubbles: true }));
    $(x.dataset.campo).dispatchEvent(new Event('change', { bubbles: true }));
    vaRevisarFechas();
  });
  return b;
}
function vaRevisarFechas() {
  var b = vaCaja(); if (!b) return;
  var o = leerFormulario(), msgs = [];
  [['FECHA_INICIO', 'de intervenci\u00f3n'], ['FECHA_TERMINO', 'de t\u00e9rmino']].forEach(function (c) {
    var f = o[c[0]];
    if (c[0] === 'FECHA_TERMINO' && ($('cajaTermino').hidden || f === o.FECHA_INICIO)) return;
    if (!vaFutura(f)) return;
    var sug = vaMesAntes(f);
    msgs.push('La fecha ' + c[1] + ' (' + fechaCorta(f) + ') es posterior a hoy (' + fechaCorta(vaHoy()) + ').' +
      (sug && sug <= vaHoy() ? ' \u00bfQuisiste poner ' + fechaCorta(sug) + '? <button type="button" class="btn btn-claro btn-mini" data-campo="' + c[0] + '" data-usar="' + sug + '">Usar ' + fechaCorta(sug) + '</button>' : ''));
  });
  var ov = vaOrdenVueltas(o); if (ov) msgs.push(esc(ov));
  b.hidden = !msgs.length;
  b.innerHTML = msgs.length ? '<b>\u26a0\ufe0f Revisa la fecha</b> <span class="va-nota">(puedes guardar igual)</span><br>' + msgs.join('<br>') : '';
}
(function () {
  var abrirAnt = abrirFormulario;
  abrirFormulario = function (id) { abrirAnt(id); vaRevisarFechas(); };
  // En la lista de Registros, los de fecha futura o vueltas desordenadas salen en amarillo ("Revisar")
  var alertasAnt = alertas;
  alertas = function (r) {
    var a = alertasAnt(r);
    if (noRealizada(r)) return a;
    if (vaFutura(r.FECHA_INICIO)) a.push('La fecha (' + fechaCorta(r.FECHA_INICIO) + ') es posterior a hoy');
    var ov = vaOrdenVueltas(r); if (ov) a.push(ov);
    return a;
  };
})();

/* =========================================================
   2) ALERTAS EN EL PANEL
   ========================================================= */
function vaPintarAlertas() {
  var cont = $('alertasPanel');
  if (!cont) {
    var t = $('tarjetas'); if (!t) return;
    cont = document.createElement('section');
    cont.id = 'alertasPanel';
    t.parentElement.insertBefore(cont, t);
    cont.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-corregir]'); if (b) abrirFormulario(b.dataset.corregir);
    });
  }
  var lista = filtrados();
  var exceso = lista.filter(function (g) { var c = calc(g); return c.pro > 0 && c.vis > c.pro; })
    .map(function (g) { return { g: g, c: calc(g) }; })
    .sort(function (a, b) { return (b.c.vis - b.c.pro) - (a.c.vis - a.c.pro); });
  var futuras = ESTADO.registros.filter(function (r) { return !noRealizada(r) && vaFutura(r.FECHA_INICIO); });
  if (!exceso.length && !futuras.length) { cont.hidden = true; cont.innerHTML = ''; return; }
  var h = '';
  if (exceso.length) {
    h += '<div class="va-panel"><div class="va-cab"><b>\u26a0\ufe0f ' + exceso.length + (exceso.length === 1 ? ' intervenci\u00f3n' : ' intervenciones') + ' con m\u00e1s visitadas que programadas</b>' +
      '<span>N + C + R + D mayor que las programadas: suben la cobertura y dan "No visitadas" en negativo</span></div>' +
      '<div class="tabla-envoltura"><table class="va-tabla"><thead><tr><th>Intervenci\u00f3n</th><th>Vuelta</th><th>Fechas</th><th class="num">Programadas</th><th class="num">Visitadas</th><th class="num">Exceso</th><th></th></tr></thead><tbody>' +
      exceso.map(function (x) {
        var g = x.g;
        return '<tr><td>' + esc(g.DISTRITO) + ' \u00b7 ' + esc(g.ESTABLECIMIENTO) + '<br><small>' + esc(g.ZONA || 'sin zona') + '</small></td><td>' + esc(g.VUELTA || '-') + '</td>' +
          '<td>' + fechaCorta(g.FECHA_INICIO) + (g.FECHA_TERMINO && g.FECHA_TERMINO !== g.FECHA_INICIO ? ' al ' + fechaCorta(g.FECHA_TERMINO) : '') + (g.DIAS > 1 ? '<br><small>' + g.DIAS + ' d\u00edas</small>' : '') + '</td>' +
          '<td class="num">' + fmt(x.c.pro) + '</td><td class="num">' + fmt(x.c.vis) + '</td><td class="num"><span class="va-exceso">+' + fmt(x.c.vis - x.c.pro) + '</span></td>' +
          '<td><button type="button" class="btn btn-claro btn-mini" data-corregir="' + esc(g.IDS[0]) + '">Corregir</button></td></tr>';
      }).join('') + '</tbody></table></div></div>';
  }
  if (futuras.length) {
    h += '<div class="va-panel va-ambar"><div class="va-cab"><b>\ud83d\udcc5 ' + futuras.length + ' registro' + (futuras.length === 1 ? '' : 's') + ' con fecha posterior a hoy</b>' +
      '<span>No salen en el mes que corresponde del consolidado</span></div><ul class="va-lista">' +
      futuras.map(function (r) {
        var sug = vaMesAntes(r.FECHA_INICIO);
        return '<li>' + esc(r.ESTABLECIMIENTO) + ' \u00b7 ' + esc(r.ZONA || 'sin zona') + ' \u00b7 vuelta ' + esc(r.VUELTA || '-') + ': <b>' + fechaCorta(r.FECHA_INICIO) + '</b>' +
          (sug && sug <= vaHoy() ? ' (\u00bf' + fechaCorta(sug) + '?)' : '') + ' <button type="button" class="btn btn-claro btn-mini" data-corregir="' + esc(r.ID) + '">Corregir</button></li>';
      }).join('') + '</ul></div>';
  }
  cont.innerHTML = h; cont.hidden = false;
}
(function () {
  var ant = dibujarPanel;
  dibujarPanel = function () { ant(); vaPintarAlertas(); };
})();

/* =========================================================
   3) UNIR NOMBRES DE FUMIGADORES (pestana Produccion)
   ========================================================= */
var VN = { datos: { alias: {}, distintos: [] }, servidor: true, grupos: [] };

function vnClave(s) { return prClaveTxt(s).replace(/[^A-Z ]/g, '').replace(/\s+/g, ' ').trim(); }
function vnLev(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 3;
  var p = [], i, j;
  for (j = 0; j <= b.length; j++) p[j] = j;
  for (i = 1; i <= a.length; i++) {
    var q = [i];
    for (j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    p = q;
  }
  return p[b.length];
}
function vnTokIgual(a, b) { return a === b || (a.length >= 4 && b.length >= 4 && vnLev(a, b) <= 1); }
/* Dos nombres son "parecidos" si: iguales sin tildes; o todas las palabras del mas corto (2 o mas)
   estan en el mas largo, empezando por el mismo nombre; o casi iguales letra por letra. */
function vnParecidos(a, b) {
  var ka = vnClave(a), kb = vnClave(b);
  if (!ka || !kb) return false;
  if (ka === kb) return true;
  var ta = ka.split(' '), tb = kb.split(' ');
  var s = ta.length <= tb.length ? ta : tb, l = s === ta ? tb : ta;
  if (s.length >= 2 && vnTokIgual(s[0], l[0])) {
    var usados = {}, todos = s.every(function (t) {
      for (var i = 0; i < l.length; i++) if (!usados[i] && vnTokIgual(t, l[i])) { usados[i] = 1; return true; }
      return false;
    });
    if (todos) return true;
  }
  return ta.length === tb.length && ka.length >= 10 && vnLev(ka, kb) <= 2;
}
/* Sugerencia: el nombre mas completo, sin tildes en las vocales (se mantiene la \u00d1), como escribe Aedes360 */
function vnSinTildes(s) { return String(s || '').replace(/[\u00c1\u00c9\u00cd\u00d3\u00da\u00dc]/g, function (c) { return { '\u00c1': 'A', '\u00c9': 'E', '\u00cd': 'I', '\u00d3': 'O', '\u00da': 'U', '\u00dc': 'U' }[c]; }); }
function vnCanon(nombre) {
  if (!nombre) return nombre;
  var c = VN.datos.alias[vnClave(nombre)];
  return c || nombre;
}
function vnLeer(json) {
  var d = { alias: {}, distintos: [] };
  try { var x = JSON.parse(json || '{}'); if (x && x.alias) d.alias = x.alias; if (x && x.distintos) d.distintos = x.distintos; } catch (e) {}
  return d;
}
/* Se llama desde prCargar (produccion.js) con las filas y lo que devolvio el servidor */
function vnAplicar(filas, aliasJson) {
  VN.servidor = aliasJson !== undefined;
  if (VN.servidor) VN.datos = vnLeer(aliasJson);
  filas.forEach(function (r) {
    if (r.NEB_ORIGINAL === undefined) { r.NEB_ORIGINAL = r.NEBULIZADOR; r.REG_ORIGINAL = r.REGISTRADOR; }
    r.NEBULIZADOR = vnCanon(r.NEB_ORIGINAL); r.REGISTRADOR = vnCanon(r.REG_ORIGINAL);
  });
  vnBuscar();
}
function vnParDistinto(a, b) { var k = [vnClave(a), vnClave(b)].sort().join('||'); return VN.datos.distintos.indexOf(k) >= 0; }

/* Agrupa los nombres actuales (ya unidos) que se parecen */
function vnBuscar() {
  var cuenta = {}, orden = [];
  PR.filas.forEach(function (r) {
    [r.NEBULIZADOR, r.REGISTRADOR].forEach(function (nm) {
      if (!nm) return;
      if (!cuenta[nm]) { cuenta[nm] = 0; orden.push(nm); }
      cuenta[nm]++;
    });
  });
  var padre = {};
  function raiz(x) { while (padre[x] !== undefined && padre[x] !== x) x = padre[x]; return x; }
  orden.forEach(function (x) { padre[x] = x; });
  for (var i = 0; i < orden.length; i++) for (var j = i + 1; j < orden.length; j++) {
    var a = orden[i], b = orden[j];
    if (vnParecidos(a, b) && !vnParDistinto(a, b)) padre[raiz(b)] = raiz(a);
  }
  var g = {};
  orden.forEach(function (x) { var k = raiz(x); (g[k] = g[k] || []).push(x); });
  VN.grupos = Object.keys(g).map(function (k) { return g[k]; }).filter(function (l) { return l.length > 1; }).map(function (l) {
    l.sort(function (a, b) { return vnClave(b).split(' ').length - vnClave(a).split(' ').length || cuenta[b] - cuenta[a]; });
    return { nombres: l.map(function (x) { return { n: x, c: cuenta[x] }; }), sugerido: vnSinTildes(l[0]) };
  });
  var b = $('vnCuenta'); if (b) b.textContent = VN.grupos.length ? VN.grupos.length : '';
}

function vnPintar() {
  var h = '<p class="nota pc-nota">En Aedes360 el mismo fumigador a veces sale escrito de varias formas (con o sin tildes, con o sin segundo nombre). ' +
    'Si son la misma persona, \u00fanelos y en la Producci\u00f3n se sumar\u00e1n como uno solo. Las filas cargadas no se cambian, y los pr\u00f3ximos Excel se corrigen solos.</p>';
  if (!VN.servidor) h += '<p class="error">Para guardar las uniones falta actualizar Codigo.gs en Apps Script (revisa el LEEME, paso 8).</p>';
  h += '<h3 class="vn-tit">Posibles nombres repetidos</h3>';
  if (!VN.grupos.length) h += '<p class="vacio-fum">No se encontraron nombres parecidos.</p>';
  else h += '<div class="tabla-envoltura"><table class="pr-tabla vn-tabla"><thead><tr><th>Nombres encontrados</th><th class="num">Filas</th><th>Se unen como</th><th></th></tr></thead><tbody>' +
    VN.grupos.map(function (g, i) {
      return '<tr data-g="' + i + '"><td>' + g.nombres.map(function (x) { return '<label class="vn-nom"><input type="checkbox" checked data-n="' + esc(x.n) + '"> ' + esc(x.n) + '</label>'; }).join('') + '</td>' +
        '<td class="num">' + g.nombres.map(function (x) { return '<div class="vn-num">' + x.c + '</div>'; }).join('') + '</td>' +
        '<td><input class="pc-in vn-canon" list="vnLista" value="' + esc(g.sugerido) + '"></td>' +
        '<td class="vn-acc"><button type="button" class="btn btn-primario btn-mini" data-unir="' + i + '">Unir</button>' +
        '<button type="button" class="btn btn-claro btn-mini" data-distintos="' + i + '">No son la misma persona</button></td></tr>';
    }).join('') + '</tbody></table></div>';
  // Uniones guardadas
  var porCanon = {};
  Object.keys(VN.datos.alias).forEach(function (k) { var c = VN.datos.alias[k]; if (k !== vnClave(c)) (porCanon[c] = porCanon[c] || []).push(k); });
  var canones = Object.keys(porCanon).sort();
  h += '<h3 class="vn-tit">Nombres ya unidos</h3>';
  if (!canones.length) h += '<p class="vacio-fum">Todav\u00eda no hay nombres unidos.</p>';
  else h += '<div class="tabla-envoltura"><table class="pr-tabla vn-tabla"><thead><tr><th>Se suma como</th><th>Tambi\u00e9n escrito como</th></tr></thead><tbody>' +
    canones.map(function (c) {
      return '<tr><td><b>' + esc(c) + '</b></td><td>' + porCanon[c].map(function (k) {
        return '<span class="vn-alias">' + esc(k) + ' <button type="button" class="btn btn-claro btn-mini" data-separar="' + esc(k) + '" title="Volver a contarlo aparte">Separar</button></span>';
      }).join('') + '</td></tr>';
    }).join('') + '</tbody></table></div>';
  var todos = {}; PR.filas.forEach(function (r) { if (r.NEBULIZADOR) todos[r.NEBULIZADOR] = 1; });
  h += '<datalist id="vnLista">' + Object.keys(todos).sort().map(function (x) { return '<option value="' + esc(x) + '">'; }).join('') + '</datalist>';
  $('vnContenido').innerHTML = h;
}

async function vnGuardar(datos, msg) {
  if (!VN.servidor) { avisar('Falta actualizar Codigo.gs en Apps Script para guardar las uniones (LEEME, paso 8).', true); return; }
  if (!navigator.onLine) { avisar('Para guardar necesitas internet.', true); return; }
  cargando(true);
  try {
    var j = await api('prAlias', { datos: JSON.stringify(datos) });
    VN.datos = vnLeer(j.alias);
    PR.filas.forEach(function (r) { r.NEBULIZADOR = vnCanon(r.NEB_ORIGINAL); r.REGISTRADOR = vnCanon(r.REG_ORIGINAL); });
    vnBuscar(); prFiltros(); prPintar(); vnPintar();
    avisar(msg);
  } catch (e) {
    if (/no reconocida/i.test(e.message || '')) { VN.servidor = false; vnPintar(); avisar('Falta actualizar Codigo.gs en Apps Script (LEEME, paso 8).', true); }
    else avisar(e.message, true);
  }
  cargando(false);
}
function vnCopia() { return JSON.parse(JSON.stringify(VN.datos)); }

function vnUnir(i) {
  var g = VN.grupos[i], tr = document.querySelector('#vnContenido tr[data-g="' + i + '"]');
  var canon = prNombre(tr.querySelector('.vn-canon').value);
  if (!canon) { avisar('Escribe c\u00f3mo se debe llamar.', true); return; }
  var elegidos = Array.prototype.slice.call(tr.querySelectorAll('input[data-n]:checked')).map(function (x) { return x.dataset.n; });
  if (elegidos.length < 2 && !(elegidos.length === 1 && vnClave(elegidos[0]) !== vnClave(canon))) { avisar('Marca al menos dos nombres para unir.', true); return; }
  var d = vnCopia(), kc = vnClave(canon);
  d.alias[kc] = canon; // tambien une las variantes que solo cambian en tildes
  // todo lo que apuntaba a un nombre elegido ahora apunta al nuevo nombre
  Object.keys(d.alias).forEach(function (k) { if (elegidos.indexOf(d.alias[k]) >= 0) d.alias[k] = canon; });
  elegidos.forEach(function (nm) { if (vnClave(nm) !== kc) d.alias[vnClave(nm)] = canon; });
  // y los nombres originales de las filas que hoy salen con un nombre elegido
  PR.filas.forEach(function (r) {
    [[r.NEB_ORIGINAL, r.NEBULIZADOR], [r.REG_ORIGINAL, r.REGISTRADOR]].forEach(function (p) {
      if (p[0] && elegidos.indexOf(p[1]) >= 0 && vnClave(p[0]) !== kc) d.alias[vnClave(p[0])] = canon;
    });
  });
  vnGuardar(d, 'Nombres unidos como ' + canon + '.');
}
function vnDistintos(i) {
  var g = VN.grupos[i], d = vnCopia();
  for (var a = 0; a < g.nombres.length; a++) for (var b = a + 1; b < g.nombres.length; b++) {
    var k = [vnClave(g.nombres[a].n), vnClave(g.nombres[b].n)].sort().join('||');
    if (d.distintos.indexOf(k) < 0) d.distintos.push(k);
  }
  vnGuardar(d, 'Anotado: son personas distintas. Ya no se sugerir\u00e1n.');
}
function vnSeparar(k) {
  var d = vnCopia(); delete d.alias[k];
  vnGuardar(d, k + ' vuelve a contarse aparte.');
}

document.addEventListener('DOMContentLoaded', function () {
  // Formulario
  ['FECHA_INICIO', 'FECHA_TERMINO', 'VUELTA', 'ESTABLECIMIENTO', 'ZONA', 'DISTRITO'].forEach(function (id) {
    var el = $(id); if (!el) return;
    el.addEventListener('input', vaRevisarFechas); el.addEventListener('change', vaRevisarFechas);
  });
  // Unir nombres
  if ($('vnAbrir')) {
    $('vnAbrir').addEventListener('click', function () { vnBuscar(); vnPintar(); $('vnModal').hidden = false; });
    $('vnCerrar').addEventListener('click', function () { $('vnModal').hidden = true; });
    $('vnContenido').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.unir !== undefined) vnUnir(+b.dataset.unir);
      if (b.dataset.distintos !== undefined) vnDistintos(+b.dataset.distintos);
      if (b.dataset.separar !== undefined) vnSeparar(b.dataset.separar);
    });
  }
});

/* =========================================================
   4) CONTROL DE VUELTAS POR INTERVENCION (no por sector de por vida)
   Antes, todas las vueltas I de un mismo sector se sumaban aunque fueran de meses distintos
   (ej. Morales Sector 3 vuelta I del 29/08 + la del 11/12 = "29/08 al 11/12").
   Ahora cada sector se separa en intervenciones (ciclos): empieza un ciclo nuevo cuando
   - vuelve a aparecer una vuelta igual o menor a la ultima del ciclo (ej. otra vuelta I), o
   - pasan mas de VA_DIAS_CICLO dias desde la ultima vuelta.
   ========================================================= */
var VA_DIAS_CICLO = 30;   // mas de 30 dias sin trabajo en el sector = otra intervencion
var VA_DIAS_MISMA = 15;   // la misma vuelta dentro de 15 dias = sigue siendo la misma vuelta

estadoSectores = function (lista) {
  var enLista = {};
  lista.forEach(function (g) { (g.IDS || [g.ID]).forEach(function (id) { enLista[id] = 1; }); });
  var todos = consolidar(ESTADO.registros), motivos = ESTADO.registros.filter(noRealizada);
  // 1) ciclos por sector
  var porSector = {};
  todos.forEach(function (g) { (porSector[claveSector(g)] = porSector[claveSector(g)] || []).push(g); });
  var ciclos = [];
  Object.keys(porSector).forEach(function (k) {
    var gs = porSector[k].sort(function (a, b) { return (a.FECHA_INICIO || '').localeCompare(b.FECHA_INICIO || '') || ordV(a.VUELTA) - ordV(b.VUELTA); });
    var c = null;
    gs.forEach(function (g) {
      var vi = ordV(g.VUELTA);
      var nuevo = !c;
      if (c) {
        var gap = c.fin && g.FECHA_INICIO ? diasEntre(c.fin, g.FECHA_INICIO) : 0;
        if (gap > VA_DIAS_CICLO) nuevo = true;
        else if (vi < c.maxV) nuevo = true;
        else if (vi === c.maxV && gap > VA_DIAS_MISMA) nuevo = true;
      }
      if (nuevo) { c = { k: k, grupos: [], maxV: -1, ini: g.FECHA_INICIO || '', fin: '' }; ciclos.push(c); }
      c.grupos.push(g); c.maxV = Math.max(c.maxV, vi < 99 ? vi : c.maxV);
      var f = g.FECHA_TERMINO || g.FECHA_INICIO || '';
      if (f > c.fin) c.fin = f;
    });
  });
  // los motivos de "vuelta no realizada" (sin fecha) van a la ultima intervencion de su sector
  var ultimo = {};
  ciclos.forEach(function (c) { if (!ultimo[c.k] || c.ini > ultimo[c.k].ini) ultimo[c.k] = c; });
  var motPorCiclo = new Map();
  motivos.forEach(function (m) {
    var c = ultimo[claveSector(m)];
    // si el motivo tiene fecha (se la pone registrarMotivo), va a la intervencion de esa fecha
    if (m.FECHA_INICIO) ciclos.forEach(function (x) { if (x.k === claveSector(m) && x.ini <= m.FECHA_INICIO && m.FECHA_INICIO <= x.fin) c = x; });
    if (!c) { c = { k: claveSector(m), grupos: [], maxV: -1, ini: '', fin: '', solo: m }; ciclos.push(c); ultimo[c.k] = c; }
    if (!motPorCiclo.has(c)) motPorCiclo.set(c, {});
    motPorCiclo.get(c)[normTxt(m.VUELTA)] = m;
    if (enLista[m.ID]) c.conMotivoEnLista = true;
  });
  // 2) solo los ciclos que tienen algo dentro de los filtros del panel
  return ciclos.filter(function (c) {
    return c.grupos.some(function (g) { return g.IDS.some(function (id) { return enLista[id]; }); }) || (c.conMotivoEnLista && !c.grupos.length);
  }).map(function (c) {
    var porV = {}, mot = motPorCiclo.get(c) || {};
    c.grupos.forEach(function (g) { var v = normTxt(g.VUELTA); (porV[v] = porV[v] || []).push(g); });
    var hechas = Object.keys(porV).map(ordV).filter(function (i) { return i < 99; });
    var ultimaHecha = hechas.length ? Math.max.apply(null, hechas) : -1;
    var maxI = Math.max.apply(null, [VUELTAS_META - 1, ultimaHecha].concat(Object.keys(mot).map(ordV).filter(function (i) { return i < 99; })));
    var celdas = [], pro = 0, faltan = [];
    for (var i = 0; i <= maxI; i++) {
      var v = ORDEN_VUELTA[i], gs = porV[v];
      if (gs) {
        var t = agrupar(gs, function () { return 'T'; }).T;
        pro = t.pro || pro;
        var est = t.vis >= t.pro || i < ultimaHecha || !t.fin || diasEntre(t.fin, hoyISO()) > DIAS_CORTE ? 'ok' : 'avance';
        celdas.push({ v: v, est: est, t: t });
      } else if (mot[v]) celdas.push({ v: v, est: 'no', m: mot[v] });
      else celdas.push({ v: v, est: 'pend' });
    }
    vaProgramar(celdas);
    celdas.forEach(function (x) {
      if (x.est === 'pend') faltan.push(x.v + (x.atrasada ? ' (atrasada)' : ''));
      if (x.est === 'avance') faltan.push(x.v + ' (en avance)');
    });
    var ctl = ''; c.grupos.forEach(function (g) { if (!ctl) ctl = vaControlDe(g); });
    return { k: c.k, muestra: c.grupos[0] || c.solo, ini: c.ini, fin: c.fin, celdas: celdas, pro: pro, faltan: faltan, control: ctl };
  });
};

/* El motivo de "vuelta no realizada" se guarda con la fecha de la intervencion, para que quede en la correcta */
registrarMotivo = async function (idx, v) {
  var s = ESTADO.vueltas[idx]; if (!s) return;
  var r = s.muestra;
  var motivo = prompt('Vuelta ' + v + ' de ' + r.ESTABLECIMIENTO + ' \u00b7 ' + (r.ZONA || 'sin zona') + (s.ini ? ' (intervenci\u00f3n del ' + fechaCorta(s.ini) + ')' : '') + '\n\n\u00bfPor qu\u00e9 no se realiz\u00f3 esta vuelta?');
  if (motivo === null) return;
  motivo = motivo.trim();
  if (!motivo) { avisar('Escribe el motivo para registrarlo.', true); return; }
  var o = { ID: '', TIPO: 'NO_REALIZADA', VUELTA: v, OBSERVACIONES: motivo, VIV_PRO: s.pro || '', FECHA_INICIO: s.fin || s.ini || '', FECHA_TERMINO: s.fin || s.ini || '' };
  ['PROVINCIA', 'DISTRITO', 'UNGETS', 'ESTABLECIMIENTO', 'ZONA'].forEach(function (c) { o[c] = r[c] || ''; });
  NUMERICOS.forEach(function (c) { if (c !== 'VIV_PRO') o[c] = ''; });
  cargando(true);
  try {
    var ok = await guardarRegistro(o);
    avisar('Motivo registrado: vuelta ' + v + ' no realizada' + (ok ? '.' : ' (guardado en el equipo; se enviar\u00e1 cuando haya internet).'));
  } catch (e) { avisar(e.message, true); }
  cargando(false);
};


/* =========================================================
   5) FECHA PROGRAMADA DE LAS VUELTAS QUE FALTAN
   Cada vuelta se programa DIAS_ENTRE_VUELTAS dias despues de la anterior (como Aedes360: 4 dias).
   Se puede cambiar en la hoja CONFIG con la clave DIAS_ENTRE_VUELTAS.
   Atrasada = ya paso la fecha programada (hasta VA_DIAS_ATRASO dias; las mas antiguas solo se muestran).
   ========================================================= */
var VA_DIAS_ATRASO = 30;
function vaDiasEntreVueltas() { var x = n(ESTADO.cfg.DIAS_ENTRE_VUELTAS); return x > 0 ? x : 4; }
function vaSumarDias(f, d) {
  var x = new Date(f + 'T12:00:00'); x.setDate(x.getDate() + d);
  return x.getFullYear() + '-' + ('0' + (x.getMonth() + 1)).slice(-2) + '-' + ('0' + x.getDate()).slice(-2);
}
function vaProgramar(celdas) {
  var base = null, de = vaDiasEntreVueltas(), hoy = vaHoy();
  celdas.forEach(function (x) {
    if ((x.est === 'ok' || x.est === 'avance') && x.t && x.t.ini) { base = x.t.ini; return; }
    if (!base) return;
    var f = vaSumarDias(base, de);
    base = f;
    if (x.est !== 'pend') return;
    x.fprog = f;
    if (f < hoy) { var d = diasEntre(f, hoy); x.atrasada = d <= VA_DIAS_ATRASO; x.dias = d; }
  });
}

/* Tabla de Control de vueltas (igual que la de script.js, con la fecha programada y las atrasadas en rojo) */
tablaVueltas = function (lista) {
  if (!asegurarSeccionVueltas()) return;
  var ss = estadoSectores(lista).sort(function (a, b) { return (a.ini || '9').localeCompare(b.ini || '9') || a.k.localeCompare(b.k); });
  ESTADO.vueltas = ss;
  var nV = ss.reduce(function (m, x) { return Math.max(m, x.celdas.length); }, VUELTAS_META);
  var cab = '<thead><tr><th>Distrito</th><th>Localidad (EESS)</th><th>Zona</th><th>Control de</th><th class="num">Programadas</th>';
  for (var i = 0; i < nV; i++) cab += '<th style="text-align:center">Vuelta ' + ORDEN_VUELTA[i] + '</th>';
  cab += '<th>Estado</th></tr></thead>';
  var completos = 0, atrasadas = 0;
  var filas = ss.map(function (x, idx) {
    var r = x.muestra, td = '';
    for (var i = 0; i < nV; i++) {
      var c = x.celdas[i];
      if (!c) { td += '<td></td>'; continue; }
      if (c.est === 'ok') td += '<td style="text-align:center;background:#e8f5ec">\u2705<br><small>' + fechaCorta(c.t.ini).slice(0, 5) + (c.t.fin && c.t.fin !== c.t.ini ? ' al ' + fechaCorta(c.t.fin).slice(0, 5) : '') + ' \u00b7 ' + fmtPct(pct(c.t.neb, c.t.pro)) + '</small></td>';
      else if (c.est === 'avance') td += '<td style="text-align:center;background:#fff7e0">\u23f3 En avance<br><small>faltan ' + fmt(c.t.novis) + ' de ' + fmt(c.t.pro) + '</small></td>';
      else if (c.est === 'no') td += '<td style="text-align:center;background:#fdecea">\u26a0\ufe0f No realizada<br><small title="' + esc(c.m.OBSERVACIONES) + '">' + esc(String(c.m.OBSERVACIONES || '').slice(0, 60)) + '</small><br><button class="btn btn-claro btn-mini" type="button" data-quitar="' + esc(c.m.ID) + '">Quitar motivo</button></td>';
      else {
        if (c.atrasada) atrasadas++;
        var prog = c.fprog ? '<br><small>' + (c.atrasada ? '<b>Atrasada</b> \u00b7 ' : 'Programada ') + fechaCorta(c.fprog).slice(0, 5) + (c.atrasada ? ' (' + c.dias + ' d\u00eda' + (c.dias === 1 ? '' : 's') + ')' : '') + '</small>' : '';
        td += '<td style="text-align:center' + (c.atrasada ? ';background:#fdecea;color:#9c0006' : '') + '">' + (c.atrasada ? '\u23f0 Pendiente' : 'Pendiente') + prog +
          '<br><button class="btn btn-claro btn-mini" type="button" data-motivo="' + idx + '" data-v="' + c.v + '">Registrar motivo</button></td>';
      }
    }
    var ok = !x.faltan.length; if (ok) completos++;
    return '<tr><td>' + esc(r.DISTRITO) + '</td><td>' + esc(r.ESTABLECIMIENTO) + '</td><td>' + esc(r.ZONA) + '</td><td>' + esc(x.control || vaControlDe(r) || '-') + '</td><td class="num">' + fmt(x.pro) + '</td>' + td +
      '<td>' + (ok ? '<b style="color:#2f7d4f">Completo</b>' : 'Falta: ' + esc(x.faltan.join(', '))) + '</td></tr>';
  }).join('');
  $('tablaVueltas').innerHTML = cab + '<tbody>' + (filas || '<tr><td colspan="' + (nV + 6) + '">No hay intervenciones con estos filtros.</td></tr>') +
    (ss.length ? '<tr class="total"><td colspan="' + (nV + 6) + '">' + completos + ' de ' + ss.length + ' intervenciones con sus vueltas completas' + (atrasadas ? ' \u00b7 <span style="color:#9c0006">' + atrasadas + ' vuelta' + (atrasadas === 1 ? '' : 's') + ' atrasada' + (atrasadas === 1 ? '' : 's') + '</span>' : '') + '</td></tr>' : '') + '</tbody>';
};

/* Alerta de vueltas atrasadas en el Panel (se agrega debajo de las otras alertas) */
(function () {
  var ant = vaPintarAlertas;
  vaPintarAlertas = function () {
    ant();
    var cont = $('alertasPanel'); if (!cont) return;
    var lista = [];
    (ESTADO.vueltas || []).forEach(function (x, idx) {
      x.celdas.forEach(function (c) { if (c.atrasada) lista.push({ x: x, c: c, idx: idx }); });
    });
    if (!lista.length) return;
    lista.sort(function (a, b) { return a.c.fprog.localeCompare(b.c.fprog); });
    var h = '<div class="va-panel"><div class="va-cab"><b>\u23f0 ' + lista.length + ' vuelta' + (lista.length === 1 ? '' : 's') + ' atrasada' + (lista.length === 1 ? '' : 's') + '</b>' +
      '<span>Ya pas\u00f3 la fecha programada (' + vaDiasEntreVueltas() + ' d\u00edas despu\u00e9s de la vuelta anterior) y no hay registro</span></div><ul class="va-lista">' +
      lista.map(function (o) {
        var r = o.x.muestra;
        return '<li>' + esc(r.ESTABLECIMIENTO) + ' \u00b7 ' + esc(r.ZONA || 'sin zona') + ' \u00b7 <b>vuelta ' + o.c.v + '</b> programada ' + fechaCorta(o.c.fprog) + ' (' + o.c.dias + ' d\u00eda' + (o.c.dias === 1 ? '' : 's') + ' de atraso) ' +
          '<button type="button" class="btn btn-claro btn-mini" data-motivo-panel="' + o.idx + '" data-v="' + o.c.v + '">Registrar motivo</button></li>';
      }).join('') + '</ul></div>';
    cont.insertAdjacentHTML('beforeend', h); cont.hidden = false;
  };
})();

/* =========================================================
   6) CONTROL DE (cerco, control de brote...) como dato del registro
   ========================================================= */
function vaListaControl() {
  var l = String(ESTADO.cfg.MOTIVOS || 'CONTROL DE BROTE|CERCO').split('|').map(normTxt).filter(String);
  ESTADO.registros.forEach(function (r) { var c = normTxt(r.CONTROL_DE); if (c && l.indexOf(c) < 0) l.push(c); });
  return l;
}
/* "cerco" -> CERCO, "brote" -> CONTROL DE BROTE (busca en la lista de opciones) */
function vaMapControl(txt) {
  var t = normTxt(txt).split(' / ')[0];
  if (!t) return '';
  var l = vaListaControl(), m = '';
  l.forEach(function (o) { if (!m && (o === t || (' ' + o + ' ').indexOf(' ' + t + ' ') >= 0)) m = o; });
  return m || t;
}
/* Control de de un registro: su campo; si esta vacio, lo que dice en Observaciones */
function vaControlDe(r) {
  if (!r) return '';
  if (normTxt(r.CONTROL_DE)) return normTxt(r.CONTROL_DE);
  var o = String(r.OBSERVACIONES || ''), m = /AEDES360 F11:\s*([^,;]+)/i.exec(o) || /Control de:\s*([^.;]+)/i.exec(o);
  return m && !/SIN MOTIVO/i.test(m[1]) ? vaMapControl(m[1]) : '';
}
function vaOpcionesControl(actual) {
  var sel = $('CONTROL_DE'); if (!sel) return;
  var l = vaListaControl(); actual = normTxt(actual);
  if (actual && l.indexOf(actual) < 0) l.push(actual);
  sel.innerHTML = '<option value="">(sin dato)</option>' + l.map(function (o) { return '<option value="' + esc(o) + '">' + esc(o) + '</option>'; }).join('');
}
if (CAMPOS.indexOf('CONTROL_DE') < 0) CAMPOS.push('CONTROL_DE');
(function () {
  var abrirAnt = abrirFormulario;
  abrirFormulario = function (id) {
    var r = id ? ESTADO.registros.filter(function (x) { return x.ID === id; })[0] : null;
    vaOpcionesControl(r ? vaControlDe(r) : '');
    abrirAnt(id);
    if (r && !normTxt(r.CONTROL_DE) && vaControlDe(r)) $('CONTROL_DE').value = vaControlDe(r); // lo trae de Observaciones
  };
  // Filtro "Control de" en el Panel (y en el consolidado descargado)
  var llenarAnt = llenarFiltros;
  llenarFiltros = function () {
    llenarAnt();
    var sel = $('fControl'); if (!sel) return;
    var act = sel.value, vals = {}, sin = false;
    ESTADO.registros.forEach(function (r) { if (noRealizada(r)) return; var c = vaControlDe(r); if (c) vals[c] = 1; else sin = true; });
    sel.innerHTML = '<option value="">Todos</option>' + Object.keys(vals).sort().map(function (v) { return '<option value="' + esc(v) + '">' + esc(v) + '</option>'; }).join('') +
      (sin ? '<option value="__SIN">(sin dato)</option>' : '');
    if ([].some.call(sel.options, function (o) { return o.value === act; })) sel.value = act;
  };
  var filtAnt = filtrados;
  filtrados = function () {
    var l = filtAnt(), c = $('fControl') ? $('fControl').value : '';
    if (!c) return l;
    return l.filter(function (g) { var x = vaControlDe(g); return c === '__SIN' ? !x : x === c; });
  };
})();
/* En un registro nuevo, "Control de" se copia de la otra vuelta de la misma zona */
function vaSugerirControl() {
  if (ESTADO.editandoId || !$('CONTROL_DE') || $('CONTROL_DE').value) return;
  var o = leerFormulario(); if (!o.ESTABLECIMIENTO) return;
  var ks = claveSector(o), ult = null;
  ESTADO.registros.forEach(function (r) { if (!noRealizada(r) && claveSector(r) === ks && vaControlDe(r) && (!ult || (r.FECHA_INICIO || '') > (ult.FECHA_INICIO || ''))) ult = r; });
  if (ult) { var v = vaControlDe(ult); if (![].some.call($('CONTROL_DE').options, function (x) { return x.value === v; })) $('CONTROL_DE').add(new Option(v, v)); $('CONTROL_DE').value = v; }
}
document.addEventListener('DOMContentLoaded', function () {
  if ($('fControl')) $('fControl').addEventListener('change', dibujarPanel);
  if ($('btnLimpiar')) $('btnLimpiar').addEventListener('click', function () { if ($('fControl').value) { $('fControl').value = ''; dibujarPanel(); } });
  ['ESTABLECIMIENTO', 'ZONA', 'DISTRITO'].forEach(function (id) { if ($(id)) $(id).addEventListener('change', vaSugerirControl); });
  var ap = $('alertasPanel');
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('button[data-motivo-panel]');
    if (b) registrarMotivo(+b.dataset.motivoPanel, b.dataset.v);
  });
});


/* =========================================================
   7) GASTO AL EDITAR LAS PROGRAMADAS
   Antes, al editar un registro el gasto (insecticida, petroleo, gasolina) quedaba fijo aunque se
   cambiaran las programadas. Ahora: si el gasto guardado es el calculado con las tasas de CONFIG,
   se recalcula solo; si fue escrito a mano (o viene del historico), no se toca y sale un aviso.
   ========================================================= */
function vaGastoEsCalculado(r) {
  var pro = n(r.VIV_PRO), cfg = ESTADO.cfg;
  var campos = ['INSECTICIDA_ML', 'INSECTICIDA_L', 'PETROLEO_GAL', 'GASOLINA_GAL'];
  if (campos.every(function (c) { return r[c] === null || r[c] === '' || r[c] === undefined; })) return true;
  if (!pro) return false;
  var ml = pro * n(cfg.ML_INSECTICIDA_POR_VIV);
  var esperado = { INSECTICIDA_ML: ml, INSECTICIDA_L: ml / 1000, PETROLEO_GAL: pro * n(cfg.GAL_PETROLEO_POR_VIV), GASOLINA_GAL: pro * n(cfg.GAL_GASOLINA_POR_VIV) };
  return campos.every(function (c) {
    if (r[c] === null || r[c] === '' || r[c] === undefined) return true;
    return Math.abs(n(r[c]) - esperado[c]) <= Math.max(0.011, esperado[c] * 0.005);
  });
}
function vaAvisoGasto(mostrar) {
  var b = $('btnRecalcGasto'); if (!b) return;
  var a = $('avisoGasto');
  if (!a) { a = document.createElement('span'); a.id = 'avisoGasto'; a.className = 'va-gasto'; b.parentElement.appendChild(a); }
  a.hidden = !mostrar;
  a.textContent = mostrar ? 'Cambiaste las programadas: el gasto no se recalcul\u00f3 porque fue escrito a mano. Pulsa "Recalcular gasto" si quieres actualizarlo.' : '';
}
(function () {
  var abrirAnt = abrirFormulario;
  abrirFormulario = function (id) {
    abrirAnt(id);
    var r = id ? ESTADO.registros.filter(function (x) { return x.ID === id; })[0] : null;
    if (r) ESTADO.gastoManual = !vaGastoEsCalculado(r);
    vaAvisoGasto(false);
  };
})();
document.addEventListener('DOMContentLoaded', function () {
  if (!$('VIV_PRO')) return;
  $('VIV_PRO').addEventListener('input', function () { vaAvisoGasto(!!ESTADO.editandoId && ESTADO.gastoManual); });
  if ($('btnRecalcGasto')) $('btnRecalcGasto').addEventListener('click', function () { vaAvisoGasto(false); });
});

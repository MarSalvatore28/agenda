import {$, $$, esc, api, textoError, fechaObj, nombreMes, fechaLarga, dinero, duracionTexto, hoyEcuador} from './comun.js';

const estado = {info: null, servicio: null, dias: {}, fecha: null, hora: null, mes: null, cita: null};

// ---------- arranque ----------

async function iniciar() {
  try {
    estado.info = await api('/info');
  } catch {
    $('#negocio').textContent = 'No pudimos cargar la agenda';
    return;
  }
  const i = estado.info;
  document.title = `Reservar cita · ${i.negocio}`;
  $('#negocio').textContent = i.negocio;
  $('#profesional').innerHTML = [i.profesional, i.direccion].filter(Boolean).map(t => `<span>${esc(t)}</span>`).join('');
  $('#pie').textContent = `${i.negocio}${i.direccion ? `, ${i.direccion}` : ''}`;
  $('#avisoDemo').hidden = !i.demo;
  pintarServicios();
  enrutar();
}

function enrutar() {
  const h = location.hash;
  const miCita = h.startsWith('#mi-cita');
  $('#vistaReserva').hidden = miCita;
  $('#vistaMiCita').hidden = !miCita;
  $('#irMiCita').hidden = miCita;
  if (miCita) {
    const codigo = h.split('/')[1];
    if (codigo) { $('#inCodigo').value = codigo; buscarCita(codigo); }
    $('#inCodigo').focus();
  }
}
addEventListener('hashchange', enrutar);

const sinMovimiento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const celular = matchMedia('(max-width: 720px)');

// Al cambiar de paso el foco pasa al título, así el lector de pantalla anuncia dónde estás.
function irAPaso(n, enfocar = true) {
  document.body.dataset.paso = n;
  for (let p = 1; p <= 4; p++) $(`#paso${p}`).hidden = p !== n;
  $$('#pasos li').forEach(li => {
    const p = Number(li.dataset.paso);
    li.classList.toggle('hecho', p < n);
    li.classList.toggle('actual', p === n);
    if (p === n) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    // Los pasos ya hechos sirven para volver, salvo cuando la cita ya quedó reservada.
    const b = li.querySelector('button');
    if (b) b.disabled = !(p < n && n < 4);
  });
  scrollTo({top: 0, behavior: sinMovimiento() ? 'auto' : 'smooth'});
  if (enfocar) $(`#paso${n} h2`).focus({preventScroll: true});
}
$$('[data-volver]').forEach(b => b.onclick = () => irAPaso(Number(b.dataset.volver)));
$$('#pasos li button').forEach(b => b.onclick = () => irAPaso(Number(b.closest('li').dataset.paso)));

const mayuscula = t => t.charAt(0).toUpperCase() + t.slice(1);
const fechaCorta = f => { const d = fechaObj(f); return `${['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'][d.getUTCDay()]} ${d.getUTCDate()} ${nombreMes(d.getUTCMonth()).slice(0, 3)}`; };
const masMinutos = (h, min) => { const t = Number(h.slice(0, 2)) * 60 + Number(h.slice(3)) + min; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };

// Ficha de la cita: la hora cuelga a la izquierda, como en la agenda de recepción.
function ficha({servicio, fecha, inicio, fin, datos = []}) {
  return `<div class="ficha">
    <div class="ficha-hora"><b>${inicio}</b><span>a ${fin}</span></div>
    <div class="ficha-cuerpo">
      <p class="ficha-servicio">${esc(servicio)}</p>
      <p class="ficha-fecha">${mayuscula(fechaLarga(fecha))}</p>
      ${datos.length ? `<dl class="ficha-datos">${datos.map(([t, v]) => `<div><dt>${t}</dt><dd>${v}</dd></div>`).join('')}</dl>` : ''}
    </div>
  </div>`;
}

// ---------- paso 1: servicio ----------

function pintarServicios(primeraVez = true) {
  $('#servicios').innerHTML = estado.info.servicios.map(s => `
    <button class="servicio" data-id="${s.id}" aria-pressed="false">
      <b>${esc(s.nombre)}</b><span class="detalle">${esc(s.detalle)}</span>
      <span class="duracion">${duracionTexto(s.duracion)}</span><span class="precio">${dinero(s.precio)}</span>
    </button>`).join('');
  $$('.servicio').forEach(b => b.onclick = () => elegirServicio(Number(b.dataset.id)));
  irAPaso(1, !primeraVez);
}

async function elegirServicio(id) {
  estado.servicio = estado.info.servicios.find(s => s.id === id);
  estado.fecha = estado.hora = null;
  $$('.servicio').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.id) === id)));
  $('#ayuda2').innerHTML = `<b>${esc(estado.servicio.nombre)}</b>, ${duracionTexto(estado.servicio.duracion)}.`;
  $('#anticipacion').textContent = `Puedes reservar con hasta ${estado.info.diasMax} días de anticipación.`;
  $('#datoServicio').textContent = estado.servicio.nombre;
  marcarHora();
  $('#horas').innerHTML = '';
  $('#horariosTitulo').textContent = 'Elige un día en el calendario.';
  $('#a3').disabled = true;
  irAPaso(2);
  $('#dias').innerHTML = '<div class="vacio" style="grid-column:1/-1">Buscando días libres…</div>';
  let r;
  try { r = await api(`/dias?servicio=${id}`); } catch {
    $('#dias').innerHTML = '<div class="vacio" style="grid-column:1/-1">No pudimos cargar el calendario. Revisa tu conexión y vuelve a elegir el servicio.</div>';
    return;
  }
  estado.dias = Object.fromEntries(r.dias.map(d => [d.fecha, d.libres]));
  estado.rango = [r.desde, r.hasta];
  estado.mes = r.desde.slice(0, 7);
  pintarMes();
  const primero = r.dias.find(d => d.libres > 0);
  if (primero) elegirDia(primero.fecha);
  else $('#horas').innerHTML = `<div class="vacio">No quedan horarios libres en los próximos ${estado.info.diasMax} días. Prueba con otro servicio o escríbenos.</div>`;
}

function marcarHora() {
  $('#datoHora').textContent = estado.hora ? `${fechaCorta(estado.fecha)}, ${estado.hora}` : '';
  $('#eleccion').innerHTML = estado.hora ? `<b>${estado.hora}</b> ${fechaCorta(estado.fecha)}` : '';
}

// ---------- paso 2: calendario y horarios ----------

function pintarMes() {
  // Antes de redibujar, los horarios vuelven a su columna para no perderse con el calendario.
  const panel = $('#diaElegido');
  $('.columnas').append(panel);
  panel.classList.remove('en-semana');
  const [a, m] = estado.mes.split('-').map(Number);
  $('#mes').textContent = `${nombreMes(m - 1)} ${a}`;
  const primero = fechaObj(`${estado.mes}-01`);
  const hueco = (primero.getUTCDay() + 6) % 7;
  const total = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const hoy = hoyEcuador();
  let html = '<span></span>'.repeat(hueco);
  for (let d = 1; d <= total; d++) {
    const f = `${estado.mes}-${String(d).padStart(2, '0')}`;
    const libres = estado.dias[f] ?? 0;
    const pocos = libres > 0 && libres <= 3;
    html += `<button class="dia${f === hoy ? ' hoy' : ''}" data-f="${f}" ${libres ? '' : 'disabled'} aria-pressed="${f === estado.fecha}"
      aria-label="${f === hoy ? 'hoy, ' : ''}${fechaLarga(f)}${libres ? `, ${libres} horarios` : ', sin horarios'}">${d}${libres ? `<i class="${pocos ? 'pocos' : ''}"></i>` : ''}</button>`;
  }
  $('#dias').innerHTML = html;
  ponerHorariosBajoLaSemana();
  $$('.dia[data-f]').forEach(b => b.onclick = async () => {
    await elegirDia(b.dataset.f);
    if (celular.matches) $('#diaElegido').scrollIntoView({behavior: sinMovimiento() ? 'auto' : 'smooth', block: 'nearest'});
  });
  $('#mesAnt').disabled = estado.mes <= estado.rango[0].slice(0, 7);
  $('#mesSig').disabled = estado.mes >= estado.rango[1].slice(0, 7);
}

// En el celular los horarios se abren justo debajo de la semana del día elegido,
// así el día y la hora se eligen sin bajar hasta el final del calendario.
function ponerHorariosBajoLaSemana() {
  if (!celular.matches || !estado.fecha) return;
  const celdas = [...$('#dias').children];
  const i = celdas.findIndex(c => c.dataset.f === estado.fecha);
  if (i < 0) return;
  const panel = $('#diaElegido');
  panel.style.setProperty('--col', i % 7);
  panel.classList.add('en-semana');
  const finDeSemana = Math.ceil((i + 1) / 7) * 7;
  $('#dias').insertBefore(panel, celdas[finDeSemana] || null);
}
celular.addEventListener('change', () => { if (estado.mes) pintarMes(); });

function moverMes(n) {
  const [a, m] = estado.mes.split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 1 + n, 1));
  estado.mes = d.toISOString().slice(0, 7);
  pintarMes();
}
$('#mesAnt').onclick = () => moverMes(-1);
$('#mesSig').onclick = () => moverMes(1);

async function elegirDia(fecha) {
  estado.fecha = fecha; estado.hora = null;
  $('#a3').disabled = true;
  marcarHora();
  if (fecha.slice(0, 7) !== estado.mes) { estado.mes = fecha.slice(0, 7); }
  pintarMes();
  $('#horariosTitulo').textContent = mayuscula(fechaLarga(fecha));
  $('#horas').innerHTML = '<div class="vacio">Buscando horarios…</div>';
  $('#avisoHorarios').textContent = '';
  let r;
  try { r = await api(`/horarios?servicio=${estado.servicio.id}&fecha=${fecha}`); } catch {
    if (estado.fecha === fecha) $('#horas').innerHTML = '<div class="vacio">No pudimos cargar los horarios. Vuelve a tocar el día.</div>';
    return;
  }
  if (estado.fecha !== fecha) return;
  const n = r.horarios.length;
  $('#avisoHorarios').textContent = `${mayuscula(fechaLarga(fecha))}: ${n ? `${n} horario${n > 1 ? 's' : ''} libre${n > 1 ? 's' : ''}` : 'sin horarios libres'}.`;
  if (!n) { $('#horas').innerHTML = '<div class="vacio">Alguien tomó el último horario de este día. Elige otro día en el calendario.</div>'; return; }
  const manana = r.horarios.filter(h => h < '12:00'), tarde = r.horarios.filter(h => h >= '12:00');
  const dur = estado.servicio.duracion;
  const grupo = (titulo, lista) => lista.length ? `<div class="tramo-bloque"><div class="tramo">${titulo}</div><div class="horas">${lista.map(h =>
    `<button class="hora" data-h="${h}" aria-pressed="false"><b>${h}</b><span class="fin">a ${masMinutos(h, dur)}</span></button>`).join('')}</div></div>` : '';
  $('#horas').innerHTML = grupo('Mañana', manana) + grupo('Tarde', tarde);
  $$('.hora').forEach(b => b.onclick = () => {
    estado.hora = b.dataset.h;
    $$('.hora').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    $('#a3').disabled = false;
    marcarHora();
  });
}

$('#a3').onclick = () => {
  const s = estado.servicio;
  $('#resumen3').innerHTML = ficha({servicio: s.nombre, fecha: estado.fecha, inicio: estado.hora, fin: masMinutos(estado.hora, s.duracion),
    datos: [['Duración', duracionTexto(s.duracion)], ['Valor', dinero(s.precio)]]});
  $('#error3').textContent = '';
  irAPaso(3);
  $('#nombre').focus();
};

// ---------- paso 3: datos ----------

const recordados = JSON.parse(localStorage.getItem('agenda.datos') || '{}');
for (const k of ['nombre', 'telefono', 'email']) if (recordados[k]) $(`#${k}`).value = recordados[k];

$('#confirmar').onclick = async () => {
  const datos = {
    servicio: estado.servicio.id, fecha: estado.fecha, hora: estado.hora,
    nombre: $('#nombre').value.trim(), telefono: $('#telefono').value.trim(),
    email: $('#email').value.trim(), notas: $('#notas').value.trim()
  };
  const boton = $('#confirmar');
  boton.disabled = true; boton.textContent = 'Reservando…';
  $('#error3').textContent = '';
  marcarCampo(null);
  try {
    estado.cita = await api('/citas', {metodo: 'POST', datos});
    localStorage.setItem('agenda.datos', JSON.stringify({nombre: datos.nombre, telefono: datos.telefono, email: datos.email}));
    mostrarListo(datos);
  } catch (e) {
    $('#error3').textContent = textoError(e);
    marcarCampo(e.estado === 400 ? CAMPO_DEL_ERROR.find(([re]) => re.test(e.message))?.[1] : null);
    if (e.estado === 409) setTimeout(() => { irAPaso(2); elegirDia(estado.fecha); }, 1600);
  } finally {
    boton.disabled = false; boton.textContent = 'Confirmar cita';
  }
};

// El mensaje de error señala la casilla que hay que corregir y el foco va a ella.
const CAMPO_DEL_ERROR = [[/nombre/i, 'nombre'], [/celular/i, 'telefono'], [/correo/i, 'email'], [/notas/i, 'notas']];
function marcarCampo(id) {
  for (const c of ['nombre', 'telefono', 'email', 'notas']) {
    const el = $(`#${c}`);
    if (c === id) { el.setAttribute('aria-invalid', 'true'); el.setAttribute('aria-describedby', 'error3'); el.focus(); }
    else { el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); }
  }
}
$('#formDatos').addEventListener('input', e => { if (e.target.getAttribute('aria-invalid')) { e.target.removeAttribute('aria-invalid'); e.target.removeAttribute('aria-describedby'); } });

// ---------- paso 4: listo ----------

function mostrarListo(datos) {
  const c = estado.cita, i = estado.info;
  $('#textoListo').innerHTML = ficha({servicio: c.servicio, fecha: c.fecha, inicio: c.inicio, fin: c.fin,
    datos: [['A nombre de', esc(datos.nombre)], ['Valor', dinero(c.precio)], ['Lugar', esc(i.direccion || i.negocio)]]});
  $('#codigo').textContent = c.codigo;
  const enlace = `${location.origin}/#mi-cita/${c.codigo}`;
  const texto = `Hola, acabo de reservar ${c.servicio} para el ${fechaLarga(c.fecha)} a las ${c.inicio}. Soy ${datos.nombre}. Código: ${c.codigo}`;
  const wa = i.whatsapp ? `593${i.whatsapp.replace(/\D/g, '').replace(/^593/, '').replace(/^0/, '')}` : '';
  $('#avisarWa').href = `https://wa.me/${wa}?text=${encodeURIComponent(texto)}`;
  $('#avisarWa').hidden = !wa;
  $('#bajarIcs').onclick = () => bajarIcs({...c, negocio: i.negocio, direccion: i.direccion, enlace});
  irAPaso(4);
}

$('#otraCita').onclick = e => {
  e.preventDefault();
  estado.servicio = estado.fecha = estado.hora = null;
  $('#datoServicio').textContent = '';
  marcarHora();
  pintarServicios(false);
};

// Archivo .ics para Google Calendar, Outlook o el calendario del celular. Ecuador es UTC-5 todo el año.
function bajarIcs(c) {
  const utc = (fecha, hora) => {
    const d = new Date(`${fecha}T${hora}:00-05:00`);
    return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  };
  const limpiar = t => String(t).replace(/([,;\\])/g, '\\$1').replace(/\n/g, '\\n');
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Agenda//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${c.codigo}@agenda`, `DTSTAMP:${utc(hoyEcuador(), '00:00')}`,
    `DTSTART:${utc(c.fecha, c.inicio)}`, `DTEND:${utc(c.fecha, c.fin)}`,
    `SUMMARY:${limpiar(`${c.servicio} · ${c.negocio}`)}`,
    `LOCATION:${limpiar(c.direccion)}`,
    `DESCRIPTION:${limpiar(`Código de la cita: ${c.codigo}\nVer o cancelar: ${c.enlace}`)}`,
    'BEGIN:VALARM', 'TRIGGER:-PT2H', 'ACTION:DISPLAY', 'DESCRIPTION:Recordatorio de tu cita', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'
  ].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], {type: 'text/calendar'}));
  a.download = `cita-${c.fecha}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- consultar o cancelar ----------

const ESTADOS = {confirmada: 'Confirmada', atendida: 'Atendida', no_asistio: 'No asistió', cancelada: 'Cancelada'};

$('#formCodigo').onsubmit = e => {
  e.preventDefault();
  const codigo = $('#inCodigo').value.trim().toUpperCase();
  if (codigo.length !== 8) { $('#errorCodigo').textContent = 'El código tiene 8 caracteres.'; return; }
  history.replaceState(null, '', `#mi-cita/${codigo}`);
  buscarCita(codigo);
};

async function buscarCita(codigo) {
  $('#errorCodigo').textContent = '';
  $('#detalleCita').innerHTML = '';
  const boton = $('#buscar');
  boton.disabled = true; boton.textContent = 'Buscando…';
  try {
    const c = await api(`/citas/${codigo.toUpperCase()}`);
    const puede = c.estado === 'confirmada' && `${c.fecha}T${c.inicio}` > new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 16);
    $('#detalleCita').innerHTML = `
      <div class="resumen-cita estado-${c.estado}">${ficha({servicio: c.servicio, fecha: c.fecha, inicio: c.inicio, fin: c.fin,
        datos: [['A nombre de', esc(c.nombre)], ['Estado', ESTADOS[c.estado]]]})}</div>
      ${puede ? `<div class="acciones izquierda" id="accionesCita"><button class="boton peligro" id="cancelar">Cancelar esta cita</button></div>
        <div class="confirmar-cancelar" id="confirmarCancelar" role="group" aria-labelledby="preguntaCancelar" hidden>
          <p id="preguntaCancelar"><b>¿Cancelar la cita?</b> El horario quedará libre para otra persona y no se puede deshacer.</p>
          <div class="acciones izquierda">
            <button class="boton peligro" id="siCancelar">Sí, cancelar la cita</button>
            <button class="boton claro" id="noCancelar">No, mantenerla</button>
          </div>
          <p class="error" id="errorCancelar" role="alert"></p>
        </div>` : ''}
      ${c.estado === 'confirmada' && !puede ? '<p class="ayuda">Esta cita ya pasó. Si necesitas algo, escríbenos.</p>' : ''}`;
    if (puede) prepararCancelar(codigo);
  } catch (e) {
    $('#errorCodigo').textContent = textoError(e);
  } finally {
    boton.disabled = false; boton.textContent = 'Buscar';
  }
}

// Cancelar pide confirmación en la misma ficha: se abre debajo, Escape o «No» la cierran
// y el foco vuelve al botón que la abrió.
function prepararCancelar(codigo) {
  const abrir = $('#cancelar'), caja = $('#confirmarCancelar'), si = $('#siCancelar'), no = $('#noCancelar');
  const cerrar = () => { caja.hidden = true; $('#accionesCita').hidden = false; $('#errorCancelar').textContent = ''; abrir.focus(); };
  abrir.onclick = () => { $('#accionesCita').hidden = true; caja.hidden = false; no.focus(); };
  no.onclick = cerrar;
  caja.onkeydown = e => { if (e.key === 'Escape' && !si.disabled) { e.preventDefault(); cerrar(); } };
  si.onclick = async () => {
    si.disabled = no.disabled = true; si.textContent = 'Cancelando…';
    $('#errorCancelar').textContent = '';
    try {
      await api(`/citas/${codigo}/cancelar`, {metodo: 'POST'});
      await buscarCita(codigo);
      // El aviso recibe el foco: así el lector de pantalla lo lee completo.
      $('#detalleCita').insertAdjacentHTML('beforeend', '<p class="ayuda aviso-listo" tabindex="-1">Listo, la cita quedó cancelada y el horario ya está libre.</p>');
      $('#detalleCita .aviso-listo').focus();
    } catch (e) {
      $('#errorCancelar').textContent = textoError(e);
      si.disabled = no.disabled = false; si.textContent = 'Sí, cancelar la cita';
    }
  };
}

iniciar();

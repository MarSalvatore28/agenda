import {$, $$, esc, api, fechaObj, nombreMes, fechaLarga, dinero, duracionTexto, hoyEcuador} from './comun.js';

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
  $('#profesional').textContent = [i.profesional, i.direccion].filter(Boolean).join(' · ');
  $('#sello').textContent = i.negocio.replace(/^(consultorio|estudio|centro|clínica)\s+/i, '').charAt(0).toUpperCase();
  $('#pie').textContent = `${i.negocio} · Reservas en línea`;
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

function irAPaso(n) {
  for (let p = 1; p <= 4; p++) $(`#paso${p}`).hidden = p !== n;
  $$('#pasos li').forEach(li => {
    const p = Number(li.dataset.paso);
    li.classList.toggle('hecho', p < n);
    li.classList.toggle('actual', p === n);
  });
  scrollTo({top: 0, behavior: 'smooth'});
}
$$('[data-volver]').forEach(b => b.onclick = () => irAPaso(Number(b.dataset.volver)));

// ---------- paso 1: servicio ----------

function pintarServicios() {
  $('#servicios').innerHTML = estado.info.servicios.map(s => `
    <button class="servicio" data-id="${s.id}" aria-pressed="false">
      <b>${esc(s.nombre)}</b><span class="precio">${dinero(s.precio)}</span>
      <small>${esc(s.detalle)}${s.detalle ? ' · ' : ''}${duracionTexto(s.duracion)}</small>
    </button>`).join('');
  $$('.servicio').forEach(b => b.onclick = () => elegirServicio(Number(b.dataset.id)));
  irAPaso(1);
}

async function elegirServicio(id) {
  estado.servicio = estado.info.servicios.find(s => s.id === id);
  estado.fecha = estado.hora = null;
  $$('.servicio').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.id) === id)));
  $('#ayuda2').textContent = `${estado.servicio.nombre} · ${duracionTexto(estado.servicio.duracion)}. Puedes reservar hasta ${estado.info.diasMax} días antes.`;
  $('#horas').innerHTML = '';
  $('#horariosTitulo').textContent = 'Elige un día en el calendario.';
  $('#a3').disabled = true;
  irAPaso(2);
  $('#dias').innerHTML = '<div class="vacio" style="grid-column:1/-1">Buscando días libres…</div>';
  const r = await api(`/dias?servicio=${id}`);
  estado.dias = Object.fromEntries(r.dias.map(d => [d.fecha, d.libres]));
  estado.rango = [r.desde, r.hasta];
  estado.mes = r.desde.slice(0, 7);
  pintarMes();
  const primero = r.dias.find(d => d.libres > 0);
  if (primero) elegirDia(primero.fecha);
}

// ---------- paso 2: calendario y horarios ----------

function pintarMes() {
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
      aria-label="${fechaLarga(f)}${libres ? `, ${libres} horarios` : ', sin horarios'}">${d}${libres ? `<i class="${pocos ? 'pocos' : ''}"></i>` : ''}</button>`;
  }
  $('#dias').innerHTML = html;
  $$('.dia[data-f]').forEach(b => b.onclick = async () => {
    await elegirDia(b.dataset.f);
    if (matchMedia('(max-width: 720px)').matches) $('#horariosTitulo').scrollIntoView({behavior: 'smooth', block: 'start'});
  });
  $('#mesAnt').disabled = estado.mes <= estado.rango[0].slice(0, 7);
  $('#mesSig').disabled = estado.mes >= estado.rango[1].slice(0, 7);
}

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
  if (fecha.slice(0, 7) !== estado.mes) { estado.mes = fecha.slice(0, 7); }
  pintarMes();
  $('#horariosTitulo').innerHTML = `Horarios para el <b>${fechaLarga(fecha)}</b>`;
  $('#horas').innerHTML = '<div class="vacio">Cargando…</div>';
  const r = await api(`/horarios?servicio=${estado.servicio.id}&fecha=${fecha}`);
  if (estado.fecha !== fecha) return;
  if (!r.horarios.length) { $('#horas').innerHTML = '<div class="vacio">Ya no quedan horarios este día.</div>'; return; }
  const manana = r.horarios.filter(h => h < '12:00'), tarde = r.horarios.filter(h => h >= '12:00');
  const grupo = (titulo, lista) => lista.length ? `<div class="tramo">${titulo}</div><div class="horas">${lista.map(h =>
    `<button class="hora" data-h="${h}" aria-pressed="false">${h}</button>`).join('')}</div>` : '';
  $('#horas').innerHTML = grupo('Mañana', manana) + grupo('Tarde', tarde);
  $$('.hora').forEach(b => b.onclick = () => {
    estado.hora = b.dataset.h;
    $$('.hora').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    $('#a3').disabled = false;
  });
}

$('#a3').onclick = () => {
  const d = fechaObj(estado.fecha);
  $('#resumen3').innerHTML = `
    <div class="fecha-grande">${d.getUTCDate()}<small>${nombreMes(d.getUTCMonth()).slice(0, 3)}</small></div>
    <div><b>${esc(estado.servicio.nombre)} · ${estado.hora}</b><span>${fechaLarga(estado.fecha)} · ${duracionTexto(estado.servicio.duracion)} · ${dinero(estado.servicio.precio)}</span></div>`;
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
  try {
    estado.cita = await api('/citas', {metodo: 'POST', datos});
    localStorage.setItem('agenda.datos', JSON.stringify({nombre: datos.nombre, telefono: datos.telefono, email: datos.email}));
    mostrarListo(datos);
  } catch (e) {
    $('#error3').textContent = e.message;
    if (e.estado === 409) setTimeout(() => { irAPaso(2); elegirDia(estado.fecha); }, 1600);
  } finally {
    boton.disabled = false; boton.textContent = 'Confirmar cita';
  }
};

// ---------- paso 4: listo ----------

function mostrarListo(datos) {
  const c = estado.cita, i = estado.info;
  $('#textoListo').innerHTML = `${esc(c.servicio)} el <b>${fechaLarga(c.fecha)}</b> a las <b>${c.inicio}</b>.`;
  $('#codigo').textContent = c.codigo;
  const enlace = `${location.origin}/#mi-cita/${c.codigo}`;
  const texto = `Hola, acabo de reservar ${c.servicio} para el ${fechaLarga(c.fecha)} a las ${c.inicio}. Soy ${datos.nombre}. Código: ${c.codigo}`;
  const wa = i.whatsapp ? `593${i.whatsapp.replace(/\D/g, '').replace(/^593/, '').replace(/^0/, '')}` : '';
  $('#avisarWa').href = `https://wa.me/${wa}?text=${encodeURIComponent(texto)}`;
  $('#avisarWa').hidden = !wa;
  $('#bajarIcs').onclick = () => bajarIcs({...c, negocio: i.negocio, direccion: i.direccion, enlace});
  irAPaso(4);
}

$('#otraCita').onclick = e => { e.preventDefault(); estado.servicio = null; pintarServicios(); };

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
  try {
    const c = await api(`/citas/${codigo.toUpperCase()}`);
    const d = fechaObj(c.fecha);
    const puede = c.estado === 'confirmada' && `${c.fecha}T${c.inicio}` > new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 16);
    $('#detalleCita').innerHTML = `
      <div class="resumen-cita" style="margin-top:14px">
        <div class="fecha-grande">${d.getUTCDate()}<small>${nombreMes(d.getUTCMonth()).slice(0, 3)}</small></div>
        <div><b>${esc(c.servicio)} · ${c.inicio}</b><span>${fechaLarga(c.fecha)} · a nombre de ${esc(c.nombre)} · ${ESTADOS[c.estado]}</span></div>
      </div>
      ${puede ? '<button class="boton peligro" id="cancelar">Cancelar esta cita</button>' : ''}`;
    if (puede) $('#cancelar').onclick = async () => {
      if (!confirm('¿Seguro que quieres cancelar la cita? El horario quedará libre para otra persona.')) return;
      try {
        await api(`/citas/${codigo}/cancelar`, {metodo: 'POST'});
        buscarCita(codigo);
      } catch (e) { $('#errorCodigo').textContent = e.message; }
    };
  } catch (e) {
    $('#errorCodigo').textContent = e.message;
  }
}

iniciar();

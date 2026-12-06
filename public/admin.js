import {$, $$, esc, api, fechaObj, fechaLarga, diaCorto, dinero, hoyEcuador} from './comun.js';

let token = sessionStorage.getItem('agenda.token');
let info = null;
let dia = hoyEcuador();

const sumar = (f, n) => { const d = fechaObj(f); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const lunesDe = f => sumar(f, -((fechaObj(f).getUTCDay() + 6) % 7));
const conToken = (ruta, op = {}) => api(ruta, {...op, token}).catch(e => { if (e.estado === 401) salir(); throw e; });

// ---------- sesión ----------

async function iniciar() {
  info = await api('/info').catch(() => null);
  if (info) {
    $('#negocio').textContent = info.negocio;
    document.title = `Panel · ${info.negocio}`;
    if (info.demo) $('#pistaDemo').innerHTML = 'Es una demo: la clave es <b>demo2026</b>.';
  }
  token ? mostrarPanel() : mostrarEntrar();
}

function mostrarEntrar() {
  $('#vistaEntrar').hidden = false; $('#vistaPanel').hidden = true; $('#salir').hidden = true;
  $('#clave').focus();
}

$('#formEntrar').onsubmit = async e => {
  e.preventDefault();
  $('#errorEntrar').textContent = '';
  try {
    ({token} = await api('/admin/login', {metodo: 'POST', datos: {clave: $('#clave').value}}));
    sessionStorage.setItem('agenda.token', token);
    $('#clave').value = '';
    mostrarPanel();
  } catch (e) { $('#errorEntrar').textContent = e.message; }
};

function salir() {
  token = null; sessionStorage.removeItem('agenda.token');
  mostrarEntrar();
}
$('#salir').onclick = salir;

function mostrarPanel() {
  $('#vistaEntrar').hidden = true; $('#vistaPanel').hidden = false; $('#salir').hidden = false;
  $('#bFecha').value = hoyEcuador();
  cargar();
}

// ---------- datos ----------

async function cargar() {
  const lunes = lunesDe(dia), domingo = sumar(lunes, 6);
  const [res, semana] = await Promise.all([conToken('/admin/resumen'), conToken(`/admin/agenda?desde=${lunes}&hasta=${domingo}`)]);
  pintarCifras(res);
  pintarTira(lunes, semana.citas);
  pintarDia(semana.citas.filter(c => c.fecha === dia), semana.bloqueos.filter(b => b.fecha === dia));
}

function pintarCifras(r) {
  $('#cifras').innerHTML = [
    [r.hoy, 'citas pendientes hoy'], [r.proximas, 'citas en los próximos 7 días'],
    [dinero(r.porCobrar), 'por cobrar en esos 7 días'], [r.canceladas, 'canceladas en la última semana']
  ].map(([n, t]) => `<div class="cifra${n === 0 || n === dinero(0) ? ' cero' : ''}"><b>${n}</b><span>${t}</span></div>`).join('');
}

function pintarTira(lunes, citas) {
  let html = '';
  for (let i = 0; i < 7; i++) {
    const f = sumar(lunes, i);
    const n = citas.filter(c => c.fecha === f && c.estado !== 'cancelada').length;
    html += `<button data-f="${f}" aria-pressed="${f === dia}"><small>${diaCorto(f)}</small><b>${fechaObj(f).getUTCDate()}</b><em>${n ? `${n}<span> cita${n > 1 ? 's' : ''}</span>` : ''}</em></button>`;
  }
  $('#tira').innerHTML = html;
  $$('#tira button').forEach(b => b.onclick = () => { dia = b.dataset.f; cargar(); });
}

const ESTADOS = {confirmada: 'Confirmada', atendida: 'Atendida', no_asistio: 'No asistió', cancelada: 'Cancelada'};

function pintarDia(citas, bloqueos) {
  const hoy = hoyEcuador();
  const larga = fechaLarga(dia);
  $('#tituloDia').textContent = dia === hoy ? `Hoy, ${larga}` : larga.charAt(0).toUpperCase() + larga.slice(1);
  const activas = citas.filter(c => c.estado !== 'cancelada');
  const total = activas.reduce((s, c) => s + c.precio, 0);
  $('#subtituloDia').textContent = activas.length ? `${activas.length} cita${activas.length > 1 ? 's' : ''} que suman ${dinero(total)}` : 'Sin citas';

  const filas = [
    ...bloqueos.map(b => ({orden: b.inicio, html: `
      <div class="cita bloqueo">
        <div class="hora-cita">${b.inicio === '00:00' && b.fin === '23:59' ? 'Todo<small>el día</small>' : `${b.inicio}<small>a ${b.fin}</small>`}</div>
        <div class="cita-cuerpo"><h3>Bloqueado</h3><p>${esc(b.motivo) || 'Sin motivo anotado'}</p></div>
        <div class="botones"><button class="chico" data-desbloquear="${b.id}">Quitar bloqueo</button></div>
      </div>`})),
    ...citas.map(c => ({orden: c.inicio, html: `
      <div class="cita ${c.estado}">
        <div class="hora-cita">${c.inicio}<small>a ${c.fin}</small></div>
        <div class="cita-cuerpo">
          <h3>${esc(c.nombre)} <span class="etiqueta ${c.estado}">${ESTADOS[c.estado]}</span></h3>
          <p class="detalles"><span>${esc(c.servicio)}</span><span>${dinero(c.precio)}</span><span>${esc(c.telefono)}</span>${c.email ? `<span>${esc(c.email)}</span>` : ''}</p>
          ${c.notas ? `<p class="nota">“${esc(c.notas)}”</p>` : ''}
        </div>
        <div class="botones">${botones(c)}</div>
      </div>`}))
  ].sort((a, b) => a.orden.localeCompare(b.orden));

  $('#lista').innerHTML = filas.length ? filas.map(f => f.html).join('') :
    `<div class="vacio">${dia < hoy ? 'Este día no tuvo citas.' : 'Todavía nadie reservó para este día. Si no vas a atender, bloquéalo en «Bloquear un espacio».'}</div>`;
  $$('[data-estado]').forEach(b => b.onclick = () => cambiar(b.dataset.id, b.dataset.estado));
  $$('[data-desbloquear]').forEach(b => b.onclick = async () => {
    await conToken(`/admin/bloqueos/${b.dataset.desbloquear}`, {metodo: 'DELETE'}); cargar();
  });
}

function botones(c) {
  const b = (estado, texto) => `<button class="chico" data-id="${c.id}" data-estado="${estado}">${texto}</button>`;
  if (c.estado !== 'confirmada') return b('confirmada', 'Deshacer');
  const recordatorio = `Hola ${c.nombre.split(' ')[0]}, te recordamos tu cita de ${c.servicio} el ${fechaLarga(c.fecha)} a las ${c.inicio}` +
    `${info?.negocio ? ` en ${info.negocio}` : ''}. Si no puedes asistir, avísanos por aquí.`;
  return `<a class="chico wa" href="https://wa.me/${c.whatsapp}?text=${encodeURIComponent(recordatorio)}" target="_blank" rel="noopener">Recordar por WhatsApp</a>` +
    b('atendida', 'Atendida') + b('no_asistio', 'No vino') + b('cancelada', 'Cancelar');
}

async function cambiar(id, estado) {
  if (estado === 'cancelada' && !confirm('¿Cancelar esta cita? El horario quedará libre.')) return;
  await conToken(`/admin/citas/${id}`, {metodo: 'PATCH', datos: {estado}});
  cargar();
}

$('#diaAnt').onclick = () => { dia = sumar(dia, -1); cargar(); };
$('#diaSig').onclick = () => { dia = sumar(dia, 1); cargar(); };
$('#diaHoy').onclick = () => { dia = hoyEcuador(); cargar(); };

// ---------- bloqueos ----------

$('#bTodo').onchange = () => { $('#horasBloqueo').hidden = $('#bTodo').checked; };

$('#bloquear').onclick = async () => {
  $('#errorBloqueo').textContent = '';
  const todo = $('#bTodo').checked;
  const datos = {fecha: $('#bFecha').value, motivo: $('#bMotivo').value.trim(),
    inicio: todo ? '00:00' : $('#bIni').value, fin: todo ? '23:59' : $('#bFin').value};
  try {
    await conToken('/admin/bloqueos', {metodo: 'POST', datos});
    $('#bMotivo').value = '';
    dia = datos.fecha;
    cargar();
  } catch (e) { $('#errorBloqueo').textContent = e.message; }
};

iniciar();

import {$, $$, esc, api, fechaObj, fechaLarga, diaCorto, nombreMes, dinero, hoyEcuador} from './comun.js';

let token = sessionStorage.getItem('agenda.token');
let info = null;
let dia = hoyEcuador();
let fechaBloqueoTocada = false;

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
  pintarFechaHoy();
  token ? mostrarPanel() : mostrarEntrar();
}

// En el margen de la hoja de entrada va la fecha del día, como en la agenda de papel.
function pintarFechaHoy() {
  const f = hoyEcuador(), d = fechaObj(f);
  $('#fechaHoy').innerHTML = `<span>${fechaLarga(f).split(' ')[0]}</span><b>${d.getUTCDate()}</b><span>${nombreMes(d.getUTCMonth())} ${d.getUTCFullYear()}</span>`;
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
  $('#bFecha').min = hoyEcuador();
  cargar();
}

// ---------- datos ----------

async function cargar() {
  const lunes = lunesDe(dia), domingo = sumar(lunes, 6);
  const [res, semana] = await Promise.all([conToken('/admin/resumen'), conToken(`/admin/agenda?desde=${lunes}&hasta=${domingo}`)]);
  pintarCifras(res);
  if (!fechaBloqueoTocada) ponerFechaBloqueo(dia < hoyEcuador() ? hoyEcuador() : dia);
  pintarTira(lunes, semana.citas);
  pintarDia(semana.citas.filter(c => c.fecha === dia), semana.bloqueos.filter(b => b.fecha === dia));
}

function pintarCifras(r) {
  $('#cifras').innerHTML = [
    [r.hoy, 'Citas pendientes hoy'], [r.proximas, 'Citas en los próximos 7 días'],
    [dinero(r.porCobrar), 'Por cobrar en esos 7 días'], [r.canceladas, 'Canceladas en la última semana']
  ].map(([n, t]) => `<div class="cifra${n === 0 || n === dinero(0) ? ' cero' : ''}"><dt>${t}</dt><dd>${n}</dd></div>`).join('');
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
          <h3>${esc(c.nombre)}${c.estado === 'confirmada' ? '' : ` <span class="etiqueta ${c.estado}">${ESTADOS[c.estado]}</span>`}</h3>
          <p class="detalles"><span>${esc(c.servicio)}</span><span>${dinero(c.precio)}</span><span>${esc(c.telefono)}</span>${c.email ? `<span>${esc(c.email)}</span>` : ''}</p>
          ${c.notas ? `<p class="nota">“${esc(c.notas)}”</p>` : ''}
        </div>
        <div class="botones">${botones(c)}</div>
      </div>`}))
  ].sort((a, b) => a.orden.localeCompare(b.orden));

  $('#lista').innerHTML = filas.length ? filas.map(f => f.html).join('') :
    `<div class="vacio">${dia < hoy ? 'Este día no tuvo citas.' : 'Todavía nadie reservó para este día. Si no vas a atender, bloquéalo en «Bloquear un espacio».'}</div>`;
  $$('[data-estado]').forEach(b => b.onclick = () => cambiar(b.dataset.id, b.dataset.estado, b));
  $$('[data-desbloquear]').forEach(b => b.onclick = async () => {
    await conToken(`/admin/bloqueos/${b.dataset.desbloquear}`, {metodo: 'DELETE'}); cargar();
  });
}

// Una acción a la vista según el momento de la cita: antes, recordar; ya empezada, marcar atendida.
// Las demás quedan en «Más», que se abre con clic, toque o teclado.
const ahoraEcuador = () => new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 16);

function botones(c) {
  const b = (estado, texto, clase) => `<button type="button" class="${clase}" data-id="${c.id}" data-estado="${estado}">${texto}</button>`;
  if (c.estado !== 'confirmada') return b('confirmada', 'Deshacer', 'chico');
  const recordatorio = `Hola ${c.nombre.split(' ')[0]}, te recordamos tu cita de ${c.servicio} el ${fechaLarga(c.fecha)} a las ${c.inicio}` +
    `${info?.negocio ? ` en ${info.negocio}` : ''}. Si no puedes asistir, avísanos por aquí.`;
  const wa = clase => `<a class="${clase}" href="https://wa.me/${c.whatsapp}?text=${encodeURIComponent(recordatorio)}" target="_blank" rel="noopener">Recordar por WhatsApp</a>`;
  const empezo = `${c.fecha}T${c.inicio}` <= ahoraEcuador();
  const principal = empezo ? b('atendida', 'Atendida', 'chico principal') : wa('chico principal');
  const resto = (empezo ? [b('no_asistio', 'No vino', 'opcion'), wa('opcion')] : [b('atendida', 'Atendida', 'opcion'), b('no_asistio', 'No vino', 'opcion')])
    .concat(b('cancelada', 'Cancelar cita', 'opcion peligro'));
  return `${principal}<details class="mas"><summary class="chico" aria-label="Más acciones, ${esc(c.nombre)}">Más<svg class="ico" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg></summary>
    <div class="menu">${resto.join('')}</div></details>`;
}

async function cambiar(id, estado, boton) {
  if (estado === 'cancelada' && !confirm('¿Cancelar esta cita? El horario quedará libre.')) return;
  boton.disabled = true;
  boton.closest('.cita')?.classList.add('guardando');
  try { await conToken(`/admin/citas/${id}`, {metodo: 'PATCH', datos: {estado}}); }
  catch (e) { alert(e.message); }
  cargar();
}

// Menú «Más»: uno abierto a la vez; se cierra al tocar fuera, con Escape o al elegir una opción.
document.addEventListener('toggle', e => {
  if (e.target.matches?.('details.mas') && e.target.open) $$('details.mas[open]').forEach(d => { if (d !== e.target) d.open = false; });
}, true);
document.addEventListener('click', e => {
  $$('details.mas[open]').forEach(d => { if (!d.contains(e.target) || e.target.closest('.opcion')) d.open = false; });
});
document.addEventListener('keydown', e => {
  const abierto = $('details.mas[open]');
  if (e.key === 'Escape' && abierto) { abierto.open = false; abierto.querySelector('summary').focus(); return; }
  // Flechas izquierda y derecha: día anterior y siguiente, si no estás escribiendo.
  if ($('#vistaPanel').hidden || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable], details[open]')) return;
  if (e.key === 'ArrowLeft') { e.preventDefault(); $('#diaAnt').click(); }
  if (e.key === 'ArrowRight') { e.preventDefault(); $('#diaSig').click(); }
});

$('#diaAnt').onclick = () => { dia = sumar(dia, -1); cargar(); };
$('#diaSig').onclick = () => { dia = sumar(dia, 1); cargar(); };
$('#diaHoy').onclick = () => { dia = hoyEcuador(); cargar(); };

// ---------- bloqueos ----------

$('#bTodo').onchange = () => { $('#horasBloqueo').hidden = $('#bTodo').checked; };

// El día a bloquear sigue al día que estás viendo, hasta que lo cambies a mano.
function ponerFechaBloqueo(f) {
  $('#bFecha').value = f;
  pintarFechaBloqueo();
}
function pintarFechaBloqueo() {
  const t = $('#bFecha').value ? fechaLarga($('#bFecha').value) : '';
  $('#bFechaTexto').textContent = t ? t.charAt(0).toUpperCase() + t.slice(1) : 'Elige un día';
}
$('#bFecha').oninput = () => { fechaBloqueoTocada = true; pintarFechaBloqueo(); };

$('#bloquear').onclick = async () => {
  $('#errorBloqueo').textContent = '';
  const todo = $('#bTodo').checked;
  const datos = {fecha: $('#bFecha').value, motivo: $('#bMotivo').value.trim(),
    inicio: todo ? '00:00' : $('#bIni').value, fin: todo ? '23:59' : $('#bFin').value};
  try {
    await conToken('/admin/bloqueos', {metodo: 'POST', datos});
    $('#bMotivo').value = '';
    fechaBloqueoTocada = false;
    dia = datos.fecha;
    cargar();
  } catch (e) { $('#errorBloqueo').textContent = e.message; }
};

iniciar();

// Utilidades compartidas entre la página de reservas y el panel.

export const $ = s => document.querySelector(s);
export const $$ = s => [...document.querySelectorAll(s)];

export const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

export async function api(ruta, {metodo = 'GET', datos, token} = {}) {
  const headers = {};
  if (datos) headers['content-type'] = 'application/json';
  if (token) headers.authorization = `Bearer ${token}`;
  const r = await fetch(`/api${ruta}`, {method: metodo, headers, body: datos ? JSON.stringify(datos) : undefined});
  const cuerpo = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(cuerpo.error || 'No se pudo conectar'), {estado: r.status});
  return cuerpo;
}

// Mensaje de error listo para mostrar: con punto final y, si falló la red, qué hacer.
export function textoError(e) {
  const m = e?.estado ? e.message : 'No se pudo conectar. Revisa tu conexión y vuelve a intentarlo';
  return /[.!?]$/.test(m) ? m : `${m}.`;
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

export const fechaObj = f => new Date(f + 'T12:00:00Z');
export const nombreMes = m => MESES[m];
export const diaCorto = f => DIAS[fechaObj(f).getUTCDay()].slice(0, 3);
export function fechaLarga(f) {
  const d = fechaObj(f);
  return `${DIAS[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}`;
}
export const dinero = n => `$${Number(n).toFixed(2)}`;
export const duracionTexto = min => min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`;

export function hoyEcuador() {
  return new Date(Date.now() - 5 * 3600e3).toISOString().slice(0, 10);
}

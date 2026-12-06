// Agenda · lógica de horarios sin dependencias: se usa en la API y en las pruebas.
// Las horas se manejan como minutos desde la medianoche, en la hora de Ecuador (UTC-5, sin horario de verano).

export const ZONA_MIN = -5 * 60;

export const aMin = hhmm => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + m; };
export const aHora = min => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** Fecha y minutos actuales en Ecuador. */
export function ahoraEcuador(fecha = new Date()) {
  const local = new Date(fecha.getTime() + ZONA_MIN * 60000);
  return {fecha: local.toISOString().slice(0, 10), min: local.getUTCHours() * 60 + local.getUTCMinutes()};
}

/** Día de la semana (0 = domingo) de una fecha AAAA-MM-DD, sin depender de la zona horaria. */
export const diaSemana = fecha => new Date(fecha + 'T12:00:00Z').getUTCDay();

export function sumarDias(fecha, n) {
  const d = new Date(fecha + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function fechaValida(f) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f)) return false;
  const d = new Date(f + 'T12:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === f;
}
export const horaValida = h => /^([01]\d|2[0-3]):[0-5]\d$/.test(h);
const seCruzan = (a1, a2, b1, b2) => a1 < b2 && b1 < a2;

/**
 * Horarios libres para un servicio en una fecha.
 * tramos: [{inicio:'09:00', fin:'13:00'}] del horario de atención de ese día
 * ocupados: [{inicio, fin}] de citas activas y bloqueos de ese día
 * paso: cada cuántos minutos se ofrece un horario
 * ahora: {fecha, min} en Ecuador; anticipacion: minutos mínimos antes de la cita
 */
export function horariosLibres({fecha, duracion, tramos, ocupados = [], paso = 30, ahora, anticipacion = 60}) {
  if (!fechaValida(fecha) || !(duracion > 0)) return [];
  const limite = ahora && fecha === ahora.fecha ? ahora.min + anticipacion : ahora && fecha < ahora.fecha ? Infinity : -1;
  const ocup = ocupados.map(o => [aMin(o.inicio), aMin(o.fin)]);
  const libres = [];
  for (const t of tramos) {
    const ini = aMin(t.inicio), fin = aMin(t.fin);
    for (let m = ini; m + duracion <= fin; m += paso) {
      if (m < limite) continue;
      if (ocup.some(([a, b]) => seCruzan(m, m + duracion, a, b))) continue;
      libres.push(aHora(m));
    }
  }
  return libres;
}

/** Revisa los datos de una reserva. Devuelve null si están bien o el mensaje del problema. */
export function revisarReserva(d) {
  if (!d || typeof d !== 'object') return 'Faltan los datos de la cita';
  if (!Number.isInteger(Number(d.servicio))) return 'Elige un servicio';
  if (!fechaValida(d.fecha)) return 'La fecha no es válida';
  if (!horaValida(d.hora)) return 'La hora no es válida';
  const nombre = String(d.nombre || '').trim();
  if (nombre.length < 3 || nombre.length > 80) return 'Escribe tu nombre completo';
  const tel = String(d.telefono || '').replace(/[\s-]/g, '');
  if (!/^(\+593|0)9\d{8}$/.test(tel)) return 'Escribe un celular de Ecuador, por ejemplo 0991234567';
  if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(d.email).trim())) return 'El correo no es válido';
  if (d.notas && String(d.notas).length > 500) return 'Las notas pueden tener hasta 500 caracteres';
  return null;
}

/** Celular en formato internacional para enlaces de WhatsApp: 0991234567 → 593991234567 */
export const telefonoInternacional = tel => '593' + String(tel).replace(/[\s-]/g, '').replace(/^\+?593/, '').replace(/^0/, '');

/** Código corto para que el paciente gestione su cita, sin letras que se confundan (0/O, 1/I). */
export function codigoCita(azar = crypto.getRandomValues(new Uint8Array(8))) {
  const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from(azar, b => letras[b % letras.length]).join('');
}

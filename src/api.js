// Agenda · API para Cloudflare Pages Functions con D1.
// Público: ver servicios, días y horarios libres, reservar, consultar y cancelar con el código.
// Panel: iniciar sesión con la clave del consultorio, ver la agenda, cambiar estados, bloquear espacios.

import {
  aMin, aHora, ahoraEcuador, diaSemana, sumarDias, fechaValida, horaValida,
  horariosLibres, revisarReserva, codigoCita, telefonoInternacional
} from './agenda.js';

const json = (datos, estado = 200, extra = {}) => new Response(JSON.stringify(datos), {
  status: estado,
  headers: {'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra}
});
const error = (mensaje, estado = 400) => json({error: mensaje}, estado);

async function leerJson(req) {
  try { return await req.json(); } catch { return null; }
}

// ---------- ajustes ----------

async function ajustes(db) {
  const {results} = await db.prepare('SELECT clave, valor FROM ajustes').all();
  const a = Object.fromEntries(results.map(r => [r.clave, r.valor]));
  return {
    negocio: a.negocio || 'Agenda',
    profesional: a.profesional || '',
    direccion: a.direccion || '',
    whatsapp: a.whatsapp || '',
    paso: Number(a.paso) || 30,
    anticipacion: Number(a.anticipacion) || 60,
    diasMax: Number(a.dias_max) || 30
  };
}

// ---------- disponibilidad ----------

async function datosDelRango(db, desde, hasta) {
  const [h, c, b] = await db.batch([
    db.prepare('SELECT dia, inicio, fin FROM horario ORDER BY inicio'),
    db.prepare(`SELECT fecha, inicio, fin FROM citas WHERE fecha BETWEEN ?1 AND ?2 AND estado != 'cancelada'`).bind(desde, hasta),
    db.prepare('SELECT fecha, inicio, fin FROM bloqueos WHERE fecha BETWEEN ?1 AND ?2').bind(desde, hasta)
  ]);
  const ocupados = {};
  for (const o of [...c.results, ...b.results]) (ocupados[o.fecha] ||= []).push(o);
  return {horario: h.results, ocupados};
}

function libresDelDia(fecha, servicio, {horario, ocupados}, aj, ahora) {
  const tramos = horario.filter(t => t.dia === diaSemana(fecha));
  return horariosLibres({
    fecha, duracion: servicio.duracion, tramos, ocupados: ocupados[fecha] || [],
    paso: aj.paso, ahora, anticipacion: aj.anticipacion
  });
}

async function servicioActivo(db, id) {
  return db.prepare('SELECT id, nombre, duracion, precio FROM servicios WHERE id = ?1 AND activo = 1').bind(Number(id)).first();
}

// ---------- sesión del panel (token firmado con HMAC) ----------

const enc = new TextEncoder();
const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function firmar(texto, secreto) {
  const llave = await crypto.subtle.importKey('raw', enc.encode(secreto), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', llave, enc.encode(texto)));
}

function iguales(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

async function crearToken(env, horas = 12) {
  const vence = Date.now() + horas * 3600e3;
  return `${vence}.${await firmar(String(vence), env.SECRETO)}`;
}

async function tokenValido(req, env) {
  const t = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const [vence, firma] = t.split('.');
  if (!vence || !firma || Number(vence) < Date.now()) return false;
  return iguales(firma, await firmar(vence, env.SECRETO));
}

// ---------- rutas públicas ----------

// En la demo se generan citas ficticias para que el panel no se vea vacío.
const NOMBRES_DEMO = ['Andrea Salazar', 'Luis Cedeño', 'María José Torres', 'Carlos Villacís', 'Daniela Franco',
  'Jorge Mendoza', 'Paola Intriago', 'Fernando Alvarado', 'Gabriela Yépez', 'Ricardo Bravo'];

// La demo pública se reinicia una vez al día: la primera visita del día borra lo anterior y genera citas nuevas.
async function sembrarDemo(env) {
  const hoy = ahoraEcuador().fecha;
  const marca = await env.DB.prepare(`SELECT valor FROM ajustes WHERE clave = 'demo_dia'`).first();
  if (marca?.valor === hoy) return;
  const r = await env.DB.prepare(`INSERT INTO ajustes (clave, valor) VALUES ('demo_dia', ?1)
    ON CONFLICT (clave) DO UPDATE SET valor = ?1 WHERE valor != ?1`).bind(hoy).run();
  if (!r.meta.changes) return;  // otra visita ya lo está haciendo
  await env.DB.batch([env.DB.prepare('DELETE FROM citas'), env.DB.prepare('DELETE FROM bloqueos')]);
  const aj = await ajustes(env.DB);
  const {results: servicios} = await env.DB.prepare('SELECT id, duracion FROM servicios WHERE activo = 1').all();
  const ahora = ahoraEcuador();
  const inserts = [];
  let k = 0;
  for (let i = 0; i < 6 && servicios.length; i++) {
    const fecha = sumarDias(ahora.fecha, i);
    const datos = await datosDelRango(env.DB, fecha, fecha);
    for (let j = 0; j < 3; j++) {
      const s = servicios[(i + j) % servicios.length];
      const libres = libresDelDia(fecha, s, datos, aj, ahora);
      if (!libres.length) break;
      const hora = libres[(j * 5 + i * 3) % libres.length];
      const fin = aHora(aMin(hora) + s.duracion);
      (datos.ocupados[fecha] ||= []).push({inicio: hora, fin});
      const nombre = NOMBRES_DEMO[k++ % NOMBRES_DEMO.length];
      inserts.push(env.DB.prepare(`INSERT INTO citas (codigo, servicio_id, fecha, inicio, fin, nombre, telefono, notas)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`).bind(codigoCita(), s.id, fecha, hora, fin, nombre,
        '09' + String(90000000 + k * 1234567).slice(0, 8), j === 1 ? 'Primera vez en el consultorio' : ''));
    }
  }
  if (inserts.length) await env.DB.batch(inserts);
}

async function info(env) {
  if (env.DEMO === '1') await sembrarDemo(env);
  const aj = await ajustes(env.DB);
  const {results} = await env.DB.prepare('SELECT id, nombre, detalle, duracion, precio FROM servicios WHERE activo = 1 ORDER BY orden, id').all();
  return json({...aj, servicios: results, demo: env.DEMO === '1'});
}

async function dias(env, url) {
  const servicio = await servicioActivo(env.DB, url.searchParams.get('servicio'));
  if (!servicio) return error('Ese servicio no existe', 404);
  const aj = await ajustes(env.DB);
  const ahora = ahoraEcuador();
  const desde = ahora.fecha, hasta = sumarDias(desde, aj.diasMax - 1);
  const datos = await datosDelRango(env.DB, desde, hasta);
  const lista = [];
  for (let f = desde; f <= hasta; f = sumarDias(f, 1)) lista.push({fecha: f, libres: libresDelDia(f, servicio, datos, aj, ahora).length});
  return json({desde, hasta, dias: lista});
}

async function horarios(env, url) {
  const fecha = url.searchParams.get('fecha');
  if (!fechaValida(fecha)) return error('La fecha no es válida');
  const servicio = await servicioActivo(env.DB, url.searchParams.get('servicio'));
  if (!servicio) return error('Ese servicio no existe', 404);
  const aj = await ajustes(env.DB);
  const datos = await datosDelRango(env.DB, fecha, fecha);
  return json({fecha, horarios: libresDelDia(fecha, servicio, datos, aj, ahoraEcuador())});
}

async function reservar(req, env) {
  const d = await leerJson(req);
  const problema = revisarReserva(d);
  if (problema) return error(problema);
  const servicio = await servicioActivo(env.DB, d.servicio);
  if (!servicio) return error('Ese servicio no existe', 404);

  const aj = await ajustes(env.DB);
  const ahora = ahoraEcuador();
  if (d.fecha > sumarDias(ahora.fecha, aj.diasMax - 1)) return error(`Se puede reservar hasta con ${aj.diasMax} días de anticipación`);
  const datos = await datosDelRango(env.DB, d.fecha, d.fecha);
  if (!libresDelDia(d.fecha, servicio, datos, aj, ahora).includes(d.hora)) return error('Ese horario ya no está disponible. Elige otro.', 409);

  const inicio = d.hora, fin = aHora(aMin(d.hora) + servicio.duracion);
  const codigo = codigoCita();
  // Un solo INSERT que vuelve a revisar los cruces: si dos personas reservan a la vez, solo entra una.
  const r = await env.DB.prepare(`
    INSERT INTO citas (codigo, servicio_id, fecha, inicio, fin, nombre, telefono, email, notas)
    SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9
    WHERE NOT EXISTS (SELECT 1 FROM citas WHERE fecha = ?3 AND estado != 'cancelada' AND inicio < ?5 AND fin > ?4)
      AND NOT EXISTS (SELECT 1 FROM bloqueos WHERE fecha = ?3 AND inicio < ?5 AND fin > ?4)
  `).bind(codigo, servicio.id, d.fecha, inicio, fin, String(d.nombre).trim(),
    String(d.telefono).replace(/[\s-]/g, ''), String(d.email || '').trim(), String(d.notas || '').trim()).run();
  if (!r.meta.changes) return error('Alguien acaba de tomar ese horario. Elige otro.', 409);

  return json({codigo, servicio: servicio.nombre, fecha: d.fecha, inicio, fin, precio: servicio.precio}, 201);
}

async function verCita(env, codigo) {
  const c = await env.DB.prepare(`
    SELECT c.codigo, c.fecha, c.inicio, c.fin, c.nombre, c.estado, s.nombre AS servicio, s.precio
    FROM citas c JOIN servicios s ON s.id = c.servicio_id WHERE c.codigo = ?1`).bind(codigo.toUpperCase()).first();
  return c ? json(c) : error('No encontramos una cita con ese código', 404);
}

async function cancelarCita(env, codigo) {
  const ahora = ahoraEcuador();
  const c = await env.DB.prepare('SELECT id, fecha, inicio, estado FROM citas WHERE codigo = ?1').bind(codigo.toUpperCase()).first();
  if (!c) return error('No encontramos una cita con ese código', 404);
  if (c.estado !== 'confirmada') return error('Esta cita ya no se puede cancelar');
  if (c.fecha < ahora.fecha || (c.fecha === ahora.fecha && aMin(c.inicio) <= ahora.min)) return error('La cita ya pasó');
  await env.DB.prepare(`UPDATE citas SET estado = 'cancelada' WHERE id = ?1`).bind(c.id).run();
  return json({ok: true});
}

// ---------- rutas del panel ----------

async function login(req, env) {
  const d = await leerJson(req);
  if (!env.ADMIN_CLAVE || !env.SECRETO) return error('Falta configurar ADMIN_CLAVE y SECRETO', 500);
  if (!d || typeof d.clave !== 'string' || !iguales(await firmar(d.clave, env.SECRETO), await firmar(env.ADMIN_CLAVE, env.SECRETO))) {
    await new Promise(r => setTimeout(r, 600));
    return error('Clave incorrecta', 401);
  }
  return json({token: await crearToken(env)});
}

async function agenda(env, url) {
  const desde = url.searchParams.get('desde'), hasta = url.searchParams.get('hasta') || desde;
  if (!fechaValida(desde) || !fechaValida(hasta)) return error('Rango de fechas no válido');
  const [c, b] = await env.DB.batch([
    env.DB.prepare(`
      SELECT c.id, c.codigo, c.fecha, c.inicio, c.fin, c.nombre, c.telefono, c.email, c.notas, c.estado, c.creada,
             s.nombre AS servicio, s.precio
      FROM citas c JOIN servicios s ON s.id = c.servicio_id
      WHERE c.fecha BETWEEN ?1 AND ?2 ORDER BY c.fecha, c.inicio`).bind(desde, hasta),
    env.DB.prepare('SELECT id, fecha, inicio, fin, motivo FROM bloqueos WHERE fecha BETWEEN ?1 AND ?2 ORDER BY fecha, inicio').bind(desde, hasta)
  ]);
  const citas = c.results.map(x => ({...x, whatsapp: telefonoInternacional(x.telefono)}));
  return json({citas, bloqueos: b.results});
}

async function resumen(env) {
  const hoy = ahoraEcuador().fecha, fin = sumarDias(hoy, 6);
  const r = await env.DB.prepare(`
    SELECT
      SUM(c.fecha = ?1 AND c.estado = 'confirmada')                    AS hoy,
      SUM(c.fecha BETWEEN ?1 AND ?2 AND c.estado = 'confirmada')        AS proximas,
      SUM(c.fecha BETWEEN ?3 AND ?2 AND c.estado = 'cancelada')         AS canceladas,
      ROUND(SUM(CASE WHEN c.fecha BETWEEN ?1 AND ?2 AND c.estado = 'confirmada' THEN s.precio ELSE 0 END), 2) AS porCobrar
    FROM citas c JOIN servicios s ON s.id = c.servicio_id`).bind(hoy, fin, sumarDias(hoy, -6)).first();
  return json({hoy: r.hoy || 0, proximas: r.proximas || 0, canceladas: r.canceladas || 0, porCobrar: r.porCobrar || 0});
}

async function cambiarEstado(req, env, id) {
  const d = await leerJson(req);
  if (!d || !['confirmada', 'atendida', 'no_asistio', 'cancelada'].includes(d.estado)) return error('Estado no válido');
  const r = await env.DB.prepare('UPDATE citas SET estado = ?1 WHERE id = ?2').bind(d.estado, Number(id)).run();
  return r.meta.changes ? json({ok: true}) : error('No existe esa cita', 404);
}

async function crearBloqueo(req, env) {
  const d = await leerJson(req);
  if (!d || !fechaValida(d.fecha)) return error('La fecha no es válida');
  const inicio = d.inicio || '00:00', fin = d.fin || '23:59';
  if (!horaValida(inicio) || !horaValida(fin) || inicio >= fin) return error('Revisa las horas del bloqueo');
  const r = await env.DB.prepare('INSERT INTO bloqueos (fecha, inicio, fin, motivo) VALUES (?1, ?2, ?3, ?4) RETURNING id')
    .bind(d.fecha, inicio, fin, String(d.motivo || '').slice(0, 120)).first();
  return json({id: r.id}, 201);
}

async function borrarBloqueo(env, id) {
  await env.DB.prepare('DELETE FROM bloqueos WHERE id = ?1').bind(Number(id)).run();
  return json({ok: true});
}

// ---------- enrutador ----------

async function api(req, env, url) {
  const ruta = url.pathname.replace(/^\/api/, '').replace(/\/$/, '');
  const m = req.method;
  let p;

  if (m === 'GET' && ruta === '/info') return info(env);
  if (m === 'GET' && ruta === '/dias') return dias(env, url);
  if (m === 'GET' && ruta === '/horarios') return horarios(env, url);
  if (m === 'POST' && ruta === '/citas') return reservar(req, env);
  if ((p = ruta.match(/^\/citas\/([A-Za-z0-9]{8})$/)) && m === 'GET') return verCita(env, p[1]);
  if ((p = ruta.match(/^\/citas\/([A-Za-z0-9]{8})\/cancelar$/)) && m === 'POST') return cancelarCita(env, p[1]);
  if (m === 'POST' && ruta === '/admin/login') return login(req, env);

  if (ruta.startsWith('/admin/')) {
    if (!(await tokenValido(req, env))) return error('Inicia sesión otra vez', 401);
    if (m === 'GET' && ruta === '/admin/agenda') return agenda(env, url);
    if (m === 'GET' && ruta === '/admin/resumen') return resumen(env);
    if ((p = ruta.match(/^\/admin\/citas\/(\d+)$/)) && m === 'PATCH') return cambiarEstado(req, env, p[1]);
    if (m === 'POST' && ruta === '/admin/bloqueos') return crearBloqueo(req, env);
    if ((p = ruta.match(/^\/admin\/bloqueos\/(\d+)$/)) && m === 'DELETE') return borrarBloqueo(env, p[1]);
  }
  return error('No encontrado', 404);
}

/** Atiende las rutas /api/*. Lo usa la función de Cloudflare Pages en functions/api/[[ruta]].js */
export async function manejar(req, env) {
  try {
    return await api(req, env, new URL(req.url));
  } catch (e) {
    console.error(e);
    return error('Algo falló de nuestro lado. Intenta otra vez.', 500);
  }
}

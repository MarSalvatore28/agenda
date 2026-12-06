# Agenda

[![Pruebas](https://github.com/MarSalvatore28/agenda/actions/workflows/ci.yml/badge.svg)](https://github.com/MarSalvatore28/agenda/actions/workflows/ci.yml)

Reservas de citas en línea para consultorios y profesionales independientes. El paciente elige el servicio, el día y la hora desde el celular; el consultorio ve su agenda en un panel, confirma la asistencia y envía recordatorios por WhatsApp con un clic.

**Demo:** https://agenda-29o.pages.dev · Panel: https://agenda-29o.pages.dev/admin (clave `demo2026`)

La demo usa un consultorio ficticio y se reinicia cada día.

![Elegir día y hora](docs/capturas/reservar.jpg)

## Qué hace

**Para el paciente**
- Ve los servicios con su precio y duración.
- El calendario marca los días con horarios libres y avisa cuando quedan pocos.
- Solo ve horarios donde cabe el servicio completo, con una anticipación mínima configurable.
- Recibe un código de 8 caracteres para consultar o cancelar su cita, sin crear una cuenta.
- Agrega la cita a su calendario (archivo .ics con recordatorio) y avisa por WhatsApp.

**Para el consultorio**
- Panel con las citas del día, la semana y lo que hay por cobrar.
- Marca cada cita como atendida, no asistió o cancelada.
- Envía un recordatorio por WhatsApp con el mensaje ya escrito.
- Bloquea días u horas (feriados, vacaciones, trámites) para que nadie reserve.

<p>
  <img src="docs/capturas/panel.jpg" width="66%" alt="Panel del consultorio">
  <img src="docs/capturas/celular.jpg" width="30%" alt="Reserva desde el celular">
</p>

## Cómo está hecho

| Parte | Tecnología |
|---|---|
| Interfaz | HTML, CSS y JavaScript sin frameworks ni compilación |
| API | Cloudflare Pages Functions |
| Base de datos | Cloudflare D1 (SQLite) |
| Pruebas | `node:test`, en GitHub Actions |

Algunas decisiones:

- **Sin reservas dobles.** La cita se guarda con un único `INSERT … WHERE NOT EXISTS` que vuelve a revisar los cruces con otras citas y bloqueos. Si dos personas reservan el mismo horario a la vez, solo entra una; la otra recibe un aviso para elegir otro.
- **Hora de Ecuador.** Todo se calcula en UTC-5 sin depender de la zona horaria del servidor ni del navegador.
- **Lógica separada.** El cálculo de horarios libres y la validación de datos están en [`src/agenda.js`](src/agenda.js), sin dependencias, y se prueban por separado de la base de datos.
- **Sesión del panel** con un token firmado con HMAC-SHA256 que vence a las 12 horas. La clave se compara en tiempo constante.

## Estructura

```
public/            páginas de reserva y del panel
functions/api/     punto de entrada de la API en Pages
src/agenda.js      horarios libres, validaciones y utilidades
src/api.js         rutas de la API y consultas a D1
migrations/        tablas y datos de ejemplo
test/              pruebas
```

## Correrlo en tu máquina

Necesitas Node.js 22.12 o superior (lo pide wrangler).

```bash
cp .dev.vars.example .dev.vars   # clave del panel y secreto para firmar la sesión
npm run dev                      # crea la base local y abre http://localhost:8788
npm test
```

## Publicarlo

```bash
npx wrangler d1 create agenda              # copia el database_id en wrangler.toml
npx wrangler pages project create agenda
npx wrangler pages secret put ADMIN_CLAVE --project-name agenda
npx wrangler pages secret put SECRETO --project-name agenda
npm run deploy
```

Para un consultorio real, quita `DEMO = "1"` de `wrangler.toml`, borra los datos de ejemplo de `migrations/0002_datos_demo.sql` y escribe los servicios, el horario y el WhatsApp del negocio.

## Licencia

© 2026 Marlo Valle. Todos los derechos reservados. Si quieres usar Agenda en tu negocio, escríbeme.

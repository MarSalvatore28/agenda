-- Agenda · estructura inicial

CREATE TABLE ajustes (
  clave TEXT PRIMARY KEY,
  valor TEXT NOT NULL
);

CREATE TABLE servicios (
  id        INTEGER PRIMARY KEY,
  nombre    TEXT    NOT NULL,
  detalle   TEXT    NOT NULL DEFAULT '',
  duracion  INTEGER NOT NULL CHECK (duracion BETWEEN 10 AND 480),
  precio    REAL    NOT NULL DEFAULT 0,
  activo    INTEGER NOT NULL DEFAULT 1,
  orden     INTEGER NOT NULL DEFAULT 0
);

-- Horario de atención: un día puede tener varios tramos (mañana y tarde)
CREATE TABLE horario (
  id      INTEGER PRIMARY KEY,
  dia     INTEGER NOT NULL CHECK (dia BETWEEN 0 AND 6),  -- 0 = domingo
  inicio  TEXT    NOT NULL,
  fin     TEXT    NOT NULL,
  CHECK (inicio < fin)
);

CREATE TABLE citas (
  id          INTEGER PRIMARY KEY,
  codigo      TEXT    NOT NULL UNIQUE,
  servicio_id INTEGER NOT NULL REFERENCES servicios(id),
  fecha       TEXT    NOT NULL,
  inicio      TEXT    NOT NULL,
  fin         TEXT    NOT NULL,
  nombre      TEXT    NOT NULL,
  telefono    TEXT    NOT NULL,
  email       TEXT    NOT NULL DEFAULT '',
  notas       TEXT    NOT NULL DEFAULT '',
  estado      TEXT    NOT NULL DEFAULT 'confirmada' CHECK (estado IN ('confirmada', 'atendida', 'no_asistio', 'cancelada')),
  creada      TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX citas_fecha ON citas (fecha, estado);

-- Espacios que no se pueden reservar: almuerzo largo, feriado, vacaciones
CREATE TABLE bloqueos (
  id      INTEGER PRIMARY KEY,
  fecha   TEXT NOT NULL,
  inicio  TEXT NOT NULL DEFAULT '00:00',
  fin     TEXT NOT NULL DEFAULT '23:59',
  motivo  TEXT NOT NULL DEFAULT ''
);
CREATE INDEX bloqueos_fecha ON bloqueos (fecha);

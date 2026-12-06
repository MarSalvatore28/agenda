-- Datos de ejemplo para la demo. El negocio es ficticio.

INSERT INTO ajustes (clave, valor) VALUES
  ('negocio',      'Consultorio Ceibo'),
  ('profesional',  'Odontología general y estética'),
  ('direccion',    'Guayaquil, Ecuador'),
  ('whatsapp',     ''),
  ('paso',         '30'),
  ('anticipacion', '60'),
  ('dias_max',     '30');

INSERT INTO servicios (nombre, detalle, duracion, precio, orden) VALUES
  ('Valoración',           'Primera revisión y plan de tratamiento', 30, 15,  1),
  ('Limpieza dental',      'Profilaxis con ultrasonido y pulido',    45, 35,  2),
  ('Blanqueamiento',       'Sesión en consultorio',                  90, 120, 3),
  ('Resina (calza)',       'Por pieza',                              60, 40,  4),
  ('Control de ortodoncia','Ajuste mensual de brackets',             30, 30,  5);

INSERT INTO horario (dia, inicio, fin) VALUES
  (1, '09:00', '13:00'), (1, '15:00', '19:00'),
  (2, '09:00', '13:00'), (2, '15:00', '19:00'),
  (3, '09:00', '13:00'), (3, '15:00', '19:00'),
  (4, '09:00', '13:00'), (4, '15:00', '19:00'),
  (5, '09:00', '13:00'), (5, '15:00', '18:00'),
  (6, '09:00', '13:00');

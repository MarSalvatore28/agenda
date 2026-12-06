import {test} from 'node:test';
import assert from 'node:assert/strict';
import {aMin, aHora, horariosLibres, revisarReserva, diaSemana, sumarDias, ahoraEcuador, fechaValida, telefonoInternacional, codigoCita} from '../src/agenda.js';

const MANANA = [{inicio: '09:00', fin: '12:00'}];

test('conversión de horas', () => {
  assert.equal(aMin('09:30'), 570);
  assert.equal(aHora(570), '09:30');
  assert.equal(aHora(aMin('18:05')), '18:05');
});

test('horarios libres sin citas: cada 30 minutos y que el servicio termine dentro del horario', () => {
  assert.deepEqual(horariosLibres({fecha: '2026-12-07', duracion: 60, tramos: MANANA}),
    ['09:00', '09:30', '10:00', '10:30', '11:00']);
});

test('una cita ocupa su espacio y el de los servicios que se cruzarían con ella', () => {
  const libres = horariosLibres({fecha: '2026-12-07', duracion: 60, tramos: MANANA, ocupados: [{inicio: '10:00', fin: '11:00'}]});
  assert.deepEqual(libres, ['09:00', '11:00']);
});

test('dos tramos (mañana y tarde) y un bloqueo', () => {
  const libres = horariosLibres({fecha: '2026-12-07', duracion: 45, paso: 15,
    tramos: [{inicio: '09:00', fin: '10:00'}, {inicio: '15:00', fin: '16:00'}], ocupados: [{inicio: '15:00', fin: '15:30'}]});
  assert.deepEqual(libres, ['09:00', '09:15']);
});

test('hoy no se ofrecen horarios que ya pasaron ni sin la anticipación mínima', () => {
  const libres = horariosLibres({fecha: '2026-12-07', duracion: 60, tramos: MANANA, ahora: {fecha: '2026-12-07', min: aMin('09:10')}, anticipacion: 60});
  assert.deepEqual(libres, ['10:30', '11:00']);
});

test('días pasados no tienen horarios; días futuros no se recortan', () => {
  assert.deepEqual(horariosLibres({fecha: '2026-12-06', duracion: 60, tramos: MANANA, ahora: {fecha: '2026-12-07', min: 0}}), []);
  assert.equal(horariosLibres({fecha: '2026-12-08', duracion: 60, tramos: MANANA, ahora: {fecha: '2026-12-07', min: 1000}}).length, 5);
});

test('un servicio más largo que el tramo no entra', () => {
  assert.deepEqual(horariosLibres({fecha: '2026-12-07', duracion: 240, tramos: MANANA}), []);
});

test('fechas y días de la semana', () => {
  assert.equal(diaSemana('2026-12-06'), 0);
  assert.equal(diaSemana('2026-12-07'), 1);
  assert.equal(sumarDias('2026-12-31', 1), '2027-01-01');
  assert.equal(fechaValida('2026-02-30'), false);
  assert.equal(fechaValida('2026-02-28'), true);
});

test('hora de Ecuador: UTC-5', () => {
  assert.deepEqual(ahoraEcuador(new Date('2026-12-07T03:30:00Z')), {fecha: '2026-12-06', min: aMin('22:30')});
  assert.deepEqual(ahoraEcuador(new Date('2026-12-07T15:00:00Z')), {fecha: '2026-12-07', min: aMin('10:00')});
});

test('revisar los datos de una reserva', () => {
  const bien = {servicio: 1, fecha: '2026-12-07', hora: '09:00', nombre: 'Ana Pérez', telefono: '0991234567', email: 'ana@correo.com'};
  assert.equal(revisarReserva(bien), null);
  assert.equal(revisarReserva({...bien, telefono: '+593 99 123 4567'}), null);
  assert.match(revisarReserva({...bien, telefono: '042123456'}), /celular/);
  assert.match(revisarReserva({...bien, nombre: 'A'}), /nombre/);
  assert.match(revisarReserva({...bien, fecha: '2026-13-01'}), /fecha/);
  assert.match(revisarReserva({...bien, hora: '25:00'}), /hora/);
  assert.match(revisarReserva({...bien, email: 'no-es-correo'}), /correo/);
  assert.match(revisarReserva(null), /Faltan/);
});

test('teléfono para WhatsApp y código de cita', () => {
  assert.equal(telefonoInternacional('0991234567'), '593991234567');
  assert.equal(telefonoInternacional('+593 99 123 4567'), '593991234567');
  const c = codigoCita(new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7]));
  assert.equal(c, 'ABCDEFGH');
  assert.match(codigoCita(), /^[A-HJ-NP-Z2-9]{8}$/);
});

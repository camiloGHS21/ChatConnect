import test from 'node:test';
import assert from 'node:assert/strict';
import { addOrSubtractDaysFromDate, addOrSubtractMinutesFromDate, timeSince } from './date.js';

test('addOrSubtractDaysFromDate suma y resta días sobre una fecha válida', () => {
  const later = addOrSubtractDaysFromDate(3, true, new Date('2024-06-10T12:00:00'));
  const earlier = addOrSubtractDaysFromDate(3, false, new Date('2024-06-10T12:00:00'));
  assert.ok(later instanceof Date);
  assert.ok(earlier instanceof Date);
  assert.ok(later.getTime() > earlier.getTime());
});

test('addOrSubtractMinutesFromDate suma y resta minutos sobre una fecha válida', () => {
  const later = addOrSubtractMinutesFromDate(30, true, new Date('2024-06-10T12:00:00'));
  const earlier = addOrSubtractMinutesFromDate(30, false, new Date('2024-06-10T12:00:00'));
  assert.ok(later.getTime() > earlier.getTime());
});

test('timeSince describe intervalos en horas, minutos y días', () => {
  const now = Date.now();
  assert.equal(timeSince(new Date(now - 2 * 3600 * 1000)), '2 hours ago');
  assert.equal(timeSince(new Date(now - 90 * 1000)), '1 minute ago');
  assert.equal(timeSince(new Date(now - 3 * 86400 * 1000)), '3 days ago');
});

test('timeSince acepta cadenas de fecha y termina en "ago"', () => {
  const result = timeSince(new Date(Date.now() - 5 * 60 * 1000).toISOString());
  assert.match(result, /ago$/);
});

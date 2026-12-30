/** The rules the app uses on screen for choosing hours, days, areas and booking tabs. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { bookingStatus, bookingTab } from '../../mobile/types/booking.js';
import { areasBox, areaTitle, pinIsOutside, searchAreas, toggleArea } from '../../mobile/utils/areas.js';
import { dayRange, hoursLabel, isNextDay, pickSlot, slotsTotal, type PickedSlots } from '../../mobile/utils/venueCalendar.js';
import { serviceCities } from '../src/config/locations.js';

const at = (hour: number) => new Date(Date.UTC(2027, 0, 5, hour)).toISOString();
const slot = (hour: number, price = 1000) => ({ startsAt: at(hour), endsAt: at(hour + 1), price }) as any;
const court = (id: string) => ({ id }) as any;
const hours = (picked: PickedSlots | null) => picked?.slots.map((item) => new Date(item.startsAt).getUTCHours());

test('hours in a row are added on either side, and anything else starts again', () => {
  let picked = pickSlot(null, court('a'), slot(10));
  picked = pickSlot(picked, court('a'), slot(11, 1500));
  picked = pickSlot(picked, court('a'), slot(9));
  assert.deepEqual(hours(picked), [9, 10, 11]);
  assert.equal(slotsTotal(picked!.slots), 3500);
  assert.deepEqual(hours(pickSlot(picked, court('a'), slot(13))), [13]);
  assert.deepEqual(hours(pickSlot(picked, court('b'), slot(12))), [12]);
  assert.deepEqual(hours(pickSlot(picked, court('a'), slot(9))), [10, 11]);
  assert.deepEqual(hours(pickSlot(picked, court('a'), slot(10))), [9]);
  assert.equal(pickSlot(pickSlot(null, court('a'), slot(10)), court('a'), slot(10)), null);
  assert.deepEqual([hoursLabel(1), hoursLabel(2), hoursLabel(1.5)], ['1 hour', '2 hours', '1.5 hours']);
});

test('day choices follow the Pakistan date', () => {
  assert.deepEqual(dayRange('ANY', '2026-12-30'), {});
  assert.deepEqual(dayRange('TOMORROW', '2026-12-31'), { date: '2027-01-01' });
  assert.deepEqual(dayRange('WEEKEND', '2026-12-30'), { date: '2027-01-02', dateTo: '2027-01-03' });
  assert.deepEqual(dayRange('WEEKEND', '2027-01-02'), { date: '2027-01-02', dateTo: '2027-01-03' });
  assert.deepEqual(dayRange('WEEKEND', '2027-01-03'), { date: '2027-01-03' });
  assert.deepEqual(dayRange('2027-02-01', '2026-12-30'), { date: '2027-02-01' });
  assert.deepEqual([isNextDay('18:00', '02:00'), isNextDay('18:00', '24:00'), isNextDay('07:00', '23:00')], [true, false, false]);
});

test('a booking moves from New to In progress to History by time', () => {
  const booking = { status: 'CONFIRMED', starts_at: at(10), ends_at: at(12), hold_expires_at: at(1) } as any;
  const see = (hour: number, change = {}) => [bookingTab({ ...booking, ...change }, Date.parse(at(hour))), bookingStatus({ ...booking, ...change }, Date.parse(at(hour)))];
  assert.deepEqual(see(9), ['new', 'Confirmed']);
  assert.deepEqual(see(10), ['progress', 'In progress']);
  assert.deepEqual(see(12), ['history', 'Completed']);
  assert.deepEqual(see(9, { status: 'CANCELLED' }), ['history', 'Cancelled']);
});

test('a main area and its sub-areas are never chosen together', () => {
  const { areas } = serviceCities[0] as any;
  const dha = areas.find((area: any) => area.id === 'dha');
  let chosen = toggleArea(['shadman'], dha, 'dha-phase-5');
  chosen = toggleArea(chosen, dha, 'dha-phase-6');
  assert.deepEqual(chosen, ['shadman', 'dha-phase-5', 'dha-phase-6']);
  assert.deepEqual(toggleArea(chosen, dha, 'dha'), ['shadman', 'dha']);
  assert.deepEqual(toggleArea(['dha'], dha, 'dha-phase-1'), ['dha-phase-1']);
  assert.deepEqual(['dha', 'dha-phase-5', 'saddar', 'wapda-town'].map((id) => areaTitle(areas, id)), ['All of DHA', 'DHA Phase 5', 'Saddar, Cantt', 'Wapda Town']);
  assert.deepEqual(searchAreas(areas, 'dha phase 5').map(({ area, subAreas }) => [area.id, subAreas.map((sub) => sub.id)]), [['dha', ['dha-phase-5']]]);
  const [south, west, north, east] = areasBox(areas, ['dha-phase-5', 'model-town'])!;
  assert.ok(south < north && west < east);
  assert.equal(areasBox(areas, []), null);
  const johar = areas.find((area: any) => area.id === 'johar-town');
  assert.deepEqual(areasBox(areas, ['johar-town-phase-1']), johar.box, 'a sub-area without an outline shows its main area');
  assert.equal(pinIsOutside(areas, 'johar-town-phase-1', 31.5156, 74.3634), true);
  assert.equal(pinIsOutside(areas, 'shadman', 31.55212, 74.3325), false, 'Lawrence Cricket Ground is just past the edge');
  assert.equal(pinIsOutside(areas, 'ravi-road', 31.5, 74.3), false, 'no outline, no warning');
});

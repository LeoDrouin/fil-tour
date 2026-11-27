/**
 * What Fil's AI knows about a person includes the date already planned with
 * them, so it never suggests setting a day and a place that are already set.
 */
import { personContext } from '../actions';
import { useDatesStore } from '../datesStore';
import { usePeopleStore } from '../peopleStore';

beforeEach(() => {
  usePeopleStore.getState().reset();
  useDatesStore.getState().reset();
});

it('includes the next planned date, spelled out', () => {
  const id = usePeopleStore.getState().addPerson({ name: 'Maya', source: 'hinge' });
  const at = new Date(Date.now() + 3 * 24 * 3600 * 1000);
  at.setHours(19, 30, 0, 0);
  useDatesStore.getState().addDate({ personId: id, at: at.toISOString(), activity: 'Un verre', place: 'Le Petit Bar', notes: '' });
  const person = usePeopleStore.getState().people[0]!;
  const ctx = personContext(person, 'date_planned');
  expect(ctx.plannedDate).toMatch(/19:30 · Un verre · Le Petit Bar$/);
});

it('has none without an upcoming date (a cancelled one does not count)', () => {
  const id = usePeopleStore.getState().addPerson({ name: 'Léa', source: 'hinge' });
  const dateId = useDatesStore.getState().addDate({ personId: id, at: new Date(Date.now() + 86400000).toISOString(), activity: 'Café', place: '', notes: '' });
  useDatesStore.getState().cancelDate(dateId);
  const ctx = personContext(usePeopleStore.getState().people[0]!, 'talking');
  expect(ctx.plannedDate).toBeUndefined();
});

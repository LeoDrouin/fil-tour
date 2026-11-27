/**
 * Writing a conversation message by message: one field per message, "Next"
 * opens the reply from the other person, either person can start, and
 * senders can be switched, added twice in a row or removed.
 */
import { TextInput } from 'react-native';
import { act, fireEvent, renderRouter, screen, within } from 'expo-router/testing-library';
import { deleteAllData } from '@/state/actions';
import { useIntroStore } from '@/state/introStore';
import { usePeopleStore } from '@/state/peopleStore';
import { useProfileStore } from '@/state/profileStore';
import { useShareStore } from '@/state/shareStore';

jest.mock('@/services/images', () => ({
  pickImages: jest.fn(() => Promise.resolve({ ok: false, reason: 'cancelled', message: '' })),
  pickAvatar: jest.fn(() => Promise.resolve(null)),
  deleteStoredPhoto: jest.fn(),
  deleteAllStoredPhotos: jest.fn(),
}));

jest.setTimeout(30000);

beforeEach(async () => {
  await deleteAllData();
  useIntroStore.getState().finish(null);
  useProfileStore.getState().update({ name: 'Leo' });
  useProfileStore.getState().completeOnboarding();
});

const field = (i: number) => screen.getByTestId(`turn-input-${i}`);
const sender = (i: number) => within(screen.getByTestId(`turn-who-${i}`)).getByText(/.+/).props.children as string;
/** The field the keyboard was last sent to (the test renderer's TextInput records each focus() call). */
const focused = () => {
  const focus = (TextInput as unknown as { prototype: { focus: jest.Mock } }).prototype.focus;
  return (focus.mock.contexts.at(-1) as { props: { testID?: string } } | undefined)?.props.testID;
};
const count = () => screen.queryAllByTestId(/^turn-input-\d+$/).length;

/** Types a message in field i and presses Next on the keyboard. */
function write(i: number, text: string) {
  fireEvent.changeText(field(i), text);
  fireEvent(field(i), 'submitEditing');
}

async function open(personName = 'Vanessa') {
  const id = usePeopleStore.getState().addPerson({ name: personName, source: 'hinge' });
  (TextInput as unknown as { prototype: { focus: jest.Mock } }).prototype.focus.mockClear();
  renderRouter('./app', { initialUrl: `/import?mode=paste&personId=${id}` });
  expect(await screen.findByTestId('turns')).toBeTruthy();
  return () => usePeopleStore.getState().people.find((p) => p.id === id)?.messages.map((m) => [m.from, m.text]) ?? [];
}

async function save() {
  await act(async () => {
    fireEvent.press(screen.getByTestId('import-save-local'));
  });
  expect(await screen.findByTestId('screen-person')).toBeTruthy();
}

it('opens on one field, theirs by default, and nothing to save yet', async () => {
  await open();
  expect(count()).toBe(1);
  expect(sender(0)).toBe('Vanessa');
  expect(screen.getByText('Who wrote first?')).toBeTruthy();
  expect(screen.getByTestId('import-save-local').props.accessibilityState?.disabled).toBe(true);
  expect(screen.getByTestId('import-analyze').props.accessibilityState?.disabled).toBe(true);
  // Spaces only still count as nothing.
  fireEvent.changeText(field(0), '   ');
  expect(screen.getByTestId('import-save-local').props.accessibilityState?.disabled).toBe(true);
});

it('she writes first: Next goes to my reply, then to hers, in order', async () => {
  const messages = await open();
  write(0, 'Tu fais quoi ce soir ?');
  expect(count()).toBe(2);
  expect(sender(1)).toBe('You');
  // The keyboard goes straight to the new field.
  expect(focused()).toBe('turn-input-1');
  write(1, 'Rien de prévu, et toi ?');
  expect(sender(2)).toBe('Vanessa');
  expect(focused()).toBe('turn-input-2');
  write(2, 'Un verre ?');
  expect(sender(3)).toBe('You');
  // The "who wrote first" choice stays: nothing jumps when the first message is typed.
  expect(screen.getByText('Who wrote first?')).toBeTruthy();
  await save();
  // The empty field waiting at the end is not a message.
  expect(messages()).toEqual([
    ['them', 'Tu fais quoi ce soir ?'],
    ['me', 'Rien de prévu, et toi ?'],
    ['them', 'Un verre ?'],
  ]);
});

it('I write first: the first field is mine, the reply is hers', async () => {
  const messages = await open();
  fireEvent.press(screen.getByTestId('turns-start-me'));
  expect(sender(0)).toBe('You');
  write(0, 'Salut Vanessa');
  expect(sender(1)).toBe('Vanessa');
  write(1, 'Coucou !');
  await save();
  expect(messages()).toEqual([
    ['me', 'Salut Vanessa'],
    ['them', 'Coucou !'],
  ]);
});

it('Next on an empty field does nothing; Next on an earlier field goes to the one after, without adding', async () => {
  await open();
  fireEvent(field(0), 'submitEditing');
  expect(count()).toBe(1);
  write(0, 'Hey');
  write(1, 'Hello');
  expect(count()).toBe(3);
  // Editing the first message, then Next: no new field, the existing ones stay.
  write(0, 'Hey toi');
  expect(count()).toBe(3);
  expect(focused()).toBe('turn-input-1');
  expect([sender(0), sender(1), sender(2)]).toEqual(['Vanessa', 'You', 'Vanessa']);
});

it('two messages in a row from the same person, and a sender switched with a tap', async () => {
  const messages = await open();
  write(0, 'Tu fais quoi ?');
  // The empty field for my reply is already there: "Message from Vanessa" turns it into hers.
  fireEvent.press(screen.getByTestId('turns-add-them'));
  expect(count()).toBe(2);
  expect(sender(1)).toBe('Vanessa');
  write(1, 'Ce soir je veux dire');
  expect(sender(2)).toBe('You');
  write(2, 'Rien');
  fireEvent.press(screen.getByTestId('turns-add-me'));
  expect(count()).toBe(4);
  expect(focused()).toBe('turn-input-3');
  fireEvent.changeText(field(3), 'Et toi ?');
  // Got one wrong: one tap on the name.
  fireEvent.press(screen.getByTestId('turn-who-0'));
  expect(sender(0)).toBe('You');
  fireEvent.press(screen.getByTestId('turn-who-0'));
  expect(sender(0)).toBe('Vanessa');
  await save();
  expect(messages()).toEqual([
    ['them', 'Tu fais quoi ?'],
    ['them', 'Ce soir je veux dire'],
    ['me', 'Rien'],
    ['me', 'Et toi ?'],
  ]);
});

it('removing a message keeps the others, in order; the last one left can’t be removed', async () => {
  const messages = await open();
  write(0, 'Un');
  write(1, 'Deux');
  write(2, 'Trois');
  fireEvent.press(screen.getByTestId('turn-remove-1'));
  expect(count()).toBe(3);
  expect([field(0).props.value, field(1).props.value]).toEqual(['Un', 'Trois']);
  fireEvent.press(screen.getByTestId('turn-remove-2'));
  fireEvent.press(screen.getByTestId('turn-remove-1'));
  expect(count()).toBe(1);
  expect(screen.queryByTestId('turn-remove-0')).toBeNull();
  await save();
  expect(messages()).toEqual([['them', 'Un']]);
});

it('a long message keeps its line breaks and is trimmed', async () => {
  const messages = await open();
  fireEvent.changeText(field(0), '  Ok alors\nà demain  ');
  await save();
  expect(messages()).toEqual([['them', 'Ok alors\nà demain']]);
});

it('without a person yet, the other side is called “Them”, and the name typed below takes over', async () => {
  renderRouter('./app', { initialUrl: '/import?mode=paste' });
  expect(await screen.findByTestId('turns')).toBeTruthy();
  expect(sender(0)).toBe('Them');
  fireEvent.changeText(screen.getByTestId('target-name'), 'Maya');
  expect(sender(0)).toBe('Maya');
  write(0, 'Hey');
  write(1, 'Hey Maya');
  await save();
  const p = usePeopleStore.getState().people[0]!;
  expect(p.name).toBe('Maya');
  expect(p.messages.map((m) => m.from)).toEqual(['them', 'me']);
});

it('switching to paste and back keeps what was typed; what was pasted comes back as messages to edit', async () => {
  const messages = await open();
  write(0, 'Salut');
  fireEvent.press(screen.getByTestId('turns-paste'));
  expect(screen.getByTestId('paste-input')).toBeTruthy();
  fireEvent.press(screen.getByTestId('paste-turns'));
  expect(field(0).props.value).toBe('Salut');
  expect(count()).toBe(2);

  // Nothing typed yet: the pasted conversation becomes one field per message.
  fireEvent.press(screen.getByTestId('turn-remove-1'));
  fireEvent.changeText(field(0), '');
  fireEvent.press(screen.getByTestId('turns-paste'));
  fireEvent.changeText(screen.getByTestId('paste-input'), 'Vanessa: Tu viens ?\nMoi: Oui !');
  fireEvent.press(screen.getByTestId('paste-turns'));
  expect(count()).toBe(2);
  expect([sender(0), field(0).props.value, sender(1), field(1).props.value]).toEqual(['Vanessa', 'Tu viens ?', 'You', 'Oui !']);
  write(1, 'Oui ! J’arrive');
  await save();
  expect(messages()).toEqual([
    ['them', 'Tu viens ?'],
    ['me', 'Oui ! J’arrive'],
  ]);
});

it('text shared from another app opens as pasted, ready to read', async () => {
  useShareStore.getState().set({ text: 'Maya: hey\nMe: hi' });
  renderRouter('./app', { initialUrl: '/import?mode=paste' });
  expect((await screen.findByTestId('paste-input')).props.value).toBe('Maya: hey\nMe: hi');
  expect(screen.queryByTestId('turns')).toBeNull();
});

describe('the add buttons always add', () => {
  it('at the very start, “Message from …” answers the first tap: that bubble, with the keyboard', async () => {
    await open();
    // Nothing has the keyboard on arrival: the screen stays still.
    expect(focused()).toBeUndefined();
    fireEvent.press(screen.getByTestId('turns-add-them'));
    expect(count()).toBe(1);
    expect(sender(0)).toBe('Vanessa');
    expect(focused()).toBe('turn-input-0');
    // "My message" instead: the same bubble becomes mine.
    fireEvent.press(screen.getByTestId('turns-add-me'));
    expect(count()).toBe(1);
    expect(sender(0)).toBe('You');
  });

  it('the “who wrote first” choice gives the first bubble the keyboard while it’s empty', async () => {
    await open();
    fireEvent.press(screen.getByTestId('turns-start-me'));
    expect(sender(0)).toBe('You');
    expect(focused()).toBe('turn-input-0');
    // Still there once the conversation has started, and still changes the first sender.
    write(0, 'Salut');
    fireEvent.press(screen.getByTestId('turns-start-them'));
    expect([sender(0), field(0).props.value]).toEqual(['Vanessa', 'Salut']);
  });

  it('once started, “Message from Vanessa” adds a bubble every time, even with hers empty below', async () => {
    await open();
    write(0, 'Hey');
    // The reply Next opened is mine: "Message from Vanessa" makes it hers.
    fireEvent.press(screen.getByTestId('turns-add-them'));
    expect(count()).toBe(2);
    expect(sender(1)).toBe('Vanessa');
    fireEvent.press(screen.getByTestId('turns-add-them'));
    expect(count()).toBe(3);
    fireEvent.press(screen.getByTestId('turns-add-them'));
    expect(count()).toBe(4);
    expect(focused()).toBe('turn-input-3');
    // Mine: her last empty bubble becomes mine, then one more.
    fireEvent.press(screen.getByTestId('turns-add-me'));
    expect(count()).toBe(4);
    fireEvent.press(screen.getByTestId('turns-add-me'));
    expect(count()).toBe(5);
    expect([sender(3), sender(4)]).toEqual(['You', 'You']);
    expect(focused()).toBe('turn-input-4');
  });

  it('the empty reply left by Next becomes the one asked for, instead of staying empty in between', async () => {
    const messages = await open();
    write(0, 'Coucou');
    expect(sender(1)).toBe('You');
    fireEvent.press(screen.getByTestId('turns-add-them'));
    expect(count()).toBe(2);
    expect(sender(1)).toBe('Vanessa');
    fireEvent.changeText(field(1), 'Tu es là ?');
    await save();
    expect(messages()).toEqual([
      ['them', 'Coucou'],
      ['them', 'Tu es là ?'],
    ]);
  });
});

describe('each person has a color', () => {
  const background = (i: number) => {
    const style = [field(i).props.style].flat(Infinity).filter(Boolean) as { backgroundColor?: string }[];
    return style.reduce<string | undefined>((bg, s) => s.backgroundColor ?? bg, undefined);
  };

  it('mine in violet, hers in her own color, on every bubble, her name and her button', async () => {
    const { personHues, colors } = jest.requireActual('@/design/colors') as typeof import('@/design/colors');
    const id = usePeopleStore.getState().addPerson({ name: 'Vanessa', source: 'hinge', hue: 3 });
    renderRouter('./app', { initialUrl: `/import?mode=paste&personId=${id}` });
    expect(await screen.findByTestId('turns')).toBeTruthy();
    write(0, 'Salut');
    write(1, 'Hello');
    write(2, 'Ça va ?');
    expect([background(0), background(1), background(2)]).toEqual([personHues[3], colors.primary, personHues[3]]);
    // Switching the sender switches the color.
    fireEvent.press(screen.getByTestId('turn-who-1'));
    expect(background(1)).toBe(personHues[3]);
    const nameColor = within(screen.getByTestId('turn-who-0')).getByText('Vanessa').props.style;
    expect(JSON.stringify(nameColor)).toContain(personHues[3]);
    expect(JSON.stringify(screen.getByTestId('turns-add-them').props.style)).toContain(personHues[3]);
    expect(JSON.stringify(screen.getByTestId('turns-add-me').props.style)).toContain(colors.primary);
  });

  it('someone whose color is violet like mine gets another one here, never the same as mine', async () => {
    const { colors } = jest.requireActual('@/design/colors') as typeof import('@/design/colors');
    for (const hue of [0, 6]) {
      const id = usePeopleStore.getState().addPerson({ name: `P${hue}`, source: 'hinge', hue });
      const view = renderRouter('./app', { initialUrl: `/import?mode=paste&personId=${id}` });
      expect(await screen.findByTestId('turns')).toBeTruthy();
      write(0, 'Salut');
      expect(background(0)).not.toBe(colors.primary);
      expect(background(1)).toBe(colors.primary);
      view.unmount();
    }
  });

  it('someone new keeps, once saved, the color their bubbles had', async () => {
    const { personHues } = jest.requireActual('@/design/colors') as typeof import('@/design/colors');
    renderRouter('./app', { initialUrl: '/import?mode=paste' });
    expect(await screen.findByTestId('turns')).toBeTruthy();
    write(0, 'Hey');
    const shown = background(0);
    fireEvent.changeText(screen.getByTestId('target-name'), 'Maya');
    await save();
    const p = usePeopleStore.getState().people[0]!;
    expect(personHues[p.hue]).toBe(shown);
  });
});

/**
 * The People part, as the user goes through it: list and search, adding and
 * editing someone, the conversation, memories, archiving and deleting.
 */
import { Alert } from 'react-native';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { confirm } from '@/ui/Confirm';
import { deleteStoredPhoto, pickAvatar } from '@/services/images';
import { deleteAllData } from '@/state/actions';
import { useIntroStore } from '@/state/introStore';
import { usePeopleStore } from '@/state/peopleStore';
import { useProfileStore } from '@/state/profileStore';
import { useToastStore } from '@/state/toastStore';

jest.mock('@/services/images', () => ({
  pickImages: jest.fn(() => Promise.resolve({ ok: false, reason: 'cancelled', message: '' })),
  pickAvatar: jest.fn(() => Promise.resolve(null)),
  deleteStoredPhoto: jest.fn(),
  deleteAllStoredPhotos: jest.fn(),
}));

jest.setTimeout(30000);

const person = (id: string) => usePeopleStore.getState().people.find((p) => p.id === id)!;
const add = (name: string, source: 'hinge' | 'tinder' = 'hinge') => usePeopleStore.getState().addPerson({ name, source });

beforeEach(async () => {
  await deleteAllData();
  useToastStore.getState().dismiss();
  useIntroStore.getState().finish(null);
  useProfileStore.getState().update({ name: 'Leo' });
  useProfileStore.getState().completeOnboarding();
  jest.mocked(deleteStoredPhoto).mockClear();
});

describe('people list', () => {
  it('finds someone without the accents, and says so when everyone is archived', async () => {
    for (const name of ['Inès', 'Camille', 'Jordan', 'Sam', 'Léa']) add(name);
    const view = renderRouter('./app', { initialUrl: '/people' });
    fireEvent.changeText(await screen.findByPlaceholderText(/Search/), 'ines');
    expect(await screen.findByTestId('person-row-Inès')).toBeTruthy();
    expect(screen.queryByTestId('person-row-Camille')).toBeNull();
    view.unmount();

    for (const p of usePeopleStore.getState().people) usePeopleStore.getState().setArchived(p.id, true);
    renderRouter('./app', { initialUrl: '/people' });
    expect(await screen.findByTestId('people-all-archived')).toBeTruthy();
  });
});

describe('adding and editing someone', () => {
  it('warns about a namesake without blocking, and asks before throwing away what was typed', async () => {
    add('Camille');
    renderRouter('./app', { initialUrl: '/person/new' });
    fireEvent.changeText(await screen.findByTestId('person-name'), 'camille');
    expect(screen.getByText(/You already have a Camille/)).toBeTruthy();

    // Closing with something typed: asked first with the phone's own alert (the form is a
    // modal screen: on iPhone nothing of the app can open over it); staying keeps it.
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    fireEvent.press(screen.getByTestId('nav-back'));
    expect(alert).toHaveBeenCalledWith('Discard your changes?', expect.any(String), expect.any(Array));
    expect(screen.getByTestId('person-name').props.value).toBe('camille');
    alert.mockRestore();

    // Saving anyway works: the hint never blocks.
    await act(async () => {
      fireEvent.press(screen.getByTestId('person-submit'));
    });
    expect(await screen.findByTestId('screen-person')).toBeTruthy();
    expect(usePeopleStore.getState().people.filter((p) => p.name.toLowerCase() === 'camille')).toHaveLength(2);
  });

  it('closes right away with nothing typed, and leaves after "Discard"', async () => {
    renderRouter('./app', { initialUrl: '/people' });
    fireEvent.press(await screen.findByTestId('people-add'));
    await screen.findByTestId('screen-new-person');
    fireEvent.press(screen.getByTestId('nav-back'));
    expect(await screen.findByTestId('screen-people')).toBeTruthy();

    fireEvent.press(screen.getByTestId('people-add'));
    fireEvent.changeText(await screen.findByTestId('person-name'), 'Maya');
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.find((b) => b.style === 'destructive')?.onPress?.());
    await act(async () => {
      fireEvent.press(screen.getByTestId('nav-back'));
    });
    expect(await screen.findByTestId('screen-people')).toBeTruthy();
    expect(usePeopleStore.getState().people).toHaveLength(0);
    alert.mockRestore();
  });

  it('never leaves a question open after its screen is gone', async () => {
    const id = add('Ana');
    const view = renderRouter('./app', { initialUrl: `/person/${id}` });
    await screen.findByTestId('screen-person');
    let answer: boolean | undefined;
    await act(async () => {
      void confirm({ title: 'Sure?', message: 'Really?', confirmLabel: 'Yes' }).then((ok) => (answer = ok));
    });
    expect(await screen.findByTestId('confirm-accept')).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByTestId('qa-ask'));
    });
    await waitFor(() => expect(answer).toBe(false));
    view.unmount();
  });

  it('deletes a photo picked but not kept', async () => {
    jest.mocked(pickAvatar).mockResolvedValueOnce('file:///avatars/a.jpg').mockResolvedValueOnce('file:///avatars/b.jpg');
    renderRouter('./app', { initialUrl: '/person/new' });
    fireEvent.changeText(await screen.findByTestId('person-name'), 'Maya');
    await act(async () => {
      fireEvent.press(screen.getAllByText('Add a photo')[0]!);
    });
    await act(async () => {
      fireEvent.press(screen.getAllByText('Change photo')[0]!);
    });
    await act(async () => {
      fireEvent.press(screen.getByTestId('person-submit'));
    });
    expect(await screen.findByTestId('screen-person')).toBeTruthy();
    expect(usePeopleStore.getState().people[0]?.photoUri).toBe('file:///avatars/b.jpg');
    expect(deleteStoredPhoto).toHaveBeenCalledWith('file:///avatars/a.jpg');
    expect(deleteStoredPhoto).not.toHaveBeenCalledWith('file:///avatars/b.jpg');
  });

  it('keeps where they talk in step with where they met, until they moved apps', () => {
    const id = add('Ana', 'hinge');
    usePeopleStore.getState().updatePerson(id, { source: 'tinder' });
    expect(person(id)).toMatchObject({ source: 'tinder', channel: 'tinder' });
    expect(person(id).events[0]?.title).toBe('Matched on Tinder');

    usePeopleStore.getState().setChannel(id, 'whatsapp');
    usePeopleStore.getState().updatePerson(id, { source: 'bumble' as never });
    expect(person(id)).toMatchObject({ source: 'bumble', channel: 'whatsapp' });

    // A blank name never replaces the real one.
    usePeopleStore.getState().updatePerson(id, { name: '   ' });
    expect(person(id).name).toBe('Ana');
  });
});

describe('conversation', () => {
  it('lets the first message be typed in, logs the same short reply twice, and undoes a delete', async () => {
    const id = add('Vanessa');
    renderRouter('./app', { initialUrl: `/person/${id}/conversation` });
    // Empty, yet the composer is there.
    fireEvent.changeText(await screen.findByTestId('composer-input'), 'haha');
    fireEvent.press(screen.getByTestId('composer-send'));
    fireEvent.changeText(screen.getByTestId('composer-input'), 'tu fais quoi ?');
    fireEvent.press(screen.getByTestId('composer-send'));
    // She says "haha" again later: kept (the composer already switched back to her).
    fireEvent.changeText(screen.getByTestId('composer-input'), 'haha');
    await act(async () => {
      fireEvent.press(screen.getByTestId('composer-send'));
    });
    await waitFor(() => expect(person(id).messages.map((m) => [m.from, m.text])).toEqual([
      ['them', 'haha'],
      ['me', 'tu fais quoi ?'],
      ['them', 'haha'],
    ]));

    // Long-press, delete, undo: back in its place.
    fireEvent(screen.getAllByText('tu fais quoi ?')[0]!, 'longPress');
    fireEvent.press(await screen.findByText('Delete message'));
    await waitFor(() => expect(person(id).messages).toHaveLength(2));
    await act(async () => useToastStore.getState().current?.action?.onPress());
    expect(person(id).messages.map((m) => m.text)).toEqual(['haha', 'tu fais quoi ?', 'haha']);
  });
});

describe('memories', () => {
  it('undoes a deleted memory and never lets an edit duplicate another', async () => {
    const id = add('Camille');
    usePeopleStore.getState().addMemories(id, [
      { text: 'Aime le jazz', category: 'interests' },
      { text: 'Infirmière', category: 'work' },
    ]);
    renderRouter('./app', { initialUrl: `/person/${id}/memories` });
    fireEvent.press(await screen.findByText('Infirmière'));
    fireEvent.changeText(await screen.findByTestId('memory-text'), 'aime le jazz');
    fireEvent.press(screen.getByTestId('memory-save'));
    expect(person(id).memories.map((m) => m.text).sort()).toEqual(['Aime le jazz', 'Infirmière']);

    fireEvent.press(screen.getByText('Remove'));
    await waitFor(() => expect(person(id).memories).toHaveLength(1));
    await act(async () => useToastStore.getState().current?.action?.onPress());
    expect(person(id).memories.map((m) => m.text).sort()).toEqual(['Aime le jazz', 'Infirmière']);
  });
});

describe('profile page', () => {
  it('says "1 message", not "1 messages"', async () => {
    const id = add('Sam');
    usePeopleStore.getState().addMessages(id, [{ id: 'x', from: 'them', text: 'Salut', at: new Date().toISOString(), timeKnown: true, source: 'manual' }]);
    renderRouter('./app', { initialUrl: `/person/${id}` });
    expect(await screen.findByLabelText('1 message')).toBeTruthy();
    expect(screen.getByLabelText('0 memories')).toBeTruthy();
  });
});

describe('the name field of a new person', () => {
  it('says the name is missing only once something was typed, or on Add', async () => {
    renderRouter('./app', { initialUrl: '/person/new' });
    const name = await screen.findByTestId('person-name');
    // It's focused on arrival: leaving it untouched (closing the keyboard) isn't an error.
    fireEvent(name, 'blur');
    expect(screen.queryByText('Add a name (or a nickname only you understand)')).toBeNull();
    fireEvent.changeText(name, 'C');
    fireEvent.changeText(name, '');
    fireEvent(name, 'blur');
    expect(screen.getByText('Add a name (or a nickname only you understand)')).toBeTruthy();
  });
});

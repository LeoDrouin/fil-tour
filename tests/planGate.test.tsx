/**
 * Features reserved to Gold and VIP, as a signed-in user on a lower plan sees them.
 */
import { Text } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { PlanGate } from '@/features/plans/PlanGate';
import { useAccountStore } from '@/state/accountStore';
import { useProfileStore } from '@/state/profileStore';

const mockPlan = { current: 'free' };
jest.mock('@/services/supabase', () => ({
  supabase: {},
  usePlan: () => mockPlan.current,
}));

beforeEach(() => {
  useAccountStore.getState().set({ loaded: true });
  useProfileStore.getState().update({ lastPlan: undefined });
});

it('shows what unlocks the feature on the free and Plus plans', () => {
  for (const plan of ['free', 'plus']) {
    mockPlan.current = plan;
    const view = render(
      <PlanGate task="ask">
        <Text>Ask anything</Text>
      </PlanGate>,
    );
    expect(screen.getByTestId('plan-gate-ask')).toBeTruthy();
    expect(screen.getByText('Part of Gold and VIP')).toBeTruthy();
    expect(screen.queryByText('Ask anything')).toBeNull();
    view.unmount();
  }
});

it('opens the feature on Gold and VIP, and lets open features through on any plan', () => {
  mockPlan.current = 'gold';
  render(
    <PlanGate task="ask">
      <Text>Ask anything</Text>
    </PlanGate>,
  );
  expect(screen.getByText('Ask anything')).toBeTruthy();
  mockPlan.current = 'free';
  render(
    <PlanGate task="replies">
      <Text>Replies</Text>
    </PlanGate>,
  );
  expect(screen.getByText('Replies')).toBeTruthy();
});

it('never flashes the gate at a paying user while the account loads', () => {
  useAccountStore.getState().set({ loaded: false });
  mockPlan.current = 'free'; // not read from the server yet

  // First launch: nothing known yet, so a neutral loading state.
  const first = render(
    <PlanGate task="ask">
      <Text>Ask anything</Text>
    </PlanGate>,
  );
  expect(screen.getByTestId('loading')).toBeTruthy();
  expect(screen.queryByTestId('plan-gate-ask')).toBeNull();
  first.unmount();

  // Later launches (or offline): the plan last seen on this phone decides right away.
  useProfileStore.getState().update({ lastPlan: 'gold' });
  render(
    <PlanGate task="ask">
      <Text>Ask anything</Text>
    </PlanGate>,
  );
  expect(screen.getByText('Ask anything')).toBeTruthy();
});

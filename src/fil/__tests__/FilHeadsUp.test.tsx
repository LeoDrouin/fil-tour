import { render, screen } from '@testing-library/react-native';
import { AnalysisResult, headsUpFor } from '@/features/import/AnalysisResult';
import { t } from '@/i18n';
import type { AnalyzeOutput } from '@/services/ai/schemas';
import { FilHeadsUp } from '../FilHeadsUp';

const result: AnalyzeOutput = {
  readable: true,
  issue: '',
  detectedName: 'Camille',
  platform: 'iMessage',
  messages: [{ from: 'them', text: '…raclette à 3h du mat', day: null, time: '22:14' }],
  summary: 'Un échange léger.',
  tone: 'joueur',
  interest: 70,
  momentum: 'rising',
  positives: [],
  negatives: [],
  unanswered: [],
  opportunities: [],
  nextMove: { action: 'reply_now', headline: 'Réponds', why: 'Elle relance.' },
  replies: [{ style: 'safe', text: 'Toi ?', why: 'Simple.' }],
  memories: [],
};

describe('FilHeadsUp', () => {
  it('renders nothing when there is nothing to flag', () => {
    render(<FilHeadsUp text="  " />);
    expect(screen.queryByTestId('fil-heads-up')).toBeNull();
  });

  it('shows the AI’s heads-up above a readable analysis', () => {
    const issue = 'Le début de la conversation semble coupé.';
    render(<AnalysisResult result={{ ...result, issue }} speakers={['them']} onFlip={() => {}} name="Camille" />);
    expect(screen.getByTestId('fil-heads-up')).toBeTruthy();
    expect(screen.getByText(issue)).toBeTruthy();
  });

  it('warns about a cut-off message even when the AI did not', () => {
    render(<AnalysisResult result={result} speakers={['them']} onFlip={() => {}} name="Camille" />);
    expect(screen.getByTestId('fil-heads-up')).toBeTruthy();
    expect(headsUpFor(result)).toBe(t('import.cutOff'));
  });

  it('stays hidden on a clean analysis', () => {
    const clean = { ...result, messages: [{ from: 'them' as const, text: 'Haha non mais ton histoire', day: null, time: '22:14' }] };
    render(<AnalysisResult result={clean} speakers={['them']} onFlip={() => {}} name="Camille" />);
    expect(screen.queryByTestId('fil-heads-up')).toBeNull();
  });
});

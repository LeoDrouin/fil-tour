/**
 * Who puts more into the conversation: messages, words, questions, restarts
 * after a silence, and reply speed, each as the user's share of the total.
 */
import type { Message } from './types';
import type { ConversationSignals } from './signals';
import { formatMins } from './signals';
import { hasQuestion, wordCount } from './text';
import { getLanguage, t, type Key } from '@/i18n';

export type InvestmentVerdict = 'unknown' | 'balanced' | 'you_more' | 'them_more';
export type InvestKey = 'messages' | 'words' | 'questions' | 'restarts' | 'speed';

export interface InvestDim {
  key: InvestKey;
  label: string;
  /** The user's share of this, 0..1 (0.5 is even). */
  myShare: number;
  /** What each side gives, as shown ("42", "~10 min"). */
  mine: string;
  theirs: string;
}

export interface Investment {
  verdict: InvestmentVerdict;
  /** The user's overall share, 0..1; null before there is enough to compare. */
  myShare: number | null;
  dims: InvestDim[];
  title: string;
  /** One striking comparison ("You write 3× more words than Emma"), or ''. */
  headline: string;
  advice: string;
}

const WEIGHT: Record<InvestKey, number> = { messages: 0.2, words: 0.3, questions: 0.2, restarts: 0.2, speed: 0.1 };

const times = (n: number) => {
  const v = n >= 3 ? String(Math.round(n)) : n.toFixed(1);
  return getLanguage() === 'fr' ? v.replace('.', ',') : v;
};

export function analyzeInvestment(messages: Message[], s: ConversationSignals, name: string): Investment {
  const mine = messages.filter((m) => m.from === 'me' && m.text.trim());
  const theirs = messages.filter((m) => m.from === 'them' && m.text.trim());
  if (mine.length < 3 || theirs.length < 3) {
    return { verdict: 'unknown', myShare: null, dims: [], title: t('invest.title.unknown'), headline: '', advice: t('invest.advice.unknown', { name }) };
  }

  const dims: InvestDim[] = [];
  const share = (a: number, b: number) => (a + b === 0 ? 0.5 : a / (a + b));
  const myWords = mine.reduce((n, m) => n + wordCount(m.text), 0);
  const theirWords = theirs.reduce((n, m) => n + wordCount(m.text), 0);
  const myQ = mine.filter((m) => hasQuestion(m.text)).length;
  const theirQ = theirs.filter((m) => hasQuestion(m.text)).length;

  dims.push({ key: 'messages', label: t('invest.dim.messages'), myShare: share(mine.length, theirs.length), mine: String(mine.length), theirs: String(theirs.length) });
  dims.push({ key: 'words', label: t('invest.dim.words'), myShare: share(myWords, theirWords), mine: String(myWords), theirs: String(theirWords) });
  if (myQ + theirQ > 0) dims.push({ key: 'questions', label: t('invest.dim.questions'), myShare: share(myQ, theirQ), mine: String(myQ), theirs: String(theirQ) });
  if (s.initiativeShare !== null) {
    const mineShare = 1 - s.initiativeShare;
    dims.push({ key: 'restarts', label: t('invest.dim.restarts'), myShare: mineShare, mine: `${Math.round(mineShare * 100)} %`, theirs: `${Math.round(s.initiativeShare * 100)} %` });
  }
  if (s.myReplyMins !== null && s.theirReplyMins !== null) {
    // Answering faster is giving more: the user's share is the other side's wait.
    const my = Math.max(1, s.myReplyMins);
    const their = Math.max(1, s.theirReplyMins);
    dims.push({ key: 'speed', label: t('invest.dim.speed'), myShare: share(their, my), mine: `~${formatMins(s.myReplyMins)}`, theirs: `~${formatMins(s.theirReplyMins)}` });
  }

  const total = dims.reduce((n, d) => n + WEIGHT[d.key], 0);
  const myShare = dims.reduce((n, d) => n + d.myShare * WEIGHT[d.key], 0) / total;
  const verdict: InvestmentVerdict = myShare > 0.6 ? 'you_more' : myShare < 0.4 ? 'them_more' : 'balanced';

  let headline = '';
  const ratio = theirWords ? myWords / theirWords : Infinity;
  if (ratio >= 1.5 && Number.isFinite(ratio)) headline = t('invest.headline.youWords', { times: times(ratio), name });
  else if (ratio <= 1 / 1.5 && myWords > 0) headline = t('invest.headline.theyWords', { times: times(1 / ratio), name });
  else if (mine.length >= theirs.length * 1.6) headline = t('invest.headline.youMessages', { times: times(mine.length / theirs.length), name });
  else if (theirs.length >= mine.length * 1.6) headline = t('invest.headline.theyMessages', { times: times(theirs.length / mine.length), name });

  return {
    verdict,
    myShare,
    dims,
    title: t(`invest.title.${verdict}` as Key, { name }),
    headline,
    advice: t(`invest.advice.${verdict}` as Key, { name }),
  };
}

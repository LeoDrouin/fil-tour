/**
 * Topics that work: for each subject the conversation touched, how much the
 * other person gave in their answers compared with their usual messages.
 * Topics are recognised from a small list of words, in French and English.
 */
import type { Message } from './types';
import { perMessageEngagement } from './signals';
import { mean } from './text';
import { plain } from './markers';
import { labels } from '@/i18n';

export const TOPICS = ['work', 'studies', 'travel', 'music', 'screen', 'sport', 'food', 'animals', 'family', 'nightlife', 'culture', 'games', 'nature', 'dreams'] as const;
export type TopicId = (typeof TOPICS)[number];

export const TOPIC_LABEL: Record<TopicId, string> = labels({
  work: 'topic.work',
  studies: 'topic.studies',
  travel: 'topic.travel',
  music: 'topic.music',
  screen: 'topic.screen',
  sport: 'topic.sport',
  food: 'topic.food',
  animals: 'topic.animals',
  family: 'topic.family',
  nightlife: 'topic.nightlife',
  culture: 'topic.culture',
  games: 'topic.games',
  nature: 'topic.nature',
  dreams: 'topic.dreams',
});

/** Word starts: "voyag" also finds "voyager", "voyages". */
const STEMS: Record<TopicId, string> = {
  work: "travail|taf |boulot|job |jobs|bureau|collègue|collegue|réunion|reunion|boss |patron|work |at work|office|meeting|coworker|career|carrière|carriere|client",
  studies: "études|etudes|la fac|en fac|fac |cours |partiel|exam |exams|examen|master|licence|école|ecole|université|universite|uni |class |classes|college|school|study|studies|thèse|stage |révis|revis",
  travel: "voyag|vacances|trip |trips|travel|vacation|holiday|avion|plane |flight|japon|japan|itali|espagn|spain|portugal|roadtrip|road trip|backpack|valise",
  music: "musique|music|concert|festival|chanson|song|album|playlist|spotify|groupe de musique|band |bands|rap |rappeur|jazz|rock |guitar|piano|chanter|chanteu|singing|singer",
  screen: "film|movie|série|serie |series|netflix|cinéma|cinema|ciné |anime |épisode|episode|disney|watched|watching|binge",
  sport: "sport|la salle|salle de sport|gym|foot |football|running|courir|run |yoga|escalade|grimp|climb|bloc |blocs|tennis|vélo|velo|bike|match|muscu|natation|swim|piscine|boxe|danse|dance",
  food: "manger|bouffe|resto|restaurant|cuisin|cook|recette|recipe|pizza|sushi|burger|dessert|food|eat |eating|brunch|vin |wine|bière|biere|beer|chocolat|pâtes|pates|ramen",
  animals: "chien|chat |chats |chiot|chaton|animal|animaux|dog |dogs|cat |cats |puppy|kitten|pet |pets ",
  family: "famille|family|parents|mère |mere |père |pere |maman|papa|mom |mum |dad |soeur|sœur|sister|brother|cousin|neveu|nièce|niece",
  nightlife: "soirée|soiree|teuf|fête |fete |party|bar |bars |boîte de nuit|en boîte|club |apéro|apero|drinks|bourré|hangover|gueule de bois",
  culture: "livre|books?|lire |lecture|reading|roman |romans|novel|expo |exposition|musée|musee|museum|peinture|painting|théâtre|theatre|theater",
  games: "jeu vidéo|jeux vidéo|jeux video|jeu video|gaming|gamer|video ?games?|console|switch|ps5|playstation|xbox|steam|zelda|mario|fortnite",
  nature: "rando|hike|hiking|montagne|mountain|plage|beach|mer |océan|ocean|nature|camping|forêt|foret|forest|lac |lake|ski |skier|skiing",
  dreams: "projet|rêve|rêver|reve |dream|futur|future|objectif|goal|un jour je|someday|ambition",
};

const RE: Record<TopicId, RegExp> = Object.fromEntries(
  TOPICS.map((id) => [id, new RegExp(`(?<![\\p{L}\\p{N}])(?:${STEMS[id]})`, 'iu')]),
) as Record<TopicId, RegExp>;

export function topicsIn(text: string): TopicId[] {
  // Punctuation becomes a space, so "taf." and "taf !" both end the word "taf".
  const p = ` ${plain(text).replace(/[^\p{L}\p{N}'\s-]/gu, ' ')} `.replace(/\s+/g, ' ');
  return TOPICS.filter((id) => RE[id].test(p));
}

export interface TopicStat {
  id: TopicId;
  label: string;
  /** Their messages on this topic. */
  count: number;
  /** Their engagement on it compared with their average: +0.4 is 40% more. */
  lift: number;
}

export interface TopicsReading {
  ready: boolean;
  hot: TopicStat[];
  cold: TopicStat[];
}

const MIN_THEIRS = 6;

export function analyzeTopics(input: Message[]): TopicsReading {
  const messages = [...input].filter((m) => m.text.trim()).sort((a, b) => a.at.localeCompare(b.at));
  const theirs = messages.filter((m) => m.from === 'them');
  if (theirs.length < MIN_THEIRS) return { ready: false, hot: [], cold: [] };
  const average = mean(theirs.map(perMessageEngagement)) || 0.01;

  const samples = new Map<TopicId, number[]>();
  messages.forEach((m, i) => {
    if (m.from !== 'them') return;
    // The topic of an answer is the one the user just raised, plus its own.
    const prev = messages[i - 1];
    const ids = new Set<TopicId>([...topicsIn(m.text), ...(prev?.from === 'me' ? topicsIn(prev.text) : [])]);
    const e = perMessageEngagement(m);
    ids.forEach((id) => samples.set(id, [...(samples.get(id) ?? []), e]));
  });

  const stats: TopicStat[] = [...samples.entries()]
    .filter(([, v]) => v.length >= 2)
    .map(([id, v]) => ({ id, label: TOPIC_LABEL[id], count: v.length, lift: mean(v) / average - 1 }));
  return {
    ready: true,
    hot: stats.filter((s) => s.lift >= 0.15).sort((a, b) => b.lift - a.lift).slice(0, 3),
    cold: stats.filter((s) => s.lift <= -0.15).sort((a, b) => a.lift - b.lift).slice(0, 3),
  };
}

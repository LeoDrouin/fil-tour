/**
 * The example person offered in onboarding and empty states, so a new user
 * can explore every feature before sharing anything real. Always labeled
 * "Example" in the UI and removable in one tap.
 */
import type { Memory, Message, TimelineEvent } from '@/domain/types';
import { makeId } from '@/utils/id';
import type { NewPerson } from './peopleStore';
import { getLanguage } from '@/i18n';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

type Line = [from: 'me' | 'them', minutesAgo: number, text: string];

const LINES_EN: Line[] = [
  ['me', 5 * 24 * 60 + 40, 'Okay I need to know: is the dog in your third photo yours or a very photogenic stranger?'],
  ['them', 5 * 24 * 60 + 12, 'Haha he’s mine! That’s Milo. He’s the real reason people swipe right'],
  ['me', 5 * 24 * 60 + 5, 'Honestly he carried the profile. What kind of dog is he?'],
  ['them', 5 * 24 * 60 - 20, 'A very dramatic cocker spaniel 😂 what about you, any pets or just good taste in dogs?'],
  ['me', 4 * 24 * 60 + 30, 'Just good taste for now. Your profile says architecture, are you studying or already building things?'],
  ['them', 4 * 24 * 60 + 5, 'Final year of my master’s! So mostly building models at 2am and drinking too much coffee'],
  ['them', 4 * 24 * 60 + 4, 'What do you do when you’re not asking strangers about their dogs?'],
  ['me', 3 * 24 * 60 + 50, 'I work in product design, so we’re basically cousins. Also I cook a lot, badly but enthusiastically'],
  ['them', 3 * 24 * 60 + 20, 'Badly but enthusiastically is the best way! What’s your signature dish?'],
  ['me', 2 * 24 * 60 + 60, 'A risotto that has made exactly one person cry. From joy, allegedly'],
  ['them', 2 * 24 * 60 + 25, 'Allegedly 😂 I’d need to verify that claim personally'],
  ['them', 2 * 24 * 60 + 24, 'I’m more of a sushi person though, I could eat it every day'],
  ['me', 26 * 60, 'Noted: risotto is on trial. Where’s the best sushi you’ve had here?'],
  ['them', 25 * 60, 'There’s a tiny place near the canal, only 10 seats. I go there after every deadline'],
  ['them', 24 * 60 + 55, 'I’m off to Lisbon next month for a studio trip so I’m trying to survive until then haha'],
  ['me', 3 * 60, 'Lisbon sounds amazing. You’ll come back with a sketchbook full of tiles'],
  ['them', 25, 'That’s literally the plan 😄 are you free this week or are you also drowning in work?'],
];

const LINES_FR: Line[] = [
  ['me', 5 * 24 * 60 + 40, 'Ok je dois savoir : le chien sur ta 3e photo, c’est le tien ou un inconnu très photogénique ?'],
  ['them', 5 * 24 * 60 + 12, 'Haha c’est le mien ! C’est Milo. C’est lui la vraie raison des likes'],
  ['me', 5 * 24 * 60 + 5, 'Honnêtement il porte le profil. C’est quelle race ?'],
  ['them', 5 * 24 * 60 - 20, 'Un cocker très dramatique 😂 et toi, des animaux ou juste bon goût en chiens ?'],
  ['me', 4 * 24 * 60 + 30, 'Juste bon goût pour l’instant. Ton profil dit archi, tu es encore en études ou tu construis déjà des trucs ?'],
  ['them', 4 * 24 * 60 + 5, 'Dernière année de master ! Donc surtout des maquettes à 2h du mat et beaucoup trop de café'],
  ['them', 4 * 24 * 60 + 4, 'Et toi tu fais quoi quand tu ne questionnes pas des inconnus sur leur chien ?'],
  ['me', 3 * 24 * 60 + 50, 'Je bosse en design produit, donc on est presque cousins. Et je cuisine beaucoup, mal mais avec enthousiasme'],
  ['them', 3 * 24 * 60 + 20, 'Mal mais avec enthousiasme, c’est la meilleure façon ! C’est quoi ton plat signature ?'],
  ['me', 2 * 24 * 60 + 60, 'Un risotto qui a fait pleurer exactement une personne. De joie, paraît-il'],
  ['them', 2 * 24 * 60 + 25, 'Paraît-il 😂 il faudrait que je vérifie ça moi-même'],
  ['them', 2 * 24 * 60 + 24, 'Mais je suis plutôt sushi, je pourrais en manger tous les jours'],
  ['me', 26 * 60, 'Noté : le risotto passe en jugement. C’est où les meilleurs sushis que tu aies mangés ici ?'],
  ['them', 25 * 60, 'Il y a un tout petit resto près du canal, 10 places seulement. J’y vais après chaque rendu'],
  ['them', 24 * 60 + 55, 'Je pars à Lisbonne le mois prochain pour un voyage d’atelier donc j’essaie de survivre jusque-là haha'],
  ['me', 3 * 60, 'Lisbonne, trop bien. Tu vas revenir avec un carnet plein d’azulejos'],
  ['them', 25, 'C’est littéralement le plan 😄 tu es libre cette semaine ou toi aussi tu croules sous le boulot ?'],
];

const FACTS = {
  en: [
    { text: 'Final year of an architecture master’s', category: 'work', important: false },
    { text: 'Has a cocker spaniel called Milo', category: 'people', important: true },
    { text: 'Loves sushi, favorite spot is a 10-seat place near the canal', category: 'food', important: true },
    { text: 'Going to Lisbon next month for a studio trip', category: 'plans', important: false },
  ],
  fr: [
    { text: 'En dernière année de master d’architecture', category: 'work', important: false },
    { text: 'A un cocker qui s’appelle Milo', category: 'people', important: true },
    { text: 'Adore les sushis, son resto préféré fait 10 places près du canal', category: 'food', important: true },
    { text: 'Part à Lisbonne le mois prochain pour un voyage d’atelier', category: 'plans', important: false },
  ],
} satisfies Record<'en' | 'fr', Pick<Memory, 'text' | 'category' | 'important'>[]>;

export function buildSamplePerson(now: Date = new Date()): NewPerson {
  const t = now.getTime();
  const fr = getLanguage() === 'fr';
  const messages: Message[] = (fr ? LINES_FR : LINES_EN).map(([from, minutesAgo, text]) => ({
    id: makeId('m'),
    from,
    text,
    at: new Date(t - minutesAgo * MIN).toISOString(),
    timeKnown: true,
    source: 'manual',
  }));
  const created = new Date(t - 6 * DAY).toISOString();
  const memories: Memory[] = FACTS[fr ? 'fr' : 'en'].map((m) => ({ ...m, id: makeId('mem'), source: 'ai', createdAt: created }));
  const events: TimelineEvent[] = [{ id: makeId('e'), kind: 'matched', title: fr ? 'Match sur Hinge' : 'Matched on Hinge', at: created }];
  return {
    name: 'Maya',
    source: 'hinge',
    channel: 'hinge',
    isSample: true,
    notes: fr ? 'Personne d’exemple : explore librement, puis retire-la depuis les Réglages ou son profil.' : 'Example person: explore freely, then remove it from Settings or her profile.',
    messages,
    memories,
    events,
    createdAt: created,
  };
}

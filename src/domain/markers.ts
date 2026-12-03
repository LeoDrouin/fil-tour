/**
 * Word markers read in messages, in French and English. Each one is a hint,
 * never a proof: the Radar weighs several of them before saying anything, and
 * always says "signals suggest".
 *
 * Accented letters are not "word" characters for \b, so the edges of a marker
 * are checked with Unicode lookarounds instead.
 */
import type { Message } from './types';
import { hasQuestion } from './text';

function words(body: string): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${body})(?![\\p{L}\\p{N}])`, 'iu');
}

/** Straight apostrophes and single spaces, so "t’es" and "t'es" read the same. */
export function plain(text: string): string {
  return text.replace(/[‘’`´]/g, "'").replace(/\s+/g, ' ');
}

/** Meeting up: a drink, dinner, this weekend… */
const MEETING = words(
  [
    "on se (?:voit|capte|retrouve|fait)",
    'se voir',
    'se rencontrer',
    'en vrai',
    "(?:boire|prendre|aller boire) (?:un|une|un petit) (?:verre|coup|café|cafe|bière|biere|apéro|apero)",
    'un verre',
    'un café',
    'un apéro',
    'un resto',
    'au resto',
    'dîner',
    'diner',
    'déjeuner',
    'dej',
    'ce week-?end',
    'samedi',
    'dimanche',
    'demain soir',
    'cette semaine',
    'dispo',
    'disponible',
    'libre (?:ce|cette|demain|samedi|dimanche|vendredi|jeudi)',
    'rendez-vous',
    'un date',
    'meet(?: up)?',
    'grab (?:a )?(?:drink|coffee|bite|dinner|lunch)',
    'drinks?',
    'dinner',
    'lunch',
    'this weekend',
    'are you free',
    'free (?:on|this|tomorrow|saturday|sunday|friday)',
    'hang ?out',
    'go out',
    'a date',
  ].join('|'),
);

/** Words that turn a mention of meeting into an invitation. */
const INVITE = words(
  ["ça te dit", 'ca te dit', 'tu veux', "on s'fait", 'on se fait', 'partant', 'partante', "let'?s", 'wanna', 'want to', 'how about', 'would you', 'shall we', 'down (?:for|to)'].join('|'),
);

const DECLINE = words(
  [
    'pas dispo',
    'pas libre',
    'on verra',
    'je sais pas trop',
    'je sais pas',
    'pas trop le temps',
    'pas le temps',
    'un autre jour',
    'une autre fois',
    'plus tard',
    "j'?(?:e )?(?:ne )?peux pas",
    'pas possible',
    'désolée?',
    'desolee?',
    'malheureusement',
    'pas ce week-?end',
    'je suis (?:pris|prise|overbooké|overbookée|débordé|débordée)',
    'busy',
    "can'?t",
    'cannot',
    'not free',
    'another time',
    'maybe later',
    "we'?ll see",
    'rain check',
    'not sure',
    'sorry',
  ].join('|'),
);

const ACCEPT = words(
  [
    'oui',
    'ouais',
    'carrément',
    'carrement',
    'grave',
    'avec plaisir',
    'volontiers',
    'trop bien',
    'ça marche',
    'ca marche',
    'parfait',
    "d'accord",
    'dac',
    'ok',
    'okay',
    'partant',
    'partante',
    'go',
    'yes',
    'yeah',
    'yep',
    'sure',
    'sounds (?:good|great|fun|perfect)',
    "i'?d love",
    'love to',
    "let'?s do it",
    'deal',
    'perfect',
    'absolutely',
  ].join('|'),
);

/** Talking to you like a friend. */
const FRIEND = words(
  [
    'mon pote',
    'ma pote',
    "t'es un pote",
    'en potes?',
    'frérot',
    'frerot',
    'frère',
    'frere',
    'bro',
    'buddy',
    'pal',
    'bestie',
    'meilleure? amie?',
    'best friend',
    'comme (?:un frère|une sœur|une soeur|un frere)',
    'like a (?:brother|sister)',
    "t'es (?:trop |tellement |vraiment )?(?:gentil|gentille)",
    "tu es (?:trop |tellement |vraiment )?(?:gentil|gentille)",
    "you'?re (?:so |really |such a )?(?:sweet|nice|kind)",
    "en tant qu'amie?",
    'as (?:a )?friends?',
    'just friends',
    "(?:juste|que) (?:amis|amies|potes)",
    "qu'(?:amis|amies|en amis)",
    'friend-?zone',
    'une vraie amie',
    'un vrai ami',
    'a good friend',
    'great friend',
  ].join('|'),
);

/** Someone else in their love life. */
const THIRD_PARTY = words(
  [
    'mon crush',
    'my crush',
    'mon copain',
    'ma copine',
    'mon mec',
    'ma meuf',
    'my (?:boyfriend|girlfriend|bf|gf|partner)',
    "je vois quelqu'un",
    "je fréquente quelqu'un",
    "i'?m seeing someone",
    "il y a quelqu'un",
    'someone i like',
    'un date avec',
    'a date with',
    "j'ai rencontré quelqu'un",
    'i met someone',
  ].join('|'),
);

const EX = words(['mon ex', 'ma ex', 'my ex', "l'ex"].join('|'));

/** Clearly romantic words, beyond light flirting. */
const ROMANCE = words(
  [
    'tu me manques',
    'miss you',
    "j'ai hâte de te voir",
    "j'ai trop hâte",
    "can'?t wait to see you",
    "t'es (?:trop |tellement |vraiment )?(?:beau|belle|mignon|mignonne|canon|sexy|craquant|craquante|charmant|charmante)",
    "tu es (?:trop |tellement |vraiment )?(?:beau|belle|mignon|mignonne|canon|sexy|craquant|craquante|charmant|charmante)",
    "you'?re (?:so |really )?(?:cute|hot|beautiful|gorgeous|handsome|sexy)",
    'bisous?',
    'kiss(?:es)?',
    'je pense à toi',
    'thinking (?:of|about) you',
    'tu me plais',
    'i like you',
    "j'aime bien te parler",
    'beaux yeux',
    'ton sourire',
    'your smile',
  ].join('|'),
);
const ROMANCE_EMOJI = /😘|😍|🥰|😻|❤️|❤|💕|💖|💘|💋|😏|😉/u;

/** Very strong words, very early. */
const LOVE_BOMB = words(
  [
    "je t'aime",
    'i love you',
    'love you',
    'âme sœur',
    'ame soeur',
    'âme soeur',
    'soul ?mate',
    'jamais ressenti',
    'never felt (?:this|like this)',
    "l'homme de ma vie",
    'la femme de ma vie',
    'on se marie',
    'épouse-moi',
    'marry (?:me|you)',
    'mon amour',
    'my love',
    'je suis (?:fou|folle) de toi',
    'crazy about you',
    'faits? l\'un pour l\'autre',
    'made for each other',
  ].join('|'),
);

/** Asking for money: the classic scam. */
const MONEY = words(
  [
    'prête[- ]moi',
    'prete[- ]moi',
    "prêter de l'argent",
    "envoie[- ]moi (?:de l'argent|des sous|\\d+)",
    'fais[- ]moi un virement',
    'western union',
    'cartes? cadeaux?',
    'gift ?cards?',
    'lend me',
    'send me (?:money|\\$?\\d+)',
    'wire me',
    'cash ?app',
    'venmo',
    'ton iban',
    'your (?:iban|bank details)',
    'investir dans (?:la )?crypto',
    'invest in crypto',
  ].join('|'),
);

/** Pushing for photos or for answers. */
const PRESSURE = words(
  [
    'nudes?',
    'send (?:me )?(?:some )?(?:pics?|photos?)',
    'envoie[- ]moi (?:une |des )?photos?',
    'photo de toi en',
    'pourquoi tu (?:me )?réponds pas',
    'pourquoi tu (?:me )?reponds pas',
    "why (?:aren'?t|don'?t|won'?t) you (?:answer|reply|respond)",
    "t'es où là",
  ].join('|'),
);

const test = (re: RegExp, text: string) => re.test(plain(text));

export const isMeeting = (text: string) => test(MEETING, text);
export const isDecline = (text: string) => test(DECLINE, text);
export const isAccept = (text: string) => test(ACCEPT, text);
export const isFriendly = (text: string) => test(FRIEND, text);
export const isThirdParty = (text: string) => test(THIRD_PARTY, text);
export const mentionsEx = (text: string) => test(EX, text);
export const isRomantic = (text: string) => test(ROMANCE, text) || ROMANCE_EMOJI.test(text);
export const isLoveBomb = (text: string) => test(LOVE_BOMB, text);
export const asksMoney = (text: string) => test(MONEY, text);
export const isPressure = (text: string) => test(PRESSURE, text);

/** An invitation to meet: a meeting word, asked or offered. */
export function isProposal(text: string): boolean {
  return isMeeting(text) && (hasQuestion(text) || test(INVITE, text));
}

export interface DateAsk {
  /** The invitation. */
  ask: Message;
  /** Their first answer to it, if any yet. */
  answer: Message | null;
  outcome: 'accepted' | 'dodged' | 'pending' | 'unclear';
}

/**
 * Every time the user suggested meeting, and how the other person answered:
 * a "no" with no other day offered counts as dodged; a "yes", or a day of
 * their own, as accepted.
 */
export function dateAsks(messages: Message[]): DateAsk[] {
  const out: DateAsk[] = [];
  messages.forEach((m, i) => {
    if (m.from !== 'me' || !isProposal(m.text)) return;
    // Two invitations in a row are one ask.
    const prev = out[out.length - 1];
    if (prev && prev.answer === null && messages.slice(messages.indexOf(prev.ask) + 1, i).every((x) => x.from === 'me')) return;
    const answer = messages.slice(i + 1).find((x) => x.from === 'them') ?? null;
    let outcome: DateAsk['outcome'] = 'pending';
    if (answer) {
      const declined = isDecline(answer.text);
      const accepted = isAccept(answer.text);
      const counter = isProposal(answer.text);
      if (counter || (accepted && !declined)) outcome = 'accepted';
      else if (declined) outcome = 'dodged';
      else outcome = 'unclear';
    }
    out.push({ ask: m, answer, outcome });
  });
  return out;
}

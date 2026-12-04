/**
 * One valid request per AI task, as the app sends them: for tests that must
 * go through the route's validation (plan gates, quota) without calling Claude.
 */
const style = { humor: 0.5, flirt: 0.5, directness: 0.5, length: 'short', emoji: 'light', tone: 'warm', favoriteStyle: null, worksBest: null, objective: 'relationship', language: 'fr' } as const;
const person = { name: 'Camille', stage: 'Warming up', channel: 'iMessage', memories: ['Infirmière'], notes: '' };
/** A valid image as the route accepts it (not a real picture: Claude is never called with it). */
const image = { mediaType: 'image/jpeg', data: 'AAAAAAAAAAAAAAAAAAAAAAAA' } as const;
const transcript = [
  { from: 'them', text: 'Tu fais quoi ce soir ?' },
  { from: 'me', text: 'Rien de prévu, et toi ?' },
];

export const SAMPLE_AI_REQUESTS = {
  analyze: { task: 'analyze', images: [], transcript, person, style },
  replies: { task: 'replies', purpose: 'reply', transcript, person: null, style, intensity: 0.5, modifiers: [], instruction: '', avoid: [] },
  openers: { task: 'openers', images: [], profileText: 'Sam, 31. Climbs on weekends.', context: '', style, avoid: [] },
  transform: { task: 'transform', text: 'salut ça va ?', transforms: ['warmer'], transcript: [], person: null, style },
  profileReview: { task: 'profileReview', images: [], bio: 'Architecte à Lyon, fan de Miyazaki.', prompts: '', style },
  dateIdeas: { task: 'dateIdeas', person, transcript, city: 'Paris', vibe: '', budget: 'medium', style },
  debrief: { task: 'debrief', person, date: { activity: 'Cinéma', place: 'MK2', vibe: 5, again: 'yes', notes: '' }, transcript, style },
  ask: { task: 'ask', question: 'Je lui écris en premier ?', history: [], person: null, style },
  decode: { task: 'decode', message: 'haha on verra', context: '', transcript, person, style },
  friendzone: { task: 'friendzone', transcript, person, radar: { verdict: 'ambiguous', score: 48, clues: ['Camille t’appelle « mon pote »'] }, dates: [], context: '', style },
  compatibility: { task: 'compatibility', transcript, person, aboutMe: 'Je veux du sérieux', dates: [], style },
  photoRank: { task: 'photoRank', images: [image, image], app: 'Hinge', style },
  practice: { task: 'practice', persona: 'shy', goal: 'keep_going', history: [{ from: 'me', text: 'Salut ! Ta photo au ski m’a fait rire' }], style },
} as const;

export type SampleTask = keyof typeof SAMPLE_AI_REQUESTS;
export const SAMPLE_TASKS = Object.keys(SAMPLE_AI_REQUESTS) as SampleTask[];

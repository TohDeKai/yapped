// Which brand mascot fronts each slide, and the slide colour that goes with it.
// Mapping follows the brand board (one mascot per stat family).

export type Mascot =
  | 'yappy' | 'kopi' | 'owl' | 'tick' | 'sloth' | 'durian' | 'gremlin'
  | 'uncle' | 'ghost' | 'calendar' | 'chilli' | 'prata';

export type Theme = 'mint' | 'blue' | 'pink' | 'kaya' | 'chilli' | 'purple' | 'midnight';

export const MASCOT_THEME: Record<Mascot, Theme> = {
  yappy: 'mint',
  kopi: 'blue',
  owl: 'purple',
  tick: 'midnight',
  sloth: 'mint',
  durian: 'pink',
  gremlin: 'pink',
  uncle: 'kaya',
  ghost: 'purple',
  calendar: 'chilli',
  chilli: 'kaya',
  prata: 'blue',
};

export const SLIDE_MASCOT: Record<string, Mascot> = {
  intro: 'yappy',
  yapper: 'yappy',
  finale: 'yappy',
  vocab: 'kopi',
  'night-owl': 'owl',
  'reply-speed': 'tick',
  'first-texter': 'tick',
  questions: 'tick',
  threader: 'tick',
  'left-on-read': 'sloth',
  'dry-texter': 'sloth',
  'laugh-meter': 'durian',
  stickers: 'gremlin',
  forwards: 'gremlin',
  photos: 'gremlin',
  'voice-notes': 'uncle',
  'video-notes': 'uncle',
  calls: 'uncle',
  'cold-war': 'ghost',
  perfectionist: 'ghost',
  streak: 'calendar',
  'peak-month': 'calendar',
  weekday: 'calendar',
  'chaos-day': 'calendar',
  'caps-lock': 'chilli',
  singlish: 'chilli',
  love: 'prata',
  sorry: 'prata',
  goodnight: 'prata',
  reactions: 'prata',
  signature: 'kopi',
  logistics: 'kopi',
  essayist: 'kopi',
  'double-texter': 'kopi',
  yoy: 'yappy', // swapped per verdict
  'reply-then-now': 'sloth',
  'who-drifted': 'ghost',
  'day-one': 'calendar',
  'always-there': 'tick',
  comeback: 'yappy',
  'goodnight-streak': 'prata',
  'best-day': 'durian',
  simp: 'chilli',
  'convo-killer': 'ghost',
  'seen-zoned': 'sloth',
  'effort-gap': 'kopi',
  'ghost-month': 'ghost',
  'one-sided-gn': 'owl',
};

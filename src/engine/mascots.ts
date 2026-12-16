// Which brand mascot fronts each slide, and the slide colour that goes with it.
// Mapping follows the brand board (one mascot per stat family).

export type Mascot =
  | 'yappy'
  | 'kopi'
  | 'owl'
  | 'tick'
  | 'sloth'
  | 'durian'
  | 'gremlin'
  | 'uncle'
  | 'ghost'
  | 'calendar'
  | 'chilli'
  | 'prata'
  | 'pottymouth'
  | 'book'
  | 'magnet'
  | 'ice'
  | 'stonks'
  | 'crash';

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
  pottymouth: 'kaya',
  book: 'pink',
  magnet: 'pink',
  ice: 'midnight',
  stonks: 'midnight',
  crash: 'kaya',
};

export const SLIDE_MASCOT: Record<string, Mascot> = {
  intro: 'yappy',
  yapper: 'yappy',
  finale: 'yappy',
  vocab: 'book',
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
  pottymouth: 'pottymouth',
  love: 'prata',
  sorry: 'prata',
  goodnight: 'prata',
  reactions: 'prata',
  signature: 'book',
  logistics: 'kopi',
  essayist: 'book',
  'double-texter': 'kopi',
  yoy: 'yappy', // swapped per verdict: magnet (closer), yappy (same), ice (apart)
  'what-changed': 'stonks', // crash when the score is down
  'reply-then-now': 'crash',
  'who-drifted': 'crash',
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
  'g-intro': 'yappy',
  'g-yappers': 'yappy',
  'g-vocab': 'book',
  'g-finale': 'yappy',
  'g-you': 'yappy',
  'g-lurker': 'ghost',
  'g-reviver': 'tick',
  'g-killer': 'ghost',
  'g-main-character': 'chilli',
  'g-ignored': 'sloth',
  'g-duo': 'prata',
  'g-hype': 'prata',
  'g-audience': 'durian',
  'g-laughs': 'durian',
  'g-night': 'owl',
  'g-stickers': 'gremlin',
  'g-voice': 'uncle',
  'g-photos': 'gremlin',
  'g-forwards': 'gremlin',
  'g-singlish': 'chilli',
  'g-pottymouth': 'pottymouth',
  'g-planning': 'kopi',
  'g-calls': 'uncle',
  'g-renamed': 'chilli',
  'g-pins': 'kopi',
  'g-comings': 'ghost',
  'g-dead': 'ghost',
  'g-peak-month': 'calendar',
  'g-chaos-day': 'calendar',
  'g-streak': 'calendar',
  'g-yoy': 'yappy', // swapped per verdict, like yoy
  'g-what-changed': 'stonks',
  'g-mia': 'crash',
  'g-rising': 'stonks',
};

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
  | 'crash'
  | 'jiangshi'
  | 'micdrop'
  | 'mrt'
  | 'chick'
  | 'ondeh'
  | 'selfie'
  | 'trophy';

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
  jiangshi: 'pink',
  micdrop: 'mint',
  mrt: 'kaya',
  chick: 'blue',
  ondeh: 'pink',
  selfie: 'mint',
  trophy: 'purple',
};

export const SLIDE_MASCOT: Record<string, Mascot> = {
  intro: 'yappy',
  yapper: 'yappy',
  finale: 'yappy',
  vocab: 'book',
  'night-owl': 'owl',
  'reply-speed': 'tick',
  'first-texter': 'tick',
  'left-on-read': 'sloth',
  'dry-texter': 'sloth',
  'laugh-meter': 'durian',
  stickers: 'gremlin',
  photos: 'gremlin',
  'voice-notes': 'uncle',
  calls: 'uncle',
  'cold-war': 'ghost',
  perfectionist: 'ghost',
  streak: 'calendar',
  'peak-month': 'calendar',
  'chaos-day': 'calendar',
  'caps-lock': 'chilli',
  singlish: 'chilli',
  pottymouth: 'pottymouth',
  love: 'prata',
  sorry: 'prata',
  goodnight: 'prata',
  reactions: 'prata',
  logistics: 'kopi',
  essayist: 'book',
  'double-texter': 'kopi',
  yoy: 'yappy', // swapped per verdict: magnet (closer), yappy (same), ice (apart)
  'what-changed': 'stonks', // crash when the score is down
  'reply-then-now': 'crash',
  'who-drifted': 'crash',
  'day-one': 'calendar',
  simp: 'chilli',
  'convo-killer': 'micdrop',
  'seen-zoned': 'sloth',
  'ghost-month': 'ghost',
  'one-sided-gn': 'owl',
  'fake-goodnight': 'owl',
  reaching: 'mrt',
  makan: 'chick',
  'warm-up': 'chick',
  'g-warm-up': 'chick',
  '3am-essay': 'book',
  birthday: 'ondeh',
  'me-me-me': 'selfie',
  necromancer: 'jiangshi',
  'meme-lord': 'trophy',
  'g-intro': 'yappy',
  'g-yappers': 'yappy',
  'g-vocab': 'book',
  'g-finale': 'yappy',
  'g-lurker': 'ghost',
  'g-reviver': 'tick',
  'g-killer': 'micdrop',
  'g-main-character': 'selfie',
  'g-ignored': 'sloth',
  'g-duo': 'prata',
  'g-hype': 'prata',
  'g-laughs': 'durian',
  'g-night': 'owl',
  'g-stickers': 'gremlin',
  'g-voice': 'uncle',
  'g-singlish': 'chilli',
  'g-pottymouth': 'pottymouth',
  'g-planning': 'kopi',
  'g-calls': 'uncle',
  'g-renamed': 'chilli',
  'g-comings': 'ghost',
  'g-dead': 'ghost',
  'g-peak-month': 'calendar',
  'g-chaos-day': 'calendar',
  'g-streak': 'calendar',
  'g-yoy': 'yappy', // swapped per verdict, like yoy
  'g-what-changed': 'stonks',
  'g-mia': 'crash',
  'g-rising': 'stonks',
  'g-late': 'mrt',
  'g-tagged': 'magnet',
  'g-fame': 'trophy',
  'g-necromancer': 'jiangshi',
};

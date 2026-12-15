// Small text helpers: tokenising, laughs, emojis, Singlish, and a filter that
// keeps private-looking messages (IDs, passports, phone numbers...) off slides.

const EMOJI = /\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic})*/gu;

export function emojisIn(text: string): string[] {
  return text.match(EMOJI) ?? [];
}

export function words(text: string): string[] {
  return (text.toLowerCase().replace(/[’']/g, '').match(/[\p{L}\p{N}]+/gu) ?? []).filter(
    (w) => w.length > 0,
  );
}

// HAHA, HAHAHS, GAHAHAHA, HAHAH, hehe, LOL, lmao, wkwk...
const LAUGH_TOKEN =
  /^(?:[gb]?a?(?:h+a+){2,}[hsa]*|a?(?:h+a+)h+s?|(?:h+e+){2,}h*|l+o+l+[sz]?|lm+f?a+o+|rofl|wk(?:wk)+|xd+|kek+)$/i;
const LAUGH_EMOJI = /[😂🤣😆😹]/u;

/** Laughs in a message, as their raw tokens (so we can measure laugh length). */
export function laughsIn(text: string): string[] {
  const out = text.split(/\s+/).filter((t) => LAUGH_TOKEN.test(t.replace(/[^\p{L}]/gu, '')));
  const em = text.match(new RegExp(LAUGH_EMOJI, 'gu'));
  return em ? out.concat(em) : out;
}

export function isLaughOnly(text: string): boolean {
  const toks = text.trim().split(/\s+/).filter(Boolean);
  return toks.length > 0 && toks.every((t) => LAUGH_TOKEN.test(t.replace(/[^\p{L}]/gu, '')) || LAUGH_EMOJI.test(t));
}

export const SINGLISH = new Set([
  'lah', 'la', 'leh', 'lor', 'liao', 'alr', 'sia', 'siao', 'meh', 'hor', 'mah', 'ah', 'uh', 'bah',
  'walao', 'wah', 'shiok', 'paiseh', 'jialat', 'oso', 'cmi', 'sian', 'kiasu', 'kena', 'abit',
  'den', 'onz', 'bojio', 'gg',
]);

export const DRY_REPLIES = new Set([
  'ok', 'okay', 'k', 'kk', 'okie', 'oki', 'okk', 'okkk', 'okok', 'ya', 'yaa', 'ye', 'yea', 'yeah',
  'nice', 'ic', 'oh', 'o', 'hmm', 'mhm', 'cool', 'sure', 'noted', 'ok g', 'ok la', 'okay la',
]);

export const STOPWORDS = new Set(
  (
    'a an the and or but if so to of in on at for with from by is are was were be been am im i me my ' +
    'you u your ur yours we us our they them their he him his she her it its this that these those ' +
    'do does did dont didnt doesnt not no yes ya ye yea yeah ok okay k what when where who why how ' +
    'can could will would should shall just js also then than there here have has had having get got ' +
    'go going gonna wanna wna gna like lol haha hahaha oh ah uh eh as about up down out into over ' +
    'all any some more most very too much many one two its its thats whats theres ill youre were ' +
    'r n w ltr alr la lah leh lor liao sia meh hor mah oso abit den bah idk idt ig tho thats'
  ).split(' '),
);

/** Message might contain personal data; never quote it on a slide. */
export function looksSensitive(text: string): boolean {
  return (
    /\b[A-Z]\d{7}[A-Z]\b/i.test(text) || // passport / NRIC style
    /\d[\d\s-]{7,}\d/.test(text) || // phone, card, account numbers
    /[\w.+-]+@[\w-]+\.[\w.]+/.test(text) || // emails
    /\b(passport|nric|ic no|dob|date of birth|password|passcode|pin|otp|address|bank|acc(?:ount)? no|cvv)\b/i.test(
      text,
    ) ||
    /https?:\/\//i.test(text)
  );
}

/** Something we'd happily quote on a slide. */
export function quotable(text: string, maxLen = 140): boolean {
  const t = text.trim();
  return t.length > 0 && t.length <= maxLen && !looksSensitive(t);
}

export function editDistance(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
}

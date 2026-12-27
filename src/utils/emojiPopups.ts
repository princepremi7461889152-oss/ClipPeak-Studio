export interface KeywordEmojiMatch {
  emoji: string;
  keyword: string;
}

const KEYWORD_EMOJI_RULES: Array<{ pattern: RegExp; emoji: string; label: string }> = [
  { pattern: /\b(money|paisa|paise|cash|dollar|dollars|crore|lakh|revenue|profit|rich|million|billion|income|salary|earn|kamai)\b/i, emoji: '💰', label: 'money' },
  { pattern: /\b(fire|lit|viral|insane|crazy|banger|boom|explode|exploding|dhamaka|zabardast|khatarnak|wild)\b/i, emoji: '🔥', label: 'fire' },
  { pattern: /\b(stop|wait|ruko|pause|freeze|dont|don't|never|mat|alert|warning|danger|mistake|galti|scam)\b/i, emoji: '⚠️', label: 'warning' },
  { pattern: /\b(secret|hack|trick|tip|raaz|hidden|cheat|reveal|truth|sach)\b/i, emoji: '🤫', label: 'secret' },
  { pattern: /\b(win|won|winner|jeet|success|record|champion|goal|number one|#1|top|best)\b/i, emoji: '🏆', label: 'win' },
  { pattern: /\b(grow|growth|rocket|skyrocket|scale|boost|fast|speed|tezi|10x|100x|hike|peak|viral)\b/i, emoji: '🚀', label: 'growth' },
  { pattern: /\b(love|pyar|dil|heart|amazing|awesome|beautiful|favorite|favourite)\b/i, emoji: '❤️', label: 'love' },
  { pattern: /\b(idea|brain|mind|smart|genius|think|soch|learn|study|ai|future|tech)\b/i, emoji: '💡', label: 'idea' },
  { pattern: /\b(time|clock|minute|minutes|second|seconds|hour|hours|waqt|samay|deadline|today|now)\b/i, emoji: '⏱️', label: 'time' },
  { pattern: /\b(shock|shocked|omg|wow|unbelievable|mindblown|crazy|surprised|hairan|wtf)\b/i, emoji: '🤯', label: 'shock' },
  { pattern: /\b(funny|laugh|haha|lol|joke|comedy|hasna|hilarious)\b/i, emoji: '😂', label: 'laugh' },
  { pattern: /\b(question|why|how|kaise|kyu|kyun|what|kya)\b/i, emoji: '❓', label: 'question' },
  { pattern: /\b(100|hundred|perfect|agree|exactly|facts|bilkul|pakka|true)\b/i, emoji: '💯', label: 'facts' },
  { pattern: /\b(watch|look|dekho|check|eyes|see|notice|focus)\b/i, emoji: '👀', label: 'look' },
  { pattern: /\b(music|song|beat|audio|voice|sound|podcast|mic)\b/i, emoji: '🎙️', label: 'audio' },
  { pattern: /\b(camera|video|film|clip|edit|reels|shorts|youtube)\b/i, emoji: '🎬', label: 'video' },
  { pattern: /\b(game|gaming|clutch|rank|kill|pro|esports|stream|live)\b/i, emoji: '🎮', label: 'gaming' },
  { pattern: /\b(food|eat|taste|tasty|khana|recipe|cook|chef|spicy)\b/i, emoji: '🍽️', label: 'food' },
  { pattern: /\b(travel|trip|flight|world|country|city|india|dubai|usa)\b/i, emoji: '✈️', label: 'travel' },
  { pattern: /\b(gym|workout|fitness|muscle|health|body|strong|power)\b/i, emoji: '💪', label: 'power' },
  { pattern: /\b(free|bonus|gift|offer|deal|discount|muft)\b/i, emoji: '🎁', label: 'free' },
  { pattern: /\b(star|celebrity|famous|hero|legend|king|queen|goat)\b/i, emoji: '⭐', label: 'star' },
  { pattern: /\b(sad|cry|rona|lost|fail|failed|broken|hard|difficult)\b/i, emoji: '💔', label: 'sad' },
  { pattern: /\b(clap|congrats|proud|salute|respect|shabash)\b/i, emoji: '👏', label: 'applause' },
  { pattern: /\b(chart|stock|crypto|bitcoin|invest|market|trading|graph)\b/i, emoji: '📈', label: 'chart' },
  { pattern: /\b(lock|safe|secure|private|password|key)\b/i, emoji: '🔒', label: 'secure' },
  { pattern: /\b(phone|mobile|app|download|link|subscribe|follow)\b/i, emoji: '📲', label: 'app' },
  { pattern: /\b(energy|electric|instant|thunder|power)\b/i, emoji: '⚡', label: 'energy' },
];

export function matchKeywordEmoji(text: string): KeywordEmojiMatch | null {
  if (!text) return null;
  for (const rule of KEYWORD_EMOJI_RULES) {
    const m = text.match(rule.pattern);
    if (m?.[0]) {
      return { emoji: rule.emoji, keyword: m[0] };
    }
  }
  return null;
}

// ─── CHAT REQUEST ROUTING ──────────────────────────────────────────
// Decides whether a chat message is about the user's OWN data
// ('board'), clearly asks for outside-world information ('search'),
// or is ordinary conversation ('chat' — the model decides, and may
// still emit a web_search action itself).
//
// Why this exists (Dec 14, 2026 bug): ChatView used to run the raw
// message through broad keyword regexes (any "today", "top", "best",
// "find", "current"…) and fabricate a web_search action. The "Daily
// focus" quick action — "What should I focus on today? Pick my top
// 3." — matched "today" and "top", got routed to web search, and on
// plans without search the model's board-based answer was thrown
// away and replaced with a paywall upsell. Board questions must NEVER
// search and NEVER paywall; search is only for genuine
// external-information requests.

export type ChatRequestKind = 'board' | 'search' | 'chat'

// Requests about the user's own life/data. Answered from app state
// (board, journal, habits, people, goals, plan) — never web search.
const BOARD_PATTERNS: RegExp[] = [
  // Focus & prioritization
  /what should i (focus|do|work on|start with|prioriti[sz]e)/,
  /\b(focus|prioriti[sz]e|priorities)\b[^.?!]{0,40}\b(today|tonight|this morning|this afternoon|this week)\b/,
  /pick my top/,
  /\btop\s*\d*\s*(tasks?|things|priorities|items)\b/,
  /most important (task|thing|things)/,
  /what('s| is) my (focus|priority|priorities)/,
  // Board contents & schedule
  /what('s| is) (on|in) (my|the) (plate|board|list|agenda|schedule)/,
  /on my (board|plate|agenda|schedule|list)\b/,
  /what do i have (today|tomorrow|tonight|this week|going on|scheduled|due)/,
  /what('s| is) (due|overdue)\b/,
  /\bdue (today|tomorrow|this week)\b/,
  /show me my\b/,
  /\bmy (tasks|board|journal|habits|goals|people|schedule|to-?do list)\b/,
  /\bmy (grocery|shopping) list\b/,
  /(add|put) .{0,40}\b(to|on) my (grocery |shopping )?list\b/,
  /plan my (day|morning|afternoon|evening|week)\b/,
  // Coaching / check-ins about their own progress
  /how am i doing/,
  /how (was|did) my (day|week)/,
  // Journal
  /(read|scan|check|review|look at) my journal/,
  /my journal (entries|entry)/,
  // People & life events
  /upcoming (birthdays|anniversaries|events)/,
  /(birthdays|anniversaries|events) (are )?(coming|upcoming)/,
  // Plan / subscription questions
  /what (plan|tier) am i/,
  /\bmy (plan|subscription|tier)\b/,
  /am i on the (free|paid)/,
]

// Genuine external-information requests. Deliberately tight: a bare
// "today", "top", "best", "find", or "buy" is NOT enough — those
// words appear constantly in board and life questions.
const SEARCH_PATTERNS: RegExp[] = [
  // Explicit search asks
  /\bsearch (for|up|online|the web|google)\b/,
  /\blook (it|this|that|them|him|her)?\s?up\b/,
  /\bgoogle (it|this|that|for)\b/,
  /\bfind me (a|an|the|some)\b/,
  // News & current events ("news" is the trigger, never bare "today")
  /\bnews\b/,
  /\bheadlines\b/,
  /current events/,
  /what('s| is) happening (in|with|at)\b/,
  // Weather, markets, sports
  /\bweather\b/,
  /\b(stock|share) price\b/,
  /who won\b/,
  /\b(game|match) (score|last night)\b/,
  /\bscore of the\b/,
  // Prices & shopping with real purchase intent
  /how much (does|do|is|would) .{1,40}\bcost\b/,
  /\bprice of\b/,
  /\bcost of\b/,
  /where can i (buy|get|find|order)\b/,
  /\b(best price|cheapest|deals? on|discounts? (for|on)|coupon)\b/,
  // Places & local services
  /\bnear (me|by)\b/,
  /\bnearby\b/,
  /\b(restaurants?|hotels?|flights?|coffee shops?|cafes?|stores?|shops?|gyms?|pharmac(y|ies)|gas stations?)\b[^.?!]{0,30}\b(near|in|around|open|best)\b/,
  /\bflights? to\b/,
  /\bhotels? in\b/,
  // Product/place recommendations & comparisons (external things)
  /\b(best|top[- ]rated|highest rated)\b[^.?!]{0,40}\b(restaurants?|hotels?|blenders?|shoes?|phones?|laptops?|tvs?|cars?|gifts?|products?|brands?|apps?|services?|mattress|headphones|watches|coffee|wine|books?|movies?)\b/,
  /\brecommend (a|an|some|me)\b/,
  /\bcompare\b[^.?!]{0,40}\b(vs\.?|versus|or)\b/,
  /\breviews? (of|for)\b/,
]

export function classifyChatRequest(rawMessage: string): ChatRequestKind {
  const t = rawMessage.toLowerCase().trim()
  if (!t) return 'chat'
  // Board wins over search: a question about the user's own data is
  // answered from that data even if it contains a search-y word
  // ("what's the best thing on my board today?").
  if (BOARD_PATTERNS.some(r => r.test(t))) return 'board'
  if (SEARCH_PATTERNS.some(r => r.test(t))) return 'search'
  return 'chat'
}

// Strip polite prefixes to form a search query from the raw message.
export function buildSearchQuery(message: string): string {
  return message
    .replace(/^(can you |please |could you |help me |i want to |i need to |i'd like to )/i, '')
    .trim()
}

// True when the model's message is ONLY a search announcement
// ("Let me search for that! 🔍") with no real answer in it. Used when
// search turns out to be unavailable (plan or daily limit): a bare
// preamble must be regenerated into a real answer instead of shown.
export function isSearchPreamble(message: string): boolean {
  const m = (message || '').trim()
  if (!m || m.length > 140) return false
  return /let me (search|check|look|find)|i('| wi)ll (search|check|look)|^searching\b|looking (that|it|this) up|one moment/i.test(m)
}

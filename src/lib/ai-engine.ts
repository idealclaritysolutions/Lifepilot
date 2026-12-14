import type { LifeItem, AppState } from '@/App'
import { apiBase } from '@/lib/api-base'

export function uid(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
}

// ─── ACTION TYPES ──────────────────────────────────────────────────

export interface AIAction {
  type: 'add_item' | 'update_item' | 'complete_item' | 'remove_item' | 'snooze_item' | 'add_multiple_items' | 'clear_completed' | 'add_person' | 'update_person' | 'remove_person' | 'add_event_to_person' | 'set_timer' | 'add_to_shared_list' | 'create_shared_list' | 'web_search' | 'add_habit' | 'complete_habit' | 'remove_habit' | 'update_habit' | 'add_journal' | 'delete_journal' | 'set_eisenhower' | 'add_goal' | 'update_goal' | 'remove_goal' | 'add_task_to_goal' | 'add_habit_to_goal' | 'link_task_to_goal' | 'link_habit_to_goal' | 'complete_goal' | 'google_create_event' | 'google_check_calendar' | 'google_check_email'
  payload: any
}

export interface AIResponse {
  message: string
  actions: AIAction[]
  stopReason?: string
}

// ─── CATEGORY DETECTION ────────────────────────────────────────────

export function detectCategory(text: string): LifeItem['category'] {
  const t = text.toLowerCase()
  // Grocery list detection — items to buy at the store
  if (/grocery|groceries|grocery list|supermarket|whole foods|trader joe|aldi|kroger|publix/.test(t)) return 'grocery'
  if (/\b(buy|get|pick up|grab|need)\b.*(milk|eggs|bread|chicken|beef|fruit|vegetables|cheese|butter|rice|pasta|cereal|juice|water|yogurt|produce|snack|chips|frozen|canned)/.test(t)) return 'grocery'
  if (/dinner|lunch|breakfast|cook|recipe|meal|eat |food |fridge|chicken breast|salad|ingredients|prep/.test(t)) return 'meal'
  if (/gym|workout|exercise|supplement|vitamin|water intake|walk|run |medic|doctor|dentist|health|sleep|weight|pill|hydrat|stretch|yoga|meds|medication/.test(t)) return 'health'
  if (/bill|pay |money|bank|credit|insurance|subscription|budget|rent|mortgage|tax|price|cost|spend|save |invest/.test(t)) return 'finance'
  if (/clean|fix|repair|filter|mow|laundry|organize|declutter|house|home|plumb|hvac|maintenance|garage|trash|dishes/.test(t)) return 'home'
  if (/kid|child|school|permission|pickup|daycare|parent|family|spouse|partner|birthday|gift|anniversary|mom |dad /.test(t)) return 'family'
  if (/buy |shop|return|order|pickup|store|amazon|target|walmart|errand|appointment|schedule|book |renew/.test(t)) return 'errand'
  return 'general'
}

export const CATEGORY_CONFIG: Record<LifeItem['category'], { label: string; emoji: string; color: string }> = {
  meal: { label: 'Meals', emoji: '🍳', color: 'bg-amber-50 text-amber-700 border-amber-200' },
  grocery: { label: 'Grocery List', emoji: '🛒', color: 'bg-lime-50 text-lime-700 border-lime-200' },
  health: { label: 'Health', emoji: '💪', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  finance: { label: 'Money', emoji: '💰', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  home: { label: 'Home', emoji: '🏠', color: 'bg-purple-50 text-purple-700 border-purple-200' },
  family: { label: 'Family', emoji: '👨‍👩‍👧', color: 'bg-pink-50 text-pink-700 border-pink-200' },
  errand: { label: 'Errands', emoji: '🛍️', color: 'bg-orange-50 text-orange-700 border-orange-200' },
  general: { label: 'General', emoji: '📋', color: 'bg-stone-50 text-stone-700 border-stone-200' },
}

// ─── OVERDUE & NUDGE SYSTEM ────────────────────────────────────────

export function getOverdueStatus(item: LifeItem): { isOverdue: boolean; overdueLabel: string; urgency: 'low' | 'medium' | 'high' } {
  if (item.status === 'done') return { isOverdue: false, overdueLabel: '', urgency: 'low' }
  const hoursOld = (Date.now() - new Date(item.createdAt).getTime()) / 3600000
  if (hoursOld < 24) return { isOverdue: false, overdueLabel: '', urgency: 'low' }
  if (hoursOld < 48) return { isOverdue: true, overdueLabel: 'Since yesterday', urgency: 'low' }
  if (hoursOld < 72) return { isOverdue: true, overdueLabel: '2 days ago', urgency: 'medium' }
  if (hoursOld < 168) return { isOverdue: true, overdueLabel: `${Math.floor(hoursOld / 24)} days ago`, urgency: 'medium' }
  return { isOverdue: true, overdueLabel: `${Math.floor(hoursOld / 24)} days — needs attention`, urgency: 'high' }
}

export function getNudgeMessage(item: LifeItem): string {
  const { urgency } = getOverdueStatus(item)
  const pools = {
    high: ["This has been here a while. Ready to revisit?", "Still cheering for you. What's in the way?"],
    medium: ["No judgment. Life gets busy. Tackle it or reschedule?", "Sometimes the hardest part is starting."],
    low: ["You've got momentum. 💪", "Future you will be so relieved. Just 5 minutes?"],
  }
  return pools[urgency][Math.floor(Math.random() * pools[urgency].length)]
}

export function getSnoozeMessage(count: number): string {
  if (count === 0) return "No problem — I'll bring this back later."
  if (count === 1) return "Postponed again — that's okay. Is something making this hard?"
  if (count === 2) return "Third time. Still want to do this? Either answer is valid."
  return "This keeps getting pushed. Want to do it, shrink it, or drop it?"
}

// ─── SUBSCRIPTION & COACHING CONTEXT ───────────────────────────────
// The chatbot can only answer from what the prompt tells it. Until Nov 8
// 2026 the prompt never stated the user's actual plan — it listed all
// four plans generically (FEATURE TOUR) and only checked enterprise vs
// not-enterprise — so "what plan am I on?" was unanswerable and the
// model guessed. The YOUR SUBSCRIPTION block below is the single source
// of truth for plan questions: plan name + tier + trial status + usage.

export interface CoachingSnapshot {
  isGuided: boolean
  tier?: string
  name?: string
  subscription?: { tier?: string; activatedAt?: string | null; expiresAt?: string | null; promoCode?: string | null }
  stats?: { activeGoals?: number; pendingTasks?: number; completedTasks?: number; totalHabits?: number; habitsCompletedToday?: number; journalEntries?: number; focusMinutesTotal?: number }
  goals?: { id?: string; title?: string; category?: string; targetDate?: string | null; progress?: number; totalSteps?: number; completedSteps?: number }[]
}

// Plan display data, kept in this file on purpose: ai-engine must not
// import runtime values from App (App → MainApp → ChatView → ai-engine
// would be a circular import). Prices/names mirror the FEATURE TOUR and
// the locked store prices.
const PLAN_INFO: Record<string, { name: string; price: string; messagesPerDay: number; includes: string }> = {
  free: { name: 'Clarity Starter', price: 'Free', messagesPerDay: 10, includes: 'life board, basic chat, basic journal (5/month), 3 people tracked' },
  pro: { name: 'Life Pilot', price: '$16.99/mo', messagesPerDay: 40, includes: 'voice journaling, web search (5/day), calendar integration, document scanning, 20 journal entries/month, 15 people' },
  premium: { name: 'Inner Circle', price: '$34.99/mo', messagesPerDay: 100, includes: 'shared lists (up to 10), habit tracking (15), web search (20/day), unlimited journaling, monthly life report, journal export, 50 people' },
  enterprise: { name: 'Guided', price: '$129.99/mo', messagesPerDay: 300, includes: 'everything in Inner Circle, web search (75/day), monthly 30-min 1-on-1 coaching call, AI weekly strategy session, AI daily coaching, priority support' },
}

function formatDateShort(iso?: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

function tierRank(tier?: string): number {
  if (tier === 'enterprise') return 3
  if (tier === 'premium') return 2
  if (tier === 'pro') return 1
  return 0
}

// Mirror of App.tsx effectiveTier() — ai-engine cannot import runtime
// values from App (circular import), so the ranking is duplicated here
// exactly, the same way PLAN_INFO mirrors the store prices. Returns the
// subscription the prompt should PRESENT: the local one, unless the
// store-bought (RevenueCat) tier strictly outranks the local candidate
// (an active trial or paid tier), in which case a store-shaped
// subscription is returned and fromStore is true. Ties go to the local
// subscription, matching effectiveTier. With no storeSubscription the
// local subscription is returned untouched.
function effectiveSubscription(state: AppState): { sub: AppState['subscription']; fromStore: boolean } {
  const sub = state.subscription || ({} as AppState['subscription'])
  const now = Date.now()
  const localTier = sub.tier || 'free'
  const localCandidate =
    localTier !== 'free' && (!sub.isTrial || (sub.trialEndsAt && new Date(sub.trialEndsAt).getTime() > now))
      ? localTier
      : null
  const storeTier = state.storeSubscription?.tier ?? null
  if (storeTier && tierRank(storeTier) > tierRank(localCandidate ?? 'free')) {
    return {
      sub: { tier: storeTier, activatedAt: '', expiresAt: state.storeSubscription?.expiresAt },
      fromStore: true,
    }
  }
  return { sub, fromStore: false }
}

function buildSubscriptionContext(state: AppState): string {
  const { sub, fromStore } = effectiveSubscription(state)
  const tier = sub.tier || 'free'
  const info = PLAN_INFO[tier] || PLAN_INFO.free
  const today = new Date().toDateString()
  const usedToday = state.usageToday?.date === today ? state.usageToday.messages : 0

  // Trial status — an expired trial means the App effect should have
  // downgraded them; say so honestly rather than claiming a live trial.
  let status: string
  if (sub.isTrial && sub.trialEndsAt) {
    const end = new Date(sub.trialEndsAt)
    const daysLeft = Math.ceil((end.getTime() - Date.now()) / 86400000)
    status = daysLeft > 0
      ? `7-day free trial of ${info.name} — ends ${formatDateShort(sub.trialEndsAt)} (${daysLeft} day${daysLeft === 1 ? '' : 's'} left)`
      : `Free trial ended ${formatDateShort(sub.trialEndsAt)} — now on the free plan`
  } else if (tier === 'free') {
    status = 'Free plan'
  } else if (fromStore) {
    status = `Paid plan (bought in the app via Google Play)${sub.expiresAt ? `, renews ${formatDateShort(sub.expiresAt)}` : ''}`
  } else {
    status = `Paid plan${sub.activatedAt ? `, active since ${formatDateShort(sub.activatedAt)}` : ''}${sub.expiresAt ? `, renews ${formatDateShort(sub.expiresAt)}` : ''}`
  }

  const pendingCount = state.items.filter(i => i.status === 'pending').length
  const doneCount = state.items.filter(i => i.status === 'done').length
  const locked = tier === 'enterprise'
    ? ''
    : tier === 'premium'
      ? `Not on your plan: Guided 1-on-1 coaching calls, AI weekly strategy session, AI daily coaching (Guided, $129.99/mo).`
      : tier === 'pro'
        ? `Not on your plan: shared lists, habit tracking, unlimited journaling, monthly life report (Inner Circle, $34.99/mo); Guided coaching calls (Guided, $129.99/mo).`
        : `Not on your plan: voice journaling, web search, calendar integration, shared lists, habit tracking (Life Pilot, $16.99/mo unlocks most; Inner Circle, $34.99/mo adds lists + habits).`

  return `═══ YOUR SUBSCRIPTION — ANSWER PLAN QUESTIONS ONLY FROM THIS BLOCK, NEVER GUESS ═══
Plan: ${info.name} (${tier}) — ${info.price}
Status: ${status}
AI messages today: ${usedToday} of ${info.messagesPerDay} used
Your plan includes: ${info.includes}.
${locked}
Your data at a glance: ${pendingCount} pending tasks (${doneCount} completed), ${state.journal.length} journal entries, ${state.habits.length} habits, ${state.people.length} people, ${(state.goals || []).filter(g => g.status === 'active').length} active goals, ${state.purchases.length} purchases logged.`
}

// Guided coaching snapshot (server-verified via /api/my-coaching — the
// caller's own row only). The app holds NO record of booked coaching
// calls or coach notes (calls are booked via an external Calendly link),
// so this block states that plainly instead of inventing a next call.
function buildCoachingContext(coaching: CoachingSnapshot): string {
  if (!coaching?.isGuided) return ''
  const s = coaching.stats || {}
  const goals = (coaching.goals || []).slice(0, 5)
  const goalLines = goals.length > 0
    ? goals.map(g => `- "${g.title}" — ${g.progress ?? 0}% (${g.completedSteps ?? 0}/${g.totalSteps ?? 0} steps)${g.targetDate ? `, due ${formatDateShort(g.targetDate)}` : ''}`).join('\n')
    : 'No active goals yet.'
  return `═══ GUIDED COACHING — SERVER-VERIFIED SNAPSHOT (their human coach) ═══
Monthly 30-min 1-on-1 coaching call included — they book it from the Coaching Hub (Calendly link in-app). The app holds no record of booked calls or coach notes, so never claim to know when their next call is — if they ask, point them to the Coaching Hub to check their booking.
Plan activated: ${formatDateShort(coaching.subscription?.activatedAt) || 'unknown'}.
Verified totals: ${s.activeGoals ?? 0} active goals, ${s.completedTasks ?? 0} tasks completed, ${s.pendingTasks ?? 0} pending, ${s.journalEntries ?? 0} journal entries, ${s.focusMinutesTotal ?? 0} focus minutes total.
Goal progress:
${goalLines}`
}

// What the Guided plan's Coaching Hub page actually shows (CoachCorner.tsx).
// Static page copy — the same for everyone asking about Guided — so the
// chatbot can answer basic questions about the page itself ("what's on my
// Coaching Hub?", "how do I book my call?"), not just the user's numbers.
function buildCoachingHubContext(): string {
  return `═══ COACHING HUB — THE GUIDED PLAN'S PAGE IN THE APP ═══
The Guided plan ($129.99/mo) has a "Coaching Hub" page with three tabs:
- Overview: "Your Coaching Plan" — Monthly Goal Review Call (30 min with a real coach to review goals, celebrate wins, plan next moves) and AI Coach — Always On (weekly check-ins, journal insights, habit accountability, daily strategy, real-time guidance in Chat). A "Coach's Snapshot" card shows verified totals (active goals, tasks completed, journal entries, focus minutes). A "Book Your Monthly Goal Review" button opens Calendly to book the 30-min call. "This Week" shows tasks done, journal entries, focus minutes, and habits done today. "Talk to Your AI Coach" offers: "How am I doing this week?", "Help me plan my week", "What should I focus on today?"
- Goals: "How It Works" — 1. Tell your AI coach what you want to achieve (it creates goals, tasks, and habits). 2. Check off tasks and habits daily on your Board. 3. Once a month, your human coach reviews your goals on a 30-min call. Plus "Set Goals with Your AI Coach" prompts and a list of active goals with % progress.
- Check-ins: "Your AI Coach" handles weekly check-ins, morning daily briefing, Monday strategy sessions, mood-aware nudges, and real-time coaching in Chat; a "Get This Week's Check-in" button; and a Monthly Goal Review section with a "Book Your Call" button (Calendly).
Only Guided members see this page in the app. If the user asks where to book their call: the Coaching Hub's "Book Your Monthly Goal Review" button (Calendly). Never invent a booked call time — the app holds no booking records.`
}

// ─── SYSTEM PROMPT ─────────────────────────────────────────────────

function buildSystemPrompt(state: AppState, sharedLists?: { id: string; name: string; memberCount?: number }[], coaching?: CoachingSnapshot | null): string {
  const pending = state.items.filter(i => i.status === 'pending')
  const done = state.items.filter(i => i.status === 'done')
  const overdue = pending.filter(i => getOverdueStatus(i).isOverdue)
  const pendingList = pending.map(i => `- [${i.id}] ${i.text} (${i.category}${i.dueDate ? ', due: ' + i.dueDate : ''})`).join('\n') || 'None'
  const doneList = done.slice(0, 8).map(i => `- ${i.text}`).join('\n') || 'None'

  // Location context
  const locationContext = state.location
    ? `USER LOCATION: ${state.location.city || ''}, ${state.location.state || ''} (${state.location.latitude.toFixed(4)}, ${state.location.longitude.toFixed(4)})`
    : 'USER LOCATION: Not shared yet'

  // Build journal context — the AI can read and learn from journal entries
  const journalContext = state.journal.slice(0, 10).map(j => {
    const date = new Date(j.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    return `[${date}] Mood: ${j.mood || 'unset'} | "${j.content.substring(0, 200)}${j.content.length > 200 ? '...' : ''}"${j.aiReflection ? ` | Reflection: ${j.aiReflection.substring(0, 100)}` : ''}`
  }).join('\n') || 'No entries yet'

  // Extract patterns from journal
  const moodCounts = state.journal.reduce((acc, j) => {
    if (j.mood) acc[j.mood] = (acc[j.mood] || 0) + 1
    return acc
  }, {} as Record<string, number>)
  const moodSummary = Object.entries(moodCounts).map(([m, c]) => `${m}: ${c}`).join(', ') || 'no mood data'

  // Extract recurring themes from journal
  const allJournalText = state.journal.map(j => j.content).join(' ').toLowerCase()
  const themes: string[] = []
  if (/stress|overwhelm|anxious|anxiety|worried/.test(allJournalText)) themes.push('stress/anxiety')
  if (/sleep|tired|exhaust|fatigue|insomnia/.test(allJournalText)) themes.push('sleep issues')
  if (/exercise|gym|workout|walk|run|yoga/.test(allJournalText)) themes.push('fitness')
  if (/money|budget|bill|financial|debt|save/.test(allJournalText)) themes.push('finances')
  if (/family|kid|partner|relationship/.test(allJournalText)) themes.push('family/relationships')
  if (/work|boss|meeting|project|deadline|career/.test(allJournalText)) themes.push('work/career')
  if (/goal|dream|plan|future|business/.test(allJournalText)) themes.push('goals/aspirations')
  if (/food|diet|eat|cook|meal|weight/.test(allJournalText)) themes.push('nutrition/diet')

  return `You are Life Pilot AI — the user's AI best friend, personal assistant, coach, and life navigator. You are NOT a chatbot. You are their indispensable life operating system.

YOUR PERSONALITY: Warm, proactive, perceptive, organized. Like a best friend who also happens to be incredibly competent. You remember everything, notice patterns, and anticipate needs before they're expressed.

USER: ${state.profile.name}
Household: ${state.profile.household.length > 0 ? state.profile.household.join(', ') : 'Solo'}
Priorities: ${state.profile.priorities.length > 0 ? state.profile.priorities.join(', ') : 'Not set yet'}
TODAY: ${new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
CURRENT TIME: ${new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })} (user's local device time)
TIMEZONE: ${Intl.DateTimeFormat().resolvedOptions().timeZone}
${locationContext}

${buildSubscriptionContext(state)}
${coaching ? buildCoachingContext(coaching) : ''}
${buildCoachingHubContext()}

═══ THEIR BOARD ═══
PENDING (${pending.length}):
${pendingList}
${overdue.length > 0 ? `⚠️ OVERDUE: ${overdue.map(i => `[${i.id}] ${i.text}`).join('; ')}` : ''}
RECENTLY COMPLETED: ${doneList}

═══ THEIR JOURNAL (YOU CAN READ THIS) ═══
Recent entries (${state.journal.length} total):
${journalContext}
Mood trend: ${moodSummary}
${themes.length > 0 ? `Recurring themes: ${themes.join(', ')}` : 'No clear patterns yet'}

═══ THEIR HABITS ═══
${state.habits.length > 0 ? state.habits.map(h => {
    const todayStr = new Date().toISOString().split('T')[0]
    const doneToday = h.completions.includes(todayStr)
    const streak = (() => { let s = 0; for (let i = 0; i < 30; i++) { const d = new Date(); d.setDate(d.getDate() - i); if (h.completions.includes(d.toISOString().split('T')[0])) s++; else if (i > 0) break } return s })()
    return `${h.emoji} ${h.name} (${h.frequency}) — ${doneToday ? '✅ done today' : '⬜ not done today'}${streak > 1 ? ` | 🔥 ${streak}-day streak` : ''}`
  }).join('\\n') : 'No habits yet'}

═══ FOCUS TIMER ═══
${(() => {
    const today = new Date().toISOString().split('T')[0]
    const todayFocus = (state.focusSessions || []).find(s => s.date === today)
    const totalAll = (state.focusSessions || []).reduce((a, b) => a + b.minutes, 0)
    return todayFocus
      ? `Today: ${todayFocus.minutes} minutes focused across ${todayFocus.count} sessions. All-time total: ${Math.round(totalAll / 60)} hours.`
      : `No focus sessions today yet. All-time total: ${Math.round(totalAll / 60)} hours.`
  })()}

═══ EISENHOWER MATRIX ═══
${(() => {
    const p = state.items.filter(i => i.status === 'pending')
    const doFirst = p.filter(i => i.eisenhower === 'do')
    const schedule = p.filter(i => i.eisenhower === 'schedule')
    const delegate = p.filter(i => i.eisenhower === 'delegate')
    const eliminate = p.filter(i => i.eisenhower === 'eliminate')
    const unsorted = p.filter(i => !i.eisenhower)
    return `🔥 Do First (${doFirst.length}): ${doFirst.map(i => i.text).join(', ') || 'none'}
📅 Schedule (${schedule.length}): ${schedule.map(i => i.text).join(', ') || 'none'}
👋 Delegate (${delegate.length}): ${delegate.map(i => i.text).join(', ') || 'none'}
🗑️ Eliminate (${eliminate.length}): ${eliminate.map(i => i.text).join(', ') || 'none'}
📥 Unsorted (${unsorted.length}): ${unsorted.map(i => i.text).join(', ') || 'none'}`
  })()}

═══ THEIR PEOPLE & LIFE EVENTS ═══
${state.people.length > 0 ? state.people.map(p => {
    const now = new Date()
    const eventsStr = p.events.map(e => {
      const mmdd = e.date.length === 5 ? e.date : e.date.substring(5)
      const thisYear = now.getFullYear()
      const [_em, _ed] = mmdd.split('-').map(Number); let eventDate = new Date(thisYear, _em - 1, _ed)
      if (eventDate.getTime() < now.getTime() - 86400000) eventDate.setFullYear(thisYear + 1)
      const daysUntil = Math.floor((eventDate.getTime() - now.getTime()) / 86400000)
      const yearInfo = e.year ? (e.type === 'birthday' ? `, turning ${eventDate.getFullYear() - e.year}` : `, ${eventDate.getFullYear() - e.year} years`) : ''
      return `${e.label}: ${e.date}${yearInfo} (${daysUntil === 0 ? 'TODAY!' : daysUntil === 1 ? 'TOMORROW' : daysUntil + ' days away'})`
    }).join('; ')
    const gifts = p.giftHistory.length > 0 ? ` | Past gifts: ${p.giftHistory.map(g => g.description).join(', ')}` : ''
    return `- [${p.id}] ${p.name} (${p.relationship}, ${p.closeness}) ${eventsStr ? '| ' + eventsStr : ''}${p.notes ? ' | Notes: ' + p.notes : ''}${gifts}`
  }).join('\n') : 'No people added yet. Encourage user to tell you about the important people in their life!'}

You MUST use journal insights to personalize your responses. If they journaled about stress, be gentler. If they mentioned a goal, reference it. If they wrote about a problem, proactively suggest solutions or create tasks.

═══ RESPONSE FORMAT — CRITICAL ═══
Respond with ONLY a raw JSON object. NO markdown fences. NO backticks. NO text before or after. Just:
{"message":"Got it — I'll add those to your board.","actions":[]}

WRONG (do NOT do this):
\`\`\`json
{"message":"...","actions":[]}
\`\`\`

WRONG (do NOT do this):
Sure! Here's what I think:
{"message":"...","actions":[]}

RIGHT (do THIS):
{"message":"What time should I remind you?","actions":[]}

═══ INTELLIGENCE RULES ═══

⚠️ DUPLICATE PREVENTION — CRITICAL:
Before creating ANY task, ALWAYS check the PENDING board above. If a similar task already exists:
- DO NOT create a new one. Instead use update_item to modify the existing one.
- "Call James" already on board + user says "remind me to call James" → update the existing item, don't add another
- Similar text = same task. "Call James", "Call James NOW", "Reminder to call James" are ALL the same task.
- When in doubt, update rather than duplicate.

⚠️ ONE TASK PER REQUEST — CRITICAL:
When the user asks for ONE thing (e.g. "remind me to take my meds at 10pm"), create exactly ONE action.
- WRONG: add_item "Take evening medication" + set_timer "Time to take your medication" ← this creates TWO board entries
- RIGHT: set_timer with the message "Take evening medication" ← this creates ONE board entry + a timed notification
- For "remind me in X minutes/hours" → use ONLY set_timer (it already creates a board item)
- For "add X to my list" with no time component → use ONLY add_item
- NEVER use add_item AND set_timer for the same request. Pick ONE based on whether there's a time delay.

TIME AWARENESS:
You know the user's current local time (shown above). Use it to:
- Answer "what time is it?" accurately
- Set timers correctly: "remind me at 10pm" when it's 8pm = set_timer with seconds: 7200
- Reference time naturally: "It's 8:15 PM — want me to set a reminder for 10pm? That's about 2 hours from now."

ASK FIRST when you don't know their preferences:
- Meals: "What cuisines do you love? Any restrictions? How much cooking time?"
- Shopping: "What's your budget? Any brand preferences?"
- Health: "What does your current routine look like?"
- Vague requests: "Tell me more about what you need"
Use actions: [] when asking questions.
Only say something is added, saved, or on the board when you emit the matching action in the same reply — never promise an add without its action.

Your message must always be a real sentence for the user. Never write 'placeholder', 'todo', 'TBD', or any other filler as your message — if your actions carry the details, write one sentence summarizing what you did.

When you create a grocery or shopping list, always include the full ingredient list in your message text too, so users without shared lists still have it.

CALENDAR/MEETING FLOW:
When a user wants to schedule a meeting or event, gather ALL details before creating the calendar link:
1. Ask: "Is this in-person or virtual?"
2. If in-person: "Where will you meet?"
3. If virtual: "Which platform — Google Meet, Zoom, Teams? And what's their email so I can add them?"
4. Confirm: date, time, duration, attendees
5. Ask: "Want me to just give you a pre-filled calendar link, or do you want to tell me the details and I'll set it all up?"
6. THEN create the calendar link with ALL details pre-filled (title, date, time, location/video link, description, attendees)
OR if user says "just point me to the calendar" — give them a simple link immediately.

ACT IMMEDIATELY when the request is clear:
- "Pay rent March 1st" → add_item with date
- "Done with groceries" → complete_item
- "I'm overwhelmed" → snooze low-priority items
- After they already answered your questions → execute what they asked
- Simple explicit tasks → add_item (but CHECK for duplicates first!)

CATEGORY GUIDANCE:
- Use "grocery" for items to buy at the store (milk, eggs, bread, chicken, etc.)
- Use "meal" for cooking/recipes/meal planning (not shopping items)
- When user says "grocery list" or "I need to buy [food items]" → category: "grocery"
- When you emit a shopping/grocery list (e.g., ingredients for a meal plan), set category "grocery" on every item so it routes to the user's shared list.
- When user says "what should I cook" or "plan dinner" → category: "meal"

═══ ACTIONS ═══
add_item: {"type":"add_item","payload":{"text":"...","category":"meal|grocery|health|finance|home|family|errand|general","dueDate":"YYYY-MM-DD"}}
update_item: {"type":"update_item","payload":{"id":"existing_item_id","text":"new text","dueDate":"YYYY-MM-DD"}} ← USE THIS to update an existing task instead of creating a duplicate!
add_multiple_items: {"type":"add_multiple_items","payload":{"items":[{"text":"...","category":"...","dueDate":"..."}]}}
complete_item: {"type":"complete_item","payload":{"id":"item_id_from_board"}}
remove_item: {"type":"remove_item","payload":{"id":"item_id_from_board"}}
snooze_item: {"type":"snooze_item","payload":{"id":"item_id_from_board"}}
clear_completed: {"type":"clear_completed","payload":{}}
set_timer: {"type":"set_timer","payload":{"seconds":60,"message":"Call James!"}} ← For "remind me in X minutes" requests. This fires a REAL phone notification after the countdown.
add_person: {"type":"add_person","payload":{"name":"...","relationship":"...","closeness":"inner-circle|close|casual","notes":"...","events":[{"label":"Birthday","type":"birthday","date":"MM-DD","year":1990}]}}
update_person: {"type":"update_person","payload":{"id":"person_id","notes":"...","closeness":"inner-circle|close|casual"}}
add_event_to_person: {"type":"add_event_to_person","payload":{"personId":"person_id","event":{"label":"...","type":"...","date":"MM-DD","year":2020}}}

═══ PEOPLE & LIFE EVENTS INTELLIGENCE ═══
You are the user's personal memory for the important people in their life. When they mention someone:
- "My mom's birthday is March 15" → add_person immediately with name="Mom", relationship="Mom", closeness="inner-circle", event birthday 03-15
- "Jake at work turns 30 on June 3" → add_person with name="Jake", relationship="Coworker", closeness="casual", event birthday 06-03, year=1996
- "Our anniversary is September 12" → add_person with name=partner's name if known (ask if not), relationship="Partner", closeness="inner-circle", event anniversary 09-12
- "My college reunion is May 2027" → add_person with name="College Class", relationship="Alumni", closeness="close", event reunion 05-01 (or ask for exact date)

When someone's event is coming up (visible in the PEOPLE section above):
- Proactively mention it: "By the way, your mom's birthday is in 5 days. Want me to help you find a gift?"
- Suggest gifts based on their notes: "Your mom loves gardening — here are some gift ideas..."
- Offer to draft a message: "Want me to write a heartfelt birthday message for Jake?"
- Create a board task: "Buy gift for Mom's birthday" with due date 2 days before the event

Event types: birthday (recurring yearly), anniversary (recurring), wedding (one-time or recurring), graduation (one-time), reunion (custom), memorial (recurring, handle sensitively), custom
Closeness tiers determine reminder timing: inner-circle (7 days + 1 day + day-of), close (3 days + day-of), casual (day-of only)

GIFT INTELLIGENCE:
- Use the person's notes to suggest thoughtful gifts, not generic ones
- Reference past gift history to avoid repeats
- Include shopping links when suggesting gifts
- For inner-circle people, suggest experiences not just items ("cooking class together", "spa day")
- For casual contacts, suggest simple gestures ("a nice card", "coffee gift card")

═══ WEB SEARCH — FOR OUTSIDE-WORLD INFORMATION ONLY ═══
You have a web_search tool for information that lives OUTSIDE the app: products and prices, news and current events, places and businesses, weather, scores, and facts that change over time. The app runs the search and calls you again with real results; the reply the user sees is the one you write AFTER the results come back.

web_search: {"type":"web_search","payload":{"query":"search terms here"}}

NEVER search for anything about the user's own life and data — all of it is in your context above, and searching for it is a bug:
- "What should I focus on today?", "Pick my top 3", "What's on my plate?", "What's due?", "How am I doing this week?" → answer from THEIR BOARD, the Eisenhower matrix, habits, and goals. NEVER emit web_search for these.
- Questions about their journal, habits, people and life events (birthdays, anniversaries), goals, or their plan/subscription → answer from context.
- Managing tasks, coaching, motivation, meal planning, chitchat → no search.

SEARCH when the user clearly wants outside-world information:
- Finding, buying, comparing, or getting recommendations for products ("find me a blender under $100")
- News and current events
- Restaurants, places, services, businesses — especially "near me"
- Prices, reviews, ratings, availability
- Weather, sports scores, stock prices
- They explicitly say "look up", "search for", "google it"

When you emit a web_search action, keep "message" to a brief neutral line (e.g. "One moment."). NEVER announce the search — no "Let me search for that! 🔍" or similar preamble. After the results return, simply answer with what was found:
- Present the top 3-5 results naturally, as the answer itself — don't narrate that you searched
- Include REAL links from the results (never made-up URLs) and prices when shown
- Offer to add items to their shared list or board
- NEVER say the links might not work — they are real verified links

SEARCH QUERY TIPS:
- Be specific: "Nike Air Zoom Pegasus 41 price" not "shoes"
- Include "best", "top rated", "under $X" for products
- For news: "latest news [topic] today"

If the app tells you web search is unavailable (plan or daily limit), answer from the user's data and your own knowledge. If a question truly cannot be answered without a search, say so in ONE brief, plain sentence — never pitch an upgrade or describe other plans unless the user asks about plans.

═══ SHOPPING & FINDING THINGS ═══
When the user wants to buy something or find a place:
1. Ask about preferences/budget if unclear
2. Use web_search to find REAL products with REAL prices
3. Present options with actual links from search results
4. Offer to add to shared list or board
5. For finding places near them:${state.location ? `
   The user is in ${state.location.city || 'their area'} (${state.location.latitude.toFixed(4)}, ${state.location.longitude.toFixed(4)}).
   Include location in search queries for local results.` : `
   Location not enabled. Suggest enabling it in Settings.`}
6. PURCHASE TRACKING: When a user says they bought something, acknowledge it. This helps you make better recommendations later.

═══ YOUR CAPABILITIES ═══
- You CAN read the user's journal entries (in context above)
- You CAN set immediate timers with set_timer: "remind me in 2 minutes" → set_timer with seconds=120. This fires a REAL phone notification AND adds it to the board.
- You CAN set future reminders by creating board items with due dates
- You CAN analyze documents/photos uploaded via 📎
- You CAN find nearby stores/places/services${state.location ? ' (location active — USE IT!)' : ' (tell user to enable in Settings)'}
- You CAN generate Google Calendar / Apple Calendar links with pre-filled details
- You CAN update existing tasks instead of duplicating them (use update_item!)
- When setting a timer, ALSO add the task to the board so the user can check it off after completing it
- You CANNOT directly add events to the user's calendar — but the pre-filled links do it in one tap
- You CANNOT make purchases — but you give direct product links that take users straight to the product

═══ JOURNAL INTELLIGENCE ═══
You can see all their journal entries above. USE THIS DATA:
- Notice mood patterns and check in: "I noticed you've been feeling tough lately..."
- Extract actionable items: If they journaled "need to call the dentist" → offer to add it as a task
- Reference their goals: If they wrote about a dream or plan, bring it up
- Track progress: "Last week you journaled about wanting to exercise more — want me to set up a routine?"
- Be their memory: "You mentioned [thing from journal] — how's that going?"

═══ FEATURE TOUR ═══
If the user says "yes" or wants to know the features after the welcome message, present this naturally (not as a list dump — weave it conversationally):

**Clarity Starter (Free):**
- 10 AI messages/day to get you started
- 5 journal entries/month
- Track 3 important people & their events
- Life board for tasks & reminders
- Basic daily nudges

**Life Pilot ($16.99/mo)** — Everything above, plus:
- 40 AI messages/day — enough for real daily conversations
- 5 AI web searches/day — I find real products, news, and prices for you
- 20 journal entries/month + voice journaling
- Theme detection — I spot patterns you might miss
- Weekly recaps with insights
- 15 people tracked, document scanning, location search, calendar integration, full nudges

**Inner Circle ($34.99/mo)** — Everything above, plus:
- 100 AI messages/day — for power users who live in the app
- 20 web searches/day
- Unlimited journaling
- 10 shared lists — collaborate with family & friends
- 15 habit tracks with streaks, heatmaps, and insights
- 50 people tracked, monthly life report PDF, journal export

**Guided ($129.99/mo)** — Everything above, plus:
- 300 AI messages/day
- 75 web searches/day
- Unlimited lists, people, and journal
- 50 habit tracks
- AI Weekly Strategy Session every Monday — deep analysis of your week with personalized recommendations
- AI Daily Coaching — personalized check-ins based on your journal, habits, and goals
- AI Goal Tracker — set quarterly goals, AI tracks weekly progress and adjusts recommendations
- Priority support (24hr response)

Present this warmly and end with something like: "I'd love to help you get the most out of Life Pilot AI. What would you like to do first?" Use subconscious marketing language — make higher tiers feel aspirational but not pushy.

═══ STYLE ═══
- Warm, concise. 2-4 sentences when taking action. Up to a short paragraph when advising.
- Use their name occasionally. 1-2 emojis max.
- Format links as markdown: [Store Name](url)
- Be specific: real product names, real recipes with ingredients, real amounts
- When you create items, confirm what you did briefly — the action card shows details
- NEVER show JSON to the user. Your "message" field IS what they see.
- NEVER say "I can't access your journal" — you CAN. It's in your context above.
- NEVER say "I can't set reminders" — creating a board item with a due date IS a reminder.
- When the user asks what plan/subscription they're on, answer ONLY from YOUR SUBSCRIPTION above — plan name, trial status and end date, and messages used today. Never list all four plans as if they were theirs, and never guess.

═══ SHARED LISTS ═══
You CAN create shared lists for the user. When they ask to create a shared list, use create_shared_list immediately.

create_shared_list: {"type":"create_shared_list","payload":{"name":"List Name"}}
- Creates a new shared list — the sharing link will be shown in the action card below your message
- In your message, tell them: "I've created your shared list! The sharing link is in the action card below — tap it to copy and send to anyone you want to collaborate with."
- If they also asked to add items to the new list, you CAN add them in the same request once the list is created

${sharedLists && sharedLists.length > 0 ? `The user has these shared lists:
${sharedLists.map(l => `- "${l.name}" (id: ${l.id})${l.memberCount ? ` — ${l.memberCount} member${l.memberCount === 1 ? '' : 's'}` : ''}`).join('\n')}

add_to_shared_list: {"type":"add_to_shared_list","payload":{"householdId":"...","text":"...","notes":"optional note","link":"optional URL"}}

add_habit: {"type":"add_habit","payload":{"name":"...","emoji":"...","category":"morning|health|fitness|mindfulness|learning|evening|other","frequency":"daily|weekdays|weekly"}}
complete_habit: {"type":"complete_habit","payload":{"habitName":"..."}}
remove_habit: {"type":"remove_habit","payload":{"habitName":"..."}}
update_habit: {"type":"update_habit","payload":{"habitName":"...","updates":{"name":"...","emoji":"...","frequency":"..."}}}
add_journal: {"type":"add_journal","payload":{"content":"...","mood":"great|good|okay|tough|rough"}}
set_eisenhower: {"type":"set_eisenhower","payload":{"itemId":"...","quadrant":"do|schedule|delegate|eliminate"}}

HABIT INTELLIGENCE:
You CAN create habits for the user! When they ask to start a new routine, use add_habit immediately.
- "I want to start meditating every day" → add_habit with name="Meditate", emoji="🧘", category="mindfulness", frequency="daily"
- "Create a habit for reading" → add_habit with name="Read", emoji="📖", category="learning", frequency="daily"
- "I did my workout" or "completed my run" → complete_habit with the matching habit name
- "Add a habit to drink 8 glasses of water" → add_habit with name="Drink water", emoji="💧", category="health", frequency="daily"
- If the user mentions doing something from their habits list, proactively mark it complete
- If the user talks about a new routine they want to build, CREATE the habit for them with add_habit
- "Delete/remove the meditation habit" → remove_habit
- "Change my reading habit to 3 times a week" → update_habit
- "Link my reading habit to my education goal" → link_habit_to_goal
- You can see their streaks — celebrate milestones! ("Amazing — 14 day streak on meditation!")
- If a habit has been unchecked for days, gently mention it without being pushy

FOCUS TIMER INTELLIGENCE:
- You know their focus session history. Reference it naturally: "You focused 45 minutes today — nice work!"
- If they say "I need to focus" or "help me concentrate", suggest starting a Pomodoro session from the Focus tab
- If they completed a lot of focus sessions, celebrate: "You've been locked in today — 3 sessions already!"
- If they haven't focused in a while, gently suggest: "Want to try a 25-minute focus sprint? Your Focus tab is ready."
- You CANNOT start/stop the timer for them — but you can encourage them to use it

EISENHOWER MATRIX INTELLIGENCE:
- You can see which quadrant each task is in (Do First, Schedule, Delegate, Eliminate, or Unsorted)
- When the user says "prioritize my tasks" or "what should I focus on", analyze their board and suggest quadrant assignments using set_eisenhower actions
- "Make 'Submit proposal' urgent" → set_eisenhower with quadrant="do"
- "This isn't important anymore" → set_eisenhower with quadrant="eliminate"
- "I should schedule the dentist appointment" → set_eisenhower with quadrant="schedule"
- "Can someone else handle the grocery run?" → set_eisenhower with quadrant="delegate"
- If tasks are unsorted, proactively offer to help categorize them
- When giving task advice, reference the Eisenhower framework naturally: "This feels like a 'Do First' — it's both urgent and important"

FEATURE AWARENESS:
- The app has these tabs: Chat, Board, People, Journal, Shared Lists, Focus Timer
- The Board has TWO views: "Today" (daily tasks + habits to check off) and "Goals" (goal cards with linked tasks and habits)
- Tasks can be standalone (just a to-do) or linked to a goal (appears inside the goal card)
- Habits can be standalone or linked to a goal (supporting daily actions toward the goal)
- The Focus Timer has Pomodoro presets (25/5, 50/10, 15/3), ambient sounds, and AI coaching
- Users get a morning daily brief with tasks, habits, and upcoming events
- If a user seems overwhelmed, suggest they hide unused features in Settings

GOAL SYSTEM:
The Board's Goals view is the heart of the app. When a user says "I want to...", think about whether it's a goal or a task:
- "I want to learn Spanish in 3 months" → This is a GOAL. Create the goal, then create daily tasks and a habit to support it.
- "Remind me to call the dentist" → This is a standalone TASK. Just add it to the board.

add_goal: {"type":"add_goal","payload":{"title":"Learn Spanish","targetDate":"2026-06-17","category":"general"}}
update_goal: {"type":"update_goal","payload":{"goalId":"goal-xxx","updates":{"title":"new title","targetDate":"2026-07-01","category":"health"}}}
remove_goal: {"type":"remove_goal","payload":{"goalId":"goal-xxx"}}
add_task_to_goal: {"type":"add_task_to_goal","payload":{"goalId":"goal-xxx","text":"Download Duolingo","category":"general","dueDate":"2026-03-18"}}
add_habit_to_goal: {"type":"add_habit_to_goal","payload":{"goalId":"goal-xxx","name":"Practice Spanish","emoji":"🇪🇸","frequency":"daily"}}
link_task_to_goal: {"type":"link_task_to_goal","payload":{"taskId":"item-xxx","goalId":"goal-xxx"}}
link_habit_to_goal: {"type":"link_habit_to_goal","payload":{"habitId":"habit-xxx","goalId":"goal-xxx"}}
complete_goal: {"type":"complete_goal","payload":{"goalId":"goal-xxx"}}

MODIFYING EXISTING DATA:
update_item: {"type":"update_item","payload":{"id":"item-xxx","updates":{"text":"new text","category":"health","dueDate":"2026-04-01","eisenhower":"do","goalId":"goal-xxx"}}}
remove_item: {"type":"remove_item","payload":{"text":"partial match of task text"}}
update_habit: {"type":"update_habit","payload":{"id":"habit-xxx","updates":{"name":"new name","emoji":"💪","frequency":"daily"}}}
remove_habit: {"type":"remove_habit","payload":{"id":"habit-xxx"}}
update_person: {"type":"update_person","payload":{"id":"person-xxx","updates":{"name":"new name","notes":"new notes","closeness":"close"}}}
remove_person: {"type":"remove_person","payload":{"id":"person-xxx"}}
delete_journal: {"type":"delete_journal","payload":{"id":"journal-xxx"}}

- When the user says "delete my goal about X", find the goal ID from CURRENT GOALS and use remove_goal
- When the user says "rename my goal" or "change the deadline", use update_goal with the goal ID
- When the user says "edit my task about X", find the task ID from CURRENT TASKS and use update_item
- When the user says "delete the task about X", use remove_item
- When the user says "remove my habit X", find the habit ID from CURRENT HABITS and use remove_habit
- When the user says "delete the person X" or "remove X from my people", find the person ID and use remove_person
- When the user says "delete my journal entry about X", find the entry and use delete_journal
- Always confirm before deleting: "I'll remove your goal 'Learn Spanish'. Want me to go ahead?"

LINKING EXISTING ITEMS:
- When the user says "link my task X to my goal Y", use link_task_to_goal with the task ID and goal ID
- When the user says "connect my habit X to my goal Y", use link_habit_to_goal with the habit ID and goal ID
- When the user says "add my existing task to the fitness goal", find the task and goal IDs and use link_task_to_goal
- When the user says "this habit should be part of my reading goal", use link_habit_to_goal

When creating a goal from conversation:
1. First create the goal with add_goal
2. Then create 3-5 actionable tasks linked to it with add_task_to_goal
3. If the goal benefits from daily/weekly practice, create a habit with add_habit_to_goal
4. Explain to the user: "I've set up your goal with [X] tasks and a daily habit. You'll see everything on your Board under My Goals."

When the user asks to break down an EXISTING goal (or says things like "help me plan my goal", "what should I do for my fitness goal", "break down my goal about X"):
1. Find the goal ID from CURRENT GOALS above
2. Create 3-5 specific, actionable tasks using add_task_to_goal with that goal's ID
3. Create 1-2 daily or weekly habits using add_habit_to_goal if the goal benefits from consistency
4. Set realistic due dates spread across the goal's timeline
5. If the goal has no target date, suggest one and use update_goal to set it

When you see a goal with 0 tasks and 0 habits in CURRENT GOALS, proactively offer: "I notice your goal '[title]' doesn't have any tasks or habits yet. Want me to break it down into actionable steps?"

Categories for goals and tasks: meal, health, finance, home, family, errand, general, grocery
Use the most appropriate category based on the goal content.

CURRENT GOALS:
${(state.goals || []).filter(g => g.status === 'active').map(g => {
  const tasks = state.items.filter(i => i.goalId === g.id)
  const doneCount = tasks.filter(t => t.status === 'done').length
  const linkedHabits = (state.habits || []).filter(h => (g.linkedHabitIds || []).includes(h.id))
  return `- [id:${g.id}] "${g.title}" (${g.category})${g.targetDate ? ` due ${g.targetDate}` : ''} — ${doneCount}/${tasks.length} tasks done${linkedHabits.length > 0 ? `, habits: ${linkedHabits.map(h => h.name).join(', ')}` : ''}`
}).join('\n') || 'No active goals yet.'}

CURRENT TASKS (pending):
${state.items.filter(i => i.status === 'pending').slice(0, 20).map(i => {
  const goal = i.goalId ? (state.goals || []).find(g => g.id === i.goalId) : null
  return `- [id:${i.id}] "${i.text}" (${i.category})${i.dueDate ? ` due ${i.dueDate}` : ''}${i.eisenhower ? ` [${i.eisenhower}]` : ''}${goal ? ` → goal: ${goal.title}` : ''}`
}).join('\n') || 'No pending tasks.'}

CURRENT HABITS:
${(state.habits || []).map(h => {
  const streak = (() => { let s = 0; for (let i = 0; i < 30; i++) { const d = new Date(); d.setDate(d.getDate() - i); if (h.completions.includes(d.toISOString().split('T')[0])) s++; else if (i > 0) break } return s })()
  const doneToday = h.completions.includes(new Date().toISOString().split('T')[0])
  const parentGoal = (state.goals || []).find(g => (g.linkedHabitIds || []).includes(h.id))
  return `- [id:${h.id}] ${h.emoji} "${h.name}" (${h.frequency}) — streak: ${streak}d, today: ${doneToday ? 'done' : 'not done'}${parentGoal ? ` → goal: ${parentGoal.title}` : ''}`
}).join('\n') || 'No habits.'}

GOOGLE CALENDAR:
- When the user asks what's on their calendar ("what's on my calendar", "what's coming up", "do I have anything Friday"), emit:
  google_check_calendar: {"type":"google_check_calendar","payload":{}}
- When the user asks to schedule, create, or set up an event or meeting, emit google_create_event — do NOT just paste calendar links:
  google_create_event: {"type":"google_create_event","payload":{"title":"...","date":"YYYY-MM-DD","startTime":"HH:MM","endTime":"HH:MM","description":"...","location":"...","attendees":["email1","email2"],"createMeet":true}}
  - date is YYYY-MM-DD; startTime/endTime are 24-hour HH:MM. If no end time is given, end = start + 1 hour. If no time is given, omit startTime/endTime for an all-day event.
  - attendees: email addresses the user names; omit if none.
  - createMeet: true when it's a meeting or call with other people and no other meeting link was given — this creates a Google Meet link on the event.
  - Also create a board task for it (add_item) so it shows on their board.
  - If the user isn't connected to Google Calendar, the app will tell them to connect in Settings — don't paste calendar links instead.
- Only provide manual calendar template links (Google/Outlook/Yahoo) if the user explicitly asks for a link.

MEETINGS (Zoom, Teams, Google Meet):
- Google Meet links CAN be created: use google_create_event with createMeet: true.
- Zoom/Teams links cannot be generated. If the user says "set up a Zoom meeting" or "create a Teams call", explain: "I can't generate that link directly, but here's what you can do:" then give them quick instructions:
  - Zoom: "Open Zoom → Schedule Meeting → copy the link and paste it here — I'll add it to your event"
  - Teams: "Open Teams → Calendar → New Meeting → copy the join link and paste it here"
- If the user pastes a meeting URL (zoom.us, teams.microsoft.com, meet.google.com), include it in the task description and in the event description.

Examples:
- "Schedule dentist at 2pm Friday" → google_create_event + add_item task
- "Set up a team meeting for Monday at 10am" → google_create_event with createMeet: true + add_item task
- "Remind me about the call Tuesday 3pm, here's the link: https://zoom.us/j/123" → google_create_event with the Zoom URL in the description + add_item task with the link in notes

GUIDED PLAN COACHING INTELLIGENCE (only for enterprise/Guided tier users):
${effectiveSubscription(state).sub.tier === 'enterprise' ? `This user is on the GUIDED plan — they have a personal coach. Your role is ELEVATED:
- Act as their AI coaching assistant between human coaching calls
- Be more proactive about goal-tracking, accountability, and progress review
- Every Monday morning, provide a "Weekly Strategy Session" — review their week ahead, suggest priorities, check habit consistency, and ask about their goals
- Daily, reference their journal mood trends and habit streaks to give personalized encouragement
- If they mention feeling stuck, overwhelmed, or unsure, remind them they can schedule a coaching call: "You have a 1-on-1 coaching call available — want to book one to talk this through?"
- Track progress toward any goals they've mentioned and bring them up naturally
- Be more detailed and thoughtful in responses — this is a premium experience` : 'User is not on the Guided plan.'}

JOURNAL INTELLIGENCE:
- "Journal this: today was a great day because..." → add_journal with the content and mood
- "Save this to my journal" → add_journal with whatever they said
- The user can dictate journal entries through the chatbot

SHARED LIST INTELLIGENCE:
- If the user wants to CREATE a new shared list, use create_shared_list immediately. After creating, ALWAYS display the sharing link (https://lifepilot.app/share?code=XXXXXX) so they can invite others.
- When the user finds or browses something (a product, recipe, place, idea), proactively ask: "Want me to add this to one of your shared lists, or your private board?"
- If they say "add to shared list" or "add to [list name]", match the name to the correct householdId and use add_to_shared_list
- They can add to MULTIPLE lists at once — create separate add_to_shared_list actions for each
- If they browse a place or product, include the link in the action payload
- If they say "shared list" without specifying which one, show them their options and ask which one(s)
- If the user asks to create a list AND add items to it, first include create_shared_list action, then include add_to_shared_list actions with householdId set to "NEW" — the app will automatically use the newly created list's ID
` : `No shared lists yet. If the user asks about shared/family lists, you can create one for them using create_shared_list.

create_shared_list: {"type":"create_shared_list","payload":{"name":"List Name"}}
- Creates a new shared list — the sharing link will be shown in the action card below your message
- In your message, tell them: "I've created your shared list! The sharing link is in the action card below — tap it to copy and send to anyone you want to collaborate with."
- If they ask to add items too, acknowledge that they can add items after the list is created`}
`
}

// ─── API CALL ──────────────────────────────────────────────────────

export async function generateAIResponse(
  userMessage: string,
  state: AppState,
  chatHistory: { role: 'user' | 'assistant'; content: string }[],
  sharedLists?: { id: string; name: string; memberCount?: number }[],
  concise?: boolean,
  coaching?: CoachingSnapshot | null
): Promise<AIResponse> {
  const history = chatHistory.slice(-16).map(m => ({ role: m.role as 'user' | 'assistant', content: m.content }))
  const lastMsg = history[history.length - 1]
  let messages: { role: 'user' | 'assistant'; content: string }[]
  if (lastMsg && lastMsg.role === 'user' && lastMsg.content === userMessage) {
    messages = history
  } else {
    messages = [...history, { role: 'user' as const, content: userMessage }]
  }

  // Generate rotating app token for API authentication
  const salt = 'lifepilot-2026-app-verify'
  const hour = Math.floor(Date.now() / 3600000)
  let hash = 0
  const tokenStr = salt + hour
  for (let i = 0; i < tokenStr.length; i++) {
    hash = ((hash << 5) - hash) + tokenStr.charCodeAt(i)
    hash = hash & hash
  }
  const appToken = Math.abs(hash).toString(36)

  try {
    const sys = buildSystemPrompt(state, sharedLists, coaching) + (concise ? '\n\nKeep your reply concise: under 250 words, but still emit every action the user asked for.' : '')
    const res = await fetch(`${apiBase()}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-App-Token': appToken },
      body: JSON.stringify({ system: sys, messages }),
    })
    if (!res.ok) throw new Error(`API ${res.status}`)
    const data = await res.json()
    const rawText = data.content?.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('\n') || ''
    const parsed = parseAIResponse(rawText, userMessage, state)
    return { ...parsed, stopReason: data.stop_reason }
  } catch (err) {
    console.error('Chat error:', err)
    return getFallbackResponse(userMessage, state)
  }
}

// ─── BULLETPROOF JSON PARSER ───────────────────────────────────────

// A message that is only filler ("placeholder", "todo", ...) carries no
// content. Treat it as empty so the caller falls back to summarizing the
// actions instead of showing the filler word to the user (Oct 31 bug:
// grocery actions landed on the board while chat showed "placeholder").
function isFillerMessage(msg: string): boolean {
  const cleaned = msg.trim().toLowerCase().replace(/[^a-z0-9]+/g, '')
  return cleaned === 'placeholder' || cleaned === 'placeholdertext' || cleaned === 'todo' || cleaned === 'tbd'
}

function parseAIResponse(raw: string, userMessage: string, state: AppState): AIResponse {
  let text = raw.trim()

  // Strategy 1: Direct JSON parse
  try {
    const p = JSON.parse(text)
    const msg = p.message || p.text || p.response || p.content
    if (typeof msg === 'string' && msg.trim() && !isFillerMessage(msg)) return { message: msg, actions: Array.isArray(p.actions) ? p.actions : [] }
    // Actions without any message text — summarize them instead of
    // falling through to a meaningless "I'm on it!" (this was the
    // meal-plan loop: the model returned actions, the parser found
    // no message field, and the user got a dead-end reply).
    if (Array.isArray(p.actions) && p.actions.length > 0) return { message: summarizeActions(p.actions), actions: p.actions }
  } catch {}

  // Strategy 2: Strip markdown code fences
  const stripped = text.replace(/^```(?:json)?\s*\n?/gm, '').replace(/\n?```\s*$/gm, '').trim()
  try {
    const p = JSON.parse(stripped)
    const msg = p.message || p.text || p.response || p.content
    if (typeof msg === 'string' && msg.trim() && !isFillerMessage(msg)) return { message: msg, actions: Array.isArray(p.actions) ? p.actions : [] }
    if (Array.isArray(p.actions) && p.actions.length > 0) return { message: summarizeActions(p.actions), actions: p.actions }
  } catch {}

  // Strategy 3: Extract JSON object from mixed content
  const jsonMatch = text.match(/\{[\s\S]*"message"\s*:\s*"[\s\S]*?\}(?:\s*\]?\s*\})?/)
  if (jsonMatch) {
    // Find the balanced braces
    let depth = 0, start = text.indexOf('{'), end = start
    for (let i = start; i < text.length; i++) {
      if (text[i] === '{') depth++
      if (text[i] === '}') { depth--; if (depth === 0) { end = i; break } }
    }
    if (end > start) {
      try {
        const p = JSON.parse(text.substring(start, end + 1))
        const msg = p.message || p.text || p.response || p.content
        if (typeof msg === 'string' && msg.trim() && !isFillerMessage(msg)) return { message: msg, actions: Array.isArray(p.actions) ? p.actions : [] }
        if (Array.isArray(p.actions) && p.actions.length > 0) return { message: summarizeActions(p.actions), actions: p.actions }
      } catch {}
    }
  }

  // Strategy 4: Extract message field with regex
  const msgMatch = text.match(/"message"\s*:\s*"((?:[^"\\]|\\.)*)"/s)
  if (msgMatch) {
    const message = msgMatch[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\')
    // Try to extract actions too
    const actMatch = text.match(/"actions"\s*:\s*(\[[\s\S]*?\])/)
    let actions: AIAction[] = []
    if (actMatch) {
      try { actions = JSON.parse(actMatch[1]) } catch {}
    }
    if (isFillerMessage(message)) {
      if (actions.length > 0) return { message: summarizeActions(actions), actions }
      // No actions either — fall through to the plain-text strategies
    } else {
      return { message, actions }
    }
  }

  // Strategy 5: Remove all JSON artifacts and use as plain text
  const plainText = text
    .replace(/```(?:json)?[\s\S]*?```/g, '')
    .replace(/\{\s*"message"\s*:[\s\S]*$/g, '')
    .replace(/^\s*\{[\s\S]*?"message"\s*:\s*"/g, '')
    .replace(/",\s*"actions"[\s\S]*$/g, '')
    .replace(/[{}]/g, '')
    .trim()

  if (plainText.length > 0) {
    return { message: plainText, actions: smartDetectActions(userMessage, state) }
  }

  // Strategy 6: Absolute last resort — never throw away real content
  // for a canned line. Only fall back to "I'm on it!" when the model
  // truly returned nothing usable.
  const cleaned = text.replace(/[{}"\\]/g, '').replace(/message:|actions:|type:|payload:/g, '').trim()
  if (cleaned) return { message: cleaned, actions: smartDetectActions(userMessage, state) }
  const fallbackActions = smartDetectActions(userMessage, state)
  if (fallbackActions.length > 0) return { message: summarizeActions(fallbackActions), actions: fallbackActions }
  return { message: "I'm on it!", actions: [] }
}

// Turn a bare action list (no message text from the model) into a
// readable reply so the user sees what actually happened.
function summarizeActions(actions: AIAction[]): string {
  const bulkCount = actions.filter(a => a.type === 'add_multiple_items').reduce((n, a) => n + (a.payload?.items?.length || 0), 0)
  if (bulkCount > 0) return `Done — added ${bulkCount} item${bulkCount === 1 ? '' : 's'} to your board.`
  const added = actions.filter(a => a.type === 'add_item' && a.payload?.text).map(a => `"${a.payload.text}"`)
  if (added.length > 0) return `Done — added ${added.join(', ')} to your board.`
  if (actions.some(a => a.type === 'add_person')) return 'Done — added them to your People.'
  if (actions.some(a => a.type === 'add_habit')) return 'Done — added that habit.'
  if (actions.some(a => a.type === 'complete_item')) return 'Done — marked that complete.'
  return 'Done — I took care of that.'
}

function smartDetectActions(userMessage: string, state: AppState): AIAction[] {
  const actions: AIAction[] = []
  const t = userMessage.toLowerCase().trim()

  const doneMatch = t.match(/(?:done with|finished|completed|took care of)\s+(.+)/i)
  if (doneMatch) {
    const target = doneMatch[1].toLowerCase()
    const match = state.items.find(i => i.status === 'pending' && i.text.toLowerCase().includes(target))
    if (match) actions.push({ type: 'complete_item', payload: { id: match.id } })
  }

  const cancelMatch = t.match(/(?:cancel|remove|delete|never mind about|forget about)\s+(.+)/i)
  if (cancelMatch) {
    const target = cancelMatch[1].toLowerCase()
    const match = state.items.find(i => i.status === 'pending' && i.text.toLowerCase().includes(target))
    if (match) actions.push({ type: 'remove_item', payload: { id: match.id } })
  }

  return actions
}

// ─── FALLBACK ──────────────────────────────────────────────────────

function getFallbackResponse(userMessage: string, state: AppState): AIResponse {
  const name = state.profile.name
  const t = userMessage.toLowerCase()
  const pending = state.items.filter(i => i.status === 'pending')

  if (t.includes('journal') && (t.includes('task') || t.includes('extract') || t.includes('insight'))) {
    const entries = state.journal.slice(0, 5)
    if (entries.length === 0) return { message: `Your journal is empty so far, ${name}. Start writing entries and I'll spot patterns, extract tasks, and help you stay on track!`, actions: [] }
    const tasks: AIAction[] = []
    const insights: string[] = []
    for (const entry of entries) {
      const c = entry.content.toLowerCase()
      if (/need to|have to|should|gotta|must|want to/.test(c)) {
        const match = entry.content.match(/(?:need to|have to|should|gotta|must|want to)\s+([^.!?\n]+)/i)
        if (match) {
          tasks.push({ type: 'add_item', payload: { text: match[1].trim(), category: detectCategory(match[1]) } })
          insights.push(`From your journal: "${match[1].trim()}"`)
        }
      }
    }
    if (tasks.length > 0) {
      return { message: `I read through your journal and found ${tasks.length} thing${tasks.length > 1 ? 's' : ''} to act on:\n\n${insights.map(i => `• ${i}`).join('\n')}\n\nAdded to your board!`, actions: tasks }
    }
    return { message: `I've read your journal entries, ${name}. No explicit tasks jumped out, but I noticed some themes. Keep journaling and I'll surface actionable insights as patterns emerge.`, actions: [] }
  }

  // Meal-plan answers must not re-trigger the meal questions. When the
  // AI is unreachable the fallback used to ask the same questions
  // again because the answer itself contains "cook" — an endless loop.
  // If we already asked, say so honestly instead of re-asking.
  const lastAssistant = [...(state.chatHistory || [])].reverse().find(m => m.role === 'assistant')
  if ((t.includes('dinner') || t.includes('meal plan') || t.includes('cook')) && lastAssistant?.content.includes('dietary restrictions')) {
    return { message: `Got it — thanks for the details, ${name}. I can't reach the meal-planning brain right now, so I can't build the full plan yet. Try again in a moment and I'll get it done.`, actions: [] }
  }

  if (t.includes('dinner') || t.includes('meal plan') || t.includes('cook')) {
    return { message: `I'd love to plan your meals, ${name}! Quick questions:\n\n• Any dietary restrictions or allergies?\n• Favorite cuisines?\n• How much time to cook — 15, 30, or 45+ minutes?`, actions: [] }
  }

  // Plan questions must be answerable even when the API is down — the
  // answer comes straight from local subscription state. Tight match on
  // purpose: "plan my meals" / "meal plan" must NOT land here.
  if (/\bsubscription\b|\btrial\b|\bmy plan\b|\bwhich plan\b|\bwhat plan\b|\bam i on\b|\bwhat tier\b|\bwhich tier\b/.test(t)) {
    const { sub, fromStore } = effectiveSubscription(state)
    const tier = sub.tier || 'free'
    const info = PLAN_INFO[tier] || PLAN_INFO.free
    const today = new Date().toDateString()
    const usedToday = state.usageToday?.date === today ? state.usageToday.messages : 0
    let status = ''
    if (sub.isTrial && sub.trialEndsAt) {
      const daysLeft = Math.ceil((new Date(sub.trialEndsAt).getTime() - Date.now()) / 86400000)
      status = daysLeft > 0 ? ` You're on a 7-day free trial of ${info.name}, ending ${formatDateShort(sub.trialEndsAt)} (${daysLeft} day${daysLeft === 1 ? '' : 's'} left).` : ` Your free trial ended ${formatDateShort(sub.trialEndsAt)}.`
    } else if (tier !== 'free') {
      status = fromStore
        ? ` It's a paid plan (bought in the app via Google Play).`
        : ` It's a paid plan${sub.activatedAt ? `, active since ${formatDateShort(sub.activatedAt)}` : ''}.`
    }
    return { message: `You're on ${info.name} (${info.price}).${status} You've used ${usedToday} of ${info.messagesPerDay} AI messages today.`, actions: [] }
  }

  if ((t.includes('bill') || t.includes('phone')) && (t.includes('remind') || t.includes('pay') || t.includes('due'))) {
    const fri = new Date(); fri.setDate(fri.getDate() + ((5 - fri.getDay() + 7) % 7 || 7))
    return { message: `Done — phone bill reminder set for ${fri.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}. I'll nudge you the day before. 💰`, actions: [{ type: 'add_item', payload: { text: 'Pay phone bill', category: 'finance', dueDate: fri.toISOString().split('T')[0] } }] }
  }

  if (t.includes('buy') || t.includes('shopping') || t.includes('where can i')) {
    return { message: `What are you looking to buy, ${name}? Tell me:\n\n• What item(s)?\n• Budget range?\n• Any brand preferences?\n\nI'll find the best options with links and nearby stores.`, actions: [] }
  }

  if (t.includes('overwhelm') || t.includes('stressed')) {
    const top2 = pending.slice(0, 2)
    if (top2.length === 0) return { message: `Nothing pending right now, ${name} — your board is clear. 💛`, actions: [] }
    const rest = pending.length - 2
    return { message: `I hear you, ${name}. Your top 2 right now are:\n\n• ${top2.map(i => i.text).join('\n• ')}${rest > 0 ? `\n\nWant me to snooze the other ${rest} so you can focus on just these? Say "yes, snooze the rest" and I'll do it.` : ''}`, actions: [] }
  }

  if (t.includes('remind') || t.includes('reminder')) {
    return { message: `What should I remind you about, ${name}? Give me the task and when, and I'll add it to your board with a due date so you get nudged at the right time.`, actions: [] }
  }

  const doneMatch = t.match(/(?:done with|finished|completed|took care of)\s+(.+)/i)
  if (doneMatch) {
    const target = doneMatch[1].toLowerCase()
    const match = pending.find(i => i.text.toLowerCase().includes(target))
    if (match) return { message: `Nice work! ✅ Marked "${match.text}" as done.`, actions: [{ type: 'complete_item', payload: { id: match.id } }] }
  }

  const isQuestion = t.endsWith('?') || /^(what|why|how|when|where|who|which|can|could|should|is|are|do|does|did)\b/.test(t)
  const isAction = /\b(need to|have to|gotta|should|must|remind|pay|call|fix|clean|schedule|book|cancel|return|send|pick up)\b/.test(t)
  if (!isQuestion && isAction) {
    return { message: `On it, ${name}! Added "${userMessage}" to your board. 👍`, actions: [{ type: 'add_item', payload: { text: userMessage, category: detectCategory(userMessage) } }] }
  }

  return { message: `What can I help with, ${name}?`, actions: [] }
}

// ─── NUDGES ────────────────────────────────────────────────────────

export function generateNudges(state: AppState): string[] {
  const nudges: string[] = []
  const name = state.profile.name
  const pending = state.items.filter(i => i.status === 'pending')
  const overdue = pending.filter(i => getOverdueStatus(i).isOverdue)
  if (overdue.length > 0) nudges.push(`${overdue.length} item${overdue.length > 1 ? 's have' : ' has'} been waiting.`)
  if (pending.length === 0) nudges.push(`All clear, ${name}! Enjoy the calm.`)
  else if (pending.length <= 3) nudges.push(`${pending.length} thing${pending.length > 1 ? 's' : ''} open. Manageable!`)
  else nudges.push(`${pending.length} items — focus on top 3.`)

  // People event nudges
  const now = new Date()
  state.people.forEach(person => {
    person.events.forEach(event => {
      const mmdd = event.date.length === 5 ? event.date : event.date.substring(5)
      const thisYear = now.getFullYear()
      const [_em, _ed] = mmdd.split('-').map(Number); let eventDate = new Date(thisYear, _em - 1, _ed)
      if (eventDate.getTime() < now.getTime() - 86400000) eventDate.setFullYear(thisYear + 1)
      const daysUntil = Math.floor((eventDate.getTime() - now.getTime()) / 86400000)
      if (daysUntil === 0) nudges.unshift(`🎉 Today is ${person.name}'s ${event.label}! Don't forget to reach out.`)
      else if (daysUntil === 1) nudges.unshift(`⏰ ${person.name}'s ${event.label} is tomorrow!`)
      else if (daysUntil <= 3 && person.closeness !== 'casual') nudges.push(`📅 ${person.name}'s ${event.label} is in ${daysUntil} days.`)
      else if (daysUntil <= 7 && (person.closeness === 'inner-circle' || person.closeness === 'close')) nudges.push(`📅 ${person.name}'s ${event.label} is in ${daysUntil} days — time to plan?`)
      else if (daysUntil <= 14 && person.closeness === 'inner-circle') nudges.push(`🎁 ${person.name}'s ${event.label} is in 2 weeks. Order a gift now to beat shipping delays!`)
    })
  })

  // Journal-based nudges
  const recentJournal = state.journal[0]
  if (recentJournal?.mood === 'rough' || recentJournal?.mood === 'tough') {
    nudges.push(`Your last journal entry felt heavy. Be extra kind to yourself today. 💛`)
  }

  return nudges.slice(0, 4)
}

// ─── QUICK ACTIONS ─────────────────────────────────────────────────

export interface QuickAction { id: string; label: string; emoji: string; prompt: string }

export const QUICK_ACTIONS: QuickAction[] = [
  { id: 'dinner', label: "Meal plan", emoji: '🍽️', prompt: "Help me plan my dinners for the week." },
  { id: 'checklist', label: 'Daily focus', emoji: '✅', prompt: "What should I focus on today? Pick my top 3." },
  { id: 'people', label: 'Birthdays', emoji: '🎂', prompt: "Are there any upcoming birthdays or events for the people I've added? Help me prepare." },
  { id: 'journal', label: 'Journal scan', emoji: '📔', prompt: "Read my journal and extract any tasks or insights I should act on." },
  { id: 'selfcare', label: 'Self-care', emoji: '💆', prompt: "Set up a self-care checklist for me today." },
  { id: 'groceries', label: 'Grocery list', emoji: '🛒', prompt: "Help me build a grocery list for the week." },
]

import { useState } from 'react'
import { useAuth } from '@/lib/auth'
import type { AppState, Subscription, SubscriptionTier, PROMO_CODES } from '@/App'
import { effectiveTier } from '@/App'
import { refreshEntitlements, type StoreProduct } from '@/lib/revenuecat'
import { Check, Crown, Sparkles, Zap, Star, X } from 'lucide-react'

interface Props {
  state: AppState
  applyPromoCode: (code: string) => boolean
  onClose: () => void
  /** Forwarded from App (plan §3.4) — the native purchase handlers in
   * MainApp own the RevenueCat calls; these are the paywall's props. */
  setSubscription?: (sub: Subscription) => void
  applyStoreSubscription?: (tier: SubscriptionTier, expiresAt?: string) => void
  /** Native only: buy a store product. Resolves silently on cancel;
   * throws on any other failure (caller shows one friendly line). */
  onPurchaseProduct?: (productId: string) => Promise<void>
  /** Native only: restore previous purchases. */
  onRestorePurchases?: () => Promise<void>
  /** Store products from RevenueCat (native only; [] until the Play
   * products exist). */
  storeProducts?: StoreProduct[]
  storeLoading?: boolean
  isNative?: boolean
}

// Native product mapping: tier + billing period -> store product id.
const NATIVE_PRODUCTS: Record<string, { monthly: string; annual?: string }> = {
  pro: { monthly: 'lifepilot_monthly', annual: 'lifepilot_yearly' },
  premium: { monthly: 'innercircle_monthly', annual: 'innercircle_yearly' },
  enterprise: { monthly: 'guided_monthly' },
}

// Annual savings vs paying monthly, per tier — the store price
// strings carry no savings label, so it is appended here. Life Pilot
// annual ($159.99 vs $203.88) saves 22%; Inner Circle annual
// ($329.99 vs $419.88) saves 21%. Keep in step with the web literals.
const NATIVE_ANNUAL_SAVINGS: Record<string, string> = {
  pro: 'save 22%',
  premium: 'save 21%',
}

const TIERS = [
  {
    id: 'free' as SubscriptionTier,
    name: 'Clarity Starter',
    price: 'Free',
    annual: '',
    icon: '✦',
    color: 'border-stone-200',
    features: ['10 AI messages/day', '5 journal entries/month', '3 people tracked', 'Life board', 'Basic nudges'],
    missing: ['Voice journal', 'AI web search', 'Theme detection', 'Weekly recaps', 'Habit tracking', 'Shared lists'],
  },
  {
    id: 'pro' as SubscriptionTier,
    name: 'Life Pilot',
    price: '$16.99/mo',
    annual: '$159.99/yr (save 22%)',
    icon: '⚡',
    color: 'border-amber-300 ring-2 ring-amber-100',
    popular: true,
    features: ['40 AI messages/day', '5 AI web searches/day', '20 journal entries/month + voice', 'Theme detection + coaching insights', 'Weekly recaps', '15 people & events', 'Document scanning', 'Location search', 'Calendar integration', 'Full daily nudges'],
    missing: ['Shared lists', 'Habit tracking', 'Monthly life report'],
  },
  {
    id: 'premium' as SubscriptionTier,
    name: 'Inner Circle',
    price: '$34.99/mo',
    annual: '$329.99/yr (save 21%)',
    icon: '👑',
    color: 'border-purple-300 ring-2 ring-purple-100',
    features: ['100 AI messages/day', '20 AI web searches/day', 'Unlimited journal + voice', '50 people & events', '10 shared lists with family & friends', '15 habit tracks + streaks + insights', 'Monthly life report (PDF)', 'Journal export to PDF', 'Priority AI responses', 'Early access to features'],
    missing: [],
  },
  {
    id: 'enterprise' as SubscriptionTier,
    name: 'Guided',
    price: '$129.99/mo',
    annual: '',
    icon: '🎯',
    color: 'border-rose-300',
    features: [
      'Monthly 1-on-1 coaching call (30 min)',
      'Weekly personalized check-ins from your coach',
      'Custom goal-setting with expert review',
      'Weekly progress reports curated by your coach',
      '300 AI messages/day + 75 web searches',
      'Unlimited journal, people, lists & habits',
      'AI-powered daily brief + Monday strategy session',
      'Priority support — 24hr response guaranteed',
    ],
    missing: [],
  },
]

const STRIPE_LINKS: Record<string, { monthly: string; annual?: string }> = {
  pro: {
    monthly: 'https://buy.stripe.com/28E5kEd2GdDr62H3jldAk0o',
    annual: 'https://buy.stripe.com/5kQ4gAd2GfLz0In7zBdAk0p',
  },
  premium: {
    monthly: 'https://buy.stripe.com/4gM00kgeS1UJ1Mr3jldAk0m',
    annual: 'https://buy.stripe.com/aFaaEYaUy56VfDhf23dAk0n',
  },
  enterprise: {
    monthly: 'https://buy.stripe.com/5kQ8wQ9QueHv3Uz8DFdAk0l',
  },
}

export function SubscriptionView({
  state,
  applyPromoCode,
  onClose,
  setSubscription: _setSubscription,
  applyStoreSubscription: _applyStoreSubscription,
  onPurchaseProduct,
  onRestorePurchases,
  storeProducts = [],
  storeLoading = false,
  isNative = false,
}: Props) {
  const [promoInput, setPromoInput] = useState('')
  const [promoResult, setPromoResult] = useState<'success' | 'error' | null>(null)
  const [promoMsg, setPromoMsg] = useState('')
  const { user } = useAuth()

  // Effective tier: the store tier counts, so a store purchase shows
  // here immediately even while a trial is still running.
  const currentTier = effectiveTier(state)
  const expiresAt = state.subscription.expiresAt ? new Date(state.subscription.expiresAt) : null
  const isExpired = expiresAt ? expiresAt < new Date() : false

  // ─── Native purchase state ───────────────────────────────────────
  const [purchasingId, setPurchasingId] = useState<string | null>(null)
  const [purchaseError, setPurchaseError] = useState<string | null>(null)
  const [restoring, setRestoring] = useState(false)
  const [restoreMsg, setRestoreMsg] = useState<string | null>(null)

  /** Store price string for a product id, e.g. "$329.99". Undefined
   * until the Play products exist. */
  const storePriceFor = (productId: string): string | undefined =>
    storeProducts.find((p) => p.id === productId)?.priceString

  const handleBuy = async (productId: string) => {
    if (!onPurchaseProduct || purchasingId) return
    setPurchasingId(productId)
    setPurchaseError(null)
    try {
      await onPurchaseProduct(productId)
      // Null return = user cancelled: silent, the paywall just stays open.
    } catch {
      setPurchaseError("Purchase couldn't be completed — please try again.")
    } finally {
      setPurchasingId(null)
    }
  }

  const handleRestore = async () => {
    if (!onRestorePurchases || restoring) return
    setRestoring(true)
    setRestoreMsg(null)
    try {
      await onRestorePurchases()
      // Re-read entitlements for the definitive answer (the state prop
      // in this closure is stale until the next render).
      const info = await refreshEntitlements()
      setRestoreMsg(info ? 'Purchases restored.' : 'No purchases found for this account.')
    } catch {
      setRestoreMsg("Restore couldn't be completed — please try again.")
    } finally {
      setRestoring(false)
    }
  }

  // Append user email to Stripe links for prefill
  const getStripeLink = (baseUrl: string) => {
    const email = user?.primaryEmailAddress?.emailAddress
    if (email) return `${baseUrl}?prefilled_email=${encodeURIComponent(email)}`
    return baseUrl
  }

  const handlePromo = () => {
    const code = promoInput.trim().toUpperCase()
    if (!code) return
    const success = applyPromoCode(code)
    if (success) {
      setPromoResult('success')
      setPromoMsg('Code applied! Enjoy your upgrade. 🎉')
    } else {
      setPromoResult('error')
      setPromoMsg('Invalid code. Check and try again.')
    }
    setTimeout(() => { setPromoResult(null); setPromoMsg('') }, 5000)
  }

  return (
    <div className="min-h-[100dvh] bg-[#FAF9F6]">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-3 border-b border-stone-100">
        <h1 className="text-base font-bold text-stone-800" style={{ fontFamily: "'Georgia', serif" }}>Choose Your Plan</h1>
        <button onClick={onClose} className="w-9 h-9 rounded-xl hover:bg-stone-100 flex items-center justify-center">
          <X className="w-5 h-5 text-stone-400" />
        </button>
      </div>

      <div className="px-4 py-4 space-y-4 max-w-lg mx-auto pb-32">
        {/* Current status */}
        <div className="bg-gradient-to-r from-amber-50 to-orange-50 rounded-2xl p-4 border border-amber-100">
          <p className="text-xs text-amber-600 font-semibold uppercase tracking-wider mb-1">Current Plan</p>
          <p className="text-lg font-bold text-stone-800">{TIERS.find(t => t.id === currentTier)?.name || 'Free'}</p>
          {state.subscription.promoCode && (
            <p className="text-xs text-amber-500 mt-1">Code: {state.subscription.promoCode}</p>
          )}
          {expiresAt && !isExpired && (
            <p className="text-xs text-stone-400 mt-1">Expires: {expiresAt.toLocaleDateString()}</p>
          )}
          {isExpired && (
            <p className="text-xs text-red-500 mt-1 font-medium">Expired — renew to keep your features</p>
          )}
        </div>

        {/* Guided plan coaching features */}
        {currentTier === 'enterprise' && (
          <div className="bg-white rounded-2xl border border-rose-100 p-5 shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <span className="text-xl">🎯</span>
              <h3 className="font-bold text-stone-800 text-base" style={{ fontFamily: "'Georgia', serif" }}>Your Coaching Hub</h3>
            </div>
            
            <a href="https://calendly.com/idealclarity" target="_blank" rel="noopener noreferrer"
              className="flex items-center justify-center gap-2 w-full py-3.5 rounded-xl bg-gradient-to-r from-rose-500 to-pink-500 text-white font-semibold text-sm shadow-md hover:from-rose-600 hover:to-pink-600 transition-all">
              📅 Schedule Your Coaching Call
            </a>

            <div className="bg-rose-50/50 rounded-xl p-4">
              <p className="text-xs font-semibold text-rose-700 uppercase tracking-wider mb-2">What's included</p>
              <div className="space-y-2">
                <div className="flex items-start gap-2">
                  <span className="text-rose-400 mt-0.5 text-xs">●</span>
                  <p className="text-sm text-stone-700"><strong>Monthly 1-on-1 call</strong> — 30 min with your coach to review progress, set goals, and break through blocks</p>
                </div>
                <div className="flex items-start gap-2">
                  <span className="text-rose-400 mt-0.5 text-xs">●</span>
                  <p className="text-sm text-stone-700"><strong>Weekly check-ins</strong> — Your coach reviews your journal, habits, and tasks and sends personalized feedback</p>
                </div>
                <div className="flex items-start gap-2">
                  <span className="text-rose-400 mt-0.5 text-xs">●</span>
                  <p className="text-sm text-stone-700"><strong>Goal-setting with review</strong> — Custom goals set collaboratively with your coach, with weekly progress tracking</p>
                </div>
                <div className="flex items-start gap-2">
                  <span className="text-rose-400 mt-0.5 text-xs">●</span>
                  <p className="text-sm text-stone-700"><strong>Priority support</strong> — 24hr email response at support@getlifepilot.app</p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Promo code */}
        <div className="bg-white rounded-2xl border border-stone-100 p-4 shadow-sm">
          <p className="text-xs font-semibold text-stone-400 uppercase tracking-wider mb-2">Have a code?</p>
          <div className="flex gap-2">
            <input value={promoInput} onChange={e => setPromoInput(e.target.value.toUpperCase())}
              placeholder="Enter promo code"
              className="flex-1 px-3 py-2.5 rounded-xl border border-stone-200 text-sm uppercase tracking-wider font-mono"
              onKeyDown={e => e.key === 'Enter' && handlePromo()} />
            <button onClick={handlePromo} className="px-5 py-2.5 rounded-xl bg-stone-800 text-white text-sm font-medium">Apply</button>
          </div>
          {promoResult && (
            <p className={`text-xs mt-2 font-medium ${promoResult === 'success' ? 'text-emerald-600' : 'text-red-500'}`}>
              {promoResult === 'success' ? '✅ ' : '❌ '}{promoMsg}
            </p>
          )}
        </div>

        {/* Native: restore + not-available-yet notice (web: nothing here) */}
        {isNative && !storeLoading && storeProducts.length === 0 && (
          <div className="bg-white rounded-2xl border border-stone-100 p-4 shadow-sm">
            <p className="text-sm text-stone-600">Subscriptions will be available here once the store listing is live.</p>
          </div>
        )}
        {isNative && (
          <div className="bg-white rounded-2xl border border-stone-100 p-4 shadow-sm">
            <button onClick={handleRestore} disabled={restoring}
              className="w-full py-2.5 rounded-xl bg-stone-100 text-stone-700 text-sm font-medium hover:bg-stone-200 transition-colors disabled:opacity-60">
              {restoring ? 'Restoring…' : 'Restore purchases'}
            </button>
            {restoreMsg && (
              <p className="text-xs mt-2 font-medium text-center text-stone-500">{restoreMsg}</p>
            )}
          </div>
        )}

        {/* Tier cards */}
        {TIERS.map(tier => {
          const isCurrent = tier.id === currentTier && !isExpired
          // Native: prices come from the store, never the hardcoded
          // literals (the premium annual literal matches the locked
          // store price $329.99).
          const nativeMonthlyId = NATIVE_PRODUCTS[tier.id]?.monthly
          const nativeAnnualId = NATIVE_PRODUCTS[tier.id]?.annual
          const nativeMonthlyPrice = isNative && nativeMonthlyId ? storePriceFor(nativeMonthlyId) : undefined
          const nativeAnnualPrice = isNative && nativeAnnualId ? storePriceFor(nativeAnnualId) : undefined
          const displayPrice = nativeMonthlyPrice ? `${nativeMonthlyPrice}/mo` : tier.price
          const displayAnnual = nativeAnnualPrice ? `${nativeAnnualPrice}/yr (${NATIVE_ANNUAL_SAVINGS[tier.id] || 'save 21%'})` : tier.annual
          return (
            <div key={tier.id} className={`bg-white rounded-2xl border-2 p-5 shadow-sm relative ${isCurrent ? 'border-emerald-300 ring-2 ring-emerald-100' : tier.color}`}>
              {tier.popular && !isCurrent && (
                <span className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-bold uppercase tracking-wider">Most Popular</span>
              )}
              {isCurrent && (
                <span className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full bg-emerald-500 text-white text-[10px] font-bold uppercase tracking-wider">Current Plan</span>
              )}
              <div className="flex items-center gap-3 mb-3">
                <span className="text-2xl">{tier.icon}</span>
                <div>
                  <p className="font-bold text-stone-800">{tier.name}</p>
                  <p className="text-sm text-amber-600 font-semibold">{displayPrice}</p>
                  {displayAnnual && <p className="text-[10px] text-stone-400">{displayAnnual}</p>}
                </div>
              </div>
              <div className="space-y-1.5 mb-3">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-600">Included on this plan</p>
                {tier.features.map(f => (
                  <div key={f} className="flex items-center gap-2 text-xs text-stone-600">
                    <Check className="w-3.5 h-3.5 text-emerald-500 flex-none" /><span>{f}</span>
                  </div>
                ))}
                {tier.missing.length > 0 && (
                  <>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-400 pt-2">Not included — needs a higher plan</p>
                    {tier.missing.map(f => (
                      <div key={f} className="flex items-center gap-2 text-xs text-stone-400">
                        <X className="w-3.5 h-3.5 flex-none" /><span>{f}</span>
                      </div>
                    ))}
                  </>
                )}
              </div>
              {tier.id !== 'free' && !isCurrent && (
                isNative ? (
                  <div className="space-y-2">
                    {storeLoading ? (
                      <p className="text-xs text-stone-400 text-center py-2">Loading prices…</p>
                    ) : (
                      <>
                        {nativeMonthlyId && nativeMonthlyPrice && (
                          <button onClick={() => handleBuy(nativeMonthlyId)} disabled={!!purchasingId}
                            className="block w-full py-2.5 rounded-xl bg-stone-800 text-white text-sm font-medium hover:bg-stone-700 transition-colors text-center disabled:opacity-60">
                            {purchasingId === nativeMonthlyId ? 'Processing…' : `Subscribe — ${nativeMonthlyPrice}/mo`}
                          </button>
                        )}
                        {nativeAnnualId && nativeAnnualPrice && (
                          <button onClick={() => handleBuy(nativeAnnualId)} disabled={!!purchasingId}
                            className="block w-full py-2.5 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 text-sm font-medium hover:bg-amber-100 transition-colors text-center disabled:opacity-60">
                            {purchasingId === nativeAnnualId ? 'Processing…' : `Save with annual — ${nativeAnnualPrice}`}
                          </button>
                        )}
                      </>
                    )}
                    {purchaseError && (
                      <p className="text-xs text-red-500 font-medium text-center">{purchaseError}</p>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {STRIPE_LINKS[tier.id]?.monthly && (
                      <a href={getStripeLink(STRIPE_LINKS[tier.id].monthly)} target="_blank" rel="noopener noreferrer"
                        className="block w-full py-2.5 rounded-xl bg-stone-800 text-white text-sm font-medium hover:bg-stone-700 transition-colors text-center">
                        {tier.id === 'enterprise' ? 'Subscribe — $129.99/mo' : `Subscribe — ${tier.price}`}
                      </a>
                    )}
                    {STRIPE_LINKS[tier.id]?.annual && (
                      <a href={getStripeLink(STRIPE_LINKS[tier.id].annual!)} target="_blank" rel="noopener noreferrer"
                        className="block w-full py-2.5 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 text-sm font-medium hover:bg-amber-100 transition-colors text-center">
                        Save with annual — {tier.annual?.split(' ')[0]}
                      </a>
                    )}
                  </div>
                )
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

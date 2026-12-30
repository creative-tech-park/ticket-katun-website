<script setup lang="ts">
/**
 * Scanner PWA (spec §10.1, §12), used by /gate (check-in) and /sales (sell printed tickets).
 * Client-only. Online-only in v1: when the network drops, scanning is blocked with a full-screen
 * notice. Device-bound bearer token, one per mode.
 */
import type QrScannerType from 'qr-scanner'

type Mode = 'gate' | 'sell'
const props = defineProps<{ mode: Mode }>()
const { t, locale, setLocale } = useI18n()
const { tx } = useLocaleText()
useHead({
  title: props.mode === 'gate' ? 'TicketKatun Gate' : 'TicketKatun Sales',
  link: [{ rel: 'manifest', href: '/manifest.webmanifest' }],
  meta: [{ name: 'robots', content: 'noindex, nofollow' }, { name: 'theme-color', content: '#000000' }],
})
const SESSION_KEY = 'session-' + props.mode
const SELECTION_KEY = 'selection-' + props.mode
interface Session { token: string; mode: Mode; user: { name: string; role: string }; expires_at: string }
const session = ref<Session | null>(null)
const me = ref<any>(null)
const eventId = ref<string | null>(null)
const gateId = ref<number | null>(null)
const screen = ref<'loading' | 'login' | 'select' | 'scan'>('loading')
const online = ref(true)
const err = ref('')

function recheck() {
  online.value = navigator.onLine
}

// ---- boot -------------------------------------------------------------------------------
onMounted(async () => {
  online.value = navigator.onLine
  window.addEventListener('online', () => (online.value = true))
  window.addEventListener('offline', () => (online.value = false))
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/gate-sw.js', { scope: props.mode === 'gate' ? '/gate' : '/sales' }).catch(() => {})
  session.value = (await kvGet<Session>(SESSION_KEY)) || null
  const saved = await kvGet<{ eventId: string; gateId: number | null }>(SELECTION_KEY)
  if (session.value) {
    await loadMe()
    if (saved && me.value?.events.some((e: any) => e.id === saved.eventId)) {
      eventId.value = saved.eventId
      gateId.value = saved.gateId
      screen.value = 'scan'
    }
  } else {
    screen.value = 'login'
  }
})

async function call<T = any>(path: string, body?: any): Promise<T> {
  try {
    return await api<T>(path, { method: body ? 'POST' : 'GET', body, bearer: session.value?.token })
  } catch (e) {
    if (e instanceof ApiError && (e.status === 401)) {
      err.value = e.code === 'DEVICE_REVOKED' ? t('gate.device_revoked') : e.message
      await kvDel(SESSION_KEY)
      session.value = null
      screen.value = 'login'
    }
    throw e
  }
}

async function loadMe() {
  try {
    me.value = await call(session.value!.mode === 'gate' ? '/gate/me' : '/seller/me')
    if (screen.value !== 'scan') screen.value = 'select'
  } catch { /* handled in call() */ }
}

// ---- login ------------------------------------------------------------------------------
const login = reactive({ phone: '', password: '', device_name: '', mode: props.mode })
const busy = ref(false)
async function doLogin() {
  busy.value = true
  err.value = ''
  try {
    const r = await api<Session & { device_id: string }>('/auth/device/register', {
      method: 'POST',
      body: { ...login, device_name: login.device_name || navigator.userAgent.slice(0, 60), device_secret: await deviceSecret(), platform: 'pwa' },
    })
    session.value = { token: r.token, mode: r.mode, user: r.user, expires_at: r.expires_at }
    await kvSet(SESSION_KEY, session.value)
    login.password = ''
    await loadMe()
  } catch (e) { err.value = errorMessage(e, t) } finally { busy.value = false }
}
async function logout() {
  try { await call('/auth/device/logout', {}) } catch { /* ignore */ }
  await kvDel(SESSION_KEY)
  await kvDel(SELECTION_KEY)
  session.value = null
  stopCamera()
  screen.value = 'login'
}

// ---- select event / gate ----------------------------------------------------------------
const currentEvent = computed(() => me.value?.events.find((e: any) => e.id === eventId.value))
const currentGate = computed(() => currentEvent.value?.gates.find((g: any) => g.id === gateId.value))
async function start() {
  await kvSet(SELECTION_KEY, { eventId: eventId.value, gateId: gateId.value })
  screen.value = 'scan'
}
function changeSelection() {
  stopCamera()
  screen.value = 'select'
}

// ---- camera -----------------------------------------------------------------------------
const video = ref<HTMLVideoElement | null>(null)
let scanner: QrScannerType | null = null
const hasFlash = ref(false)
const flashOn = ref(false)
const cameraError = ref('')
let lastValue = ''
let lastAt = 0
const paused = ref(false)

watch(screen, async (s) => {
  if (s === 'scan') { await nextTick(); startCamera(); refreshStats() }
})

async function startCamera() {
  cameraError.value = ''
  if (!video.value) return
  try {
    const QrScanner = (await import('qr-scanner')).default
    scanner = new QrScanner(video.value, (r) => onScan(r.data), { preferredCamera: 'environment', highlightScanRegion: true, maxScansPerSecond: 8, returnDetailedScanResult: true })
    await scanner.start()
    hasFlash.value = await scanner.hasFlash()
  } catch {
    cameraError.value = t('gate.camera_denied')
  }
}
function stopCamera() {
  scanner?.stop()
  scanner?.destroy()
  scanner = null
}
onUnmounted(stopCamera)
async function toggleFlash() {
  await scanner?.toggleFlash()
  flashOn.value = !!scanner?.isFlashOn()
}
let facing: 'environment' | 'user' = 'environment'
async function switchCamera() {
  facing = facing === 'environment' ? 'user' : 'environment'
  await scanner?.setCamera(facing)
}

// ---- results ----------------------------------------------------------------------------
const result = ref<any>(null)
const card = computed(() => (result.value ? mapScanResult(result.value.result) : null))
const scanNo = ref(0) // a new scan starts with an empty phone box
let autoHide: ReturnType<typeof setTimeout> | undefined

function show(r: any) {
  result.value = r
  scanNo.value++
  const c = mapScanResult(r.result)
  beep(c.sound)
  navigator.vibrate?.(c.vibrate)
  paused.value = true
  clearTimeout(autoHide)
  // Entered without the Approve tap: a little longer when there is a customer number to add.
  if (!c.sticky) autoHide = setTimeout(dismiss, r.customer?.proof && !r.customer.known ? 5000 : 1800)
}
/** Somebody is typing on the card: it stays until it is tapped away. */
const holdCard = () => clearTimeout(autoHide)
function dismiss() {
  result.value = null
  err.value = ''
  paused.value = false
  sell.ticket = null
}

async function onScan(raw: string) {
  if (paused.value || !online.value) return
  // Ignore the same code held in front of the camera.
  if (raw === lastValue && Date.now() - lastAt < 3000) return
  lastValue = raw
  lastAt = Date.now()
  paused.value = true
  await submit({ token: extractToken(raw) })
}

const lastWasManual = ref(false)
async function submit(payload: Record<string, any>) {
  err.value = ''
  lastWasManual.value = !payload.token
  try {
    if (session.value!.mode === 'gate') {
      show(await call('/gate/' + (payload.token ? 'scan' : 'manual'), { ...payload, gate_id: gateId.value }))
    } else {
      const r = await call('/seller/scan', payload.token ? payload : { ...payload, event_id: eventId.value })
      if (r.result === 'can_activate') {
        sell.ticket = r.ticket
        sell.amount = r.price / 100
        sell.allowDiscount = r.allow_discount
        sell.invitation = !!r.invitation
      }
      show(r)
    }
  } catch (e) {
    if (e instanceof ApiError && e.status === 429) show({ result: 'rate_limited' })
    else { err.value = errorMessage(e, t); paused.value = false }
  }
}

const selling = computed(() => !!sell.ticket && result.value?.result === 'can_activate')
/** A tap on the empty part of a card, only when nothing is waiting for an answer. */
function tapAway() {
  if (card.value?.sticky && !result.value.scan_session_id && !sell.ticket) dismiss()
}

const approving = ref(false)
async function approve() {
  if (!result.value?.scan_session_id) return
  approving.value = true
  err.value = ''
  try {
    show(await call('/gate/approve', { scan_session_id: result.value.scan_session_id }))
    refreshStats()
  } catch (e) { err.value = errorMessage(e, t) } finally { approving.value = false }
}

// ---- manual entry ------------------------------------------------------------------------
const manualOpen = ref(false)
const manual = reactive({ serial: '', manual_code: '' })
/** Whatever is typed becomes XXXX-XXXX: upper case, dash added after 4 characters. */
function formatCode(e: Event) {
  const raw = (e.target as HTMLInputElement).value.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 8)
  manual.manual_code = raw.length > 4 ? raw.slice(0, 4) + '-' + raw.slice(4) : raw
}
async function submitManual() {
  manualOpen.value = false
  await submit({ serial: Number(manual.serial), manual_code: manual.manual_code })
  manual.serial = ''
  manual.manual_code = ''
}

// ---- seller -----------------------------------------------------------------------------
const sell = reactive<{ ticket: any; phone: string; name: string; method: string; amount: number; allowDiscount: boolean; invitation: boolean }>({ ticket: null, phone: '', name: '', method: 'cash', amount: 0, allowDiscount: false, invitation: false })
const phoneError = computed(() => (sell.phone && !isValidBdPhone(sell.phone) ? t('checkout.phone_invalid') : ''))
async function activate() {
  if (phoneError.value || !sell.phone) return
  busy.value = true
  try {
    const r = await call('/seller/activate', { ticket_id: sell.ticket.id, buyer_phone: sell.phone || null, buyer_name: sell.name || null, sale_method: sell.invitation ? 'other' : sell.method, amount_paisa: sell.invitation ? 0 : Math.round(sell.amount * 100) })
    sell.phone = ''
    sell.name = ''
    sell.ticket = null
    show(r)
    refreshStats()
  } catch (e) { err.value = errorMessage(e, t) } finally { busy.value = false }
}

// ---- counters ----------------------------------------------------------------------------
const stats = ref<any>(null)
async function refreshStats() {
  try {
    stats.value = session.value?.mode === 'gate' ? await call('/gate/stats/' + eventId.value) : await call('/seller/my-sales' + (eventId.value ? '?event_id=' + eventId.value : ''))
  } catch { /* non-critical */ }
}
let statsTimer: ReturnType<typeof setInterval> | undefined
onMounted(() => { statsTimer = setInterval(() => { if (screen.value === 'scan' && online.value) refreshStats() }, 15000) })
onUnmounted(() => clearInterval(statsTimer))

const usedLine = computed(() => {
  const tk = result.value?.ticket
  return tk?.used_at ? [formatEventDate(tk.used_at, locale.value), tk.used_gate].filter(Boolean).join(', ') : ''
})
/** Numbers visitors typed on the page of a ticket that has no customer number. */
const pageNumbers = computed<string[]>(() => (result.value?.customer && !result.value.customer.known ? result.value.customer.numbers : []))
const soldLine = computed(() => {
  const s = result.value?.ticket?.sold_via
  if (!s) return ''
  return s.type === 'online' ? t('gate.sold_online') : s.type === 'seller' ? t(s.phone ? 'gate.sold_by_phone' : 'gate.sold_by', { name: s.name || '', phone: s.phone }) : t('verify.sold_organizer')
})
</script>

<template>
  <div class="relative min-h-[100dvh]">
    <!-- Offline: block everything (v1 is online-only). -->
    <div v-if="!online" class="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-4 bg-bad-700 p-6 text-center" role="alert">
      <UiIcon name="wifi" class="size-16" />
      <h1 class="font-display text-2xl font-bold">{{ t('gate.offline_title') }}</h1>
      <p class="max-w-sm">{{ t('gate.offline_text') }}</p>
      <button type="button" class="rounded-xl bg-white px-6 py-3 font-bold text-bad-700" @click="recheck">{{ t('common.retry') }}</button>
    </div>

    <div v-if="screen === 'loading'" class="flex min-h-[100dvh] items-center justify-center"><UiSpinner class="size-8" /></div>

    <!-- Login -->
    <div v-else-if="screen === 'login'" class="mx-auto flex min-h-[100dvh] max-w-sm flex-col justify-center gap-4 bg-white p-6 text-ink">
      <AppLogo />
      <h1 class="font-display text-2xl font-bold">{{ t(mode === 'gate' ? 'gate.title_gate' : 'gate.title_sales') }}</h1>
      <p class="text-sm text-muted">{{ t(mode === 'gate' ? 'gate.login_sub_gate' : 'gate.login_sub_sales') }}</p>
      <UiAlert v-if="err" tone="error">{{ err }}</UiAlert>
      <form class="space-y-4" @submit.prevent="doLogin">
        <UiField v-slot="{ id }" :label="t('gate.phone')"><input :id="id" v-model="login.phone" type="tel" inputmode="numeric" class="field-input text-lg" autocomplete="username" required /></UiField>
        <UiField v-slot="{ id }" :label="t('gate.pin')"><input :id="id" v-model="login.password" type="password" class="field-input text-lg" autocomplete="current-password" required /></UiField>
        <UiField v-slot="{ id }" :label="t('gate.device_name')" optional><input :id="id" v-model="login.device_name" class="field-input" maxlength="80" /></UiField>
        <UiButton type="submit" size="lg" block :loading="busy">{{ t('auth.login') }}</UiButton>
      </form>
      <button type="button" class="text-sm font-semibold text-brand-600" @click="setLocale(locale === 'bn' ? 'en' : 'bn')">{{ locale === 'bn' ? 'English' : 'বাংলা' }}</button>
    </div>

    <!-- Select event & gate -->
    <div v-else-if="screen === 'select'" class="mx-auto min-h-[100dvh] max-w-md space-y-4 bg-white p-6 text-ink">
      <div class="flex items-center justify-between"><h1 class="text-xl font-bold">{{ t('gate.choose_event') }}</h1><button type="button" class="text-sm text-muted underline" @click="logout">{{ t('gate.logout') }}</button></div>
      <p class="text-sm text-muted">{{ session?.user.name }}</p>
      <p v-if="!me?.events.length" class="rounded-xl bg-surface p-4">{{ t('gate.no_events') }}</p>
      <div class="space-y-2">
        <label v-for="e in me?.events || []" :key="e.id" class="block cursor-pointer rounded-xl border-2 p-4" :class="eventId === e.id ? 'border-brand-600 bg-brand-50' : 'border-line'">
          <input v-model="eventId" type="radio" :value="e.id" class="sr-only" @change="gateId = e.gates[0]?.id ?? null" />
          <span class="block font-semibold">{{ tx(e, 'title') }}</span><span class="text-sm text-muted">{{ formatEventDate(e.starts_at, locale) }}</span>
        </label>
      </div>
      <div v-if="session?.mode === 'gate' && currentEvent">
        <h2 class="mb-2 font-semibold">{{ t('gate.choose_gate') }}</h2>
        <div class="grid grid-cols-2 gap-2">
          <label v-for="g in currentEvent.gates" :key="g.id" class="cursor-pointer rounded-xl border-2 p-3 text-center font-semibold" :class="gateId === g.id ? 'border-brand-600 bg-brand-50' : 'border-line'"><input v-model="gateId" type="radio" :value="g.id" class="sr-only" />{{ g.name }}</label>
        </div>
      </div>
      <UiButton size="lg" block :disabled="!eventId || (session?.mode === 'gate' && !gateId)" @click="start">{{ t('gate.start') }}</UiButton>
    </div>

    <!-- Scanner -->
    <div v-else class="relative flex min-h-[100dvh] flex-col">
      <header class="z-10 flex items-center gap-2 bg-black/80 px-3 py-2 text-sm">
        <span class="size-2.5 shrink-0 rounded-full" :class="online ? 'bg-verify' : 'bg-bad'" :aria-label="online ? 'online' : 'offline'" />
        <div class="min-w-0 flex-1">
          <p class="truncate font-semibold">{{ tx(currentEvent, 'title') }}</p>
          <p class="truncate text-white/70">{{ session?.mode === 'gate' ? currentGate?.name : t('gate.mode_sell') }}</p>
        </div>
        <p v-if="stats && session?.mode === 'gate'" class="shrink-0 font-bold">{{ t('gate.count', { entered: stats.entered, total: stats.total }) }}</p>
        <p v-else-if="stats" class="shrink-0 font-bold">{{ t('gate.sales_count', { n: stats.count, amount: stats.amount.formatted }) }}</p>
        <button type="button" class="ml-1 rounded px-2 py-1 font-semibold" @click="setLocale(locale === 'bn' ? 'en' : 'bn')">{{ locale === 'bn' ? 'EN' : 'বাং' }}</button>
      </header>

      <div class="relative flex-1 overflow-hidden">
        <video ref="video" class="absolute inset-0 h-full w-full object-cover" muted playsinline />
        <p v-if="cameraError" class="absolute inset-x-4 top-4 rounded-xl bg-white p-4 text-ink">{{ cameraError }}</p>
        <p v-else-if="session?.mode === 'sell' && !result" class="absolute inset-x-4 top-4 rounded-xl bg-black/60 p-3 text-center">{{ t('gate.sell_scan') }}</p>
        <p v-if="err" class="absolute inset-x-4 bottom-4 rounded-xl bg-bad p-3" role="alert">{{ err }}</p>
      </div>

      <nav class="z-10 grid grid-cols-4 gap-1 bg-black/90 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] text-xs">
        <button type="button" class="flex flex-col items-center gap-1 rounded-lg p-2 hover:bg-white/10" @click="manualOpen = true"><UiIcon name="keyboard" class="size-6" />{{ t('gate.manual') }}</button>
        <button type="button" class="flex flex-col items-center gap-1 rounded-lg p-2 hover:bg-white/10 disabled:opacity-40" :disabled="!hasFlash" :aria-pressed="flashOn" @click="toggleFlash"><UiIcon name="flash" class="size-6" />{{ t('gate.torch') }}</button>
        <button type="button" class="flex flex-col items-center gap-1 rounded-lg p-2 hover:bg-white/10" @click="switchCamera"><UiIcon name="camera" class="size-6" />{{ t('gate.switch_camera') }}</button>
        <button type="button" class="flex flex-col items-center gap-1 rounded-lg p-2 hover:bg-white/10" @click="changeSelection"><UiIcon name="menu" class="size-6" />{{ t('gate.switch_event') }}</button>
      </nav>

      <!-- Result card: the buttons never move, only the part above them would scroll on a very small screen. -->
      <div v-if="result && card" class="fixed inset-0 z-40 flex flex-col gap-2 pt-[max(0.75rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] tall:gap-3" :class="toneClasses[card.tone]" role="alertdialog" aria-live="assertive" @click.self="tapAway">
        <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain" @click.self="tapAway">
          <div class="wide:columns-2 wide:gap-3 *:break-inside-avoid" @click.self="tapAway">
            <p class="flex items-start gap-2 text-3xl font-extrabold leading-tight short:text-2xl tall:gap-3 tall:text-4xl"><UiIcon :name="card.tone === 'green' ? 'check' : card.tone === 'red' ? 'x' : 'alert'" class="mt-0.5 size-8 shrink-0 short:mt-0 short:size-7 tall:mt-1 tall:size-9" />{{ t(card.titleKey) }}</p>
            <template v-if="result.result === 'already_used' && usedLine">
              <p class="mt-1 text-xl font-bold leading-snug tall:text-2xl">{{ t('gate.entered_at', { when: usedLine }) }}</p>
              <p v-if="result.ticket.used_device" class="text-base tall:text-lg">{{ t('gate.entered_device', { device: deviceLabel(result.ticket.used_device) }) }}</p>
            </template>
            <p v-if="result.result === 'wrong_event' && result.ticket_event" class="mt-2 text-2xl font-bold">{{ t('gate.ticket_for', { event: locale === 'bn' && result.ticket_event_bn ? result.ticket_event_bn : result.ticket_event }) }}</p>
            <p v-if="lastWasManual && card.titleKey === 'gate.result.invalid'" class="mt-2 text-lg">{{ t('gate.manual_invalid_hint', { event: tx(currentEvent, 'title') }) }}</p>
            <p v-if="result.result === 'suspended' && result.suspend_reason" class="mt-1 text-xl font-bold leading-snug">{{ result.suspend_reason }}</p>
            <p v-if="result.result === 'wrong_gate' && result.right_gates?.length" class="mt-1 flex items-center gap-2 text-xl font-bold leading-snug tall:text-2xl"><UiIcon name="chevron" class="size-6 shrink-0" />{{ t('gate.go_to', { gates: result.right_gates.map((g: any) => g.name).join(', ') }) }}</p>
            <div v-if="result.watch" class="mt-2 rounded-xl bg-marigold px-3 py-2 text-base font-bold leading-snug text-night tall:text-lg" role="alert"><UiIcon name="alert" class="mr-1.5 inline size-5 align-[-3px]" />{{ t('gate.watch_title') }}: {{ result.watch }}</div>
            <div v-if="result.ticket" class="mt-2 rounded-xl bg-black/15 px-3 py-2 text-base leading-snug tall:mt-3 tall:rounded-2xl tall:p-4 tall:text-lg">
              <p class="flex flex-wrap items-baseline gap-x-3"><span class="text-2xl font-bold tall:text-3xl">No. {{ result.ticket.serial_label }}</span><span class="text-lg font-semibold">{{ tx(result.ticket.ticket_type, 'name') }}</span></p>
              <p v-if="soldLine">{{ soldLine }}</p>
              <p v-if="result.result === 'already_used' && result.ticket.activated_at">{{ t('gate.activated_on', { time: formatEventDate(result.ticket.activated_at, locale) }) }}</p>
              <p v-if="result.ticket.holder_name" class="font-semibold">{{ result.ticket.holder_name }}</p>
              <template v-if="result.ticket.holder_phone_masked">
                <p v-if="session?.mode === 'gate' && !result.ticket.holder_name" class="mt-1 text-sm">{{ t('gate.customer_number') }}</p>
                <p class="font-display text-xl font-bold tracking-wider tall:text-2xl">{{ result.ticket.holder_phone_masked }}</p>
              </template>
              <template v-else-if="pageNumbers.length">
                <p class="mt-1 text-sm">{{ t('gate.page_numbers') }}<span v-if="result.customer.more"> ({{ t('gate.page_numbers_more', { n: result.customer.more }) }})</span></p>
                <div class="short:flex short:flex-wrap short:gap-x-4">
                  <p v-for="n in pageNumbers" :key="n" class="font-display text-lg font-bold leading-snug tracking-wider short:text-sm short:tracking-normal tall:text-xl">{{ n }}</p>
                </div>
              </template>
              <p v-else-if="result.customer && result.result === 'already_used'" class="mt-1">{{ t('gate.no_customer') }}</p>
            </div>

            <!-- Optional: check the guest's phone, or add a missing customer number. -->
            <StaffGuestPhone v-if="result.customer?.proof" :key="scanNo" class="mt-2 tall:mt-3" :customer="result.customer" :call="call" @focusin="holdCard" @saved="(m: string) => (result.ticket.holder_phone_masked = m)" />

            <!-- Seller sale form; its submit button is in the row below. -->
            <form v-if="selling" id="sell-form" class="mt-2 space-y-2 rounded-xl bg-white p-3 text-ink short:space-y-1 short:py-2 tall:mt-3 tall:space-y-3 tall:rounded-2xl tall:p-4" @submit.prevent="activate">
              <UiField v-slot="{ id, describedby }" class="short:[&>[id$=-hint]]:sr-only" :label="t('gate.customer_phone')" :hint="t('gate.customer_phone_hint')" :error="phoneError"><input :id="id" v-model="sell.phone" type="tel" inputmode="numeric" class="field-input text-base short:py-1" required :aria-describedby="describedby" /></UiField>
              <UiField v-slot="{ id }" :label="t('gate.customer_name')" optional><input :id="id" v-model="sell.name" class="field-input text-base short:py-1" /></UiField>
              <p v-if="sell.invitation" class="rounded-xl bg-verify-50 px-3 py-2 font-semibold text-verify">{{ t('gate.invitation_note') }}</p>
              <div v-else class="grid grid-cols-2 gap-2">
                <UiField v-slot="{ id }" :label="t('gate.sale_method')"><select :id="id" v-model="sell.method" class="field-input text-base short:py-1"><option v-for="m in ['cash', 'bkash', 'nagad', 'card', 'other']" :key="m" :value="m">{{ t('gate.method.' + m) }}</option></select></UiField>
                <UiField v-slot="{ id }" :label="t('gate.amount')"><input :id="id" v-model.number="sell.amount" type="number" min="0" class="field-input text-base short:py-1" :readonly="!sell.allowDiscount" /></UiField>
              </div>
            </form>
          </div>
        </div>

        <p v-if="err" class="rounded-xl bg-white px-3 py-2 text-base font-bold leading-snug text-bad" role="alert">{{ err }}</p>
        <div class="flex shrink-0 gap-2 *:min-h-14 *:rounded-2xl *:font-bold tall:*:min-h-18">
          <button type="button" class="border-2 border-current px-4 text-lg" :class="result.result !== 'valid_pending' && !selling && 'flex-1'" @click="dismiss">{{ result.result === 'valid_pending' || selling ? t('common.cancel') : t('gate.tap_to_continue') }}</button>
          <button v-if="result.result === 'valid_pending'" type="button" class="min-w-0 flex-1 bg-white px-2 text-[clamp(1.1rem,6.2vw,1.75rem)] font-extrabold leading-tight text-verify shadow-lg disabled:opacity-60" :disabled="approving" @click="approve">{{ t('gate.approve') }}</button>
          <UiButton v-else-if="selling" type="submit" form="sell-form" class="min-w-0 flex-1 whitespace-normal! text-lg leading-tight disabled:bg-black/25 disabled:opacity-100 disabled:shadow-none" :loading="busy" :disabled="!sell.phone || !!phoneError">{{ t(sell.invitation ? 'gate.activate_invitation' : 'gate.activate') }}</UiButton>
        </div>
      </div>

      <UiModal :open="manualOpen" :title="t('gate.manual')" @close="manualOpen = false">
        <form class="space-y-3 text-ink" @submit.prevent="submitManual">
          <p class="rounded-xl bg-surface px-3 py-2 text-sm"><span class="font-semibold">{{ tx(currentEvent, 'title') }}</span><span v-if="session?.mode === 'gate' && currentGate" class="text-muted"> • {{ currentGate.name }}</span></p>
          <UiField v-slot="{ id }" :label="t('gate.serial')"><input :id="id" v-model="manual.serial" type="number" inputmode="numeric" min="1" class="field-input text-lg" required /></UiField>
          <UiField v-slot="{ id }" :label="t('gate.manual_code')"><input :id="id" :value="manual.manual_code" class="field-input text-lg uppercase tracking-widest" maxlength="9" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="XXXX-XXXX" required @input="formatCode" /></UiField>
          <UiButton type="submit" size="lg" block>{{ t('gate.check') }}</UiButton>
        </form>
      </UiModal>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { LoginResult } from '~/composables/useAuth'
const { t, locale } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const { setUser, homeFor } = useAuth()
const settings = await useSiteSettings()
useHead({ title: t('auth.login_title') + ' | TicketKatun', meta: [{ name: 'robots', content: 'noindex' }] })

type Mode = 'code' | 'password'
const otpEnabled = computed(() => settings.value.auth.email_otp || settings.value.auth.sms_otp)
const mode = ref<Mode>(otpEnabled.value && route.query.mode === 'code' ? 'code' : 'password')
// Keep ?redirect= (for example a checkout in progress) when the visitor goes to sign up instead.
const registerLink = computed(() => ({ path: localePath('/register'), query: route.query.redirect ? { redirect: route.query.redirect } : {} }))
const identifier = ref('')
const password = ref('')
const otp = ref('')
const otpSent = ref<{ channel: string; to: string } | null>(null)
const resendIn = ref(0)
const challenge = ref<string | null>(null)
const totp = ref('')
const turnstile = ref<string | null>(null)
const busy = ref(false)
const err = ref('')
let resendTimer: ReturnType<typeof setInterval> | undefined

const idHint = computed(() => {
  const a = settings.value.auth
  return a.email_otp && a.sms_otp ? t('auth.id_hint_both') : a.email_otp ? t('auth.id_hint_email') : t('auth.id_hint_phone')
})

async function finish(r: LoginResult) {
  if (r.two_factor_required && r.challenge) {
    challenge.value = r.challenge
    return
  }
  if (r.user) {
    setUser(r.user)
    // Someone had signed up with this contact before its owner proved it: that password is gone now.
    if (r.set_password) return void await navigateTo(localePath('/account/security') + '?set=1')
    await navigateTo(safeRedirect(route.query.redirect, localePath(homeFor(r.user))))
  }
}

async function run(fn: () => Promise<void>) {
  busy.value = true
  err.value = ''
  try { await fn() } catch (e) { err.value = errorMessage(e, t) } finally { busy.value = false }
}

function startResendTimer(seconds: number) {
  resendIn.value = seconds
  clearInterval(resendTimer)
  resendTimer = setInterval(() => { resendIn.value = Math.max(0, resendIn.value - 1); if (!resendIn.value) clearInterval(resendTimer) }, 1000)
}
onBeforeUnmount(() => clearInterval(resendTimer))

const sendCode = () => run(async () => {
  const r = await api<{ channel: string; to: string; resend_in: number }>('/auth/otp/request', { method: 'POST', body: { identifier: identifier.value, locale: locale.value, turnstile_token: turnstile.value } })
  otpSent.value = { channel: r.channel, to: r.to }
  otp.value = ''
  startResendTimer(r.resend_in)
})
const verifyCode = () => run(async () => {
  await finish(await api<LoginResult>('/auth/otp/verify', { method: 'POST', body: { identifier: identifier.value, code: otp.value, locale: locale.value } }))
})
const passwordLogin = () => run(async () => {
  await finish(await api<LoginResult>('/auth/login', { method: 'POST', body: { portal: 'customer', login: identifier.value, password: password.value, turnstile_token: turnstile.value } }))
})
const twoFactor = () => run(async () => {
  await finish(await api<LoginResult>('/auth/two-factor-challenge', { method: 'POST', body: { challenge: challenge.value, code: totp.value } }))
})
watch(otp, (v) => { if (v.replace(/\D/g, '').length === 6 && !busy.value) verifyCode() })

const google = (credential: string) => run(async () => { await finish(await api<LoginResult>('/auth/google', { method: 'POST', body: { credential } })) })
</script>

<template>
  <AuthShell :title="challenge ? t('auth.two_factor_title') : t('auth.login')" :subtitle="challenge ? t('auth.two_factor_text') : t(otpEnabled ? 'auth.login_sub_both' : 'auth.login_sub_password')" :side-title="t('auth.side_title')" :points="[t('auth.side_1'), t('auth.side_2'), t('auth.side_3')]">
      <UiAlert v-if="err" tone="error" class="mt-6">{{ err }}</UiAlert>

      <!-- 2FA -->
      <form v-if="challenge" class="mt-6 space-y-4" @submit.prevent="twoFactor">
        <UiField v-slot="{ id }" :label="t('auth.two_factor_code')">
          <input :id="id" v-model="totp" class="field-input tabular text-center text-2xl tracking-[0.4em]" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required autofocus />
        </UiField>
        <UiButton type="submit" size="lg" block :loading="busy">{{ t('auth.verify') }}</UiButton>
        <button type="button" class="w-full text-sm font-semibold text-muted hover:text-ink" @click="challenge = null">{{ t('common.back') }}</button>
      </form>

      <template v-else>
        <div v-if="otpEnabled" class="mt-6 grid grid-cols-2 rounded-xl bg-white p-1 ring-1 ring-line" role="tablist">
          <button v-for="m in (['password', 'code'] as Mode[])" :key="m" type="button" role="tab" :aria-selected="mode === m" class="rounded-lg py-2 text-[15px] font-semibold transition" :class="mode === m ? 'bg-night text-white' : 'text-muted hover:text-ink'" @click="mode = m; err = ''">
            {{ t(m === 'code' ? 'auth.tab_code' : 'auth.tab_password') }}
          </button>
        </div>

        <!-- One-time code -->
        <form v-if="mode === 'code' && !otpSent" class="mt-6 space-y-4" @submit.prevent="sendCode">
          <UiField v-slot="{ id }" :label="t('auth.id_label')" :hint="idHint">
            <input :id="id" v-model.trim="identifier" class="field-input" autocomplete="username" autocapitalize="off" required maxlength="191" />
          </UiField>
          <TurnstileWidget v-model="turnstile" />
          <UiButton type="submit" size="lg" block :loading="busy" :disabled="!identifier">{{ t('auth.send_code') }}</UiButton>
        </form>
        <form v-else-if="mode === 'code' && otpSent" class="mt-6 space-y-4" @submit.prevent="verifyCode">
          <p class="rounded-xl bg-verify-50 px-4 py-3 text-[15px] text-verify">{{ t(otpSent.channel === 'sms' ? 'auth.code_sent_sms' : 'auth.code_sent_email', { to: otpSent.to }) }}</p>
          <UiField v-slot="{ id }" :label="t('auth.code_label')">
            <input :id="id" v-model="otp" autofocus class="field-input tabular text-center text-2xl tracking-[0.4em]" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required />
          </UiField>
          <UiButton type="submit" size="lg" block :loading="busy" :disabled="otp.length < 6">{{ t('auth.verify') }}</UiButton>
          <div class="flex items-center justify-between text-sm">
            <button type="button" class="font-semibold text-muted hover:text-ink" @click="otpSent = null">{{ t('auth.change_id') }}</button>
            <button type="button" class="font-semibold text-brand-600 disabled:text-muted" :disabled="resendIn > 0 || busy" @click="sendCode">{{ resendIn > 0 ? t('auth.resend_in', { s: resendIn }) : t('auth.resend') }}</button>
          </div>
        </form>

        <!-- Password -->
        <form v-if="mode === 'password'" class="mt-6 space-y-4" @submit.prevent="passwordLogin">
          <UiField v-slot="{ id }" :label="t('auth.login_field')">
            <input :id="id" v-model.trim="identifier" class="field-input" autocomplete="username" required maxlength="191" />
          </UiField>
          <UiField v-slot="{ id }" :label="t('auth.password')">
            <AuthPasswordInput :id="id" v-model="password" autocomplete="current-password" required />
          </UiField>
          <TurnstileWidget v-model="turnstile" />
          <UiButton type="submit" size="lg" block :loading="busy">{{ t('nav.login') }}</UiButton>
          <NuxtLink :to="localePath('/forgot-password')" class="block text-center text-sm font-semibold text-brand-600 hover:underline">{{ t('auth.forgot') }}</NuxtLink>
        </form>

        <AuthGoogleButton :client-id="settings.auth.google_client_id" @credential="google" />

        <section class="mt-8 rounded-2xl bg-white p-5 ring-1 ring-line">
          <h2 class="text-lg font-semibold text-night">{{ t('auth.new_here') }}</h2>
          <p class="mt-1 text-[15px] text-muted">{{ t(mode === 'code' ? 'auth.new_here_code' : 'auth.new_here_text') }}</p>
          <UiButton :to="registerLink" variant="dark" size="lg" block class="mt-4">{{ t('auth.register') }}</UiButton>
        </section>
        <p class="mt-6 text-center text-[15px] text-muted">{{ t('auth.organizer_q') }} <NuxtLink :to="localePath('/organizer/login')" class="font-semibold text-brand-600 hover:underline">{{ t('auth.organizer_login_link') }}</NuxtLink></p>
      </template>
  </AuthShell>
</template>

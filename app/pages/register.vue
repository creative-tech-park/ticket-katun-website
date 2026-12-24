<script setup lang="ts">
import type { LoginResult } from '~/composables/useAuth'
/** Customer sign-up with a password. A one-time code (when switched on) creates an account from the login page. */
const { t, locale } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const { setUser, homeFor } = useAuth()
const settings = await useSiteSettings()
useHead({ title: t('auth.register_title') + ' | TicketKatun', meta: [{ name: 'robots', content: 'noindex' }] })

const otpEnabled = computed(() => settings.value.auth.email_otp || settings.value.auth.sms_otp)
// Keep ?redirect= (for example a checkout in progress) when moving between log in and sign up.
const loginLink = (mode?: 'code') => ({ path: localePath('/login'), query: { ...(route.query.redirect ? { redirect: route.query.redirect } : {}), ...(mode ? { mode } : {}) } })

const form = reactive({ name: '', phone: '', email: '', password: '' })
const turnstile = ref<string | null>(null)
const { busy, err, fields, taken, submit } = useAuthForm(async () => {
  const r = await api<LoginResult>('/auth/register', { method: 'POST', body: { ...form, locale: locale.value, turnstile_token: turnstile.value } })
  await done(r)
})
const google = useAuthForm(async (credential: string) => done(await api<LoginResult>('/auth/google', { method: 'POST', body: { credential } })))
async function done(r: LoginResult) {
  if (!r.user) return
  setUser(r.user)
  await navigateTo(safeRedirect(route.query.redirect, localePath(homeFor(r.user))))
}
</script>

<template>
  <AuthShell :title="t('auth.register_title')" :subtitle="t('auth.account_optional')" :side-title="t('auth.side_title')" :points="[t('auth.side_1'), t('auth.side_2'), t('auth.side_3')]">
    <UiAlert v-if="err || google.err.value" tone="error" class="mt-6">
      {{ err || google.err.value }} <NuxtLink v-if="taken" :to="loginLink()" class="font-semibold underline">{{ t('auth.login_instead') }}</NuxtLink>
    </UiAlert>
    <form class="mt-6 space-y-4" @submit.prevent="submit()">
      <UiField v-slot="{ id, invalid }" :label="t('auth.name')" :error="fields.name"><input :id="id" v-model.trim="form.name" class="field-input" autocomplete="name" required maxlength="120" :aria-invalid="invalid" /></UiField>
      <UiField v-slot="{ id, describedby, invalid }" :label="t('checkout.phone')" :hint="t('auth.phone_format')" :error="fields.phone"><input :id="id" v-model.trim="form.phone" type="tel" class="field-input" autocomplete="tel" required maxlength="20" :aria-invalid="invalid" :aria-describedby="describedby" /></UiField>
      <UiField v-slot="{ id, describedby, invalid }" :label="t('auth.email')" :hint="t('auth.email_why')" :error="fields.email"><input :id="id" v-model.trim="form.email" type="email" class="field-input" autocomplete="email" required maxlength="191" :aria-invalid="invalid" :aria-describedby="describedby" /></UiField>
      <UiField v-slot="{ id, describedby, invalid }" :label="t('auth.password')" :hint="t('auth.password_hint')" :error="fields.password"><AuthPasswordInput :id="id" v-model="form.password" autocomplete="new-password" minlength="10" required :aria-invalid="invalid" :aria-describedby="describedby" /></UiField>
      <TurnstileWidget v-model="turnstile" />
      <UiButton type="submit" block size="lg" :loading="busy">{{ t('auth.register') }}</UiButton>
      <i18n-t keypath="auth.agree" tag="p" class="text-center text-sm text-muted">
        <template #terms><NuxtLink :to="localePath('/terms')" class="font-semibold text-ink underline underline-offset-2">{{ t('auth.terms_link') }}</NuxtLink></template>
        <template #privacy><NuxtLink :to="localePath('/privacy')" class="font-semibold text-ink underline underline-offset-2">{{ t('auth.privacy_link') }}</NuxtLink></template>
      </i18n-t>
    </form>
    <AuthGoogleButton :client-id="settings.auth.google_client_id" @credential="google.submit" />

    <div class="mt-8 space-y-2 border-t border-line pt-6 text-center text-[15px] text-muted">
      <p>{{ t('auth.have_account') }} <NuxtLink :to="loginLink()" class="font-semibold text-brand-600 hover:underline">{{ t('auth.login') }}</NuxtLink></p>
      <p v-if="otpEnabled">{{ t('auth.no_password_q') }} <NuxtLink :to="loginLink('code')" class="font-semibold text-brand-600 hover:underline">{{ t('auth.use_code') }}</NuxtLink></p>
      <p>{{ t('auth.organizer_q') }} <NuxtLink :to="localePath('/register-organizer')" class="font-semibold text-brand-600 hover:underline">{{ t('auth.organizer_cta') }}</NuxtLink></p>
    </div>
  </AuthShell>
</template>

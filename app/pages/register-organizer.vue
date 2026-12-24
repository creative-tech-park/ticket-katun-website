<script setup lang="ts">
import type { LoginResult } from '~/composables/useAuth'
const { t } = useI18n()
const localePath = useLocalePath()
const { setUser, org } = useAuth()
useHead({ title: t('auth.organizer_register_title') + ' | TicketKatun', meta: [{ name: 'robots', content: 'noindex' }] })
const form = reactive({ name: '', email: '', phone: '', password: '', organization_name: '', accept_terms: false })
const turnstile = ref<string | null>(null)
const { busy, err, fields, taken, submit } = useAuthForm(async () => {
  const r = await api<LoginResult>('/auth/register-organizer', { method: 'POST', body: { ...form, turnstile_token: turnstile.value } })
  if (!r.user) return
  setUser(r.user)
  org.value = r.user.memberships[0]?.organization_id ?? null
  await navigateTo(localePath('/organizer/settings'))
})
</script>

<template>
  <AuthShell :title="t('auth.organizer_register_title')" :subtitle="t('auth.organizer_register_sub')" :side-title="t('auth.organizer_title')" :points="[t('auth.org_side_1'), t('auth.org_side_2'), t('auth.org_side_3')]">
    <UiAlert v-if="err" tone="error" class="mt-6">{{ err }} <NuxtLink v-if="taken" :to="localePath('/organizer/login')" class="font-semibold underline">{{ t('auth.login_instead') }}</NuxtLink></UiAlert>
    <form class="mt-6 space-y-4" @submit.prevent="submit()">
      <UiField v-slot="{ id, invalid }" :label="t('auth.organization_name')" :error="fields.organization_name"><input :id="id" v-model.trim="form.organization_name" class="field-input" autocomplete="organization" required maxlength="160" :aria-invalid="invalid" /></UiField>
      <UiField v-slot="{ id, invalid }" :label="t('auth.name')" :error="fields.name"><input :id="id" v-model.trim="form.name" class="field-input" autocomplete="name" required maxlength="120" :aria-invalid="invalid" /></UiField>
      <UiField v-slot="{ id, describedby, invalid }" :label="t('checkout.phone')" :hint="t('auth.phone_format')" :error="fields.phone"><input :id="id" v-model.trim="form.phone" type="tel" class="field-input" autocomplete="tel" required maxlength="20" :aria-invalid="invalid" :aria-describedby="describedby" /></UiField>
      <UiField v-slot="{ id, invalid }" :label="t('auth.email')" :error="fields.email"><input :id="id" v-model.trim="form.email" type="email" class="field-input" autocomplete="email" required maxlength="191" :aria-invalid="invalid" /></UiField>
      <UiField v-slot="{ id, describedby, invalid }" :label="t('auth.password')" :hint="t('auth.password_hint')" :error="fields.password"><AuthPasswordInput :id="id" v-model="form.password" autocomplete="new-password" minlength="10" required :aria-invalid="invalid" :aria-describedby="describedby" /></UiField>
      <div class="flex items-start gap-2.5 text-[15px]">
        <input id="accept-terms" v-model="form.accept_terms" type="checkbox" class="mt-1 size-4 shrink-0" required />
        <span><label for="accept-terms">{{ t('auth.accept_terms') }}</label> <NuxtLink :to="localePath('/terms')" target="_blank" class="font-semibold underline underline-offset-2">{{ t('auth.read_terms') }}</NuxtLink></span>
      </div>
      <TurnstileWidget v-model="turnstile" />
      <UiButton type="submit" block size="lg" :loading="busy">{{ t('auth.organizer_cta') }}</UiButton>
    </form>
    <div class="mt-8 space-y-2 border-t border-line pt-6 text-center text-[15px] text-muted">
      <p>{{ t('auth.have_account') }} <NuxtLink :to="localePath('/organizer/login')" class="font-semibold text-brand-600 hover:underline">{{ t('auth.organizer_login_link') }}</NuxtLink></p>
      <p>{{ t('auth.buying_q') }} <NuxtLink :to="localePath('/register')" class="font-semibold text-brand-600 hover:underline">{{ t('auth.customer_cta') }}</NuxtLink></p>
    </div>
  </AuthShell>
</template>

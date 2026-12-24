<script setup lang="ts">
definePageMeta({ layout: 'panel', middleware: 'organizer' })
const { t } = useI18n()
const { isOwner, user } = useAuth()
const { withConfirm } = usePasswordConfirm()
const org = ref<any>(null)
const err = ref('')
const ok = ref('')
const form = reactive<Record<string, any>>({})
const payout = reactive({ settlement_bank_name: '', settlement_account_name: '', settlement_account_no: '', settlement_bkash_no: '' })
const profileKeys = ['name', 'legal_name', 'trade_license_no', 'owner_nid_last4', 'phone', 'email', 'address', 'about', 'website', 'facebook_url']

async function load() {
  try {
    org.value = (await api('/organizer/organization')).data
    Object.assign(form, org.value)
    terms.value = [...(org.value.ticket_terms || [])]
    payout.settlement_bank_name = org.value.settlement_bank_name || ''
    payout.settlement_account_name = org.value.settlement_account_name || ''
  } catch (e) { err.value = errorMessage(e, t) }
}
onMounted(load)

async function save() {
  err.value = ''
  ok.value = ''
  try {
    await api('/organizer/organization', { method: 'PUT', body: Object.fromEntries(profileKeys.map((k) => [k, form[k] || null])) })
    ok.value = t('org.saved')
  } catch (e) { err.value = errorMessage(e, t) }
}

// Terms printed on this organizer's tickets, under the TicketKatun notice.
const MAX_TERMS = 6
const terms = ref<string[]>([])
async function saveTerms() {
  err.value = ''
  ok.value = ''
  try {
    org.value = (await api('/organizer/organization', { method: 'PUT', body: { ticket_terms: terms.value.map((x) => x.trim()).filter(Boolean) } })).data
    terms.value = [...org.value.ticket_terms]
    ok.value = t('org.terms.saved')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  } catch (e) { err.value = errorMessage(e, t) }
}

async function savePayout() {
  err.value = ''
  ok.value = ''
  try {
    await withConfirm(() => api('/organizer/organization/payout', { method: 'PUT', body: payout }))
    ok.value = t('org.saved')
    payout.settlement_account_no = ''
    payout.settlement_bkash_no = ''
    load()
  } catch (e) { err.value = errorMessage(e, t) }
}

async function upload(kind: 'logo' | 'trade-license', ev: Event) {
  const f = (ev.target as HTMLInputElement).files?.[0]
  if (!f) return
  if (f.size > 5 * 1024 * 1024) { err.value = t('org.file_too_big'); return }
  const fd = new FormData()
  fd.append('file', f)
  try { await api('/organizer/organization/' + kind, { method: 'POST', body: fd }); ok.value = t('org.uploaded'); load() } catch (e) { err.value = errorMessage(e, t) }
}
</script>

<template>
  <div class="max-w-3xl space-y-6">
    <h1 class="font-display text-2xl font-bold text-night">{{ t('org.settings') }}</h1>
    <UiAlert v-if="err" tone="error">{{ err }}</UiAlert>
    <UiAlert v-if="ok" tone="success">{{ ok }}</UiAlert>
    <UiAlert v-if="org?.status === 'pending'" tone="warning">{{ t('org.pending_notice') }}</UiAlert>

    <form v-if="org" class="grid gap-4 rounded-xl border border-line bg-white p-5 md:grid-cols-2" @submit.prevent="save">
      <UiField v-slot="{ id }" :label="t('auth.organization_name')"><input :id="id" v-model="form.name" class="field-input" required /></UiField>
      <UiField v-slot="{ id }" :label="t('org.legal_name')" optional><input :id="id" v-model="form.legal_name" class="field-input" /></UiField>
      <UiField v-slot="{ id }" :label="t('org.trade_license_no')"><input :id="id" v-model="form.trade_license_no" class="field-input" /></UiField>
      <UiField v-slot="{ id, describedby }" :label="t('org.nid_last4')" :hint="t('org.nid_hint')"><input :id="id" v-model="form.owner_nid_last4" class="field-input" maxlength="4" inputmode="numeric" :aria-describedby="describedby" /></UiField>
      <UiField v-slot="{ id }" :label="t('checkout.phone')"><input :id="id" v-model="form.phone" type="tel" class="field-input" /></UiField>
      <UiField v-slot="{ id }" :label="t('checkout.email')"><input :id="id" v-model="form.email" type="email" class="field-input" /></UiField>
      <UiField v-slot="{ id }" :label="t('org.address')" class="md:col-span-2"><input :id="id" v-model="form.address" class="field-input" /></UiField>
      <UiField v-slot="{ id }" :label="t('event.about')" class="md:col-span-2" optional><textarea :id="id" v-model="form.about" rows="3" class="field-input" /></UiField>
      <UiField v-slot="{ id }" label="Website" optional><input :id="id" v-model="form.website" type="url" class="field-input" placeholder="https://" /></UiField>
      <UiField v-slot="{ id }" label="Facebook" optional><input :id="id" v-model="form.facebook_url" type="url" class="field-input" placeholder="https://facebook.com/…" /></UiField>
      <div class="md:col-span-2"><UiButton type="submit">{{ t('common.save') }}</UiButton></div>
    </form>

    <form v-if="org" class="rounded-xl border border-line bg-white p-5" @submit.prevent="saveTerms">
      <h2 class="text-lg font-semibold">{{ t('org.terms.title') }}</h2>
      <p class="mt-1 text-sm text-muted">{{ t('org.terms.text') }}</p>
      <ol class="mt-4 space-y-3">
        <li v-for="(_, i) in terms" :key="i" class="flex items-start gap-2">
          <span class="w-5 shrink-0 pt-2.5 text-sm font-semibold text-muted">{{ i + 1 }}.</span>
          <textarea v-model="terms[i]" class="field-input" rows="2" maxlength="160" :aria-label="t('org.terms.line', { n: i + 1 })" :placeholder="t('org.terms.placeholder')" />
          <UiButton size="sm" variant="ghost" @click="terms.splice(i, 1)">{{ t('common.delete') }}</UiButton>
        </li>
        <li v-if="!terms.length" class="text-sm text-muted">{{ t('org.terms.empty') }}</li>
      </ol>
      <div class="mt-4 flex flex-wrap items-center gap-3">
        <UiButton type="submit">{{ t('common.save') }}</UiButton>
        <UiButton variant="secondary" :disabled="terms.length >= MAX_TERMS" @click="terms.push('')">{{ t('org.terms.add') }}</UiButton>
        <span class="text-sm text-muted">{{ t('org.terms.limit', { n: MAX_TERMS }) }}</span>
      </div>
    </form>

    <section v-if="org" class="grid gap-4 rounded-xl border border-line bg-white p-5 md:grid-cols-2">
      <h2 class="text-lg font-semibold md:col-span-2">{{ t('org.documents') }}</h2>
      <div>
        <ImageUpload endpoint="/organizer/organization/logo" :label="t('org.logo')" :current="org.logo" :max-size="600" round @uploaded="(r) => (org.logo = r.logo)" />
        <p class="mt-2 text-xs text-muted">{{ t('org.logo_hint') }}</p>
      </div>
      <label class="text-sm">
        <span class="field-label">{{ t('org.trade_license') }}</span>
        <span class="mb-2 block text-muted">{{ org.has_trade_license ? t('org.uploaded') : t('org.not_uploaded') }}</span>
        <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" @change="upload('trade-license', $event)" />
      </label>
    </section>

    <form v-if="org && isOwner" class="grid gap-4 rounded-xl border border-line bg-white p-5 md:grid-cols-2" @submit.prevent="savePayout">
      <h2 class="text-lg font-semibold md:col-span-2">{{ t('org.payout') }}</h2>
      <UiField v-slot="{ id }" :label="t('org.bank_name')"><input :id="id" v-model="payout.settlement_bank_name" class="field-input" /></UiField>
      <UiField v-slot="{ id }" :label="t('org.account_name')"><input :id="id" v-model="payout.settlement_account_name" class="field-input" /></UiField>
      <UiField v-slot="{ id }" :label="t('org.account_no')" :hint="org.settlement_account_no_masked || ''"><input :id="id" v-model="payout.settlement_account_no" class="field-input" autocomplete="off" /></UiField>
      <UiField v-slot="{ id }" :label="t('org.bkash_no')" :hint="org.settlement_bkash_no_masked || ''"><input :id="id" v-model="payout.settlement_bkash_no" type="tel" class="field-input" autocomplete="off" /></UiField>
      <div class="md:col-span-2"><UiButton type="submit">{{ t('common.save') }}</UiButton></div>
    </form>

    <AuthChangePassword v-if="user?.type === 'user'" class="rounded-xl border border-line bg-white p-5" />
    <TwoFactorSetup />
  </div>
</template>

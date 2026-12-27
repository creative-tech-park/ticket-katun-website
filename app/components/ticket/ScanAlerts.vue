<script setup lang="ts">
/**
 * Tickets of one event whose QR is scanned again and again by any phone camera, most scanned first,
 * with the actions to deal with them. Shared by the organizer panel (event tab) and Admin → Fraud
 * monitor (admins act through X-Organization-Id).
 */
const props = defineProps<{ eventId: string }>()
const emit = defineEmits<{ changed: [] }>()
const { t, locale } = useI18n()
const { tx } = useLocaleText()
const { withConfirm } = usePasswordConfirm()

const data = ref<any>(null)
const page = ref(1)
const loading = ref(false)
const err = ref('')
const ok = ref('')
const pdfUrl = ref('')
const base = computed(() => `/organizer/events/${props.eventId}`)
const min = computed(() => data.value?.min_scans ?? 3)

async function load() {
  loading.value = true
  try {
    data.value = await api(base.value + '/scan-alerts', { query: { page: page.value } })
    // The last ticket of the last page was just handled.
    if (!data.value.data.length && page.value > 1) { page.value = data.value.meta.last_page; await load() }
  } catch (e) { err.value = errorMessage(e, t) } finally { loading.value = false }
}
onMounted(load)
function go(p: number) { page.value = p; load() }

type Action = 'watch' | 'suspend' | 'reissue'
const dialog = ref<{ action: Action; ticket: any } | null>(null)
const text = ref('')
const busy = ref('')
const minText = computed(() => (dialog.value?.action === 'watch' ? 3 : 5))
const dialogTitle = computed(() => {
  if (!dialog.value) return ''
  const label = { watch: t('board.watch'), suspend: t('board.suspend'), reissue: t('scans.new_qr') }[dialog.value.action]
  return t('board.ticket_no', { n: dialog.value.ticket.serial }) + ': ' + label
})
const canAct = (r: any) => ['active', 'inactive'].includes(r.status)
function ask(action: Action, ticket: any) {
  dialogErr.value = ''
  text.value = action === 'watch' ? ticket.watch_note || '' : ''
  dialog.value = { action, ticket }
}
const dialogErr = ref('')

async function run(id: string, fn: () => Promise<any>, message: string): Promise<any> {
  busy.value = id
  err.value = ''
  ok.value = ''
  pdfUrl.value = ''
  try {
    const r = await fn()
    ok.value = message
    await load()
    emit('changed')
    return r
  } finally { busy.value = '' }
}
async function submit() {
  if (!dialog.value || text.value.trim().length < minText.value) return
  const { action, ticket } = dialog.value
  dialogErr.value = ''
  const post = (path: string, body: Record<string, any>) => withConfirm(() => api<any>(base.value + path, { method: 'POST', body }))
  try {
    if (action === 'watch') await run(ticket.id, () => post(`/board/${ticket.id}/watch`, { note: text.value }), t('board.watched_ok'))
    else if (action === 'suspend') await run(ticket.id, () => post(`/board/${ticket.id}/suspend`, { reason: text.value }), t('board.suspended_ok'))
    else {
      const r = await run(ticket.id, () => post(`/tickets/${ticket.id}/reissue`, { reason: text.value }), t('scans.new_qr_ok', { n: ticket.serial }))
      pdfUrl.value = r.pdf_url
    }
    dialog.value = null
  } catch (e) { dialogErr.value = errorMessage(e, t) }
}
async function simple(ticket: any, fn: () => Promise<any>, message: string) {
  try { await run(ticket.id, fn, message) } catch (e) { err.value = errorMessage(e, t) }
}
const restore = (r: any) => simple(r, () => withConfirm(() => api(`${base.value}/board/${r.id}/unsuspend`, { method: 'POST', body: {} })), t('board.restored_ok'))
const review = (r: any) => simple(r, () => api(`${base.value}/scan-alerts/${r.id}/reviewed`, { method: 'POST', body: {} }), t('scans.reviewed_ok', { n: r.serial, min: min.value }))
const tone = (s: string) => (({ active: 'green', used: 'blue', inactive: 'orange', suspended: 'red', void: 'red' } as Record<string, any>)[s] || 'gray')
</script>

<template>
  <section class="space-y-4">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div class="max-w-3xl">
        <h2 class="text-lg font-semibold">{{ t('scans.title') }}</h2>
        <p class="mt-1 text-sm text-muted">{{ t('scans.help', { n: min }) }}</p>
      </div>
      <UiButton size="sm" variant="secondary" :loading="loading" @click="err = ''; load()"><UiIcon name="refresh" class="size-4" />{{ t('scans.refresh') }}</UiButton>
    </div>
    <UiAlert v-if="err" tone="error">{{ err }}</UiAlert>
    <UiAlert v-if="ok" tone="success">{{ ok }} <a v-if="pdfUrl" :href="pdfUrl" target="_blank" rel="noopener" class="font-semibold underline">{{ t('scans.open_pdf') }}</a></UiAlert>

    <div v-if="!data && loading" class="grid place-items-center py-16"><UiSpinner class="size-7" /></div>
    <p v-else-if="data && !data.data.length" class="rounded-2xl bg-white p-8 text-center text-muted ring-1 ring-line">{{ t('scans.empty', { n: min }) }}</p>
    <div v-else-if="data" class="overflow-x-auto rounded-xl border border-line bg-white" :class="loading && 'opacity-60'">
      <table class="tbl">
        <thead>
          <tr>
            <th>{{ t('scans.ticket') }}</th><th>{{ t('scans.scans') }}</th><th>{{ t('scans.sources') }}</th><th>{{ t('scans.last') }}</th>
            <th>{{ t('scans.customer') }}</th><th>{{ t('common.status') }}</th><th>{{ t('common.actions') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in data.data" :key="r.id" :class="r.suspicious && 'bg-bad-50/50'">
            <td class="whitespace-nowrap">
              <span class="font-display tabular block text-lg font-bold text-night">{{ r.serial }}</span>
              <span class="block">{{ tx(r.ticket_type, 'name') }}</span>
              <span class="block text-xs text-muted">{{ t('board.' + r.channel) }}</span>
            </td>
            <td class="whitespace-nowrap">
              <span class="font-display tabular block text-lg font-bold" :class="r.suspicious ? 'text-bad' : 'text-night'">{{ r.scans }}</span>
              <UiBadge v-if="r.suspicious" tone="red">{{ t('scans.suspicious') }}</UiBadge>
              <span v-if="r.old_scans" class="mt-1 block text-xs text-bad-700">{{ t('scans.old', { n: r.old_scans }) }}</span>
            </td>
            <td class="whitespace-nowrap">
              <span class="block">{{ t('scans.networks', { n: r.networks }) }}</span>
              <span class="block">{{ t('scans.devices', { n: r.devices }) }}</span>
              <span class="block text-xs text-muted">{{ t('scans.at_gate') }}: {{ r.gate_scans }}</span>
            </td>
            <td class="min-w-32">{{ formatEventDate(r.last_at, locale) }}</td>
            <td class="min-w-36">
              <span class="block font-semibold">{{ r.holder_name || (r.holder_phone_masked ? '' : '-') }}</span>
              <span class="tabular block">{{ r.holder_phone_masked }}</span>
              <span v-if="r.order_code" class="block text-xs text-muted">{{ t('scans.order', { code: r.order_code }) }}</span>
              <span v-if="r.seller" class="block text-xs text-muted">{{ t('scans.seller', { name: r.seller }) }}</span>
            </td>
            <td>
              <UiBadge :tone="tone(r.status)">{{ t('board.status.' + r.status) }}</UiBadge>
              <span v-if="r.watch_note" class="mt-1 flex items-center gap-1 text-xs text-warn"><UiIcon name="eye" class="size-3.5 shrink-0" />{{ t('board.watched') }}</span>
            </td>
            <td>
              <div class="flex min-w-56 flex-wrap gap-1.5">
                <UiButton v-if="canAct(r)" size="sm" variant="secondary" :disabled="!!busy" @click="ask('watch', r)">{{ t('scans.watch') }}</UiButton>
                <UiButton v-if="canAct(r)" size="sm" variant="secondary" :disabled="!!busy" @click="ask('suspend', r)">{{ t('board.suspend') }}</UiButton>
                <UiButton v-if="r.status === 'suspended'" size="sm" variant="secondary" :disabled="!!busy" @click="restore(r)">{{ t('board.restore') }}</UiButton>
                <UiButton v-if="canAct(r) || r.status === 'suspended'" size="sm" variant="secondary" :disabled="!!busy" @click="ask('reissue', r)">{{ t('scans.new_qr') }}</UiButton>
                <UiButton size="sm" variant="ghost" :loading="busy === r.id" :disabled="!!busy" @click="review(r)">{{ t('scans.reviewed') }}</UiButton>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <div v-if="data && data.meta.last_page > 1" class="flex items-center justify-between text-sm">
      <UiButton size="sm" variant="secondary" :disabled="page <= 1 || loading" @click="go(page - 1)">{{ t('common.previous') }}</UiButton>
      <span class="text-muted">{{ t('common.page_of', { page: data.meta.page, last: data.meta.last_page }) }}</span>
      <UiButton size="sm" variant="secondary" :disabled="page >= data.meta.last_page || loading" @click="go(page + 1)">{{ t('common.next') }}</UiButton>
    </div>

    <UiModal :open="!!dialog" :title="dialogTitle" @close="dialog = null">
      <form v-if="dialog" class="space-y-3" @submit.prevent="submit">
        <p class="text-sm text-muted">{{ dialog.action === 'watch' ? t('board.watch_help') : dialog.action === 'suspend' ? t('board.suspend_help') : t('scans.new_qr_help') }}</p>
        <UiAlert v-if="dialogErr" tone="error">{{ dialogErr }}</UiAlert>
        <UiField v-slot="{ id }" :label="dialog.action === 'watch' ? t('board.watch_note') : t('board.reason')">
          <input :id="id" v-model="text" class="field-input" :minlength="minText" maxlength="255" required :placeholder="dialog.action === 'watch' ? t('board.watch_ph') : t('board.reason_ph')" />
        </UiField>
        <div class="flex gap-2">
          <UiButton type="submit" :variant="dialog.action === 'suspend' ? 'danger' : 'primary'" :loading="!!busy" :disabled="text.trim().length < minText">{{ dialog.action === 'watch' ? t('common.save') : dialog.action === 'suspend' ? t('board.suspend') : t('scans.new_qr') }}</UiButton>
          <UiButton variant="ghost" @click="dialog = null">{{ t('common.cancel') }}</UiButton>
        </div>
      </form>
    </UiModal>
  </section>
</template>

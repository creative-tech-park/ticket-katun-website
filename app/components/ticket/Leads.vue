<script setup lang="ts">
/**
 * Phone numbers customers typed on the page of a ticket that was activated without one, with the
 * history per ticket. Shared by the organizer panel (event tab) and the admin panel.
 */
const props = defineProps<{ eventId: string }>()
const { t, locale } = useI18n()
const { tx } = useLocaleText()
const { isOwner } = useAuth()
const { withConfirm } = usePasswordConfirm()
const data = ref<any>(null)
const page = ref(1)
const q = ref('')
const full = ref(false)
const loading = ref(false)
const err = ref('')
const base = computed(() => `/organizer/events/${props.eventId}/leads`)

async function load(showFull = full.value) {
  loading.value = true
  err.value = ''
  try {
    const query = { page: page.value, q: q.value.trim() || undefined, full_phones: showFull ? 1 : undefined }
    data.value = await withConfirm(() => api(base.value, { query }))
    full.value = data.value.full_phones
  } catch (e) { err.value = errorMessage(e, t) } finally { loading.value = false }
}
onMounted(() => load())
function go(p: number) { page.value = p; load() }
async function exportCsv() {
  err.value = ''
  try { await withConfirm(() => downloadApi(base.value + '/export' + (full.value ? '?full_phones=1' : ''), 'customer-numbers.csv')) } catch (e) { err.value = errorMessage(e, t) }
}
const tone = (s: string) => (({ active: 'green', used: 'blue', inactive: 'orange', suspended: 'red', void: 'red' } as Record<string, any>)[s] || 'gray')
</script>

<template>
  <section class="space-y-4">
    <div class="max-w-3xl">
      <h2 class="text-lg font-semibold">{{ t('leads.title') }}</h2>
      <p class="mt-1 text-sm text-muted">{{ t('leads.help') }}</p>
    </div>
    <UiAlert v-if="err" tone="error">{{ err }}</UiAlert>
    <form class="flex flex-wrap items-end gap-2" @submit.prevent="go(1)">
      <UiField v-slot="{ id }" :label="t('leads.search')" class="w-full sm:w-72"><input :id="id" v-model="q" class="field-input" maxlength="20" inputmode="tel" /></UiField>
      <UiButton type="submit" variant="secondary" :loading="loading">{{ t('common.search') }}</UiButton>
      <div class="flex flex-wrap gap-2 sm:ml-auto">
        <UiButton v-if="isOwner" variant="secondary" :disabled="loading" @click="load(!full)"><UiIcon name="eye" class="size-4" />{{ t(full ? 'leads.hide_full' : 'leads.show_full') }}</UiButton>
        <UiButton variant="secondary" @click="exportCsv"><UiIcon name="download" class="size-4" />{{ t('org.export_csv') }}</UiButton>
      </div>
    </form>
    <div v-if="!data && loading" class="grid place-items-center py-16"><UiSpinner class="size-7" /></div>
    <p v-else-if="data && !data.data.length" class="rounded-2xl bg-white p-8 text-center text-muted ring-1 ring-line">{{ t('leads.empty') }}</p>
    <div v-else-if="data" class="overflow-x-auto rounded-xl border border-line bg-white" :class="loading && 'opacity-60'">
      <table class="tbl">
        <thead><tr><th>{{ t('scans.ticket') }}</th><th>{{ t('leads.numbers') }}</th><th>{{ t('org.bulk.seller') }}</th><th>{{ t('common.status') }}</th></tr></thead>
        <tbody>
          <tr v-for="r in data.data" :key="r.id" :class="r.phones > 1 && 'bg-warn-50/50'">
            <td class="whitespace-nowrap"><span class="font-display tabular block text-lg font-bold text-night">{{ r.serial }}</span>{{ tx(r.ticket_type, 'name') }}</td>
            <td>
              <UiBadge v-if="r.phones > 1" tone="orange" class="mb-1">{{ t('leads.different', { n: r.phones }) }}</UiBadge>
              <ul class="space-y-1">
                <li v-for="(h, i) in r.history" :key="i" class="whitespace-nowrap">
                  <a v-if="data.full_phones" :href="'tel:' + h.phone" class="tabular font-semibold underline">{{ h.phone }}</a><span v-else class="tabular font-semibold">{{ h.phone }}</span>
                  <span class="ml-2 text-xs text-muted">{{ t('leads.device', { n: h.device }) }}, {{ formatEventDate(h.at, locale) }}</span>
                </li>
              </ul>
            </td>
            <td>{{ r.seller || t('org.bulk.organizer') }}</td>
            <td><UiBadge :tone="tone(r.status)">{{ t('board.status.' + r.status) }}</UiBadge></td>
          </tr>
        </tbody>
      </table>
    </div>
    <div v-if="data && data.meta.last_page > 1" class="flex items-center justify-between text-sm">
      <UiButton size="sm" variant="secondary" :disabled="page <= 1 || loading" @click="go(page - 1)">{{ t('common.previous') }}</UiButton>
      <span class="text-muted">{{ t('common.page_of', { page: data.meta.page, last: data.meta.last_page }) }}</span>
      <UiButton size="sm" variant="secondary" :disabled="page >= data.meta.last_page || loading" @click="go(page + 1)">{{ t('common.next') }}</UiButton>
    </div>
  </section>
</template>

<script setup lang="ts">
/** Customer numbers of every organizer: choose an event, then the same table the organizer sees. */
definePageMeta({ layout: 'panel', middleware: 'admin' })
const { t } = useI18n()
const { tx } = useLocaleText()
const { org } = useAuth()
const events = ref<any[] | null>(null)
const picked = ref<any>(null)
const err = ref('')
onMounted(async () => {
  try { events.value = (await api('/admin/leads')).data } catch (e) { err.value = errorMessage(e, t) }
})
function pick(e: any) {
  org.value = e.organization_id
  sessionStorage.setItem('tk-admin-org', e.organization_id)
  sessionStorage.setItem('tk-admin-org-name', e.organization)
  picked.value = e
}
</script>

<template>
  <div class="space-y-6">
    <h1 class="font-display text-2xl font-bold text-night">{{ t('admin.nav.leads') }}</h1>
    <UiAlert v-if="err" tone="error">{{ err }}</UiAlert>
    <section v-if="events" class="rounded-xl border border-line bg-white p-4">
      <p class="text-sm text-muted">{{ events.length ? t('leads.pick_event') : t('leads.none') }}</p>
      <div v-if="events.length" class="mt-3 overflow-x-auto">
        <table class="tbl">
          <thead><tr><th>{{ t('org.events') }}</th><th>{{ t('admin.nav.organizations') }}</th><th>{{ t('scans.ticket') }}</th><th>{{ t('leads.numbers') }}</th></tr></thead>
          <tbody>
            <tr v-for="e in events" :key="e.event_id" :class="picked?.event_id === e.event_id && 'bg-surface'">
              <td><button type="button" class="text-left font-semibold text-brand-600 hover:underline" :aria-pressed="picked?.event_id === e.event_id" @click="pick(e)">{{ tx(e, 'title') }}</button></td>
              <td>{{ e.organization }}</td><td class="tabular">{{ e.tickets }}</td><td class="tabular">{{ e.phones }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
    <TicketLeads v-if="picked" :key="picked.event_id" :event-id="picked.event_id" />
  </div>
</template>

<script setup lang="ts">
/**
 * Asks for the visitor's phone number over the blurred ticket page. Shown only for a ticket that was
 * activated without a customer number, once per browser (the server remembers the device).
 */
import type { VerifyData } from '~/types/api'
const props = defineProps<{ path: string; ticket: VerifyData }>()
const emit = defineEmits<{ shown: [data: VerifyData] }>()
const { t, locale } = useI18n()
const { tx } = useLocaleText()
const switchLocalePath = useSwitchLocalePath()
const phone = ref('')
const err = ref('')
const busy = ref(false)
const ready = ref(false)
const panel = ref<HTMLElement | null>(null)
const root = import.meta.client ? document.documentElement : null

onMounted(() => {
  ready.value = true // before this a tap would send the form as a plain page request
  if (root) root.style.overflow = 'hidden'
  panel.value?.querySelector('input')?.focus()
})
onBeforeUnmount(() => { if (root) root.style.overflow = '' })

/** Keep Tab inside the box: the page behind it is hidden. */
function trap(e: KeyboardEvent) {
  const f = [...(panel.value?.querySelectorAll<HTMLElement>('input, button:not([disabled]), a[href]') || [])]
  const edge = e.shiftKey ? f[0] : f.at(-1)
  if (document.activeElement !== edge) return
  e.preventDefault()
  ;(e.shiftKey ? f.at(-1) : f[0])?.focus()
}
async function submit() {
  if (busy.value) return
  err.value = ''
  // A Bangla keyboard types ০-৯.
  const number = phone.value.replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6))
  if (!isValidBdPhone(number)) { err.value = t('errors.code.INVALID_PHONE'); return }
  busy.value = true
  try {
    emit('shown', (await api<{ data: VerifyData }>(props.path, { method: 'POST', body: { phone: number } })).data)
  } catch (e) { err.value = errorMessage(e, t) } finally { busy.value = false }
}
</script>

<template>
  <div class="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-night/15 p-4 backdrop-blur-lg" @keydown.tab="trap">
    <div ref="panel" role="dialog" aria-modal="true" aria-labelledby="ask-title" class="glass-light w-full max-w-sm rounded-3xl p-6 shadow-2xl">
      <div class="flex items-start justify-between gap-3">
        <span class="grid size-12 place-items-center rounded-full bg-verify text-white"><UiIcon name="check" class="size-7" /></span>
        <NuxtLink :to="switchLocalePath(locale === 'bn' ? 'en' : 'bn')" class="rounded-lg px-2 py-1 text-sm font-semibold hover:bg-white/60">{{ locale === 'bn' ? 'English' : 'বাংলা' }}</NuxtLink>
      </div>
      <h1 id="ask-title" class="mt-4 text-2xl font-bold text-night">{{ t('ask.title') }}</h1>
      <p class="mt-1 text-[15px]">{{ tx(ticket.event, 'title') }}, {{ t('ask.serial', { n: ticket.serial_label.split('/')[0] }) }}</p>
      <form class="mt-5 space-y-3" novalidate @submit.prevent="submit">
        <UiField v-slot="{ id, describedby, invalid }" :label="t('ask.label')" :error="err">
          <input :id="id" v-model="phone" type="tel" inputmode="tel" autocomplete="tel-national" maxlength="20" placeholder="01XXXXXXXXX" class="field-input py-3 text-lg tracking-wide" :aria-describedby="describedby" :aria-invalid="invalid" />
        </UiField>
        <UiButton type="submit" block :loading="busy" :disabled="!ready">{{ t('ask.submit') }}</UiButton>
      </form>
      <p class="mt-4 text-sm text-ink/75">{{ t('ask.note') }}</p>
    </div>
  </div>
</template>

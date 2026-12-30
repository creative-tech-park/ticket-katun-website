<script setup lang="ts">
/**
 * Optional phone step on a valid ticket at the gate. With a number on the ticket (or numbers typed on
 * its page) the guest says theirs in full and the server compares; without one, staff can add it.
 * Nothing here blocks entry.
 */
import type { GateCustomer } from '~/types/api'
const props = defineProps<{ customer: GateCustomer; call: (path: string, body: any) => Promise<any> }>()
const emit = defineEmits<{ saved: [masked: string] }>()
const { t } = useI18n()
const id = useId()
const phone = ref('')
const err = ref('')
const busy = ref('')
const answer = ref<null | 'match' | 'nomatch' | 'saved'>(null)
const number = ref('')
const adding = computed(() => !props.customer.numbers.length)
const complete = computed(() => phone.value.length === 11)

async function send(what: 'phone-check' | 'customer') {
  if (busy.value || !complete.value) return
  err.value = ''
  if (!isValidBdPhone(phone.value)) { err.value = t('errors.code.INVALID_PHONE'); return }
  busy.value = what
  const typed = phone.value
  try {
    const r = await props.call('/gate/' + what, { phone_check: props.customer.proof, phone: typed })
    if (what === 'customer') emit('saved', r.number)
    else if (phone.value !== typed) return // changed while the server was answering
    number.value = r.number || ''
    answer.value = what === 'customer' ? 'saved' : r.match ? 'match' : 'nomatch'
    if (answer.value !== 'nomatch') phone.value = ''
  } catch (e) { err.value = errorMessage(e, t) } finally { busy.value = '' }
}
const submit = () => send(adding.value ? 'customer' : 'phone-check')
watch(phone, (v) => {
  if (!v) return
  answer.value = null
  err.value = ''
  if (!adding.value && complete.value) submit() // the last digit asks by itself; saving always needs a tap
})
</script>

<template>
  <section class="rounded-xl bg-white p-3 text-ink tall:rounded-2xl tall:p-4">
    <p v-if="answer === 'match' || answer === 'saved'" class="flex items-center gap-2 text-lg font-bold text-verify" role="status">
      <UiIcon name="check" class="size-6 shrink-0" /><span>{{ t(answer === 'match' ? 'gate.hidden_match' : 'gate.phone_saved') }} <span class="tabular whitespace-nowrap">{{ number }}</span></span>
    </p>
    <form v-else novalidate @submit.prevent="submit">
      <div class="flex items-baseline justify-between gap-2">
        <label :for="id" class="font-bold leading-snug tall:text-lg">{{ t(adding ? 'gate.phone_add_title' : 'gate.phone_check_title') }}</label>
        <span class="tabular shrink-0 text-sm text-muted" aria-hidden="true">{{ phone.length }}/11</span>
      </div>
      <!-- On a low screen the tip is only read out, to keep everything in view. -->
      <p :id="id + '-tip'" class="text-sm leading-snug text-ink/75 max-tall:sr-only">{{ t(adding ? 'gate.phone_add_tip' : customer.known ? 'gate.phone_check_tip' : 'gate.phone_check_tip_page') }}</p>
      <div class="mt-1.5 flex gap-2">
        <StaffPhonePin :id="id" v-model="phone" class="min-w-0 flex-1" :label="t('gate.phone_full')" :invalid="!!err || answer === 'nomatch'" :describedby="id + '-tip ' + id + '-out'" />
        <UiButton type="submit" :loading="!!busy" :disabled="!complete">{{ t(adding ? 'common.save' : 'gate.phone_verify') }}</UiButton>
      </div>
      <div :id="id + '-out'" aria-live="polite">
        <p v-if="err" class="mt-1.5 text-sm font-semibold leading-snug text-bad">{{ err }}</p>
        <div v-else-if="answer === 'nomatch'" class="mt-1.5 flex items-center justify-between gap-3">
          <p class="flex items-center gap-1.5 font-bold text-bad"><UiIcon name="x" class="size-5 shrink-0" />{{ t('gate.hidden_nomatch') }}</p>
          <button v-if="!customer.known" type="button" class="min-h-9 text-right text-sm font-semibold underline underline-offset-4" :disabled="!!busy" @click="send('customer')">{{ t('gate.phone_save_this') }}</button>
        </div>
      </div>
    </form>
  </section>
</template>

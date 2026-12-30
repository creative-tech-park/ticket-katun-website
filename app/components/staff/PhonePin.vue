<script setup lang="ts">
/**
 * A phone number typed like a PIN: every digit turns into a star, only the newest one shows for a
 * moment, so gate staff cannot read or remember a guest's number. Opens the number keypad.
 */
const LENGTH = 11
const SHOW_MS = 700
defineProps<{ id: string; label: string; invalid?: boolean; describedby?: string }>()
const phone = defineModel<string>({ required: true })
const { t } = useI18n()
const input = ref<HTMLInputElement | null>(null)
const showLast = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(timer))

const stars = computed(() => {
  const n = phone.value.length
  return n && showLast.value ? '*'.repeat(n - 1) + phone.value.at(-1) : '*'.repeat(n)
})

function onInput(e: Event) {
  const el = e.target as HTMLInputElement
  const next = phoneDigits(el.value).slice(0, LENGTH)
  el.value = next
  clearTimeout(timer)
  // Only a digit that was just typed is shown, never one uncovered by deleting, or a pasted number.
  showLast.value = next.length === phone.value.length + 1
  if (showLast.value) timer = setTimeout(() => (showLast.value = false), SHOW_MS)
  phone.value = next
  // All digits are in: close the phone's keypad, so the answer and Approve are in view.
  if (next.length === LENGTH && isValidBdPhone(next)) input.value?.blur()
}
/** The digits are invisible, so typing always continues at the end. */
function toEnd() {
  const el = input.value
  if (el) el.setSelectionRange(el.value.length, el.value.length)
}
function clear() {
  phone.value = ''
  showLast.value = false
  if (input.value) input.value.value = ''
  input.value?.focus()
}
</script>

<template>
  <div class="relative flex h-12 items-center rounded-xl border-2 bg-white pl-3 pr-1 tall:h-14 text-ink focus-within:border-night focus-within:ring-4 focus-within:ring-night/10" :class="invalid ? 'border-bad' : 'border-line'">
    <span class="tabular min-w-0 flex-1 truncate" :class="phone ? 'text-xl font-bold tracking-[0.08em]' : 'text-lg tracking-[0.02em] text-muted'" aria-hidden="true">{{ phone ? stars : '01XXXXXXXXX' }}</span>
    <!-- Lies over the stars and is fully transparent: the real digits are never painted. -->
    <input
      :id="id" ref="input" :value="phone" type="tel" inputmode="numeric" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="done"
      class="absolute inset-0 h-full w-full cursor-text rounded-xl text-base opacity-0" :aria-label="label" :aria-invalid="invalid" :aria-describedby="describedby"
      @input="onInput" @focus="toEnd" @click="toEnd" @copy.prevent @cut.prevent @dragstart.prevent @contextmenu.prevent
    />
    <button v-if="phone" type="button" class="relative grid size-9 shrink-0 place-items-center rounded-lg hover:bg-surface" :aria-label="t('gate.phone_clear')" @click="clear"><UiIcon name="x" class="size-5" /></button>
  </div>
</template>

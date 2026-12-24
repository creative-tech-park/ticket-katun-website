<script setup lang="ts">
/** "Continue with Google". Loaded only when the admin turned Google sign-in on; renders nothing otherwise. */
const props = defineProps<{ clientId: string | null }>()
const emit = defineEmits<{ credential: [string] }>()
const { t, locale } = useI18n()
const el = ref<HTMLElement | null>(null)
onMounted(() => {
  if (!props.clientId || !el.value) return
  const s = document.createElement('script')
  s.src = 'https://accounts.google.com/gsi/client'
  s.async = true
  s.onload = () => {
    const g = (window as any).google?.accounts?.id
    if (!g) return
    g.initialize({ client_id: props.clientId, callback: (r: { credential: string }) => emit('credential', r.credential) })
    g.renderButton(el.value, { theme: 'outline', size: 'large', shape: 'pill', width: 320, text: 'continue_with', locale: locale.value === 'bn' ? 'bn' : 'en' })
  }
  document.head.appendChild(s)
})
</script>

<template>
  <div v-if="clientId" class="mt-6">
    <div class="flex items-center gap-3 text-sm text-muted"><span class="h-px flex-1 bg-line" />{{ t('auth.or') }}<span class="h-px flex-1 bg-line" /></div>
    <div ref="el" class="mt-4 flex min-h-11 justify-center" />
  </div>
</template>

<script setup lang="ts">
/** Change (or first set) the signed-in account's password. Other devices are signed out by the API. */
const emit = defineEmits<{ saved: [] }>()
const { t } = useI18n()
const { user, setUser } = useAuth()
const pw = reactive({ current_password: '', password: '' })
const ok = ref(false)
const { busy, err, submit } = useAuthForm(async () => {
  ok.value = false
  setUser((await api('/auth/password', { method: 'PUT', body: pw })).user)
  pw.current_password = ''
  pw.password = ''
  ok.value = true
  emit('saved')
})
</script>

<template>
  <form class="space-y-4" @submit.prevent="submit()">
    <div><h2 class="text-lg font-semibold text-night">{{ user?.has_password ? t('account.change_password') : t('account.set_password') }}</h2><p class="mt-1 text-sm text-muted">{{ t('account.password_text') }}</p></div>
    <UiAlert v-if="ok" tone="success">{{ t('account.password_saved') }}</UiAlert>
    <UiAlert v-if="err" tone="error">{{ err }}</UiAlert>
    <UiField v-if="user?.has_password" v-slot="{ id }" :label="t('account.current_password')"><AuthPasswordInput :id="id" v-model="pw.current_password" autocomplete="current-password" required /></UiField>
    <UiField v-slot="{ id, describedby }" :label="t('account.new_password')" :hint="t('auth.password_hint')"><AuthPasswordInput :id="id" v-model="pw.password" autocomplete="new-password" minlength="10" required :aria-describedby="describedby" /></UiField>
    <UiButton type="submit" :loading="busy">{{ t('common.save') }}</UiButton>
  </form>
</template>

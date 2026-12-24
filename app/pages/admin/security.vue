<script setup lang="ts">
/** The admin's own password and two-factor setup. */
definePageMeta({ layout: 'panel', middleware: 'admin' })
const { t } = useI18n()
</script>

<template>
  <div class="max-w-2xl space-y-6">
    <h1 class="font-display text-2xl font-bold text-night">{{ t('account.nav.security') }}</h1>
    <AuthChangePassword class="rounded-2xl bg-white p-6 ring-1 ring-line" />
    <TwoFactorSetup />
  </div>
</template>

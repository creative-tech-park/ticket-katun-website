<script setup lang="ts">
/**
 * Brand logo from the official logo pack (public/brand). `dark` picks the reverse version (white
 * "ticket", red "katun") for dark backgrounds. An admin upload for the same background
 * (Admin → Settings) wins.
 */
const props = withDefaults(defineProps<{ dark?: boolean; size?: 'sm' | 'md' }>(), { dark: false, size: 'md' })
const settings = await useSiteSettings()
// The wordmark is 633 × 88 (≈ 7.2 : 1). Pack minimum on screen: 70 px wide.
const src = computed(() => (props.dark
  ? settings.value.logo_dark || '/brand/logo-reverse.svg'
  : settings.value.logo || '/brand/logo.svg'))
const h = computed(() => (props.size === 'sm' ? 'h-5 sm:h-6' : 'h-6 sm:h-7'))
</script>

<template>
  <img :src="src" :alt="settings.brand_name" :class="[h, 'w-auto shrink-0']" width="202" height="28" />
</template>

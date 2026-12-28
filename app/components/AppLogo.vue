<script setup lang="ts">
/**
 * The logo uploaded in Admin → Settings: `dark` picks the one for dark backgrounds.
 * With nothing uploaded, the brand name is shown as text.
 */
const props = withDefaults(defineProps<{ dark?: boolean; size?: 'sm' | 'md' }>(), { dark: false, size: 'md' })
const settings = await useSiteSettings()
const src = computed(() => (props.dark ? settings.value.logo_dark : settings.value.logo))
const h = computed(() => (props.size === 'sm' ? 'h-5 sm:h-6' : 'h-6 sm:h-7'))
</script>

<template>
  <!-- Both uploads are in the page from the start, so switching background never waits for a download. -->
  <span class="inline-flex shrink-0 items-center">
    <img v-if="settings.logo" v-show="!dark" :src="settings.logo" :alt="settings.brand_name" :class="[h, 'w-auto']" height="28" />
    <img v-if="settings.logo_dark" v-show="dark" :src="settings.logo_dark" :alt="settings.brand_name" :class="[h, 'w-auto']" height="28" />
    <span v-if="!src" :class="['font-display text-lg font-bold leading-none', dark ? 'text-white' : 'text-night']">{{ settings.brand_name }}</span>
  </span>
</template>

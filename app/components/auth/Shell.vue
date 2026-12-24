<script setup lang="ts">
/** Two-column frame shared by the customer login, customer sign-up and organizer sign-up pages. */
defineProps<{ title: string; subtitle?: string; sideTitle: string; points: string[] }>()
</script>

<template>
  <div class="container-page grid py-10 sm:py-14 lg:min-h-[calc(100vh-4rem)] lg:grid-cols-2 lg:items-center lg:gap-16">
    <div class="mx-auto w-full max-w-md">
      <h1 class="font-display text-3xl font-bold text-balance text-night">{{ title }}</h1>
      <p v-if="subtitle" class="mt-2 text-[15px] text-muted">{{ subtitle }}</p>
      <slot />
    </div>
    <aside class="relative hidden self-stretch overflow-hidden rounded-[28px] bg-night p-10 text-white lg:flex lg:flex-col lg:justify-end">
      <img src="/images/crowd.webp" alt="" width="1600" height="900" class="absolute inset-0 h-full w-full object-cover opacity-30" />
      <div class="relative">
        <h2 class="font-display text-[30px] font-bold leading-tight text-balance">{{ sideTitle }}</h2>
        <ul class="mt-6 space-y-3.5 text-[16px] text-white/85">
          <li v-for="p in points" :key="p" class="flex gap-3"><UiIcon name="check" class="mt-1 size-5 shrink-0 text-marigold" />{{ p }}</li>
        </ul>
      </div>
    </aside>
  </div>
</template>

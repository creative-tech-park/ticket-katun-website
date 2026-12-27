<script setup lang="ts">
const { t } = useI18n()
const localePath = useLocalePath()
</script>

<template>
  <CmsPage slug="terms">
    <!-- Part of the site itself, below the text edited in Admin → Content. -->
    <section class="prose-tk">
      <h2>{{ t('terms_role.title') }}</h2>
      <p>{{ t('terms_role.p1') }}</p>
      <p>{{ t('terms_role.p2') }}</p>
      <ul>
        <li v-for="k in ['l1', 'l2', 'l3', 'l4']" :key="k">{{ t('terms_role.' + k) }}</li>
      </ul>
      <p>{{ t('terms_role.p3') }}</p>
      <p>{{ t('terms_role.p4') }} <NuxtLink :to="localePath('/refund-policy')">{{ t('footer.refund') }}</NuxtLink></p>
    </section>
  </CmsPage>
</template>

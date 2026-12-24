<script setup lang="ts">
/** Password field with a Show / Hide button. Pass id, autocomplete, minlength… as normal attributes. */
defineOptions({ inheritAttrs: false })
const model = defineModel<string>({ default: '' })
const { t } = useI18n()
const shown = ref(false)
</script>

<template>
  <div class="relative">
    <input v-bind="$attrs" v-model="model" :type="shown ? 'text' : 'password'" class="field-input pr-20" autocapitalize="off" spellcheck="false" maxlength="191" />
    <button type="button" class="absolute inset-y-1 right-1 rounded-lg px-3 text-sm font-semibold text-muted hover:text-ink" :aria-label="t(shown ? 'auth.hide_password' : 'auth.show_password')" @click="shown = !shown">{{ t(shown ? 'auth.hide' : 'auth.show') }}</button>
  </div>
</template>

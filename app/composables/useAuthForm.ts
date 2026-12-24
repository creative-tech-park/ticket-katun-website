/**
 * Submit state for the auth forms: busy flag, translated error, field errors (first one gets focus) and
 * `taken`, true when the e-mail or phone already has an account so the page can offer the login link.
 */
export function useAuthForm<A extends unknown[]>(send: (...args: A) => Promise<void>) {
  const { t } = useI18n()
  const busy = ref(false)
  const err = ref('')
  const fields = ref<Record<string, string[]>>({})
  const taken = ref(false)

  async function submit(...args: A) {
    if (busy.value) return
    busy.value = true
    err.value = ''
    fields.value = {}
    taken.value = false
    try {
      await send(...args)
    } catch (e) {
      err.value = errorMessage(e, t)
      if (e instanceof ApiError) {
        taken.value = e.code === 'EMAIL_TAKEN' || e.code === 'PHONE_TAKEN'
        const names = Object.keys(e.fields)
        // One known problem: show the same translated sentence beside its field.
        fields.value = names.length === 1 && e.code !== 'VALIDATION_FAILED' ? { [names[0]!]: [err.value] } : e.fields
        await nextTick()
        document.querySelector<HTMLElement>('form [aria-invalid="true"]')?.focus()
      }
    } finally {
      busy.value = false
    }
  }
  return { busy, err, fields, taken, submit }
}

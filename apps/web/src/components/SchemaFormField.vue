<template>
  <n-select
    v-if="fieldMeta.type === 'singleSelect' && fieldMeta.ui?.options"
    v-model:value="internalValue"
    :options="normalizeOptions(fieldMeta.ui.options)"
    clearable
  />
  <n-input-number
    v-else-if="fieldMeta.type === 'currency'"
    v-model:value="internalValue"
    :min="0"
    style="width: 100%"
  />
  <n-input
    v-else-if="fieldMeta.type === 'longText'"
    v-model:value="internalValue"
    type="textarea"
    :rows="3"
  />
  <n-input
    v-else-if="fieldMeta.type === 'email'"
    v-model:value="internalValue"
    type="email"
  />
  <n-input
    v-else
    v-model:value="internalValue"
  />
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  fields: Record<string, any>
  fieldName: string
}>()
const emit = defineEmits<{
  update: [value: any]
}>()

const fieldMeta = computed(() => props.fields[props.fieldName])

const internalValue = computed({
  get: () => props.fields[props.fieldName]?.value ?? '',
  set: (val) => emit('update', val),
})

function normalizeOptions(options: any): { label: string; value: string }[] {
  if (!options) return []
  if (Array.isArray(options)) {
    return options.map((o: any) =>
      typeof o === 'string' ? { label: o, value: o } : o
    )
  }
  return []
}
</script>

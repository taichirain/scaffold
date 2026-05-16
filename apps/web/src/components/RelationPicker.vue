<template>
  <n-select
    v-model:value="selectedValue"
    :options="options"
    :loading="loading"
    :filterable="false"
    :placeholder="placeholder"
    :disabled="disabled"
    clearable
    remote
    :remote-api="handleSearch"
    @search="handleSearch"
    @clear="handleClear"
  />
</template>

<script setup lang="ts">
import { ref, watch, onMounted } from 'vue'
import axios from 'axios'

const props = withDefaults(defineProps<{
  modelValue?: string | null
  apiPath: string
  labelKey: string
  valueKey?: string
  placeholder?: string
  disabled?: boolean
  pageSize?: number
}>(), {
  modelValue: null,
  valueKey: 'id',
  placeholder: '请选择',
  disabled: false,
  pageSize: 50,
})

const emit = defineEmits<{
  'update:modelValue': [value: string | null]
}>()

const selectedValue = ref<string | null>(props.modelValue)
const loading = ref(false)
const options = ref<{ label: string; value: string }[]>([])

// 同步外部 modelValue
watch(() => props.modelValue, (val) => {
  selectedValue.value = val ?? null
})

watch(selectedValue, (val) => {
  emit('update:modelValue', val)
})

async function fetchOptions(search?: string) {
  loading.value = true
  try {
    const token = localStorage.getItem('scaffold_token')
    const params: Record<string, any> = {
      pageSize: props.pageSize,
      select: `${props.valueKey},${props.labelKey},phone`,
      sort: props.labelKey,
    }
    if (search) params._q = search
    const res = await axios.get(props.apiPath, {
      params,
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
    const items = res.data.data || []
    options.value = items.map((item: any) => ({
      label: item.phone ? `${item[props.labelKey]} (${item.phone})` : item[props.labelKey] || item[props.valueKey],
      value: item[props.valueKey],
    }))
  } finally {
    loading.value = false
  }
}

const handleSearch = async (query: string) => {
  await fetchOptions(query)
}

async function handleClear() {
  options.value = []
}

async function loadInitial() {
  await fetchOptions()
  // 如果有初始选中值，确保它在 options 中
  if (props.modelValue && !options.value.find(o => o.value === props.modelValue)) {
    try {
      const token = localStorage.getItem('scaffold_token')
      const res = await axios.get(`${props.apiPath}/${props.modelValue}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      })
      const item = res.data.data
      if (item) {
        const label = item.phone ? `${item[props.labelKey]} (${item.phone})` : item[props.labelKey] || item[props.valueKey]
        options.value.unshift({
          label,
          value: item[props.valueKey],
        })
      }
    } catch {
      // ignore
    }
  }
}

onMounted(loadInitial)
</script>

<template>
  <div>
    <n-page-header>
      <template #title>{{ modelMeta?.label || modelName }}</template>
      <template #extra>
        <n-button type="primary" @click="router.push(`/${routeBase}/new`)">新建</n-button>
      </template>
    </n-page-header>

    <n-card style="margin-top: 16px">
      <n-space style="margin-bottom: 16px" wrap>
        <n-input v-model:value="search" placeholder="搜索..." clearable style="width: 240px" @keyup.enter="load" />
        <template v-for="filter in filterableFields" :key="filter.key">
          <n-select
            v-if="filter.ui?.options"
            v-model:value="filters[filter.key]"
            :options="normalizeOptions(filter.ui!.options)"
            clearable
            :placeholder="filter.label || filter.key"
            style="width: 120px"
            @update:value="load"
          />
        </template>
        <n-switch v-if="hasSoftDelete" v-model:value="showDeleted" @update:value="load">
          <template #checked>已删除</template>
          <template #unchecked>正常</template>
        </n-switch>
        <span style="font-size: 12px; color: #888; line-height: 28px">共 {{ total }} 条</span>
      </n-space>

      <n-data-table
        :columns="columns"
        :data="data"
        :loading="loading"
        :pagination="pagination"
        :bordered="true"
        :row-key="(row: any) => row.id"
        @update:page="onPageChange"
        @update:sorter="onSorterChange"
      />
    </n-card>
  </div>
</template>

<script setup lang="ts">
import { h, ref, reactive, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { NButton, NTag, NSpace } from 'naive-ui'
import { fetchSchema } from '../services/api'
import http from '../services/api'

const props = defineProps<{ modelName: string }>()
const router = useRouter()

const routeBase = computed(() => {
  // kebab-case + pluralize (naive: just lowercase + 's')
  const kebab = props.modelName
    .replace(/([a-z])([A-Z])/g, '$1-$2')
    .toLowerCase()
  return `${kebab}s`
})

const modelMeta = ref<any>(null)
const schema = ref<any>(null)
const search = ref('')
const showDeleted = ref(false)
const filters = reactive<Record<string, any>>({})
const data = ref<any[]>([])
const loading = ref(false)
const total = ref(0)
const page = ref(1)
const pageSize = 20
const sortField = ref('')
const sortOrder = ref('')

const pagination = reactive({
  page: 1,
  pageSize: 20,
  showSizePicker: false,
  onChange: (p: number) => { page.value = p; load() },
})

/** Fields suitable for filter dropdowns */
const filterableFields = computed(() => {
  if (!modelMeta.value?.fields) return []
  return Object.entries(modelMeta.value.fields)
    .filter(([, f]: [string, any]) =>
      !f.hidden && f.ui?.options && !f.readonly && !f.relation
    )
    .map(([key, f]: [string, any]) => ({ key, ...f }))
})

const hasSoftDelete = computed(() =>
  modelMeta.value?.fields &&
  Object.values(modelMeta.value.fields).some((f: any) => f.softDelete)
)

const columns = computed(() => {
  if (!modelMeta.value?.fields) return []
  const fields = modelMeta.value.fields as Record<string, any>

  const cols: any[] = []

  // Non-hidden scalar fields
  for (const [key, meta] of Object.entries(fields)) {
    const f = meta as any
    if (f.hidden || f.relation) continue

    const col: any = {
      title: f.label || key,
      key,
      sorter: !['longText', 'image'].includes(f.type || ''),
    }

    // Width hints from UI metadata
    if (f.ui?.width) col.width = f.ui.width

    // Custom renderers
    if (f.type === 'singleSelect' && f.ui?.options) {
      col.render = (row: any) => {
        const opts = normalizeOptions(f.ui!.options)
        const match = opts.find((o: any) => o.value === row[key])
        return h(NTag, { type: 'info', size: 'small' }, () => match?.label || row[key])
      }
    } else if (f.type === 'currency') {
      col.render = (row: any) => {
        const sym = f.ui?.symbol || '$'
        return row[key] != null ? `${sym}${row[key]}` : '-'
      }
    }

    cols.push(col)
  }

  // Actions column
  cols.push({
    title: '操作', key: 'actions', width: 200, fixed: 'right',
    render: (row: any) => h(NSpace, null, [
      h(NButton, { size: 'small', onClick: () => router.push(`/${routeBase.value}/${row.id}`) }, '详情'),
      h(NButton, { size: 'small', onClick: () => router.push(`/${routeBase.value}/${row.id}/edit`) }, '编辑'),
      h(NButton, { size: 'small', type: 'error', secondary: true, onClick: () => handleDelete(row.id) }, '删除'),
    ]),
  })

  return cols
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

function onSorterChange(sorter: { columnKey: string; order: 'ascend' | 'descend' } | null) {
  if (sorter && sorter.order) {
    sortField.value = sorter.columnKey
    sortOrder.value = sorter.order as string
  } else {
    sortField.value = ''
    sortOrder.value = ''
  }
  page.value = 1
  load()
}

async function load() {
  loading.value = true
  try {
    const params: Record<string, unknown> = { page: page.value, pageSize }
    if (search.value) params._q = search.value
    if (showDeleted.value) params._deleted = 'only'
    // Add active filter values
    for (const [key, val] of Object.entries(filters)) {
      if (val != null && val !== '') {
        params[`where[${key}]`] = val
      }
    }
    if (sortField.value && sortOrder.value) {
      const dir = sortOrder.value === 'ascend' ? '' : '-'
      params.sort = `${dir}${sortField.value}`
    }
    const res = await http.get(`/${routeBase.value}`, { params })
    data.value = res.data.data
    total.value = res.data.meta.total
    pagination.page = res.data.meta.page
  } finally {
    loading.value = false
  }
}

function onPageChange(p: number) {
  page.value = p
  load()
}

async function handleDelete(id: string) {
  if (!confirm('确认删除？')) return
  await http.delete(`/${routeBase.value}/${id}`)
  load()
}

onMounted(async () => {
  try {
    const schemaRes = await fetchSchema()
    schema.value = schemaRes.data
    modelMeta.value = schemaRes.data.models[props.modelName]
  } catch {
    // fallback: page still renders with empty data
  }
  load()
})
</script>

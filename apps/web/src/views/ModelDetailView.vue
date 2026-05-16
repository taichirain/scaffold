<template>
  <div v-if="record">
    <n-page-header>
      <template #title>{{ recordLabel }}</template>
      <template #extra>
        <n-space>
          <n-button @click="router.push(`/${routeBase}/${record.id}/edit`)">编辑</n-button>
          <n-button @click="router.push(`/${routeBase}`)">返回列表</n-button>
        </n-space>
      </template>
    </n-page-header>

    <n-grid :cols="2" style="margin-top: 16px" x-gap="16">
      <n-gi>
        <n-card title="基本信息">
          <n-descriptions :column="1">
            <n-descriptions-item
              v-for="field in displayFields"
              :key="field.key"
              :label="field.label || field.key"
            >
              <!-- Currency -->
              <template v-if="field.type === 'currency'">{{ record[field.key] != null ? `${field.symbol || '¥'}${record[field.key]}` : '-' }}</template>

              <!-- SingleSelect -->
              <template v-else-if="field.type === 'singleSelect' && field.options">
                <n-tag :type="getTagType(record[field.key])" size="small">
                  {{ getOptionLabel(record[field.key], field.options) }}
                </n-tag>
              </template>

              <!-- Default -->
              <template v-else>{{ record[field.key] ?? '-' }}</template>
            </n-descriptions-item>
          </n-descriptions>
        </n-card>
      </n-gi>
      <n-gi v-if="relationTables.length > 0">
        <n-card v-for="rel in relationTables" :key="rel.key" :title="rel.label" style="margin-bottom: 16px">
          <n-data-table
            :columns="rel.columns"
            :data="rel.data"
            :loading="rel.loading"
            :pagination="false"
            :bordered="true"
          />
        </n-card>
      </n-gi>
    </n-grid>
  </div>
  <n-spin v-else style="margin-top: 40px" />
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { NTag } from 'naive-ui'
import { fetchSchema } from '../services/api'
import http from '../services/api'

const props = defineProps<{ modelName: string }>()
const router = useRouter()
const route = useRoute()

const routeBase = computed(() => {
  const kebab = props.modelName
    .replace(/([a-z])([A-Z])/g, '$1-$2')
    .toLowerCase()
  return `${kebab}s`
})

const modelMeta = ref<any>(null)
const record = ref<any>(null)
const relationTables = ref<any[]>([])

const recordLabel = computed(() => {
  // Use first non-ID field as title, or fallback to "详情"
  if (!record.value || !modelMeta.value?.fields) return '详情'
  const fields = modelMeta.value.fields as Record<string, any>
  const labelField = Object.keys(fields).find(k =>
    !['id', 'createdAt', 'updatedAt', 'deletedAt'].includes(k) &&
    !fields[k].hidden && !fields[k].relation
  )
  return record.value[labelField || 'id'] || '详情'
})

const displayFields = computed(() => {
  if (!modelMeta.value?.fields) return []
  const fields = modelMeta.value.fields as Record<string, any>
  return Object.entries(fields)
    .filter(([, f]: [string, any]) => !f.hidden && !f.relation)
    .map(([key, f]: [string, any]) => ({
      key,
      label: f.label,
      type: f.type,
      symbol: f.ui?.symbol,
      options: f.ui?.options,
    }))
})

function getTagType(val: string): string {
  const types: Record<string, string> = {
    active: 'success', paid: 'success', shipped: 'warning',
    pending: 'default', cancelled: 'error', archived: 'warning',
  }
  return types[val] || 'default'
}

function getOptionLabel(val: string, options: any): string {
  if (!options || !Array.isArray(options)) return val
  for (const o of options) {
    if ((typeof o === 'string' && o === val) || o.value === val) return o.label || o
  }
  return val
}

onMounted(async () => {
  const id = route.params.id as string

  // Load schema
  const schemaRes = await fetchSchema()
  modelMeta.value = schemaRes.data.models[props.modelName]

  // Load record
  const res = await http.get(`/${routeBase.value}/${id}`)
  record.value = res.data.data

  // Load relation tables — find reverse relations (fields on OTHER models that relate to THIS model)
  const allModels = schemaRes.data.models as Record<string, any>
  const currentPascal = props.modelName
  const currentCamel = currentPascal.charAt(0).toLowerCase() + currentPascal.slice(1)

  const tables: any[] = []
  for (const [modelName, meta] of Object.entries(allModels)) {
    if (modelName === currentPascal) continue
    const fields = meta.fields as Record<string, any>

    // Check if this model has a relation back to our current model
    for (const [fieldName, fieldMeta] of Object.entries(fields)) {
      if (fieldMeta.relation && fieldMeta.relationName === currentPascal) {
        // This model has a relation to us — show related records
        const relRoute = modelName
          .replace(/([a-z])([A-Z])/g, '$1-$2')
          .toLowerCase() + 's'
        const fkField = Object.keys(fields).find(k =>
          k.toLowerCase() === `${currentCamel}Id`
        )
        if (fkField) {
          const relCols = Object.entries(fields)
            .filter(([, f]: [string, any]) => !f.hidden && !f.relation && fkField)
            .slice(0, 4)
            .map(([key, f]: [string, any]) => ({
              title: f.label || key,
              key,
            }))

          const t: any = {
            key: modelName,
            label: meta.label || modelName,
            columns: relCols,
            data: ref<any[]>([]),
            loading: ref(true),
          }

          http.get(`/${relRoute}`, {
            params: { [`where[${fkField}]`]: id },
          }).then(relRes => {
            t.data.value = relRes.data.data
            t.loading.value = false
          })

          tables.push(t)
        }
      }
    }
  }
  relationTables.value = tables
})
</script>

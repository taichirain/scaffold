<template>
  <div v-if="modelMeta">
    <n-page-header>
      <template #title>{{ isEdit ? `编辑${modelMeta.label || modelName}` : `新建${modelMeta.label || modelName}` }}</template>
      <template #extra>
        <n-button @click="router.push(`/${routeBase}`)">返回列表</n-button>
      </template>
    </n-page-header>

    <n-card style="margin-top: 16px; max-width: 640px">
      <n-form ref="formRef" :model="formData" :rules="formRules" @submit.prevent="handleSubmit">
        <template v-for="(fieldMeta, fieldName) in visibleFields" :key="fieldName">
          <n-form-item
            :label="fieldMeta.label || fieldName"
            :path="fieldName"
            :required="fieldMeta.required === true"
          >
            <SchemaFormField
              v-if="renderFields[fieldName] !== undefined"
              :fields="renderFields"
              :field-name="fieldName"
              @update="(val: any) => formData[fieldName] = val"
            />
            <n-input
              v-else-if="fieldMeta.type === 'longText'"
              v-model:value="formData[fieldName]"
              type="textarea"
              rows="3"
            />
            <n-select
              v-else-if="fieldMeta.type === 'singleSelect' && fieldMeta.ui?.options"
              v-model:value="formData[fieldName]"
              :options="normalizeOptions(fieldMeta.ui!.options)"
              clearable
            />
            <n-input-number
              v-else-if="fieldMeta.type === 'number' || fieldMeta.type === 'currency'"
              v-model:value="formData[fieldName]"
              :min="0"
              style="width: 100%"
            />
            <n-input
              v-else
              v-model:value="formData[fieldName]"
              :type="fieldMeta.type === 'email' ? 'email' : 'text'"
            />
          </n-form-item>
        </template>

        <n-space>
          <n-button type="primary" attr-type="submit" :loading="saving">
            {{ isEdit ? '保存' : '创建' }}
          </n-button>
          <n-button @click="router.push(`/${routeBase}`)">取消</n-button>
        </n-space>

        <n-alert v-if="submitError" type="error" closable style="margin-top: 16px" @close="submitError = ''">
          {{ submitError }}
        </n-alert>
      </n-form>
    </n-card>
  </div>
  <n-spin v-else />
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useMessage } from 'naive-ui'
import { fetchSchema } from '../services/api'
import http from '../services/api'
import SchemaFormField from '../components/SchemaFormField.vue'

const props = defineProps<{ modelName: string }>()
const router = useRouter()
const route = useRoute()
const message = useMessage()

const isEdit = computed(() => !!route.params.id && route.path.endsWith('/edit'))
const id = computed(() => route.params.id as string)

const routeBase = computed(() => {
  const kebab = props.modelName
    .replace(/([a-z])([A-Z])/g, '$1-$2')
    .toLowerCase()
  return `${kebab}s`
})

const modelMeta = ref<any>(null)
const formRef = ref<any>(null)
const formData = reactive<Record<string, any>>({})
const saving = ref(false)
const submitError = ref('')
const renderFields = ref<Record<string, any>>({})

/** Non-hidden, non-readonly, non-relation fields that are editable */
const visibleFields = computed(() => {
  if (!modelMeta.value?.fields) return {}
  const fields = modelMeta.value.fields as Record<string, any>
  const result: Record<string, any> = {}
  for (const [key, meta] of Object.entries(fields)) {
    const f = meta as any
    if (f.hidden || f.readonly || f.relation) continue
    result[key] = f
  }
  return result
})

/** Validation rules — required fields must be non-empty */
const formRules = computed(() => {
  if (!modelMeta.value?.fields) return {}
  const rules: Record<string, any> = {}
  for (const [fieldName, fieldMeta] of Object.entries(visibleFields.value)) {
    const f = fieldMeta as any
    if (f.required) {
      rules[fieldName] = {
        required: true,
        message: `请填写${f.label || fieldName}`,
        trigger: ['blur', 'input'],
      }
    }
    if (f.type === 'email') {
      const existing = rules[fieldName]
      rules[fieldName] = existing
        ? [existing, { type: 'email', message: '邮箱格式不正确', trigger: 'blur' }]
        : { type: 'email', message: '邮箱格式不正确', trigger: 'blur' }
    }
  }
  return rules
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

async function handleSubmit() {
  submitError.value = ''

  // 1. Client-side validation
  try {
    await formRef.value?.validate()
  } catch {
    message.warning('请检查表单中的必填项')
    return
  }

  // 2. Submit
  saving.value = true
  try {
    const payload = { ...formData }
    for (const key of Object.keys(payload)) {
      if (payload[key] === '' || payload[key] === null) delete payload[key]
    }

    if (isEdit.value) {
      await http.patch(`/${routeBase.value}/${id.value}`, payload)
    } else {
      await http.post(`/${routeBase.value}`, payload)
    }
    message.success(isEdit.value ? '保存成功' : '创建成功')
    router.push(`/${routeBase.value}`)
  } catch (err: any) {
    const resp = err?.response?.data
    if (resp?.message) {
      submitError.value = resp.message
    } else {
      submitError.value = '提交失败，请重试'
    }
  } finally {
    saving.value = false
  }
}

onMounted(async () => {
  const schemaRes = await fetchSchema()
  modelMeta.value = schemaRes.data.models[props.modelName]

  if (isEdit.value) {
    const res = await http.get(`/${routeBase.value}/${id.value}`)
    Object.assign(formData, res.data.data)
  }
})
</script>

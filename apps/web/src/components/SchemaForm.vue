<template>
  <n-form :model="formData" ref="formRef" :rules="formRules">
    <n-form-item
      v-for="field in formFields"
      :key="field.key"
      :label="field.label"
      :path="field.key"
    >
      <!-- singleSelect / 枚举 -->
      <n-select
        v-if="field.type === 'singleSelect'"
        v-model:value="formData[field.key]"
        :options="field.selectOptions"
        :disabled="field.readonly"
        :placeholder="`请选择${field.label}`"
        clearable
      />

      <!-- currency / 金额 -->
      <n-input-number
        v-else-if="field.type === 'currency'"
        v-model:value="formData[field.key]"
        :disabled="field.readonly"
        :placeholder="`请输入${field.label}`"
        :min="0"
        style="width: 100%"
      >
        <template #prefix>{{ field.symbol || '¥' }}</template>
      </n-input-number>

      <!-- longText / 长文本 -->
      <n-input
        v-else-if="field.type === 'longText'"
        v-model:value="formData[field.key]"
        type="textarea"
        :disabled="field.readonly"
        :placeholder="`请输入${field.label}`"
        :rows="3"
      />

      <!-- email -->
      <n-input
        v-else-if="field.type === 'email'"
        v-model:value="formData[field.key]"
        :disabled="field.readonly"
        placeholder="email@example.com"
      />

      <!-- phone -->
      <n-input
        v-else-if="field.type === 'phone'"
        v-model:value="formData[field.key]"
        :disabled="field.readonly"
        placeholder="请输入手机号"
      />

      <!-- image -->
      <n-upload
        v-else-if="field.type === 'image'"
        :disabled="field.readonly"
        list-type="image-card"
        :default-file-list="[]"
        @finish="handleImageUpload(field.key, $event)"
      />

      <!-- dateTime -->
      <n-date-picker
        v-else-if="field.type === 'dateTime'"
        v-model:value="formData[field.key]"
        :disabled="field.readonly"
        type="datetime"
        clearable
        style="width: 100%"
      />

      <!-- relation / 外键字段（以 Id 结尾） -->
      <RelationPicker
        v-else-if="field.isRelation"
        v-model:value="formData[field.key]"
        :api-path="field.relationApi"
        :label-key="field.relationLabelKey"
        :placeholder="`请选择${field.label}`"
        :disabled="field.readonly"
      />

      <!-- default: 文本输入 -->
      <n-input
        v-else
        v-model:value="formData[field.key]"
        :disabled="field.readonly"
        :placeholder="`请输入${field.label}`"
      />
    </n-form-item>

    <n-space>
      <n-button type="primary" :loading="saving" @click="handleSubmit">{{ saveLabel }}</n-button>
      <n-button @click="$emit('cancel')">取消</n-button>
    </n-space>
  </n-form>
</template>

<script setup lang="ts">
import { ref, reactive, computed, onMounted } from 'vue'
import { useMessage } from 'naive-ui'
import { fetchSchema } from '../services/api'
import RelationPicker from './RelationPicker.vue'

interface FormField {
  key: string
  label: string
  type: string
  readonly: boolean
  required?: boolean
  selectOptions?: { label: string; value: string }[]
  symbol?: string
  isRelation: boolean
  relationApi?: string
  relationLabelKey?: string
}

const props = withDefaults(defineProps<{
  model: string
  mode: 'create' | 'edit'
  initialData?: Record<string, any>
  saveLabel?: string
}>(), {
  initialData: () => ({}),
  saveLabel: '保存',
})

const emit = defineEmits<{
  submit: [data: Record<string, any>]
  cancel: []
}>()

const message = useMessage()
const formRef = ref()
const saving = ref(false)
const formData = reactive<Record<string, any>>({})

// 加载 schema
const schemaFields = ref<FormField[]>([])

onMounted(async () => {
  try {
    const res = await fetchSchema()
    const modelMeta = res.data.models[props.model]
    if (!modelMeta) {
      message.error(`未找到模型: ${props.model}`)
      return
    }

    const fields: FormField[] = []
    for (const [key, meta] of Object.entries(modelMeta.fields)) {
      // 跳过 hidden 字段
      if (meta.hidden) continue
      // 跳过软删除时间戳字段
      if (meta.softDelete) continue
      // 创建模式跳过主键（自增/UUID）
      if (key === 'id' && props.mode === 'create') continue

      const isRelation = key.endsWith('Id')
      const isReadonly = props.mode === 'edit' && (meta.readonly || key === 'id')

      let relationApi: string | undefined
      let relationLabelKey: string | undefined

      if (isRelation) {
        // 推断关联模型：customerId → Customer
        const relatedModel = key.replace(/Id$/, '')
        const pascalName = relatedModel.charAt(0).toUpperCase() + relatedModel.slice(1)
        // 找关联模型的 label 字段
        const relatedMeta = res.data.models[pascalName]
        if (relatedMeta) {
          relationApi = `/api/${relatedModel}s`
          relationLabelKey = Object.entries(relatedMeta.fields)
            .find(([, m]) => m.searchable || m.type === 'email' || m.type === undefined)?.[0] || 'id'
        }
      }

      const ui = (meta.ui || {}) as Record<string, any>
      let selectOptions: { label: string; value: string }[] | undefined
      if (meta.type === 'singleSelect' && ui.options) {
        selectOptions = ui.options.map((o: any) =>
          typeof o === 'string' ? { label: o, value: o } : o,
        )
      }

      fields.push({
        key,
        label: meta.label || key,
        type: (meta.type as string) || 'string',
        readonly: isReadonly,
        isRelation,
        relationApi,
        relationLabelKey,
        selectOptions,
        symbol: ui.symbol,
      })

      // 初始化表单值
      const initial = props.initialData[key] ?? meta.default ?? (key === 'status' ? 'active' : null)
      formData[key] = initial
    }

    schemaFields.value = fields
  } catch (e: any) {
    message.error('加载表单失败: ' + (e.response?.data?.message || e.message))
  }
})

const formFields = computed(() => schemaFields.value)

// 从 schema 生成验证规则
const formRules = computed(() => {
  const rules: Record<string, any> = {}
  for (const field of schemaFields.value) {
    const fieldRules: any[] = []
    if (field.type === 'email') {
      fieldRules.push({ type: 'email', message: `${field.label}格式不正确`, trigger: 'blur' })
    }
    if (field.type === 'phone') {
      fieldRules.push({ pattern: /^1\d{10}$/, message: '手机号格式不正确', trigger: 'blur' })
    }
    if (field.readonly || field.isRelation) continue
    if (fieldRules.length > 0) {
      rules[field.key] = fieldRules
    }
  }
  return rules
})

function handleImageUpload(fieldKey: string, event: any) {
  // 简单处理：上传完成后把 URL 写入 formData
  const file = event.file
  if (file.url) {
    formData[fieldKey] = file.url
  }
}

async function handleSubmit() {
  try {
    await formRef.value?.validate()
  } catch {
    message.warning('请检查表单')
    return
  }
  saving.value = true
  try {
    emit('submit', { ...formData })
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div>
    <n-page-header>
      <template #title>{{ isEdit ? '编辑客户' : '新建客户' }}</template>
      <template #extra>
        <n-button @click="router.push('/customers')">返回</n-button>
      </template>
    </n-page-header>

    <n-card style="margin-top: 16px; max-width: 640px">
      <SchemaForm
        model="Customer"
        :mode="isEdit ? 'edit' : 'create'"
        :initial-data="customerData"
        save-label="保存"
        @submit="handleSubmit"
        @cancel="router.push('/customers')"
      />
    </n-card>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useMessage } from 'naive-ui'
import { createCustomer, updateCustomer, getCustomer } from '../services/api'
import SchemaForm from '../components/SchemaForm.vue'

const router = useRouter()
const route = useRoute()
const message = useMessage()

const isEdit = computed(() => !!route.params.id)
const customerData = ref<Record<string, any>>({})

onMounted(async () => {
  if (isEdit.value) {
    const res = await getCustomer(route.params.id as string)
    customerData.value = { ...res.data.data }
  }
})

async function handleSubmit(data: Record<string, any>) {
  try {
    if (isEdit.value) {
      await updateCustomer(route.params.id as string, data as any)
      message.success('更新成功')
    } else {
      await createCustomer(data as any)
      message.success('创建成功')
    }
    router.push('/customers')
  } catch (e: any) {
    message.error(e.response?.data?.message || '操作失败')
  }
}
</script>

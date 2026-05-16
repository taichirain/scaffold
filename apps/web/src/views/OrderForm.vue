<template>
  <div>
    <n-page-header>
      <template #title>{{ isEdit ? '编辑订单' : '新建订单' }}</template>
      <template #extra>
        <n-button @click="router.push('/orders')">返回</n-button>
      </template>
    </n-page-header>

    <n-card style="margin-top: 16px; max-width: 640px">
      <SchemaForm
        model="Order"
        :mode="isEdit ? 'edit' : 'create'"
        :initial-data="orderData"
        save-label="保存"
        @submit="handleSubmit"
        @cancel="router.push('/orders')"
      />
    </n-card>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useMessage } from 'naive-ui'
import { createOrder, updateOrder, getOrder } from '../services/api'
import SchemaForm from '../components/SchemaForm.vue'

const router = useRouter()
const route = useRoute()
const message = useMessage()

const isEdit = computed(() => !!route.params.id)
const orderData = ref<Record<string, any>>({})

onMounted(async () => {
  if (isEdit.value) {
    const res = await getOrder(route.params.id as string)
    orderData.value = { ...res.data.data }
  }
})

async function handleSubmit(data: Record<string, any>) {
  try {
    if (isEdit.value) {
      await updateOrder(route.params.id as string, data as any)
      message.success('更新成功')
    } else {
      await createOrder(data as any)
      message.success('创建成功')
    }
    router.push('/orders')
  } catch (e: any) {
    message.error(e.response?.data?.message || '操作失败')
  }
}
</script>

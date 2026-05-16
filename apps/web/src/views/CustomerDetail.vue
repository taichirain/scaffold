<template>
  <div v-if="customer">
    <n-page-header>
      <template #title>{{ customer.name }}</template>
      <template #extra>
        <n-space>
          <n-button @click="router.push(`/customers/${customer.id}/edit`)">编辑</n-button>
          <n-button @click="router.push('/customers')">返回列表</n-button>
        </n-space>
      </template>
    </n-page-header>

    <n-grid :cols="2" style="margin-top: 16px" x-gap="16">
      <n-gi>
        <n-card title="基本信息">
          <n-descriptions :column="1">
            <n-descriptions-item label="邮箱">{{ customer.email }}</n-descriptions-item>
            <n-descriptions-item label="电话">{{ customer.phone || '-' }}</n-descriptions-item>
            <n-descriptions-item label="状态">
              <n-tag :type="customer.status === 'active' ? 'success' : 'warning'">
                {{ customer.status === 'active' ? '正常' : '归档' }}
              </n-tag>
            </n-descriptions-item>
            <n-descriptions-item label="预算">{{ customer.budget ? `¥${customer.budget}` : '-' }}</n-descriptions-item>
            <n-descriptions-item label="备注">{{ customer.notes || '-' }}</n-descriptions-item>
            <n-descriptions-item label="创建时间">{{ customer.createdAt }}</n-descriptions-item>
          </n-descriptions>
        </n-card>
      </n-gi>
      <n-gi>
        <n-card title="关联订单">
          <n-data-table :columns="orderColumns" :data="orders" :loading="ordersLoading" :pagination="false" :bordered="true" />
        </n-card>
      </n-gi>
    </n-grid>
  </div>
  <n-spin v-else style="margin-top: 40px" />
</template>

<script setup lang="ts">
import { ref, h, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { NTag } from 'naive-ui'
import { getCustomer, listOrders, type Customer, type Order } from '../services/api'

const router = useRouter()
const route = useRoute()
const customer = ref<Customer | null>(null)
const orders = ref<Order[]>([])
const ordersLoading = ref(false)

const orderColumns = [
  { title: '金额', key: 'amount', width: 120, render: (row: Order) => `¥${row.amount}` },
  {
    title: '状态', key: 'status', width: 100,
    render: (row: Order) => {
      const map: Record<string, string> = { pending: '待处理', paid: '已支付', shipped: '已发货', cancelled: '已取消' }
      return h(NTag, {}, () => map[row.status] || row.status)
    },
  },
  { title: '时间', key: 'createdAt', width: 180 },
]

onMounted(async () => {
  const id = route.params.id as string
  const [cRes, oRes] = await Promise.all([
    getCustomer(id),
    listOrders({ 'where[customerId]': id }),
  ])
  customer.value = cRes.data.data
  orders.value = oRes.data.data
})
</script>

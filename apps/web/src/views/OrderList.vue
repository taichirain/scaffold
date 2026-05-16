<template>
  <div>
    <n-page-header>
      <template #title>订单管理</template>
      <template #extra>
        <n-button type="primary" @click="router.push('/orders/new')">新建订单</n-button>
      </template>
    </n-page-header>

    <n-card style="margin-top: 16px">
      <n-space style="margin-bottom: 16px">
        <n-select v-model:value="statusFilter" :options="statusOptions" clearable placeholder="订单状态" style="width: 140px" @update:value="load" />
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
import { h, ref, reactive, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { NTag, NButton, NSpace } from 'naive-ui'
import { listOrders, type Order } from '../services/api'

const router = useRouter()

const statusFilter = ref<string | null>(null)
const data = ref<Order[]>([])
const loading = ref(false)
const total = ref(0)
const page = ref(1)
const pageSize = 20
const sortField = ref<string>('')
const sortOrder = ref<string>('')

const statusOptions = [
  { label: '待处理', value: 'pending' },
  { label: '已支付', value: 'paid' },
  { label: '已发货', value: 'shipped' },
  { label: '已取消', value: 'cancelled' },
]

const statusMap: Record<string, { label: string; type: 'default' | 'success' | 'warning' | 'error' }> = {
  pending: { label: '待处理', type: 'default' },
  paid: { label: '已支付', type: 'success' },
  shipped: { label: '已发货', type: 'warning' },
  cancelled: { label: '已取消', type: 'error' },
}

const pagination = reactive({
  page: 1,
  pageSize: 20,
  onChange: (p: number) => { page.value = p; load() },
})

const columns = [
  { title: '金额', key: 'amount', width: 120, sorter: true, render: (row: Order) => `¥${row.amount}` },
  {
    title: '状态', key: 'status', width: 100,
    render: (row: Order) => {
      const s = statusMap[row.status] || { label: row.status, type: 'default' }
      return h(NTag, { type: s.type }, () => s.label)
    },
  },
  {
    title: '客户', key: 'customer', width: 200,
    render: (row: any) => (row.customer as any)?.name || row.customerId || '-',
  },
  { title: '创建时间', key: 'createdAt', width: 180, sorter: true },
  {
    title: '操作', key: 'actions', width: 140,
    render: (row: Order) => h(NSpace, null, [
      h(NButton, { size: 'small', onClick: () => router.push(`/orders/${row.id}/edit`) }, '编辑'),
    ]),
  },
]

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
    const params: Record<string, unknown> = { page: page.value, pageSize, include: 'customer' }
    if (statusFilter.value) params['where[status]'] = statusFilter.value
    if (sortField.value && sortOrder.value) {
      const dir = sortOrder.value === 'ascend' ? '' : '-'
      params.sort = `${dir}${sortField.value}`
    }
    const res = await listOrders(params)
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

onMounted(load)
</script>

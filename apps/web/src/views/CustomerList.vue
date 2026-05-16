<template>
  <div>
    <n-page-header>
      <template #title>客户管理</template>
      <template #extra>
        <n-button type="primary" @click="router.push('/customers/new')">新建客户</n-button>
      </template>
    </n-page-header>

    <n-card style="margin-top: 16px">
      <n-space style="margin-bottom: 16px">
        <n-input v-model:value="search" placeholder="搜索客户名称..." clearable style="width: 240px" @keyup.enter="load" />
        <n-select v-model:value="statusFilter" :options="statusOptions" clearable placeholder="状态" style="width: 120px" @update:value="load" />
        <n-switch v-model:value="showDeleted" @update:value="load">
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
import { listCustomers, deleteCustomer, type Customer } from '../services/api'

const router = useRouter()
const search = ref('')
const statusFilter = ref<string | null>(null)
const showDeleted = ref(false)
const data = ref<Customer[]>([])
const loading = ref(false)
const total = ref(0)
const page = ref(1)
const pageSize = 20
const sortField = ref<string>('')
const sortOrder = ref<string>('')  // 'ascend' | 'descend' | ''

const statusOptions = [
  { label: '正常', value: 'active' },
  { label: '归档', value: 'archived' },
]

const pagination = reactive({
  page: 1,
  pageSize: 20,
  showSizePicker: false,
  onChange: (p: number) => { page.value = p; load() },
})

const columns = computed(() => [
  {
    title: '名称', key: 'name', width: 200, sorter: true,
  },
  { title: '邮箱', key: 'email', width: 200, sorter: true },
  { title: '电话', key: 'phone', width: 140 },
  {
    title: '状态', key: 'status', width: 100,
    render: (row: Customer) => h(NTag, {
      type: row.status === 'active' ? 'success' : 'warning',
    }, () => row.status === 'active' ? '正常' : '归档'),
  },
  {
    title: '预算', key: 'budget', width: 120,
    render: (row: Customer) => row.budget ? `¥${row.budget}` : '-',
  },
  { title: '创建时间', key: 'createdAt', width: 180, sorter: true },
  {
    title: '操作', key: 'actions', width: 200,
    render: (row: Customer) => h(NSpace, null, [
      h(NButton, { size: 'small', onClick: () => router.push(`/customers/${row.id}`) }, '详情'),
      h(NButton, { size: 'small', onClick: () => router.push(`/customers/${row.id}/edit`) }, '编辑'),
      row.deletedAt
        ? h(NButton, { size: 'small', type: 'warning', secondary: true, onClick: () => handleDelete(row.id) }, '彻底删除')
        : h(NButton, { size: 'small', type: 'error', secondary: true, onClick: () => handleDelete(row.id) }, '删除'),
    ]),
  },
])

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
    if (statusFilter.value) params['where[status]'] = statusFilter.value
    if (showDeleted.value) params._deleted = 'only'
    if (sortField.value && sortOrder.value) {
      const dir = sortOrder.value === 'ascend' ? '' : '-'
      params.sort = `${dir}${sortField.value}`
    }
    const res = await listCustomers(params)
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
  if (!confirm('确认删除此客户？')) return
  await deleteCustomer(id)
  load()
}

onMounted(load)
</script>

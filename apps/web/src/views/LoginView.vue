<template>
  <n-space vertical justify="center" align="center" style="min-height: 100vh; background: #f5f7fa">
    <n-card title="Scaffold Admin" style="width: 400px" :bordered="true">
      <n-form @submit.prevent="handleLogin">
        <n-form-item label="邮箱">
          <n-input v-model:value="email" type="email" placeholder="admin@scaffold.dev" />
        </n-form-item>
        <n-form-item label="密码">
          <n-input v-model:value="password" type="password" placeholder="admin123" />
        </n-form-item>
        <n-button type="primary" block attr-type="submit" :loading="loading">
          登录
        </n-button>
      </n-form>
      <n-alert v-if="error" type="error" closable style="margin-top: 16px">
        {{ error }}
      </n-alert>
    </n-card>
  </n-space>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'

const router = useRouter()
const auth = useAuthStore()
const email = ref('')
const password = ref('')
const loading = ref(false)
const error = ref('')

async function handleLogin() {
  loading.value = true
  error.value = ''
  try {
    await auth.login(email.value, password.value)
    router.push('/')
  } catch {
    error.value = '登录失败，请检查邮箱和密码'
  } finally {
    loading.value = false
  }
}
</script>

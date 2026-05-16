<template>
  <n-config-provider :theme="theme">
    <n-loading-bar-provider>
      <n-message-provider>
        <n-layout style="min-height: 100vh">
          <n-layout-header v-if="auth.isAuthenticated" bordered style="padding: 0 24px; display: flex; align-items: center; height: 48px">
            <n-h3 style="margin: 0; margin-right: 32px">Scaffold</n-h3>
            <n-space>
              <n-button
                v-for="m in navModels"
                :key="m.name"
                quaternary
                :type="currentModel === m.route ? 'primary' : 'default'"
                @click="router.push(`/${m.route}`)"
              >
                {{ m.label }}
              </n-button>
            </n-space>
            <div style="flex: 1" />
            <n-space align="center">
              <n-tag>{{ auth.userName || auth.userEmail }}</n-tag>
              <n-button quaternary @click="handleLogout">退出</n-button>
            </n-space>
          </n-layout-header>
          <n-layout-content style="padding: 24px">
            <router-view />
          </n-layout-content>
        </n-layout>
      </n-message-provider>
    </n-loading-bar-provider>
  </n-config-provider>
</template>

<script setup lang="ts">
import { computed, ref, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { darkTheme } from 'naive-ui'
import { useAuthStore } from './stores/auth'
import { fetchSchema } from './services/api'

const router = useRouter()
const route = useRoute()
const auth = useAuthStore()
const theme = computed(() => (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? darkTheme : null))

/** Models for top navigation, loaded from schema */
const navModels = ref<{ name: string; label: string; route: string }[]>([])

/** Current active model from route path */
const currentModel = computed(() => {
  const segments = route.path.split('/').filter(Boolean)
  return segments[0] || ''
})

onMounted(async () => {
  if (auth.isAuthenticated) {
    auth.fetchMe()
  }

  // Load schema for dynamic navigation
  try {
    const res = await fetchSchema()
    const models = res.data.models as Record<string, any>
    navModels.value = Object.entries(models)
      .filter(([name]) => name !== 'User')
      .map(([name, meta]: [string, any]) => {
        const route = name
          .replace(/([a-z])([A-Z])/g, '$1-$2')
          .toLowerCase() + 's'
        return { name, label: meta.label || name, route }
      })
  } catch {
    // Navigation stays empty if schema unavailable
  }
})

function handleLogout() {
  auth.logout()
  router.push('/login')
}
</script>

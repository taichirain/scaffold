import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { loginAPI, meAPI } from '../services/api'

export const useAuthStore = defineStore('auth', () => {
  const token = ref<string | null>(localStorage.getItem('scaffold_token'))
  const userId = ref<string | null>(null)
  const userName = ref<string | null>(null)
  const userEmail = ref<string | null>(null)
  const role = ref<string | null>(null)

  const isAuthenticated = computed(() => !!token.value)

  async function login(email: string, password: string) {
    const res = await loginAPI(email, password)
    const d = res.data.data
    token.value = d.token
    userId.value = d.userId
    userName.value = d.name
    userEmail.value = d.email
    role.value = d.role
    localStorage.setItem('scaffold_token', d.token)
  }

  async function fetchMe() {
    try {
      const res = await meAPI()
      const d = res.data.data
      userId.value = d.id
      userName.value = d.name
      userEmail.value = d.email
      role.value = d.role
    } catch {
      logout()
    }
  }

  function logout() {
    token.value = null
    userId.value = null
    userName.value = null
    userEmail.value = null
    role.value = null
    localStorage.removeItem('scaffold_token')
  }

  return { token, userId, userName, userEmail, role, isAuthenticated, login, fetchMe, logout }
})

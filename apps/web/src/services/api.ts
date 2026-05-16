import axios from 'axios'

const http = axios.create({
  baseURL: '/api',
  headers: { 'Content-Type': 'application/json' },
})

// 自动注入 token
http.interceptors.request.use((config) => {
  const token = localStorage.getItem('scaffold_token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

// 统一错误处理
http.interceptors.response.use(
  (res) => res,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('scaffold_token')
      window.location.href = '/login'
    }
    return Promise.reject(error)
  },
)

// ─── Auth ───

export interface LoginResponse {
  data: {
    token: string
    userId: string
    role: string
    name: string
    email: string
  }
}

export function loginAPI(email: string, password: string) {
  return http.post<LoginResponse>('/auth/login', { email, password })
}

export function registerAPI(email: string, password: string, name?: string) {
  return http.post<LoginResponse>('/auth/register', { email, password, name })
}

export function meAPI() {
  return http.get<{ data: { id: string; email: string; name: string; role: string } }>('/auth/me')
}

// ─── CRUD ───

export interface PaginatedResponse<T> {
  data: T[]
  meta: {
    page: number
    pageSize: number
    total: number
    totalPages: number
  }
}

export interface Customer {
  id: string
  name: string
  email: string
  phone?: string
  status: string
  budget?: number
  avatar?: string
  notes?: string
  createdAt: string
  updatedAt: string
}

export interface Order {
  id: string
  amount: number
  status: string
  customerId: string
  createdAt: string
}

export function listCustomers(params?: Record<string, unknown>) {
  return http.get<PaginatedResponse<Customer>>('/customers', { params })
}

export function getCustomer(id: string) {
  return http.get<{ data: Customer }>(`/customers/${id}`)
}

export function createCustomer(data: Partial<Customer>) {
  return http.post<{ data: Customer }>('/customers', data)
}

export function updateCustomer(id: string, data: Partial<Customer>) {
  return http.patch<{ data: Customer }>(`/customers/${id}`, data)
}

export function deleteCustomer(id: string) {
  return http.delete(`/customers/${id}`)
}

export function listOrders(params?: Record<string, unknown>) {
  return http.get<PaginatedResponse<Order>>('/orders', { params })
}

export function createOrder(data: Partial<Order>) {
  return http.post<{ data: Order }>('/orders', data)
}

export function getOrder(id: string) {
  return http.get<{ data: Order }>(`/orders/${id}`)
}

export function updateOrder(id: string, data: Partial<Order>) {
  return http.patch<{ data: Order }>(`/orders/${id}`, data)
}

// ─── Schema ───

export function fetchSchema() {
  return http.get<{ models: Record<string, any> }>('/__schema')
}

export default http

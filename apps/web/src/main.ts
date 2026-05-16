import { createApp } from 'vue'
import { createRouter, createWebHistory } from 'vue-router'
import { createPinia } from 'pinia'
import NaiveUI from 'naive-ui'
import App from './App.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', redirect: '/customers' },
    { path: '/login', name: 'login', component: () => import('./views/LoginView.vue') },

    // 通用模型路由（schema 驱动）
    // 匹配 /:model, /:model/new, /:model/:id, /:model/:id/edit
    {
      path: '/:model',
      name: 'model-list',
      component: () => import('./views/ModelListView.vue'),
      props: (route) => {
        // Convert kebab-case+s → PascalCase model name
        const path = route.params.model as string
        const singular = path.endsWith('s') ? path.slice(0, -1) : path
        const pascal = singular
          .split('-')
          .map(s => s.charAt(0).toUpperCase() + s.slice(1))
          .join('')
        return { modelName: pascal }
      },
    },
    {
      path: '/:model/new',
      name: 'model-create',
      component: () => import('./views/ModelFormView.vue'),
      props: (route) => {
        const path = route.params.model as string
        const singular = path.endsWith('s') ? path.slice(0, -1) : path
        const pascal = singular
          .split('-')
          .map(s => s.charAt(0).toUpperCase() + s.slice(1))
          .join('')
        return { modelName: pascal }
      },
    },
    {
      path: '/:model/:id',
      name: 'model-detail',
      component: () => import('./views/ModelDetailView.vue'),
      props: (route) => {
        const path = route.params.model as string
        const singular = path.endsWith('s') ? path.slice(0, -1) : path
        const pascal = singular
          .split('-')
          .map(s => s.charAt(0).toUpperCase() + s.slice(1))
          .join('')
        return { modelName: pascal }
      },
    },
    {
      path: '/:model/:id/edit',
      name: 'model-edit',
      component: () => import('./views/ModelFormView.vue'),
      props: (route) => {
        const path = route.params.model as string
        const singular = path.endsWith('s') ? path.slice(0, -1) : path
        const pascal = singular
          .split('-')
          .map(s => s.charAt(0).toUpperCase() + s.slice(1))
          .join('')
        return { modelName: pascal }
      },
    },
  ],
})

// Auth guard
router.beforeEach((to, _from) => {
  const token = localStorage.getItem('scaffold_token')
  if (!token && to.name !== 'login') {
    return { name: 'login' }
  }
})

const pinia = createPinia()
const app = createApp(App)

app.use(NaiveUI)
app.use(router)
app.use(pinia)
app.mount('#app')

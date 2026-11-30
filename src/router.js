import { createRouter, createWebHistory } from 'vue-router'
import { filesReady } from './session'
import FilesView from './views/FilesView.vue'
import EditorView from './views/EditorView.vue'
import ReviewView from './views/ReviewView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'files', component: FilesView },
    { path: '/edit', name: 'edit', component: EditorView },
    { path: '/review', name: 'review', component: ReviewView },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
  scrollBehavior() {
    return { top: 0 }
  },
})

router.beforeEach((to) => {
  if ((to.name === 'edit' || to.name === 'review') && !filesReady()) return { name: 'files' }
  return true
})

export default router

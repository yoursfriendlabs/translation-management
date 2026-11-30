import { createApp } from 'vue'
import App from './App.vue'
import router from './router'
import { initSession } from './session'
import './styles.css'

initSession()

createApp(App).use(router).mount('#app')

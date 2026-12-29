import { createApp } from 'vue'
import App from './App.vue'
import { initSettings } from './state'
import './style.css'
import './next.css'
import './video.css'
import './studio.css'

initSettings()
createApp(App).mount('#app')

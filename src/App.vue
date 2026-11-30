<script setup>
import { onBeforeUnmount, onMounted, watch } from 'vue'
import { RouterLink, RouterView, useRoute } from 'vue-router'
import Steps from './components/Steps.vue'
import ThemeToggle from './components/ThemeToggle.vue'
import { isDirty, saveNow, state } from './session'

const route = useRoute()
const titles = { files: 'Add files', edit: 'Edit', review: 'Review' }

watch(
  () => route.name,
  (name) => {
    document.title = `${titles[name] || 'Translation desk'} · Translation desk`
  },
  { immediate: true },
)

function onLeave(event) {
  saveNow()
  if (!isDirty()) return
  event.preventDefault()
  event.returnValue = ''
}

onMounted(() => window.addEventListener('beforeunload', onLeave))
onBeforeUnmount(() => window.removeEventListener('beforeunload', onLeave))
</script>

<template>
  <div class="app">
    <a class="skip" href="#main">Skip to content</a>
    <header class="topbar">
      <RouterLink class="brand" to="/">Translation desk</RouterLink>
      <Steps />
      <ThemeToggle />
    </header>
    <main id="main" class="shell" :class="{ fill: route.name === 'edit' }">
      <RouterView />
      <p v-if="state.storageWarning" class="note storage">{{ state.storageWarning }}</p>
    </main>
  </div>
</template>

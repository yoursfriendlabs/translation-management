<script setup>
import { onMounted, ref } from 'vue'
import Icon from './Icon.vue'

const dark = ref(false)

onMounted(() => {
  dark.value = document.documentElement.classList.contains('dark')
})

function toggle() {
  dark.value = !dark.value
  document.documentElement.classList.toggle('dark', dark.value)
  localStorage.setItem('gloss-theme', dark.value ? 'dark' : 'light')
}
</script>

<template>
  <button type="button" class="icon-btn" :aria-label="dark ? 'Switch to light theme' : 'Switch to dark theme'" @click="toggle">
    <Icon :name="dark ? 'sun' : 'moon'" />
  </button>
</template>

<script setup>
import { computed } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { filesReady } from '../session'

const route = useRoute()
const steps = [
  { name: 'files', label: 'Files', to: '/' },
  { name: 'edit', label: 'Edit', to: '/edit' },
  { name: 'review', label: 'Review', to: '/review' },
]

const ready = computed(() => filesReady())

function enabled(step) {
  return step.name === 'files' || ready.value
}
</script>

<template>
  <ol class="steps" aria-label="Progress">
    <li v-for="(step, index) in steps" :key="step.name">
      <RouterLink
        v-if="enabled(step)"
        :to="step.to"
        class="step"
        :aria-current="route.name === step.name ? 'step' : undefined"
      >
        <span class="num">{{ index + 1 }}</span>
        {{ step.label }}
      </RouterLink>
      <span v-else class="step" aria-disabled="true">
        <span class="num">{{ index + 1 }}</span>
        {{ step.label }}
      </span>
    </li>
  </ol>
</template>

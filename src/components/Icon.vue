<script setup>
defineProps({
  name: { type: String, required: true },
})

const paths = {
  plus: ['M12 5v14', 'M5 12h14'],
  search: ['M11 19a8 8 0 1 1 0-16 8 8 0 0 1 0 16', 'M21 21l-4.3-4.3'],
  sun: ['M12 3v2', 'M12 19v2', 'M3 12h2', 'M19 12h2', 'M5.6 5.6l1.5 1.5', 'M16.9 16.9l1.5 1.5', 'M18.4 5.6l-1.5 1.5', 'M5.6 18.4l1.5-1.5', 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8'],
  moon: ['M21 14.5A8.5 8.5 0 1 1 9.5 3 7 7 0 0 0 21 14.5z'],
  upload: ['M12 16V5', 'M7 10l5-5 5 5', 'M5 19h14'],
  download: ['M12 4v10', 'M8 10l4 4 4-4', 'M5 19h14'],
  copy: ['M8 8h11v11H8z', 'M5 16V5h11'],
  check: ['M5 12l5 5L20 7'],
  alert: ['M12 9v4', 'M12 17h.01', 'M12 3 2 20h20L12 3z'],
  left: ['M15 6l-6 6 6 6'],
  right: ['M9 6l6 6-6 6'],
  trash: ['M4 7h16', 'M9 7V5h6v2', 'M7 7l1 12h8l1-12'],
  undo: ['M4 10h10a5 5 0 0 1 0 10H9', 'M8 6 4 10l4 4'],
}
</script>

<template>
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path v-for="(d, index) in paths[name]" :key="index" :d="d" />
  </svg>
</template>

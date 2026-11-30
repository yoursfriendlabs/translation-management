<script setup>
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import Icon from '../components/Icon.vue'
import { changes, fileOutput, state } from '../session'
import { formatLabel, pathKey } from '../lib/jsonDoc'
import { mimeType } from '../lib/localeFile'

const heading = ref(null)
const copyMessage = ref('')
const copiedId = ref('')
const details = new Map()

onMounted(() => heading.value?.focus())

const outputs = computed(() => state.files.map((file) => ({
  file,
  ...fileOutput(file),
  unchanged: (file.leaves || []).filter((leaf) => leaf.kind === 'string' && file.drafts[pathKey(leaf.path)] === leaf.original).length,
})))

const safe = computed(() => outputs.value.every((item) => item.intact))

function setDetails(id, element) {
  if (element) details.set(id, element)
}

function download(filename, text) {
  const blob = new Blob([text], { type: mimeType(filename) })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

async function copy(item) {
  try {
    await navigator.clipboard.writeText(item.text)
    copiedId.value = item.file.id
    copyMessage.value = `Copied ${item.file.filename}`
    window.setTimeout(() => {
      if (copiedId.value === item.file.id) copiedId.value = ''
    }, 2000)
  } catch {
    const element = details.get(item.file.id)
    if (element) element.open = true
    copyMessage.value = `Clipboard blocked. Select the text of ${item.file.filename} and copy it.`
  }
}

function showValue(value) {
  return value === '' ? null : value
}
</script>

<template>
  <div class="read stack">
    <div>
      <h1 ref="heading" tabindex="-1">Check, then download</h1>
      <p v-if="!safe" class="bad">A file could not be rebuilt without changing its keys. Download is turned off.</p>
      <p v-else-if="changes.length === 0" class="lede">No words changed. Each download matches the file you added.</p>
      <p v-else class="lede">
        {{ changes.length }} {{ changes.length === 1 ? 'change' : 'changes' }}.
        Keys stay in the same order. A download only replaces text you edited.
      </p>
    </div>

    <p class="sr-only" aria-live="polite">{{ copyMessage }}</p>

    <article v-for="item in outputs" :key="item.file.id" class="card">
      <div class="download-row">
        <h2>{{ item.file.filename }}</h2>
        <span class="badge">{{ item.file.code }}</span>
      </div>
      <p v-if="item.intact" class="good">
        <Icon name="check" />
        <span>
          Keys match.
          {{ item.unchanged }} unchanged
          <template v-if="item.rewritten && item.file.kind === 'code'"> · only the edited text replaced, everything else as it was</template>
          <template v-else-if="item.rewritten"> · written again with {{ formatLabel(item.file.format) }}</template>
          <template v-else> · same file you added</template>
        </span>
      </p>
      <p v-else class="bad">Keys would not match. This file cannot be downloaded.</p>
      <div class="download-row">
        <button type="button" class="btn btn-accent" :disabled="!item.intact" @click="download(item.file.filename, item.text)">
          <Icon name="download" />
          Download {{ item.file.filename }}
        </button>
        <button type="button" class="btn btn-ghost" :disabled="!item.intact" @click="copy(item)">
          <Icon :name="copiedId === item.file.id ? 'check' : 'copy'" />
          {{ copiedId === item.file.id ? 'Copied' : 'Copy' }}
        </button>
      </div>
      <details :ref="(element) => setDetails(item.file.id, element)">
        <summary>Show file</summary>
        <pre class="json-preview">{{ item.text }}</pre>
      </details>
    </article>

    <section v-if="changes.length" class="stack" aria-label="Changes">
      <h2>What changed</h2>
      <article v-for="change in changes" :key="change.id" class="change">
        <div class="download-row">
          <p class="path">{{ change.label }}</p>
          <span class="badge">{{ change.code }}</span>
          <RouterLink class="btn btn-text" :to="{ path: '/edit', hash: `#${change.rowId}` }">Edit</RouterLink>
        </div>
        <p class="lbl">Was</p>
        <p class="was">
          <span v-if="showValue(change.before) === null" class="empty-value">Empty</span>
          <template v-else>{{ change.before }}</template>
        </p>
        <p class="lbl">Now</p>
        <p class="now">
          <span v-if="showValue(change.after) === null" class="empty-value">Empty</span>
          <template v-else>{{ change.after }}</template>
        </p>
        <p v-if="change.dropped.length" class="warn">Removed {{ change.dropped.join(', ') }}. Put it back if the site still needs it.</p>
      </article>
    </section>

    <RouterLink class="btn btn-ghost" to="/edit">
      <Icon name="left" />
      Back to editing
    </RouterLink>
  </div>
</template>

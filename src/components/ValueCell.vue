<script setup>
import { computed } from 'vue'
import { setDraft } from '../session'
import { lockedText } from '../lib/localeFile'

const props = defineProps({
  file: { type: Object, required: true },
  cell: { type: Object, required: true },
  pathLabel: { type: String, required: true },
  inputId: { type: String, required: true },
  draftKey: { type: String, required: true },
})

const locale = computed(() => {
  const code = props.file.code || ''
  return /^[A-Za-z]{2,3}([_-][A-Za-z0-9]+)*$/.test(code) ? code.replaceAll('_', '-') : undefined
})

const hint = computed(() => {
  if (props.cell.status !== 'text') return ''
  const parts = []
  if (props.cell.dropped?.length) parts.push(`Removed ${props.cell.dropped.join(', ')}. Put it back if the site still needs it.`)
  const value = props.cell.current ?? ''
  if (value !== value.trim()) parts.push('Keeps the spaces at the ends.')
  if (value.includes('\n')) parts.push('This value has more than one line.')
  return parts.join(' ')
})

const hintId = computed(() => (hint.value ? `${props.inputId}-hint` : undefined))

function onInput(event) {
  setDraft(props.file, props.draftKey, event.target.value)
}

function revert() {
  setDraft(props.file, props.draftKey, props.cell.original)
}
</script>

<template>
  <div v-if="cell.status === 'missing'" class="missing">Not in this file</div>
  <div v-else-if="cell.status === 'locked'" class="locked">
    Kept as-is
    <pre>{{ lockedText(cell.leaf) }}</pre>
  </div>
  <div v-else class="cell" :class="{ edited: cell.changed }">
    <div class="cell-bar">
      <span v-if="cell.changed" class="badge">Edited</span>
      <button v-if="cell.changed" type="button" class="btn btn-text" @click="revert">Revert</button>
    </div>
    <label class="sr-only" :for="inputId">{{ file.code }}, {{ pathLabel }}</label>
    <textarea
      :id="inputId"
      class="cell-input"
      :value="cell.current"
      :lang="locale"
      dir="auto"
      rows="1"
      spellcheck="true"
      autocomplete="off"
      autocapitalize="off"
      autocorrect="off"
      :aria-describedby="hintId"
      @input="onInput"
    />
    <p v-if="hint" :id="hintId" :class="cell.dropped?.length ? 'warn' : 'hint'">{{ hint }}</p>
  </div>
</template>

<script setup>
import { nextTick, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import Icon from '../components/Icon.vue'
import { ACCEPT } from '../lib/localeFile'
import {
  addFile,
  commitText,
  compareFiles,
  fillFromUpload,
  loadExample,
  moveFileUp,
  removeFile,
  state,
  updateText,
} from '../session'

const router = useRouter()
const heading = ref(null)
const summaryRef = ref(null)
const problems = ref([])
const confirmExample = ref(false)
const dragging = ref('')
const live = ref('')
const skipBlur = ref(false)

onMounted(() => heading.value?.focus())

function fieldError(id) {
  return problems.value.some((item) => item.id === id)
}

function onRemove(id) {
  removeFile(id)
  problems.value = problems.value.filter((item) => !item.id.includes(id))
}

function armSubmit() {
  skipBlur.value = true
}

function onBlur(file) {
  if (skipBlur.value) {
    skipBlur.value = false
    return
  }
  commitText(file)
}

async function onCompare() {
  skipBlur.value = false
  const result = compareFiles()
  problems.value = result.errors
  if (!result.ok) {
    await nextTick()
    summaryRef.value?.focus()
    return
  }
  router.push('/edit')
}

function onExample() {
  if (state.files.some((file) => file.text.trim())) {
    confirmExample.value = true
    return
  }
  useExample()
}

function useExample() {
  loadExample()
  confirmExample.value = false
  problems.value = []
  live.value = 'Example English and French files are ready.'
}

async function onPick(index, event) {
  const list = [...event.target.files]
  event.target.value = ''
  await take(index, list)
}

async function onDrop(index, event) {
  dragging.value = ''
  await take(index, [...event.dataTransfer.files])
}

async function take(index, list) {
  if (!list.length) return
  const oversized = list.filter((file) => file.size > 5_000_000)
  const accepted = list.filter((file) => file.size <= 5_000_000)
  if (oversized.length && state.files[index]) {
    state.files[index].error = 'That file is over 5 MB. Use a smaller file.'
  }
  if (!accepted.length) return
  const loaded = await Promise.all(accepted.map(async (file) => ({
    text: await file.text(),
    filename: file.name,
  })))
  fillFromUpload(index, loaded)
  problems.value = []
  const names = loaded.map((item) => item.filename).filter(Boolean).join(', ')
  live.value = names ? `Loaded ${names}.` : 'Loaded the file.'
}

function onDragLeave(id, event) {
  if (!event.currentTarget.contains(event.relatedTarget)) {
    if (dragging.value === id) dragging.value = ''
  }
}
</script>

<template>
  <div class="narrow stack">
    <div>
      <h1 ref="heading" tabindex="-1">Add your language files</h1>
      <p class="lede">Drop in the language files from your site — .json, .ts or .js — or paste them. Add at least two languages. Keys stay as they are. You only change the words, and each file downloads in the format it came in.</p>
    </div>

    <div v-if="problems.length" ref="summaryRef" class="problem" tabindex="-1" role="alert" aria-labelledby="error-title">
      <h2 id="error-title">There is a problem</h2>
      <ul>
        <li v-for="item in problems" :key="item.id">
          <a :href="`#${item.id}`">{{ item.message }}</a>
        </li>
      </ul>
    </div>

    <p class="sr-only" aria-live="polite">{{ live }}</p>

    <form class="stack" @submit.prevent="onCompare" @input="problems = []">
      <div class="grid-files">
        <section
          v-for="(file, index) in state.files"
          :key="file.id"
          class="card"
          :class="{ drag: dragging === file.id }"
          @dragover.prevent="dragging = file.id"
          @dragleave="onDragLeave(file.id, $event)"
          @drop.prevent="onDrop(index, $event)"
        >
          <div class="card-head">
            <h2>{{ file.code || `Language ${index + 1}` }}</h2>
            <span v-if="index === 0" class="badge">Sets the key order</span>
          </div>

          <div class="split">
            <div>
              <label class="lbl" :for="`code-${file.id}`">Language code</label>
              <input
                :id="`code-${file.id}`"
                v-model="file.code"
                class="field"
                autocomplete="off"
                autocapitalize="off"
                spellcheck="false"
                placeholder="en"
                :aria-invalid="fieldError(`code-${file.id}`) || undefined"
              />
            </div>
            <div>
              <label class="lbl" :for="`name-${file.id}`">File name</label>
              <input
                :id="`name-${file.id}`"
                v-model="file.filename"
                class="field"
                autocomplete="off"
                autocapitalize="off"
                spellcheck="false"
                placeholder="en.json or en.ts"
                :aria-invalid="fieldError(`name-${file.id}`) || undefined"
                @change="file.text.trim() && commitText(file)"
              />
            </div>
          </div>

          <div>
            <label class="lbl" :for="`json-${file.id}`">File contents</label>
            <textarea
              v-if="file.text.length < 80000 || file.expand"
              :id="`json-${file.id}`"
              class="area"
              spellcheck="false"
              autocomplete="off"
              autocapitalize="off"
              placeholder="export default { home: 'Home' }"
              :value="file.text"
              :aria-invalid="Boolean(file.error) || fieldError(`json-${file.id}`) || undefined"
              :aria-describedby="file.error ? `json-error-${file.id}` : undefined"
              @input="updateText(file, $event.target.value)"
              @blur="onBlur(file)"
            />
            <div v-else>
              <p :id="`json-${file.id}`" class="note">{{ file.summary || 'File loaded' }} from {{ file.filename || 'the file you added' }}.</p>
              <button type="button" class="btn btn-text" @click="file.expand = true">Show the file</button>
            </div>
            <p v-if="file.error" :id="`json-error-${file.id}`" class="bad">{{ file.error }}</p>
            <p v-else-if="file.warning" class="warn" role="status">{{ file.warning }}</p>
            <p v-else-if="file.summary" class="good">{{ file.summary }}</p>
          </div>

          <label class="drop">
            <Icon name="upload" />
            <span>{{ dragging === file.id ? 'Drop it here' : 'Drop a .json, .ts or .js file, or browse' }}</span>
            <input
              type="file"
              :accept="ACCEPT"
              multiple
              :aria-label="`Upload a language file for ${file.code || 'this language'}`"
              @change="onPick(index, $event)"
            />
          </label>

          <div class="card-head">
            <button v-if="index > 0" type="button" class="btn btn-text" @click="moveFileUp(index)">
              Move earlier
            </button>
            <span v-else />
            <button type="button" class="btn btn-text" :aria-label="`Remove ${file.code || 'this language'}`" @click="onRemove(file.id)">
              <Icon name="trash" />
              Remove
            </button>
          </div>
        </section>
      </div>

      <div v-if="confirmExample" class="card" role="region" aria-label="Replace the files you already added">
        <p class="note">Loading the example replaces the files already on this page.</p>
        <div class="actions">
          <button type="button" class="btn btn-ghost" @click="confirmExample = false">Keep what I pasted</button>
          <button type="button" class="btn btn-primary" @click="useExample">Replace with the example</button>
        </div>
      </div>

      <div class="actions">
        <button id="add-language" type="button" class="btn btn-ghost" @click="addFile">
          <Icon name="plus" />
          Add a language
        </button>
        <button type="button" class="btn btn-text" @click="onExample">Load an example</button>
        <button type="submit" class="btn btn-accent" @pointerdown="armSubmit">Compare languages</button>
      </div>
    </form>

    <p class="note">Nothing leaves this browser. This page does not upload your files.</p>
  </div>
</template>

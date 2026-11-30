<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import Icon from '../components/Icon.vue'
import ValueCell from '../components/ValueCell.vue'
import { lockedText } from '../lib/localeFile'
import { PAGE_SIZE, changes, groupOf, resetDrafts, rows, state } from '../session'

const route = useRoute()
const heading = ref(null)
const searchRef = ref(null)
const scroller = ref(null)
const confirmRevert = ref(false)
const live = ref('')
const needsScroll = ref(false)
let liveTimer = 0
let observer

const query = computed({
  get: () => state.ui.query,
  set: (value) => {
    state.ui.query = value
    state.ui.page = 1
  },
})

const searched = computed(() => {
  const needle = state.ui.query.trim().toLowerCase()
  if (!needle) return rows.value
  return rows.value.filter((row) => {
    if (row.label.toLowerCase().includes(needle)) return true
    return row.cells.some((cell) => {
      if (cell.status === 'text') {
        return String(cell.current ?? '').toLowerCase().includes(needle) || String(cell.original ?? '').toLowerCase().includes(needle)
      }
      if (cell.status === 'locked') return lockedText(cell.leaf).toLowerCase().includes(needle)
      return 'not in this file'.includes(needle)
    })
  })
})

function isChanged(row) {
  return row.cells.some((cell) => cell.changed)
}
function isMissing(row) {
  return row.cells.some((cell) => cell.status === 'missing')
}
function isEmpty(row) {
  return row.cells.some((cell) => cell.status === 'text' && cell.current === '')
}

const counts = computed(() => ({
  all: searched.value.length,
  changed: searched.value.filter(isChanged).length,
  missing: searched.value.filter(isMissing).length,
  empty: searched.value.filter(isEmpty).length,
}))

const filters = computed(() => [
  { id: 'all', label: 'All', count: counts.value.all },
  { id: 'changed', label: 'Edited', count: counts.value.changed },
  { id: 'missing', label: 'Missing', count: counts.value.missing },
  { id: 'empty', label: 'Empty', count: counts.value.empty },
])

const filtered = computed(() => {
  if (state.ui.filter === 'changed') return searched.value.filter(isChanged)
  if (state.ui.filter === 'missing') return searched.value.filter(isMissing)
  if (state.ui.filter === 'empty') return searched.value.filter(isEmpty)
  return searched.value
})

const pageCount = computed(() => Math.max(1, Math.ceil(filtered.value.length / PAGE_SIZE)))

const pageItems = computed(() => {
  const start = (state.ui.page - 1) * PAGE_SIZE
  const slice = filtered.value.slice(start, start + PAGE_SIZE)
  const previous = start > 0 ? groupOf(filtered.value[start - 1].path) : ''
  const items = []
  let last = ''
  slice.forEach((row, index) => {
    const group = groupOf(row.path)
    if (group && group !== last) {
      items.push({
        type: 'group',
        key: `g-${group}-${start + index}`,
        group,
        continued: index === 0 && group === previous,
      })
      last = group
    } else if (!group) {
      last = ''
    }
    items.push({ type: 'row', key: row.id, row })
  })
  return items
})

watch(filtered, (list) => {
  if (state.ui.page > pageCount.value) state.ui.page = pageCount.value
  window.clearTimeout(liveTimer)
  liveTimer = window.setTimeout(() => {
    live.value = `${list.length} ${list.length === 1 ? 'key' : 'keys'}`
  }, 250)
})

function setFilter(id) {
  state.ui.filter = id
  state.ui.page = 1
}

function clearFind() {
  state.ui.query = ''
  state.ui.filter = 'all'
  state.ui.page = 1
  searchRef.value?.focus()
}

function turnPage(next) {
  state.ui.page = next
  scroller.value?.scrollTo({ top: 0 })
}

function mixed(row) {
  const kinds = row.cells
    .filter((cell) => cell.status !== 'missing')
    .map((cell) => (cell.status === 'text' ? 'text' : cell.leaf.kind))
  return new Set(kinds).size > 1
}

function revertAll() {
  for (const file of state.files) resetDrafts(file)
  confirmRevert.value = false
}

async function openHash() {
  const id = route.hash.replace('#', '')
  if (!id) return
  const index = rows.value.findIndex((row) => row.id === id)
  if (index < 0) return
  state.ui.filter = 'all'
  state.ui.query = ''
  state.ui.page = Math.floor(index / PAGE_SIZE) + 1
  await nextTick()
  const row = document.getElementById(id)
  row?.scrollIntoView({ block: 'center' })
  row?.querySelector('textarea')?.focus()
}

function measureScroll() {
  const element = scroller.value
  needsScroll.value = !!element && element.scrollWidth > element.clientWidth + 8
}

onMounted(async () => {
  if (route.hash) await openHash()
  else heading.value?.focus()
  await nextTick()
  measureScroll()
  if (scroller.value) {
    observer = new ResizeObserver(measureScroll)
    observer.observe(scroller.value)
  }
})

onBeforeUnmount(() => observer?.disconnect())

watch(pageItems, () => nextTick(measureScroll))

watch(() => route.hash, openHash)

function onSearchKey(event) {
  if (event.key === 'Escape') {
    state.ui.query = ''
    state.ui.page = 1
  }
}
</script>

<template>
  <div class="editor">
    <div>
      <h1 ref="heading" tabindex="-1">Edit side by side</h1>
      <p class="lede">Change the words. Keys stay in the order of {{ state.files[0]?.code || 'the first file' }}. A key that is missing from a file is left out of that download.</p>
    </div>

    <p v-if="state.notice" class="warn" role="status">{{ state.notice }}</p>

    <div v-if="confirmRevert" class="card">
      <p>Put every language back to the text you pasted?</p>
      <div class="actions">
        <button type="button" class="btn btn-ghost" @click="confirmRevert = false">Keep edits</button>
        <button type="button" class="btn btn-primary" @click="revertAll">Revert all</button>
      </div>
    </div>

    <div class="toolbar">
      <div class="search">
        <label class="lbl" for="search">Search</label>
        <Icon name="search" />
        <input
          id="search"
          ref="searchRef"
          v-model="query"
          class="field"
          type="search"
          autocomplete="off"
          placeholder="Keys or words"
          @keydown="onSearchKey"
        />
      </div>
      <div class="pills" role="radiogroup" aria-label="Which keys to show">
        <button
          v-for="item in filters"
          :key="item.id"
          type="button"
          class="pill"
          role="radio"
          :aria-checked="state.ui.filter === item.id"
          @click="setFilter(item.id)"
        >
          {{ item.label }} {{ item.count }}
        </button>
      </div>
      <button v-if="changes.length" type="button" class="btn btn-text" @click="confirmRevert = true">
        <Icon name="undo" />
        Revert all
      </button>
      <RouterLink class="btn btn-accent" to="/review">
        {{ changes.length ? `Review ${changes.length} ${changes.length === 1 ? 'change' : 'changes'}` : 'Review files' }}
      </RouterLink>
    </div>

    <p v-if="needsScroll" class="note">Scroll sideways to see every language.</p>
    <p class="sr-only" aria-live="polite">{{ live }}</p>

    <div ref="scroller" class="table-scroll">
      <table :style="{ minWidth: `calc(9rem + ${state.files.length} * 12rem)` }">
        <caption class="sr-only">Keys and the text for each language</caption>
        <thead>
          <tr>
            <th class="rowhead" scope="col">Key</th>
            <th v-for="file in state.files" :key="file.id" class="val" scope="col">{{ file.code }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="!pageItems.length">
            <td :colspan="1 + state.files.length">
              <p>No keys match.</p>
              <button type="button" class="btn btn-text" @click="clearFind">Clear search</button>
            </td>
          </tr>
          <template v-for="item in pageItems" :key="item.key">
            <tr v-if="item.type === 'group'" class="group">
              <th class="rowhead" scope="rowgroup">
                {{ item.group }}<span v-if="item.continued">, continued</span>
              </th>
              <td v-for="file in state.files" :key="file.id" />
            </tr>
            <tr v-else :id="item.row.id">
              <th class="rowhead" scope="row">
                <p class="path">{{ item.row.label }}</p>
                <p v-if="isChanged(item.row)" class="warn">Edited</p>
                <p v-if="mixed(item.row)" class="hint">These languages store different kinds of value here.</p>
              </th>
              <td v-for="(file, index) in state.files" :key="file.id" class="val">
                <ValueCell
                  :file="file"
                  :cell="item.row.cells[index]"
                  :path-label="item.row.label"
                  :draft-key="item.row.key"
                  :input-id="`${file.id}-${item.row.id}`"
                />
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>

    <div v-if="pageCount > 1" class="pager">
      <button type="button" class="btn btn-ghost" :disabled="state.ui.page === 1" @click="turnPage(state.ui.page - 1)">
        <Icon name="left" />
        Previous
      </button>
      <p>Page {{ state.ui.page }} of {{ pageCount }}</p>
      <button type="button" class="btn btn-ghost" :disabled="state.ui.page === pageCount" @click="turnPage(state.ui.page + 1)">
        Next
        <Icon name="right" />
      </button>
    </div>
  </div>
</template>

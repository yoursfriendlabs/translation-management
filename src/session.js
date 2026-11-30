import { computed, reactive, watch } from 'vue'
import {
  describeLeaves,
  duplicateWarning,
  formatPath,
  missingTokens,
  pathId,
  pathKey,
  stripBom,
} from './lib/jsonDoc'
import { analyzeLocale, defaultExtension, extensionOf, renderLocale, stemOf } from './lib/localeFile'

const STORAGE_KEY = 'gloss.session.v1'

const EN_EXAMPLE = `{
  "nav": {
    "home": "Home",
    "about": "About"
  },
  "greeting": "Hello, {{name}}",
  "items": ["One", "Two"]
}
`

const FR_EXAMPLE = `{
  "nav": {
    "home": "Accueil",
    "about": "À propos"
  },
  "greeting": "Bonjour, {{name}}",
  "extra": "Seulement en français"
}
`

function uid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID()
  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export function validCode(code) {
  return /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/.test(code)
}

export function validFilename(name) {
  if (!name || name.length > 120) return false
  if (!extensionOf(name)) return false
  if (!stemOf(name).trim()) return false
  return !/[\\/\u0000-\u001f]/.test(name)
}

export function guessCode(filename) {
  const base = String(filename || '').split(/[/\\]/).pop() || ''
  const stem = stemOf(base)
  if (/^[A-Za-z]{2,3}([_-][A-Za-z0-9]{2,8})*$/.test(stem)) return stem
  return ''
}

export function createFile(partial = {}) {
  return {
    id: uid(),
    code: '',
    filename: '',
    text: '',
    kind: 'json',
    strings: null,
    error: '',
    warning: '',
    summary: '',
    tree: null,
    format: null,
    leaves: null,
    drafts: {},
    snapshot: '',
    expand: false,
    ...partial,
  }
}

export const state = reactive({
  files: [createFile(), createFile()],
  notice: '',
  storageWarning: '',
  ui: { query: '', filter: 'all', page: 1 },
})

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value
  Object.freeze(value)
  for (const child of Object.values(value)) deepFreeze(child)
  return value
}

function applyParse(file) {
  const result = analyzeLocale(file.text, file.filename)
  file.kind = result.kind || 'json'
  if (!result.ok) {
    file.strings = null
    file.error = result.error
    file.summary = ''
    file.warning = ''
    file.tree = null
    file.leaves = null
    file.format = null
    return result
  }
  file.error = ''
  file.tree = deepFreeze(result.value)
  file.strings = result.strings ? Object.freeze(result.strings) : null
  file.format = result.format
  file.leaves = result.leaves
  file.warning = duplicateWarning(result.duplicates)
  file.summary = describeLeaves(result.leaves)
  return result
}

export function resetDrafts(file) {
  const next = {}
  for (const leaf of file.leaves || []) {
    if (leaf.kind !== 'string') continue
    next[pathKey(leaf.path)] = leaf.original
  }
  file.drafts = next
}

function syncDrafts(file) {
  const next = {}
  for (const leaf of file.leaves || []) {
    if (leaf.kind !== 'string') continue
    const key = pathKey(leaf.path)
    next[key] = Object.prototype.hasOwnProperty.call(file.drafts, key) ? file.drafts[key] : leaf.original
  }
  file.drafts = next
}

export function updateText(file, text) {
  file.text = text
  file.error = ''
  file.summary = ''
  file.warning = ''
}

export function commitText(file) {
  file.text = stripBom(file.text)
  if (!file.text.trim()) {
    file.error = ''
    file.summary = ''
    file.warning = ''
    file.tree = null
    file.leaves = null
    return
  }
  applyParse(file)
}

export function fillFromUpload(startIndex, loaded) {
  loaded.forEach((item, offset) => {
    let file = state.files[startIndex + offset]
    if (!file) {
      file = createFile()
      state.files.push(file)
    }
    file.text = stripBom(item.text)
    file.expand = false
    const base = String(item.filename || '').split(/[/\\]/).pop() || ''
    if (validFilename(base)) file.filename = base
    if (!file.code) {
      const guessed = guessCode(file.filename)
      if (guessed) file.code = guessed
    }
    applyParse(file)
  })
}

export function addFile() {
  state.files.push(createFile())
}

export function removeFile(id) {
  state.files = state.files.filter((file) => file.id !== id)
}

export function moveFileUp(index) {
  if (index < 1) return
  const [file] = state.files.splice(index, 1)
  state.files.splice(index - 1, 0, file)
}

export function loadExample() {
  state.files = [
    createFile({ code: 'en', filename: 'en.json', text: EN_EXAMPLE }),
    createFile({ code: 'fr', filename: 'fr.json', text: FR_EXAMPLE }),
  ]
  for (const file of state.files) applyParse(file)
  state.notice = ''
  state.ui.page = 1
  state.ui.query = ''
  state.ui.filter = 'all'
}

export function filesReady() {
  return state.files.length >= 2 && state.files.every((file) => file.tree && file.snapshot === file.text && !file.error)
}

export function compareFiles() {
  const errors = []
  const seen = new Set()
  if (state.files.length < 2) {
    errors.push({ id: 'add-language', message: 'Add at least two languages to compare them.' })
  }

  for (const [index, file] of state.files.entries()) {
    file.code = file.code.trim()
    file.filename = file.filename.trim()
    const label = file.code || `Language ${index + 1}`

    if (!file.code) {
      errors.push({ id: `code-${file.id}`, message: `${label} needs a language code, such as en or fr.` })
    } else if (!validCode(file.code)) {
      errors.push({ id: `code-${file.id}`, message: `${label} should be a short code such as en, fr, or pt-BR.` })
    } else if (seen.has(file.code)) {
      errors.push({ id: `code-${file.id}`, message: `${file.code} is used more than once.` })
    } else {
      seen.add(file.code)
    }

    if (!file.filename && validCode(file.code)) file.filename = `${file.code}.${defaultExtension(file.text)}`
    if (!validFilename(file.filename)) {
      errors.push({ id: `name-${file.id}`, message: `${label} needs a file name ending in .json, .ts or .js.` })
    }

    file.text = stripBom(file.text)
    if (!file.text.trim()) {
      file.summary = ''
      file.tree = null
      errors.push({ id: `json-${file.id}`, message: `${label} is empty. Paste the file or drop it in.` })
      continue
    }
    const result = applyParse(file)
    if (!result.ok) errors.push({ id: `json-${file.id}`, message: `${label}: ${result.error}` })
  }

  if (errors.length) return { ok: false, errors }

  const reset = []
  for (const file of state.files) {
    const changed = file.snapshot !== file.text
    if (changed) {
      resetDrafts(file)
      if (file.snapshot) reset.push(file.code)
    } else {
      syncDrafts(file)
    }
    file.snapshot = file.text
  }
  state.notice = reset.length
    ? `${reset.join(' and ')} ${reset.length === 1 ? 'was' : 'were'} read again from the pasted file. Earlier edits in ${reset.length === 1 ? 'that language were' : 'those languages were'} cleared.`
    : ''
  state.ui.page = 1
  return { ok: true, errors: [] }
}

export function setDraft(file, key, value) {
  file.drafts[key] = value
}

export const rows = computed(() => {
  const order = []
  const seen = new Set()
  const maps = state.files.map((file) => {
    const map = new Map()
    for (const leaf of file.leaves || []) {
      const key = pathKey(leaf.path)
      map.set(key, leaf)
      if (!seen.has(key)) {
        seen.add(key)
        order.push(leaf.path)
      }
    }
    return map
  })

  return order.map((path) => {
    const key = pathKey(path)
    const cells = state.files.map((file, index) => {
      const leaf = maps[index].get(key)
      if (!leaf) return { status: 'missing' }
      if (leaf.kind !== 'string') return { status: 'locked', leaf }
      const current = Object.prototype.hasOwnProperty.call(file.drafts, key) ? file.drafts[key] : leaf.original
      return {
        status: 'text',
        original: leaf.original,
        current,
        changed: current !== leaf.original,
        dropped: missingTokens(leaf.original, current),
      }
    })
    return { path, key, id: pathId(path), label: formatPath(path), cells }
  })
})

export const changes = computed(() => {
  const list = []
  rows.value.forEach((row) => {
    row.cells.forEach((cell, index) => {
      if (cell.status !== 'text' || !cell.changed) return
      const file = state.files[index]
      list.push({
        id: `${row.id}-${file.id}`,
        rowId: row.id,
        path: row.path,
        label: row.label,
        code: file.code,
        filename: file.filename,
        before: cell.original,
        after: cell.current,
        dropped: cell.dropped,
      })
    })
  })
  return list
})

export function isDirty() {
  return changes.value.length > 0
}

export function fileOutput(file) {
  return renderLocale(file)
}

function payload() {
  return {
    files: state.files.map((file) => ({
      id: file.id,
      code: file.code,
      filename: file.filename,
      text: file.text,
      drafts: file.drafts,
      snapshot: file.snapshot,
    })),
  }
}

export function saveNow() {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload()))
    state.storageWarning = ''
  } catch {
    state.storageWarning = 'This browser could not keep a backup of your edits. They stay until you close this tab.'
  }
}

function restore() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return
    const data = JSON.parse(raw)
    if (!Array.isArray(data.files) || !data.files.length) return
    state.files = data.files.map((file) => createFile({
      id: file.id || uid(),
      code: file.code || '',
      filename: file.filename || '',
      text: file.text || '',
      drafts: file.drafts && typeof file.drafts === 'object' ? file.drafts : {},
      snapshot: file.snapshot || '',
    }))
    for (const file of state.files) {
      if (!file.text.trim()) continue
      const result = applyParse(file)
      if (result.ok) syncDrafts(file)
    }
  } catch {
    state.files = [createFile(), createFile()]
  }
}

let saveTimer = 0
export function initSession() {
  restore()
  watch(
    () => state.files.map((file) => ({
      id: file.id,
      code: file.code,
      filename: file.filename,
      text: file.text,
      drafts: file.drafts,
      snapshot: file.snapshot,
    })),
    () => {
      clearTimeout(saveTimer)
      saveTimer = setTimeout(saveNow, 300)
    },
    { deep: true },
  )
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveNow()
  })
}

export function groupOf(path) {
  if (path.length < 2) return ''
  return typeof path[0] === 'number' ? `[${path[0]}]` : String(path[0])
}

export const PAGE_SIZE = 40

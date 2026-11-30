export function stripBom(text) {
  return String(text ?? '').replace(/^\uFEFF/, '')
}

export function pathKey(path) {
  return JSON.stringify(path)
}

export function formatPath(path) {
  if (!path.length) return 'Whole file'
  return path.map((part) => (typeof part === 'number' ? `[${part}]` : String(part))).join(' › ')
}

export function pathId(path) {
  const bytes = new TextEncoder().encode(pathKey(path))
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return `k-${btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')}`
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function leafKind(value) {
  if (value === null) return 'null'
  return typeof value
}

export function collectLeaves(value, path = [], out = []) {
  if (isPlainObject(value)) {
    const keys = Object.keys(value)
    if (keys.length === 0) {
      out.push({ path: path.slice(), kind: 'empty-object', original: value })
      return out
    }
    for (const key of keys) collectLeaves(value[key], path.concat(key), out)
    return out
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      out.push({ path: path.slice(), kind: 'empty-array', original: value })
      return out
    }
    value.forEach((item, index) => collectLeaves(item, path.concat(index), out))
    return out
  }
  out.push({ path: path.slice(), kind: leafKind(value), original: value })
  return out
}

export function detectFormat(text) {
  const source = stripBom(text)
  const newline = source.includes('\r\n') ? '\r\n' : '\n'
  const trailingNewline = /\r?\n$/.test(source)
  const lines = source.split(/\r?\n/)
  let indent = ''
  for (const line of lines) {
    const match = line.match(/^([ \t]+)\S/)
    if (!match) continue
    indent = match[1].includes('\t') ? '\t' : ' '.repeat(Math.min(match[1].length, 8))
    break
  }
  return { pretty: indent !== '', newline, trailingNewline, indent }
}

export function explainJsonError(error, source) {
  const message = String(error?.message || '')
  const at = Number(message.match(/position (\d+)/)?.[1])
  const line = Number.isFinite(at) ? source.slice(0, at).split(/\r?\n/).length : 0
  const where = line ? `Line ${line}: ` : ''
  const curly = /[\u201C\u201D\u2018\u2019]/.test(source)
  const hint = curly
    ? 'Use straight quotes, not curly quotes.'
    : 'Check quotes, commas, and brackets. Comments and trailing commas are not allowed.'
  return `${where}This is not valid JSON. ${hint}`
}

function decodeString(source, start) {
  let i = start + 1
  let out = ''
  const n = source.length
  while (i < n) {
    const char = source[i++]
    if (char === '"') return { value: out, index: i }
    if (char !== '\\') {
      out += char
      continue
    }
    const esc = source[i++]
    if (esc === 'u') {
      const unit = source.slice(i, i + 4)
      i += 4
      const code = Number.parseInt(unit, 16)
      if (code >= 0xd800 && code <= 0xdbff && source[i] === '\\' && source[i + 1] === 'u') {
        const low = Number.parseInt(source.slice(i + 2, i + 6), 16)
        if (low >= 0xdc00 && low <= 0xdfff) {
          i += 6
          out += String.fromCodePoint(((code - 0xd800) << 10) + (low - 0xdc00) + 0x10000)
          continue
        }
      }
      out += String.fromCharCode(code)
      continue
    }
    const simple = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' }
    out += simple[esc] ?? esc
  }
  return { value: out, index: i }
}

export function findDuplicateKeys(text) {
  const source = stripBom(text)
  const n = source.length
  let i = 0
  let guard = 0
  const duplicates = []

  function tick() {
    guard += 1
    if (guard > n * 6 + 20) throw new Error('scan')
  }

  function skipSpace() {
    while (i < n && /\s/.test(source[i])) {
      tick()
      i += 1
    }
  }

  function parseValue() {
    tick()
    skipSpace()
    const char = source[i]
    if (char === '{') return parseObject()
    if (char === '[') return parseArray()
    if (char === '"') {
      i = decodeString(source, i).index
      return
    }
    if (char === '-' || (char >= '0' && char <= '9')) {
      i += 1
      while (i < n && /[0-9eE+.\-]/.test(source[i])) i += 1
      return
    }
    if (source.startsWith('true', i)) return (i += 4)
    if (source.startsWith('false', i)) return (i += 5)
    if (source.startsWith('null', i)) return (i += 4)
    i += 1
  }

  function parseObject() {
    i += 1
    const seen = new Set()
    skipSpace()
    if (source[i] === '}') {
      i += 1
      return
    }
    while (i < n) {
      tick()
      skipSpace()
      if (source[i] !== '"') return
      const decoded = decodeString(source, i)
      i = decoded.index
      if (seen.has(decoded.value)) duplicates.push(decoded.value)
      else seen.add(decoded.value)
      skipSpace()
      if (source[i] === ':') i += 1
      parseValue()
      skipSpace()
      if (source[i] === ',') {
        i += 1
        continue
      }
      if (source[i] === '}') i += 1
      return
    }
  }

  function parseArray() {
    i += 1
    skipSpace()
    if (source[i] === ']') {
      i += 1
      return
    }
    while (i < n) {
      tick()
      parseValue()
      skipSpace()
      if (source[i] === ',') {
        i += 1
        continue
      }
      if (source[i] === ']') i += 1
      return
    }
  }

  try {
    skipSpace()
    parseValue()
  } catch {
    return []
  }
  return duplicates
}

export function duplicateWarning(duplicates) {
  if (!duplicates.length) return ''
  const unique = [...new Set(duplicates)].slice(0, 3).map((key) => {
    const shown = key.length > 40 ? `${key.slice(0, 40)}…` : key
    return `"${shown}"`
  })
  const count = new Set(duplicates).size
  if (count === 1) return `The key ${unique[0]} is repeated. JSON keeps only the last one.`
  return `${count} keys are repeated, including ${unique.join(', ')}. JSON keeps only the last copy of each.`
}

export function describeLeaves(leaves) {
  const strings = leaves.filter((leaf) => leaf.kind === 'string').length
  const other = leaves.length - strings
  const text = strings === 1 ? '1 text value' : `${strings} text values`
  if (!other) return text
  const rest = other === 1 ? '1 value kept as-is' : `${other} values kept as-is`
  return `${text}, ${rest}`
}

export function analyze(text) {
  const source = stripBom(text)
  if (!source.trim()) return { ok: false, error: 'Paste JSON, or drop a file.' }
  let value
  try {
    value = JSON.parse(source)
  } catch (error) {
    return { ok: false, error: explainJsonError(error, source) }
  }
  if (value === null || typeof value !== 'object') {
    return { ok: false, error: 'Use a JSON object or array. A single value has no keys to keep.' }
  }
  const leaves = collectLeaves(value)
  return {
    ok: true,
    value,
    format: detectFormat(source),
    leaves,
    duplicates: findDuplicateKeys(source),
    source,
  }
}

export function exportTree(original, drafts) {
  function walk(value, path) {
    if (Array.isArray(value)) return value.map((item, index) => walk(item, path.concat(index)))
    if (isPlainObject(value)) {
      const next = {}
      for (const key of Object.keys(value)) next[key] = walk(value[key], path.concat(key))
      return next
    }
    if (typeof value === 'string') {
      const key = pathKey(path)
      return Object.prototype.hasOwnProperty.call(drafts, key) ? drafts[key] : value
    }
    return value
  }
  return walk(original, [])
}

export function valuesPreserved(original, next, drafts) {
  function walk(left, right, path) {
    if (isPlainObject(left) || Array.isArray(left) || isPlainObject(right) || Array.isArray(right)) {
      const leftObject = isPlainObject(left)
      const rightObject = isPlainObject(right)
      const leftArray = Array.isArray(left)
      const rightArray = Array.isArray(right)
      if (leftObject !== rightObject || leftArray !== rightArray) return false
      if (leftArray) {
        if (left.length !== right.length) return false
        return left.every((item, index) => walk(item, right[index], path.concat(index)))
      }
      const leftKeys = Object.keys(left)
      const rightKeys = Object.keys(right)
      if (leftKeys.length !== rightKeys.length) return false
      return leftKeys.every((key, index) => key === rightKeys[index] && walk(left[key], right[key], path.concat(key)))
    }
    if (typeof left === 'string' || typeof right === 'string') {
      if (typeof left !== 'string' || typeof right !== 'string') return false
      const key = pathKey(path)
      if (Object.prototype.hasOwnProperty.call(drafts, key)) return right === drafts[key]
      return left === right
    }
    return left === right
  }
  return walk(original, next, [])
}

export function stringifyDocument(value, format) {
  if (!format?.pretty) return JSON.stringify(value)
  const json = JSON.stringify(value, null, format.indent || '  ')
  const withNewline = format.newline === '\r\n' ? json.replace(/\n/g, '\r\n') : json
  return format.trailingNewline ? `${withNewline}${format.newline}` : withNewline
}

export function formatLabel(format) {
  if (!format?.pretty) return 'one line'
  if (format.indent === '\t') return 'tab indent'
  const spaces = format.indent?.length || 2
  return `${spaces} ${spaces === 1 ? 'space' : 'spaces'}`
}

const TOKEN = /\{\{[^{}]+\}\}|%\{[^{}]+\}|\{[A-Za-z_][\w.]*\}|%[sd]/g

export function missingTokens(original, current) {
  const have = String(current ?? '').match(TOKEN) || []
  const missing = []
  for (const token of String(original ?? '').match(TOKEN) || []) {
    const at = have.indexOf(token)
    if (at === -1) missing.push(token)
    else have.splice(at, 1)
  }
  return missing
}

export function renderFile(file) {
  const originalText = stripBom(file.text)
  let edited = false
  for (const leaf of file.leaves || []) {
    if (leaf.kind !== 'string') continue
    if (file.drafts[pathKey(leaf.path)] !== leaf.original) edited = true
  }
  if (!edited) return { text: originalText, intact: true, rewritten: false }
  const tree = exportTree(file.tree, file.drafts)
  const intact = valuesPreserved(file.tree, tree, file.drafts)
  return {
    text: stringifyDocument(tree, file.format),
    intact,
    rewritten: true,
  }
}

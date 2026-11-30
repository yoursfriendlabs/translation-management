// Reads JavaScript and TypeScript locale files, such as a Nuxt i18n `en.ts`:
//
//   export default { nav: { home: 'Home' } }
//   export default defineI18nLocale(async () => ({ ... }))
//   const messages = { ... }; export default messages
//   module.exports = { ... }
//
// Every text value keeps the exact place it came from, so a download swaps in
// only the edited words. Comments, quotes, imports and layout stay untouched.

import { pathKey } from './jsonDoc.js'

const IDENT = /[A-Za-z_$\u0080-￿][\w$\u0080-￿]*/y
const NUMBER = /-?(?:0[xXbBoO][\da-fA-F_]+|(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][+-]?\d+)?)n?/y

const NEXT_ENTRY = /^(?:[A-Za-z_$][\w$-]*|'[^'\n]*'|"[^"\n]*")[ \t]*:(?!:)/

class CodeError extends Error {
  constructor(message, at) {
    super(message)
    this.at = at
  }
}

function lineOf(source, at) {
  return source.slice(0, Math.max(0, at)).split('\n').length
}

// The same text with every comment, string and template blanked to spaces.
// Searching it for `export default` or a bracket can never land inside text.
function maskSource(source) {
  const out = source.split('')
  const n = source.length
  let i = 0

  function blank(from, to) {
    for (let k = from; k < to; k += 1) if (out[k] !== '\n') out[k] = ' '
  }

  function skipQuoted(quote) {
    i += 1
    while (i < n && source[i] !== quote) {
      if (source[i] === '\\') i += 1
      else if (source[i] === '\n') return
      i += 1
    }
    i += 1
  }

  function skipTemplate() {
    i += 1
    while (i < n && source[i] !== '`') {
      if (source[i] === '\\') {
        i += 2
        continue
      }
      if (source[i] === '$' && source[i + 1] === '{') {
        i += 2
        let depth = 1
        while (i < n && depth) {
          const c = source[i]
          if (c === '{') depth += 1
          else if (c === '}') depth -= 1
          if (c === '"' || c === "'") {
            skipQuoted(c)
            continue
          }
          if (c === '`') {
            skipTemplate()
            continue
          }
          i += 1
        }
        continue
      }
      i += 1
    }
    i += 1
  }

  while (i < n) {
    const c = source[i]
    const start = i
    if (c === '/' && source[i + 1] === '/') {
      const end = source.indexOf('\n', i)
      i = end === -1 ? n : end
    } else if (c === '/' && source[i + 1] === '*') {
      const end = source.indexOf('*/', i + 2)
      i = end === -1 ? n : end + 2
    } else if (c === '"' || c === "'") {
      skipQuoted(c)
    } else if (c === '`') {
      skipTemplate()
    } else {
      i += 1
      continue
    }
    blank(start, Math.min(i, n))
  }
  return out.join('')
}

function matchBracket(mask, open) {
  const pairs = { '{': '}', '[': ']', '(': ')' }
  const stack = []
  for (let k = open; k < mask.length; k += 1) {
    const c = mask[k]
    if (pairs[c]) stack.push(pairs[c])
    else if (c === '}' || c === ']' || c === ')') {
      if (stack.pop() !== c) return -1
      if (!stack.length) return k
    }
  }
  return -1
}

function skipWs(mask, pos) {
  while (pos < mask.length && /\s/.test(mask[pos])) pos += 1
  return pos
}

function wordAt(mask, pos) {
  IDENT.lastIndex = pos
  const match = IDENT.exec(mask)
  return match ? match[0] : ''
}

// Finds the `{` where the messages object starts.
function findRoot(mask) {
  const exported = /\bexport\s+default\b|\bmodule\.exports\s*=|\bexport\s*=(?!=)/.exec(mask)
  if (!exported) {
    const first = skipWs(mask, 0)
    return mask[first] === '{' ? first : -1
  }
  return resolve(mask, exported.index + exported[0].length, 0)
}

function resolve(mask, pos, depth) {
  if (depth > 12) return -1
  pos = skipWs(mask, pos)
  const c = mask[pos]
  if (c === '{') return pos
  if (c === '(') {
    const close = matchBracket(mask, pos)
    if (close === -1) return -1
    const after = skipWs(mask, close + 1)
    if (mask.startsWith('=>', after) || mask[after] === ':') return arrowBody(mask, after, depth)
    return resolve(mask, pos + 1, depth + 1)
  }

  const name = wordAt(mask, pos)
  if (!name) return -1
  let next = skipWs(mask, pos + name.length)

  if (name === 'async' || name === 'await') return resolve(mask, next, depth + 1)
  if (name === 'function') {
    const open = mask.indexOf('(', next)
    const close = open === -1 ? -1 : matchBracket(mask, open)
    const body = close === -1 ? -1 : mask.indexOf('{', close)
    return body === -1 ? -1 : blockReturn(mask, body, depth)
  }

  while (mask[next] === '.') {
    const part = wordAt(mask, skipWs(mask, next + 1))
    if (!part) return -1
    next = skipWs(mask, mask.indexOf(part, next) + part.length)
  }
  if (mask[next] === '<') {
    let level = 0
    for (; next < mask.length; next += 1) {
      if (mask[next] === '<') level += 1
      else if (mask[next] === '>') level -= 1
      if (!level) break
    }
    next = skipWs(mask, next + 1)
  }
  if (mask[next] === '(') return resolve(mask, next + 1, depth + 1)
  if (mask.startsWith('=>', next)) return arrowBody(mask, next, depth)

  const escaped = name.replace(/[$]/g, '\\$')
  const declared = new RegExp(`\\b(?:const|let|var)\\s+${escaped}\\b`).exec(mask)
  if (declared) {
    const eq = mask.indexOf('=', declared.index + declared[0].length)
    return eq === -1 ? -1 : resolve(mask, eq + 1, depth + 1)
  }
  const fn = new RegExp(`\\bfunction\\s+${escaped}\\b`).exec(mask)
  if (fn) {
    const open = mask.indexOf('(', fn.index)
    const close = open === -1 ? -1 : matchBracket(mask, open)
    const body = close === -1 ? -1 : mask.indexOf('{', close)
    return body === -1 ? -1 : blockReturn(mask, body, depth)
  }
  return -1
}

function arrowBody(mask, pos, depth) {
  const arrow = mask.indexOf('=>', pos)
  if (arrow === -1) return -1
  const after = skipWs(mask, arrow + 2)
  if (mask[after] === '{') return blockReturn(mask, after, depth)
  return resolve(mask, after, depth + 1)
}

function blockReturn(mask, open, depth) {
  const close = matchBracket(mask, open)
  if (close === -1) return -1
  let level = 0
  for (let k = open; k < close; k += 1) {
    const c = mask[k]
    if (c === '{' || c === '[' || c === '(') level += 1
    else if (c === '}' || c === ']' || c === ')') level -= 1
    else if (level === 1 && mask.startsWith('return', k) && !/[\w$]/.test(mask[k - 1] || '') && !/[\w$]/.test(mask[k + 6] || '')) {
      return resolve(mask, k + 6, depth + 1)
    }
  }
  return -1
}

function parseFrom(source, root) {
  const n = source.length
  const duplicates = []
  let i = root

  function fail(message, at = i) {
    throw new CodeError(message, at)
  }

  function skipSpace() {
    while (i < n) {
      const c = source[i]
      if (/\s/.test(c)) {
        i += 1
      } else if (c === '/' && source[i + 1] === '/') {
        const end = source.indexOf('\n', i)
        i = end === -1 ? n : end + 1
      } else if (c === '/' && source[i + 1] === '*') {
        const end = source.indexOf('*/', i + 2)
        if (end === -1) fail('A comment is never closed.')
        i = end + 2
      } else {
        return
      }
    }
  }

  function readEscape() {
    const c = source[i]
    i += 1
    switch (c) {
      case 'n': return '\n'
      case 'r': return '\r'
      case 't': return '\t'
      case 'b': return '\b'
      case 'f': return '\f'
      case 'v': return '\v'
      case '0': return /\d/.test(source[i] || '') ? '0' : '\0'
      case 'x': {
        const code = Number.parseInt(source.slice(i, i + 2), 16)
        i += 2
        return String.fromCharCode(code)
      }
      case 'u': {
        if (source[i] === '{') {
          const end = source.indexOf('}', i)
          const code = Number.parseInt(source.slice(i + 1, end), 16)
          i = end + 1
          return String.fromCodePoint(code)
        }
        const code = Number.parseInt(source.slice(i, i + 4), 16)
        i += 4
        return String.fromCharCode(code)
      }
      case '\r':
        if (source[i] === '\n') i += 1
        return ''
      case '\n':
      case ' ':
      case ' ':
        return ''
      default:
        return c
    }
  }

  function readQuoted() {
    const quote = source[i]
    const start = i
    i += 1
    let value = ''
    while (i < n) {
      const c = source[i]
      if (c === quote) {
        i += 1
        return { value, plain: true }
      }
      if (c === '\n') break
      i += 1
      value += c === '\\' ? readEscape() : c
    }
    fail('A text value is never closed. Check its quotes.', start)
  }

  function readTemplate() {
    const start = i
    i += 1
    let value = ''
    let plain = true
    while (i < n) {
      const c = source[i]
      if (c === '`') {
        i += 1
        return { value, plain }
      }
      if (c === '$' && source[i + 1] === '{') {
        plain = false
        i += 2
        skipCode(['}'])
        if (source[i] !== '}') fail('A ${…} inside a template is never closed.', start)
        i += 1
        continue
      }
      i += 1
      if (c === '\\') value += readEscape()
      else if (c === '\r' && source[i] === '\n') {
        i += 1
        value += '\n'
      } else value += c
    }
    fail('A template text is never closed. Check its backticks.', start)
  }

  // Walks past code it does not need to understand, such as a function or a
  // variable, and stops at the comma or bracket that ends it.
  function skipCode(stops = [',', '}', ']']) {
    const pairs = { '{': '}', '[': ']', '(': ')' }
    const stack = []
    const begin = i
    while (i < n) {
      const before = i
      skipSpace()
      const c = source[i]
      if (c === undefined) return
      if (!stack.length && stops.includes(c)) return
      // A new line that starts with `key:` is the next entry, so a comma is missing.
      if (!stack.length && before > begin && source.slice(before, i).includes('\n') && NEXT_ENTRY.test(source.slice(i, i + 200))) {
        fail('A comma is missing at the end of this line.', before)
      }
      if (pairs[c]) {
        stack.push(pairs[c])
        i += 1
      } else if (c === '}' || c === ']' || c === ')') {
        if (stack.pop() !== c) fail(`There is a ${c} that does not match an opening bracket.`)
        i += 1
      } else if (c === '"' || c === "'") {
        readQuoted()
      } else if (c === '`') {
        readTemplate()
      } else {
        i += 1
      }
    }
  }

  function atEnd() {
    return i >= n || source[i] === ',' || source[i] === '}' || source[i] === ']'
  }

  function code(start) {
    i = start
    skipCode()
    const text = source.slice(start, i).trim()
    if (!text) fail('A value is missing here.', start)
    return { type: 'code', source: text }
  }

  function parseValue() {
    skipSpace()
    const start = i
    const c = source[i]
    if (c === '{' || c === '[') {
      const node = c === '{' ? parseObject() : parseArray()
      skipSpace()
      return atEnd() ? node : code(start)
    }
    if (c === '"' || c === "'" || c === '`') {
      const literal = c === '`' ? readTemplate() : readQuoted()
      const end = i
      skipSpace()
      if (literal.plain && atEnd()) return { type: 'string', value: literal.value, start, end, quote: c }
      return code(start)
    }
    return code(start)
  }

  function readKey() {
    const c = source[i]
    if (c === '"' || c === "'") return readQuoted().value
    if (c === '[') {
      const start = i
      i += 1
      skipCode([']'])
      i += 1
      return source.slice(start, i)
    }
    NUMBER.lastIndex = i
    const number = NUMBER.exec(source)
    if (number) {
      i += number[0].length
      return String(Number(number[0].replaceAll('_', '')))
    }
    IDENT.lastIndex = i
    const word = IDENT.exec(source)
    if (word) {
      i += word[0].length
      return word[0]
    }
    fail(`Did not expect "${c}" here. Each entry should look like key: 'text'.`)
  }

  function parseObject() {
    const open = i
    i += 1
    const entries = new Map()
    const add = (key, value) => {
      if (entries.has(key)) duplicates.push(key)
      entries.set(key, value)
    }
    while (true) {
      skipSpace()
      if (i >= n) fail('A { is never closed.', open)
      if (source[i] === '}') {
        i += 1
        return { type: 'object', entries }
      }
      const keyStart = i
      if (source.startsWith('...', i)) {
        i += 3
        const value = code(i)
        add(`...${value.source}`, value)
      } else {
        const key = readKey()
        skipSpace()
        if (source[i] === ':') {
          i += 1
          add(key, parseValue())
        } else if (atEnd()) {
          add(key, { type: 'code', source: key })
        } else {
          const value = code(keyStart)
          add(key, value)
        }
      }
      skipSpace()
      if (source[i] === ',') {
        i += 1
        continue
      }
      if (source[i] === '}') continue
      fail('A comma is missing between two entries.')
    }
  }

  function parseArray() {
    const open = i
    i += 1
    const items = []
    while (true) {
      skipSpace()
      if (i >= n) fail('A [ is never closed.', open)
      if (source[i] === ']') {
        i += 1
        return { type: 'array', items }
      }
      if (source.startsWith('...', i)) items.push(code(i))
      else items.push(parseValue())
      skipSpace()
      if (source[i] === ',') {
        i += 1
        continue
      }
      if (source[i] === ']') continue
      fail('A comma is missing between two list items.')
    }
  }

  return { tree: parseObject(), duplicates }
}

function collect(node, path, leaves, strings) {
  if (node.type === 'object') {
    if (!node.entries.size) leaves.push({ path: path.slice(), kind: 'empty-object', original: {} })
    for (const [key, child] of node.entries) collect(child, path.concat(key), leaves, strings)
  } else if (node.type === 'array') {
    if (!node.items.length) leaves.push({ path: path.slice(), kind: 'empty-array', original: [] })
    node.items.forEach((child, index) => collect(child, path.concat(index), leaves, strings))
  } else if (node.type === 'string') {
    leaves.push({ path: path.slice(), kind: 'string', original: node.value })
    strings[pathKey(path)] = { start: node.start, end: node.end, quote: node.quote }
  } else {
    leaves.push({ path: path.slice(), kind: 'code', original: node.source })
  }
}

export function analyzeCode(text) {
  const source = String(text ?? '')
  const root = findRoot(maskSource(source))
  if (root === -1) {
    return {
      ok: false,
      error: 'Could not find the messages. The file should export an object, such as export default { home: \'Home\' }.',
    }
  }
  try {
    const { tree, duplicates } = parseFrom(source, root)
    const leaves = []
    const strings = {}
    collect(tree, [], leaves, strings)
    return { ok: true, value: tree, format: { type: 'code' }, leaves, strings, duplicates, source }
  } catch (error) {
    if (!(error instanceof CodeError)) throw error
    return { ok: false, error: `Line ${lineOf(source, error.at)}: ${error.message}` }
  }
}

// Writes a value back with the quote it had, so 'Home' stays 'Home'.
export function quoteText(value, quote) {
  let out = ''
  for (let k = 0; k < value.length; k += 1) {
    const c = value[k]
    const code = c.charCodeAt(0)
    if (c === '\\') out += '\\\\'
    else if (c === quote) out += `\\${quote}`
    else if (quote === '`' && c === '$' && value[k + 1] === '{') out += '\\$'
    else if (c === '\n') out += quote === '`' ? '\n' : '\\n'
    else if (c === '\r') out += '\\r'
    else if (c === '\t') out += '\\t'
    else if (code < 0x20 || c === ' ' || c === ' ') out += `\\u${code.toString(16).padStart(4, '0')}`
    else out += c
  }
  return `${quote}${out}${quote}`
}

function sameLeaves(before, after, drafts) {
  if (before.length !== after.length) return false
  return before.every((leaf, index) => {
    const next = after[index]
    if (pathKey(leaf.path) !== pathKey(next.path) || leaf.kind !== next.kind) return false
    if (leaf.kind !== 'string') return leaf.kind !== 'code' || leaf.original === next.original
    const key = pathKey(leaf.path)
    const want = Object.prototype.hasOwnProperty.call(drafts, key) ? drafts[key] : leaf.original
    return next.original === want
  })
}

export function renderCode(source, leaves, strings, drafts) {
  const edits = []
  for (const leaf of leaves || []) {
    if (leaf.kind !== 'string') continue
    const key = pathKey(leaf.path)
    if (!Object.prototype.hasOwnProperty.call(drafts, key) || drafts[key] === leaf.original) continue
    const spot = strings[key]
    if (!spot) return { text: source, intact: false, rewritten: true }
    edits.push({ ...spot, text: quoteText(drafts[key], spot.quote) })
  }
  if (!edits.length) return { text: source, intact: true, rewritten: false }

  edits.sort((a, b) => b.start - a.start)
  let text = source
  for (const edit of edits) text = text.slice(0, edit.start) + edit.text + text.slice(edit.end)

  const check = analyzeCode(text)
  const intact = check.ok && sameLeaves(leaves, check.leaves, drafts)
  return { text, intact, rewritten: true }
}

import { analyze as analyzeJson, renderFile as renderJson, stripBom } from './jsonDoc.js'
import { analyzeCode, renderCode } from './codeDoc.js'

export const EXTENSIONS = ['json', 'ts', 'js', 'mts', 'cts', 'mjs', 'cjs']
export const ACCEPT = EXTENSIONS.map((ext) => `.${ext}`).join(',')

const EXT = new RegExp(`\\.(${EXTENSIONS.join('|')})$`, 'i')

export function extensionOf(filename) {
  return String(filename || '').match(EXT)?.[1]?.toLowerCase() || ''
}

export function stemOf(filename) {
  return String(filename || '').replace(EXT, '')
}

function looksLikeCode(text) {
  const start = stripBom(text).trimStart()[0]
  return Boolean(start) && start !== '{' && start !== '['
}

// 'json' or 'code'. The file name decides; with no name, the text does.
export function kindOf(filename, text) {
  const ext = extensionOf(filename)
  if (ext) return ext === 'json' ? 'json' : 'code'
  return looksLikeCode(text) ? 'code' : 'json'
}

// The extension to use when someone pastes text without a file name.
export function defaultExtension(text) {
  if (!looksLikeCode(text)) return 'json'
  return /\bsatisfies\b|\bas\s+const\b|\bimport\s+type\b|\binterface\s+\w|\btype\s+\w+\s*=|:\s*[A-Z]\w*(<[^>]*>)?\s*=/.test(text) ? 'ts' : 'js'
}

export function analyzeLocale(text, filename) {
  const source = stripBom(text)
  if (!source.trim()) return { ok: false, error: 'Paste the file, or drop it in.' }
  const kind = kindOf(filename, source)
  if (kind === 'code') return { ...analyzeCode(source), kind }
  const result = analyzeJson(source)
  if (!result.ok && looksLikeCode(source)) {
    return { ok: false, kind, error: 'This looks like a JavaScript or TypeScript file. End the file name in .ts or .js.' }
  }
  return { ...result, kind, strings: null }
}

export function renderLocale(file) {
  if (file.kind === 'code') return renderCode(stripBom(file.text), file.leaves, file.strings || {}, file.drafts)
  return renderJson(file)
}

export function lockedText(leaf) {
  return leaf.kind === 'code' ? String(leaf.original) : JSON.stringify(leaf.original)
}

export function mimeType(filename) {
  const ext = extensionOf(filename)
  if (ext === 'json' || !ext) return 'application/json;charset=utf-8'
  if (ext.endsWith('ts')) return 'text/typescript;charset=utf-8'
  return 'text/javascript;charset=utf-8'
}

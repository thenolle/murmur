import { readFileSync, writeFileSync } from 'node:fs'
import { Glob } from 'bun'

const fix = process.argv.includes('--fix')
const files = [...new Glob('{src,scripts,tests}/**/*.{ts,tsx}').scanSync('.')].map((file) => file.replaceAll('\\', '/'))
const source = new Map(files.map((file): [string, string] => [file, readFileSync(file, 'utf8')]))
const entry = /^src\/(routes\/|server\.ts|client\.ts)/
const declaration = /^export\s+(?:async\s+)?(?:function|const|class|type|interface|enum)\s+([A-Za-z0-9_]+)/gm
const findings: string[] = []

for (const [file, text] of source) {
  if (!file.startsWith('src/') || entry.test(file)) continue
  const stem = (file.split('/').pop() ?? '').replace(/\./g, '\\.')
  const imported = [...source].some(([other, body]) => other !== file && new RegExp(`['"][^'"]*/${stem}['"]`).test(body))
  if (!imported) findings.push(`unused file: ${file}`)

  let next = text
  for (const match of text.matchAll(declaration)) {
    const name = match[1] ?? ''
    const pattern = new RegExp(`\\b${name}\\b`)
    if ([...source].some(([other, body]) => other !== file && pattern.test(body))) continue
    const inside = (text.match(new RegExp(`\\b${name}\\b`, 'g')) ?? []).length > 1
    if (fix && inside) {
      next = next.replace(new RegExp(`^export\\s+((?:async\\s+)?(?:function|const|class|type|interface|enum)\\s+${name}\\b)`, 'm'), '$1')
    } else {
      findings.push(`${inside ? 'redundant export' : 'dead code'}: ${name} (${file})`)
    }
  }
  if (next !== text) writeFileSync(file, next)
}

for (const finding of findings) console.log(finding)
console.log(`${findings.length} finding(s)`)
process.exit(findings.length > 0 ? 1 : 0)
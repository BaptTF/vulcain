import assert from 'node:assert/strict'
import { typst } from '../web/src/studio/typstSource.ts'

const source = typst([
  '# Worksheet', '> Quoted classroom text with `inline_code`.', '',
  '1. First step', '2. Second step', '   - Nested idea', '',
  '- Bullet', '', '```', 'raw block', '```', '',
  '| Critère | Points |', '| --- | ---: |', '| **1.** Clarity | ….. / 5 |'
].join('\n'), 'assessment')
assert.match(source, /#block\(inset: \(left: 10pt, y: 4pt\), stroke: \(left: 2pt \+ rgb\("175c54"\)\)\)\[\n#text\("Quoted classroom text with "\)#raw\("inline_code"\)/)
assert.match(source, /^\+ #text\("First step"\)$/m)
assert.match(source, /^\+ #text\("Second step"\)$/m)
assert.match(source, /^ {2}- #text\("Nested idea"\)$/m)
assert.match(source, /^- #text\("Bullet"\)$/m)
assert.match(source, /#raw\("raw block\\n", block: true\)/)
assert.match(source, /#table\(columns: \(1fr, 28mm\)/)
assert.match(source, /^= #text\("Worksheet"\)$/m)
assert.doesNotMatch(typst('A #set injection [x]', 'student'), /^A #set/m, 'text is quoted, never evaluated as markup')
console.log('PASS typst: quotes, inline code, ordered and nested lists, code blocks, tables and escaping')

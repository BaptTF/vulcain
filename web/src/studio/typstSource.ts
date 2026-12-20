import { sheetLabel, sheetMarkdown as md } from '../../../server/src/studio/documents'
import type { DocKind } from './api'

/** Typst source for the PDF export of a sheet (Markdown subset: headings, lists, quotes, tables, code, links). */
export function typst(text: string, kind: DocKind) {
  const quote = (value: string, keepLines = false) => JSON.stringify(value.replace(keepLines ? /(?![\n\t])\p{Cc}/gu : /\p{Cc}/gu, ' '))
  const lines = [
    '#set page(paper: "a4", margin: 20mm, numbering: "1 / 1")',
    `#set text(font: "Atkinson Hyperlegible", size: 11pt, lang: "${kind === 'student' ? 'en' : 'fr'}")`,
    '#set par(leading: 0.7em, spacing: 0.85em)',
    '#show heading: set text(fill: rgb("174f45"))',
    '#show link: it => text(fill: rgb("175c54"), underline(it))',
    `#text(size: 9pt, fill: rgb("566761"), ${quote(sheetLabel(kind))})`,
    '#line(length: 100%, stroke: 0.5pt + rgb("a7bcb1"))'
  ]
  let prefix = ''
  let table: string[][] | undefined
  let quoteLines: string[] | undefined
  const lists: ('ul' | 'ol')[] = []
  const emit = (value: string) => {
    if (quoteLines) quoteLines.push(value)
    else lines.push(value)
  }
  for (const token of md.parse(text, {})) {
    if (token.type === 'blockquote_open') quoteLines = []
    if (token.type === 'blockquote_close' && quoteLines) {
      if (quoteLines.length) {
        lines.push(`#block(inset: (left: 10pt, y: 4pt), stroke: (left: 2pt + rgb("175c54")))[\n${quoteLines.join('\n\n')}\n]`)
      }
      quoteLines = undefined
    }
    if (token.type === 'bullet_list_open') lists.push('ul')
    if (token.type === 'ordered_list_open') lists.push('ol')
    if (token.type === 'bullet_list_close' || token.type === 'ordered_list_close') lists.pop()
    if (token.type === 'table_open') table = []
    if (token.type === 'tr_open') table?.push([])
    if (token.type === 'table_close' && table) {
      const [headers, ...rows] = table
      const columns = kind === 'assessment' && headers.length === 2 ? '(1fr, 28mm)' : headers.length
      emit(`#table(columns: ${columns}, inset: 6pt, stroke: 0.5pt + rgb("bdcec4"),
        fill: (_, row) => if row == 0 { rgb("e1eee7") },
        table.header(${headers.map(cell => `[#strong[${cell}]]`).join(', ')}),
        ${rows.flat().map(cell => `[${cell}]`).join(', ')}
      )`)
      table = undefined
    }
    if (token.type === 'heading_open') prefix = '='.repeat(Number(token.tag.slice(1))) + ' '
    if (token.type === 'list_item_open') {
      const indent = '  '.repeat(Math.max(0, lists.length - 1))
      prefix = `${indent}${lists.at(-1) === 'ol' ? '+ ' : '- '}`
    }
    if (token.type === 'hr') emit('#line(length: 100%)')
    if (token.type === 'code_block' || token.type === 'fence') emit(`#raw(${quote(token.content, true)}, block: true)`)
    if (token.type !== 'inline') continue
    let link = false
    const body = (token.children ?? []).map(child => {
      if (child.type === 'link_open') {
        const url = child.attrGet('href') || ''
        link = /^https?:\/\//i.test(url)
        return link ? `#link(${quote(url)})[` : ''
      }
      if (child.type === 'link_close') return link ? ']' : ''
      if (child.type === 'softbreak' || child.type === 'hardbreak') return '#linebreak()'
      if (child.type === 'strong_open') return '#strong['
      if (child.type === 'em_open') return '#emph['
      if (child.type === 'strong_close' || child.type === 'em_close') return ']'
      if (child.type === 'code_inline') return `#raw(${quote(child.content)})`
      return child.content ? `#text(${quote(child.content)})` : ''
    }).join('')
    if (table) table.at(-1)?.push(body)
    else emit(prefix + body)
    prefix = ''
  }
  return lines.join('\n\n')
}

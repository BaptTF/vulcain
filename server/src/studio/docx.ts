import { strToU8, zipSync } from 'fflate'
import type Token from 'markdown-it/lib/token.mjs'
import type { Documents } from './contract.js'
import { docKinds, type DocKind } from './curriculum.js'
import { copyName, sheetLabel, sheetMarkdown } from './documents.js'

// The same small Word template is filled in the browser and by the MCP server.
const word = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const parts = 'http://schemas.openxmlformats.org/package/2006'
const textWidth = 11906 - 2 * 1134 // A4 with 20 mm margins, in twips.
const xml = (value: string) => sheetMarkdown.utils.escapeHtml(value.replace(/[\p{Cc}\p{Cs}\uFFFE\uFFFF]/gu, ' '))
const file = (source: string) => strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>${source}`)

const contentTypes = file(`<Types xmlns="${parts}/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${Object.entries({ document: 'document.main', styles: 'styles', numbering: 'numbering', footer1: 'footer' }).map(([name, type]) =>
    `<Override PartName="/word/${name}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${type}+xml"/>`
  ).join('')}
</Types>`)

function relationships(entries: string[]) {
  return file(`<Relationships xmlns="${parts}/relationships">${entries.join('')}</Relationships>`)
}

function styles(language: string) {
  const headings = [44, 30, 25, 23, 22, 22].map((size, i) => `
    <w:style w:type="paragraph" w:styleId="Heading${i + 1}">
      <w:name w:val="heading ${i + 1}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>
      <w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="${i ? 200 : 40}" w:after="100"/><w:outlineLvl w:val="${i}"/></w:pPr>
      <w:rPr>${i ? '' : '<w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/>'}<w:b/><w:color w:val="174F45"/><w:sz w:val="${size}"/></w:rPr>
    </w:style>`).join('')
  return file(`<w:styles xmlns:w="${word}">
    <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
      <w:name w:val="Normal"/><w:qFormat/>
      <w:pPr><w:widowControl/><w:spacing w:after="120" w:line="282" w:lineRule="auto"/></w:pPr>
      <w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:color w:val="202C27"/><w:sz w:val="22"/><w:lang w:val="${language}"/></w:rPr>
    </w:style>
    ${headings}
    <w:style w:type="paragraph" w:styleId="Quote">
      <w:name w:val="Quote"/><w:basedOn w:val="Normal"/>
      <w:pPr><w:pBdr><w:left w:val="single" w:sz="16" w:space="8" w:color="79A897"/></w:pBdr><w:ind w:left="300"/></w:pPr>
    </w:style>
  </w:styles>`)
}

function run(text: string, style = '') {
  const properties = style ? `<w:rPr>${style}</w:rPr>` : ''
  const lines = text.split('\n').map(line => `<w:t xml:space="preserve">${xml(line)}</w:t>`)
  return `<w:r>${properties}${lines.join('<w:br/>')}</w:r>`
}

const code = '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:shd w:val="clear" w:fill="EFF3EF"/>'
const marks: Record<string, string> = { strong: '<w:b/>', em: '<w:i/>', s: '<w:strike/>' }

function inline(tokens: Token[], links: Map<string, string>, header: boolean) {
  const formatting = header ? ['<w:b/>'] : []
  let linked = false
  return tokens.map(token => {
    if (token.type === 'link_open') {
      const href = token.attrGet('href') ?? ''
      if (!/^https?:\/\//i.test(href) || !URL.canParse(href)) return ''
      const url = new URL(href)
      if (url.username || url.password) return ''
      if (!links.has(href)) links.set(href, `link${links.size + 1}`)
      linked = true
      return `<w:hyperlink r:id="${links.get(href)}">`
    }
    if (token.type === 'link_close') {
      if (!linked) return ''
      linked = false
      return '</w:hyperlink>'
    }
    if (token.type === 'hardbreak' || token.type === 'softbreak') return '<w:r><w:br/></w:r>'
    if (token.nesting === 1) formatting.push(marks[token.tag] ?? '')
    if (token.nesting === -1) formatting.pop()
    if (!token.content) return ''
    return run(token.content, (token.type === 'code_inline' ? code : '') + formatting.join('') +
      (linked ? '<w:color w:val="176451"/><w:u w:val="single"/>' : ''))
  }).join('')
}

function numbering(lists: string[]) {
  const definitions = ['bullet', 'decimal'].map((type, index) => `
    <w:abstractNum w:abstractNumId="${index}">
      <w:multiLevelType w:val="singleLevel"/>
      <w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="${type}"/><w:suff w:val="space"/>
        <w:lvlText w:val="${index ? '%1.' : '&#x2022;'}"/><w:lvlJc w:val="left"/>
      </w:lvl>
    </w:abstractNum>`).join('')
  return file(`<w:numbering xmlns:w="${word}">${definitions}${lists.join('')}</w:numbering>`)
}

function table(rows: string[][], assessment: boolean) {
  const columns = rows[0].length
  const widths = columns === 2 && assessment ? [textWidth - 1738, 1738] : rows[0].map(() => Math.floor(textWidth / columns))
  const borders = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(side =>
    `<w:${side} w:val="single" w:sz="4" w:color="BDCEC4"/>`).join('')
  return `<w:tbl>
    <w:tblPr><w:tblW w:w="5000" w:type="pct"/><w:tblBorders>${borders}</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr>
    <w:tblGrid>${widths.map(width => `<w:gridCol w:w="${width}"/>`).join('')}</w:tblGrid>
    ${rows.map((row, i) => `<w:tr>
      <w:trPr><w:cantSplit/>${i ? '' : '<w:tblHeader/>'}</w:trPr>
      ${row.map((cell, j) => `<w:tc>
        <w:tcPr><w:tcW w:w="${widths[j]}" w:type="dxa"/>${i ? '' : '<w:shd w:val="clear" w:fill="E1EEE7"/>'}<w:vAlign w:val="center"/></w:tcPr>
        ${cell}
      </w:tc>`).join('')}
    </w:tr>`).join('')}
  </w:tbl>`
}

function body(text: string, links: Map<string, string>, lists: string[], kind?: DocKind) {
  const blocks: string[] = []
  const listStack: number[] = []
  let newItem = false
  let quoteDepth = 0
  let heading = ''
  let rows: string[][] | undefined
  let header = false
  let align = ''
  for (const token of sheetMarkdown.parse(text, {})) {
    switch (token.type) {
      case 'heading_open': heading = `Heading${token.tag.slice(1)}`; break
      case 'heading_close': heading = ''; break
      case 'blockquote_open': quoteDepth++; break
      case 'blockquote_close': quoteDepth--; break
      case 'ordered_list_open':
      case 'bullet_list_open': {
        const id = lists.length + 1
        const start = Number(token.attrGet('start') ?? 1)
        lists.push(`<w:num w:numId="${id}"><w:abstractNumId w:val="${token.tag === 'ol' ? 1 : 0}"/>
          <w:lvlOverride w:ilvl="0"><w:startOverride w:val="${start}"/></w:lvlOverride></w:num>`)
        listStack.push(id)
        break
      }
      case 'ordered_list_close':
      case 'bullet_list_close': listStack.pop(); break
      case 'list_item_open': newItem = true; break
      case 'list_item_close': newItem = false; break
      case 'table_open': rows = []; break
      case 'tr_open': rows?.push([]); break
      case 'td_open':
      case 'th_open':
        header = token.tag === 'th'
        align = token.attrGet('style')?.match(/text-align:(left|right|center)/)?.[1] ?? ''
        break
      case 'table_close':
        if (rows?.length) blocks.push(table(rows, kind === 'assessment'))
        rows = undefined
        header = false
        align = ''
        break
      case 'hr':
        blocks.push('<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:color="A7BCB1"/></w:pBdr></w:pPr></w:p>')
        break
      case 'code_block':
      case 'fence':
      case 'inline': {
        const style = heading || (quoteDepth ? 'Quote' : 'Normal')
        const properties = [`<w:pStyle w:val="${style}"/>`]
        if (listStack.length) {
          if (newItem) properties.push(`<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${listStack.at(-1)}"/></w:numPr>`)
          properties.push(`<w:ind w:left="${360 * Math.min(9, listStack.length)}" w:hanging="${newItem ? 300 : 0}"/>`)
          newItem = false
        }
        if (rows) properties.push('<w:spacing w:before="80" w:after="80"/>')
        if (align) properties.push(`<w:jc w:val="${align}"/>`)
        const content = token.type === 'inline' ? inline(token.children ?? [], links, header) : run(token.content.replace(/\n$/, ''), code)
        const p = `<w:p><w:pPr>${properties.join('')}</w:pPr>${content}</w:p>`
        if (rows) rows.at(-1)?.push(p)
        else blocks.push(p)
      }
    }
  }
  return blocks.join('')
}

export function wordDocument(text: string, kind?: DocKind): Uint8Array {
  const links = new Map<string, string>()
  const lists: string[] = []
  const content = body(text, links, lists, kind)
  const label = kind ? run(sheetLabel(kind), '<w:b/><w:color w:val="176451"/><w:sz w:val="17"/>') : ''
  const footer = `<w:ftr xmlns:w="${word}"><w:p><w:pPr>
    <w:pBdr><w:top w:val="single" w:sz="5" w:space="6" w:color="A7BCB1"/></w:pBdr>
    <w:tabs><w:tab w:val="right" w:pos="${textWidth}"/></w:tabs></w:pPr>
    ${label}<w:r><w:tab/></w:r><w:fldSimple w:instr="PAGE"/>${run(' / ')}<w:fldSimple w:instr="NUMPAGES"/>
  </w:p></w:ftr>`
  const document = `<w:document xmlns:w="${word}" xmlns:r="${rel}"><w:body>${content}
    <w:sectPr><w:footerReference w:type="default" r:id="footer"/>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/>
    </w:sectPr>
  </w:body></w:document>`
  return zipSync({
    '[Content_Types].xml': contentTypes,
    '_rels/.rels': relationships([`<Relationship Id="doc" Type="${rel}/officeDocument" Target="word/document.xml"/>`]),
    'word/document.xml': file(document),
    'word/styles.xml': styles(kind === 'student' ? 'en-GB' : 'fr-FR'),
    'word/numbering.xml': numbering(lists),
    'word/footer1.xml': file(footer),
    'word/_rels/document.xml.rels': relationships([
      `<Relationship Id="styles" Type="${rel}/styles" Target="styles.xml"/>`,
      `<Relationship Id="numbering" Type="${rel}/numbering" Target="numbering.xml"/>`,
      `<Relationship Id="footer" Type="${rel}/footer" Target="footer1.xml"/>`,
      ...Array.from(links, ([url, id]) => `<Relationship Id="${id}" Type="${rel}/hyperlink" Target="${xml(url)}" TargetMode="External"/>`)
    ])
  })
}

export function wordArchive(documents: Documents) {
  return zipSync(Object.fromEntries(docKinds.map(kind => [copyName(kind, 'docx'), wordDocument(documents[kind], kind)])), { level: 0 })
}

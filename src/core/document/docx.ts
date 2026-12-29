import { unzipSync, strFromU8 } from 'fflate'
import { readPack } from '../packs'
import { grid, type PageNote } from './pages'

export async function documentBlob(notes: PageNote[], signal: AbortSignal) {
  const pack = await readPack('ocr', signal)
  const src = URL.createObjectURL(new Blob([await pack.bytes('docx')], { type: 'text/javascript' }))
  try {
    const d: typeof import('docx') = await import(/* @vite-ignore */ src)
    const content: Array<import('docx').Paragraph | import('docx').Table> = []
    const paragraph = (text: string, heading = false) =>
      new d.Paragraph({
        heading: heading ? d.HeadingLevel.HEADING_2 : undefined,
        spacing: { after: 120, line: 340 },
        children: [
          new d.TextRun({
            text: text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, ''),
            font: { ascii: 'Calibri', hAnsi: 'Calibri', eastAsia: 'Microsoft YaHei' },
            size: heading ? 28 : 22,
            bold: heading,
          }),
        ],
      })
    const pages = notes.filter((p) => p.text.trim())
    if (!pages.length) throw Error('blank')
    for (const [i, p] of pages.entries()) {
      signal.throwIfAborted()
      if (i) content.push(new d.Paragraph({ children: [new d.PageBreak()] }))
      if (p.table) {
        const cells = grid(p.text)
        if (!cells) throw Error('table')
        content.push(
          new d.Table({
            width: { type: d.WidthType.PERCENTAGE, size: 100 },
            rows: cells.map(
              (row, index) =>
                new d.TableRow({
                  tableHeader: index === 0,
                  children: row.map(
                    (text) =>
                      new d.TableCell({
                        children: [paragraph(text)],
                        shading: index === 0 ? { fill: 'E5F5EF' } : undefined,
                      }),
                  ),
                }),
            ),
          }),
        )
      } else {
        const lines = p.text.trim().split(/\r?\n/)
        for (const [n, line] of lines.entries())
          content.push(paragraph(line, n === 0 && line.length < 36 && lines.length > 2))
      }
    }
    const doc = new d.Document({
      creator: 'FileKit',
      sections: [
        {
          properties: { page: { margin: { top: 1080, right: 1080, bottom: 1080, left: 1080 } } },
          children: content,
        },
      ],
    })
    const blob = await d.Packer.toBlob(doc)
    signal.throwIfAborted()
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()), {
      filter: (f) => f.name === 'word/document.xml',
    })
    const xml = strFromU8(files['word/document.xml'])
    if (!/<w:t[ >]/.test(xml) || (pages.some((p) => p.table) && !xml.includes('<w:tbl>')))
      throw Error('verification')
    return blob
  } finally {
    URL.revokeObjectURL(src)
  }
}

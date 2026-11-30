// Inline paths from the original selection toolbar and annotation tray.
const glyphs = {
  add: { size: 14, width: 1.7, path: 'M3.4 8.6 6.3 11.4 12.6 4.9' },
  save: { size: 15, width: 1.9, path: 'M3.6 8.5 6.4 11.2 12.5 4.9' },
  note: { size: 13, width: 1.3, path: 'M2.6 3.4h10.8v7.1H7.4L4.3 13v-2.5H2.6z' },
  edit: { size: 18, width: 1.2, path: 'M11.1 2.6 13.4 4.9 5.6 12.7 2.6 13.4 3.3 10.4z' },
  trash: { size: 16, width: 1.35, path: 'M2.6 4.4h10.8M6.1 4.4V2.9h3.8v1.5 M4.1 4.4h7.8l-.7 8.1a2 2 0 0 1-2 1.8H6.8a2 2 0 0 1-2-1.8Z M6.7 7.2v4.2M9.3 7.2v4.2' },
}

export function annotationGlyph(icon: keyof typeof glyphs): string {
  const { size, width, path } = glyphs[icon]
  return `<svg viewBox="0 0 16 16" width="${size}" height="${size}" aria-hidden="true" focusable="false"><path d="${path}" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/></svg>`
}

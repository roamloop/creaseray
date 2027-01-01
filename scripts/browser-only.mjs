// The pinned browser distribution of Transformers.js includes a Node-only
// image adapter and an ignored webpack module. Specialize its environment
// checks at build time. Keep the browser + worker image paths unchanged.
export function browserImages() {
  return {
    name: 'creaseray:browser-images',
    enforce: 'pre',
    transform(code, id) {
      if (!id.endsWith('/@huggingface/transformers/dist/transformers.web.js')) return
      const variable = 'IS_BROWSER_OR_WEBWORKER'
      const stub = code.match(
        /\/\*\*\*\/ "(\?\w+)":\s+\/\*![^\n]+\n[^\n]*sharp \(ignored\)[\s\S]*?\/\*\*\*\/ \}\),/
      )
      if (!stub) this.error('Review the image adapter after updating Transformers.js')
      const edits = [[stub.index, stub.index + stub[0].length, '']]
      const visit = node => {
        if (!node || typeof node !== 'object') return
        if (node.type === 'IfStatement') {
          const test = node.test
          const negated = test.type === 'UnaryExpression' && test.operator === '!'
          if ((negated ? test.argument : test).name === variable) {
            const keep = negated ? node.alternate : node.consequent
            edits.push([node.start, node.end, keep ? code.slice(keep.start, keep.end) : ''])
            return
          }
        }
        if (
          (node.type === 'MethodDefinition' && node.key.name === 'toSharp') ||
          (node.type === 'VariableDeclaration' &&
            node.declarations.some(
              d => d.id?.name === variable || d.id?.name?.startsWith('sharp__WEBPACK_')
            ))
        ) {
          edits.push([node.start, node.end, ''])
          return
        }
        for (const value of Object.values(node)) if (value && typeof value === 'object') visit(value)
      }
      visit(this.parse(code))
      for (const [start, end, replacement] of edits.sort((a, b) => b[0] - a[0])) {
        code = code.slice(0, start) + replacement + code.slice(end)
      }
      if (/sharp|libvips/i.test(code) || code.includes(stub[1]) || code.includes(variable))
        this.error('Unexpected server adapter code remains in browser runtime')
      return {
        code: '/*! Transformers.js 3.8.1, Apache-2.0. Server image paths removed by CreaseRay. */\n' + code,
        map: null
      }
    }
  }
}

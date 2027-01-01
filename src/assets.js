export const archive = import.meta.env?.MODE === 'archive'
export const embedded = archive ? JSON.parse(document.getElementById('studio-assets').textContent) : null
export const asset = name => (archive ? embedded[name] : './' + name)

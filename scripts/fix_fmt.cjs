const fs = require('fs')
const path = 'c:/Users/Bk/Documents/Mela/src/pages/OverviewPage.tsx'
let txt = fs.readFileSync(path, 'utf8')

// Replace fmtETBCompact( with fmt( ONLY inside the return JSX (after the function definition)
// The function definition itself must stay as fmtETBCompact
// Split at the function component start
const compStart = txt.indexOf('export function OverviewPage()')
const before = txt.substring(0, compStart)
let after = txt.substring(compStart)

// In the component body, replace fmtETBCompact( with fmt(
after = after.replace(/fmtETBCompact\(/g, 'fmt(')

// But keep the fmt definition itself — it was already defined above compStart
// Also keep cacheSet calls that use fmtETBCompact — they're in loadFinancials
// Actually those are outside JSX so they're fine since we replaced all

fs.writeFileSync(path, before + after, 'utf8')
const count = (before + after).split('fmtETBCompact(').length - 1
console.log('remaining fmtETBCompact calls:', count, '(should be 0 in component, definition still exists)')

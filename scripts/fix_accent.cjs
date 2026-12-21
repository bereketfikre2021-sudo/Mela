const fs = require('fs')
const path = 'c:/Users/Bk/Documents/Mela/src/pages/OverviewPage.tsx'
let txt = fs.readFileSync(path, 'utf8')

txt = txt.replace(/accentClass="bg-primary"/g, 'accentClass="bg-primary-soft text-primary"')
txt = txt.replace(/accentClass="bg-danger"/g, 'accentClass="bg-danger-soft text-danger"')
txt = txt.replace(/accentClass="bg-success"/g, 'accentClass="bg-success-soft text-success"')
txt = txt.replace(/accentClass="bg-warning"/g, 'accentClass="bg-warning-soft text-warning"')
txt = txt.replace(/isLoss \? 'bg-danger' : 'bg-success'/g, "isLoss ? 'bg-danger-soft text-danger' : 'bg-success-soft text-success'")
txt = txt.replace(/todayTasks\.length > 0 \? 'bg-warning' : 'bg-success'/g, "todayTasks.length > 0 ? 'bg-warning-soft text-warning' : 'bg-success-soft text-success'")
txt = txt.replace(/s\.grossProfit !== null && s\.grossProfit < 0 \? 'bg-danger' : 'bg-success'/g, "s.grossProfit !== null && s.grossProfit < 0 ? 'bg-danger-soft text-danger' : 'bg-success-soft text-success'")
// also handle the simpler form without null check
txt = txt.replace(/s\.grossProfit < 0 \? 'bg-danger' : 'bg-success'/g, "s.grossProfit < 0 ? 'bg-danger-soft text-danger' : 'bg-success-soft text-success'")

fs.writeFileSync(path, txt, 'utf8')
const lines = txt.split('\n').filter(l => l.includes('accentClass'))
lines.forEach(l => console.log(l.trim()))
console.log('done')

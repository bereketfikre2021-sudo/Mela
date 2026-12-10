/** Checks whether the live production bundle contains the new account-architecture code. */
const marker = 'MELA records this transfer but cannot verify your actual cash balance'

const html = await (await fetch('https://solution.pro.et', { headers: { 'User-Agent': 'Mozilla/5.0' } })).text()
const scripts = [...html.matchAll(/src="(\/assets\/[^"]+\.js)"/g)].map(m => m[1])
console.log('script tags found:', scripts.length)

let found = false
for (const s of scripts) {
  const js = await (await fetch('https://solution.pro.et' + s)).text()
  const hit = js.includes(marker)
  if (hit) found = true
  console.log(s, '-> new-code marker:', hit, '| size:', js.length)
}
console.log(found ? 'DEPLOYED: new code is live' : 'NOT YET: new code not in main bundle (build may still be running, or route chunked)')

/** Verifies the bugfix deploy is live: bundle must contain the new avatarUploadFailed string. */
const html = await (await fetch('https://solution.pro.et', { headers: { 'User-Agent': 'Mozilla/5.0' } })).text()
const scripts = [...html.matchAll(/src="(\/assets\/[^"]+\.js)"/g)].map(m => m[1])
for (const s of scripts) {
  const js = await (await fetch('https://solution.pro.et' + s)).text()
  console.log(s)
  console.log('  fix deployed (Photo upload failed):', js.includes('Photo upload failed'))
  console.log('  still new-arch (transfer warning): ', js.includes('MELA records this transfer but cannot verify your actual cash balance'))
}

// SPDX-License-Identifier: AGPL-3.0-or-later
// Extract the shared character growth rates from the bundled gcsim engine.
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import vm from 'node:vm'

const read = path => readFileSync(new URL(path, import.meta.url))
const characterStats = JSON.parse(read('../src/demoCharacterStats.json'))
vm.runInThisContext(read('../public/gcsim/wasm_exec.js').toString())
const go = new Go()
const { instance } = await WebAssembly.instantiate(gunzipSync(read('../public/gcsim/engine.wasm.gz')), go.importObject)
void go.run(instance)

const caps = [20, 40, 50, 60, 70, 80, 90]
const growth = {}
for (const [rarity, id, key, weapon] of [[4, 10000032, 'bennett', 'dullblade'], [5, 10000016, 'diluc', 'wastergreatsword']]) {
  function snapshot(level) {
    const cap = level > 90 ? 100 : caps.find(value => value > level) ?? 90
    const config = `options duration=1 iteration=1; target lvl=90 resist=0.1; ${key} char lvl=${level}/${cap} cons=0 talent=1,1,1; ${key} add weapon="${weapon}" refine=1 lvl=1/20; active ${key}; sleep(60);`
    const raw = globalThis.sample(config, '42')
    const result = typeof raw === 'string' ? JSON.parse(raw) : raw
    const stats = result.logs?.find(log => log.msg === `stat calc done for ${key}`)?.logs.final_stats
    if (!stats) throw new Error(`${key} level ${level}: ${result.error ?? 'Missing initial stats'}`)
    return stats
  }
  const baseline = snapshot(90)
  const attackAt90 = characterStats[id].base.atk
  const weaponAttack = baseline[24] - attackAt90
  growth[rarity] = Array.from({ length: 100 }, (_, index) => {
    const stats = snapshot(index + 1)
    return [Number((stats[23] / baseline[23]).toFixed(6)), Number(((stats[24] - weaponAttack) / attackAt90).toFixed(6))]
  })
}
writeFileSync(new URL('../src/characterGrowth.json', import.meta.url), JSON.stringify(growth) + '\n')
process.exit(0)

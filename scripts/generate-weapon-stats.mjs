// SPDX-License-Identifier: AGPL-3.0-or-later
// Generate the viewer's weapon growth tables from the bundled gcsim engine.
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import vm from 'node:vm'

const read = path => readFileSync(new URL(path, import.meta.url))
const catalog = JSON.parse(read('../src/gcsimCatalog.json'))
const manifest = JSON.parse(read('../public/gcsim/engine-build.json'))
vm.runInThisContext(read('../public/gcsim/wasm_exec.js').toString())
const go = new Go()
const { instance } = await WebAssembly.instantiate(gunzipSync(read('../public/gcsim/engine.wasm.gz')), go.importObject)
void go.run(instance)

const caps = [20, 40, 50, 60, 70, 80, 90]
const statIds = { 1: 9, 4: 3, 6: 6, 7: 23, 8: 28, 9: 20, 10: 22, 19: 30 }
const character = 'bennett'

function snapshot(key, level, cap) {
  const config = `options duration=1 iteration=1; target lvl=90 resist=0.1; ${character} char lvl=1/20 cons=0 talent=1,1,1; ${character} add weapon="${key}" refine=1 lvl=${level}/${cap}; active ${character}; sleep(60);`
  const raw = globalThis.sample(config, '42')
  const result = typeof raw === 'string' ? JSON.parse(raw) : raw
  const stats = result.logs?.find(log => log.msg === `stat calc done for ${character}`)?.logs.final_stats
  if (!stats) throw new Error(`${key} ${level}/${cap}: ${result.error ?? 'Missing initial stats'}`)
  return stats
}

// The engine's pre-passive snapshot contains the equipped weapon and character
// base stats. A level-1 Dull Blade contributes 23 base ATK and no secondary stat.
const baseline = snapshot('dullblade', 1, 20)
const baseAttack = baseline[24] - 23
const cache = new Map()
function readWeapon(key, level, cap) {
  const cacheKey = `${key}:${level}/${cap}`
  if (cache.has(cacheKey)) return cache.get(cacheKey)
  const stats = snapshot(key, level, cap)
  const attack = Math.round(stats[24] - baseAttack)
  const secondary = Object.entries(statIds).flatMap(([index, id]) => {
    const difference = stats[index] - baseline[index]
    return Math.abs(difference) > 0.00001 ? [{ id, value: id === 28 ? Math.round(difference) : Number((difference * 100).toFixed(1)) }] : []
  })
  if (secondary.length > 1) throw new Error(`${key}: multiple secondary stats`)
  const result = { attack, secondary: secondary[0] ?? null }
  cache.set(cacheKey, result)
  return result
}

const attacks = []
const secondaries = []
const weaponStats = {}
const attackGroups = new Map()
const secondaryGroups = new Map()

function growthCurve(key, maxStage, field) {
  return caps.slice(0, maxStage + 1).map((cap, stage) => {
    const start = stage === 0 ? 1 : caps[stage - 1]
    return Array.from({ length: cap - start + 1 }, (_, index) => {
      const value = readWeapon(key, start + index, cap)
      return field === 'attack' ? value.attack : (value.secondary?.value ?? 0)
    })
  })
}

// Weapons share a small set of growth curves. Identifying their curves at
// every ascension boundary avoids duplicating identical per-level values.
for (const { id, key } of catalog.weapon) {
  const rarity = Math.floor(id / 100) % 10
  const maxStage = rarity < 3 ? 4 : 6
  const anchors = caps.slice(0, maxStage + 1).flatMap((cap, stage) => [
    readWeapon(key, stage === 0 ? 1 : caps[stage - 1], cap),
    readWeapon(key, cap, cap),
  ])
  const attackKey = JSON.stringify(anchors.map(value => value.attack))
  if (!attackGroups.has(attackKey)) {
    attackGroups.set(attackKey, attacks.length)
    attacks.push(growthCurve(key, maxStage, 'attack'))
  }
  const secondary = anchors[0].secondary
  if (!secondary) {
    weaponStats[id] = [attackGroups.get(attackKey)]
    continue
  }
  const secondaryKey = JSON.stringify(anchors.map(value => value.secondary))
  if (!secondaryGroups.has(secondaryKey)) {
    secondaryGroups.set(secondaryKey, secondaries.length)
    secondaries.push(growthCurve(key, maxStage, 'secondary'))
  }
  weaponStats[id] = [attackGroups.get(attackKey), secondary.id, secondaryGroups.get(secondaryKey)]
}

writeFileSync(new URL('../src/weaponStats.json', import.meta.url), JSON.stringify({
  engineCommit: manifest.upstreamCommit, attacks, secondaries, weapons: weaponStats,
}) + '\n')
console.log(`Generated ${Object.keys(weaponStats).length} weapons, ${attacks.length} attack curves and ${secondaries.length} secondary curves.`)
process.exit(0)

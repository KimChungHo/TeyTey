import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync, gzipSync } from 'node:zlib'

const project = fileURLToPath(new URL('../', import.meta.url))
const dist = join(project, 'dist')
const upstream = 'https://github.com/genshinsim/gcsim.git'
const engineCommit = 'f562f01bdb2e4caadcf0ce70faf0a0a03aa79a3b'
const goVersion = 'go1.27.0'
const enginePublic = join(project, 'public/gcsim')
const patch = join(enginePublic, 'teytey-engine.patch')
const manifestPath = join(enginePublic, 'engine-build.json')
const rebuildEngine = process.argv.includes('--rebuild-engine')

const sha256 = data => createHash('sha256').update(data).digest('hex')
const textHash = path => sha256(readFileSync(path, 'utf8').replace(/\r\n/g, '\n'))

function verifyEngine(directory, manifest) {
  const wasm = gunzipSync(readFileSync(join(directory, 'engine.wasm.gz')))
  if (!WebAssembly.validate(wasm) || sha256(wasm) !== manifest.wasmSha256 ||
      textHash(join(directory, 'wasm_exec.js')) !== manifest.runtimeSha256) {
    throw new Error('Engine binary or runtime does not match engine-build.json. Run npm run build:engine.')
  }
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: project, stdio: 'inherit', ...options })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} failed (${result.status})`)
  return result.stdout?.trim()
}

function copyNotices(directory, prefix, output) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    const name = `${prefix}/${entry.name}`
    if (entry.isDirectory()) copyNotices(path, name, output)
    else if (entry.isFile() && /^(license|licence|copying|notice|copyright)([._-]|$)/i.test(entry.name)) {
      output.push(`\n--- ${name} ---\n${readFileSync(path, 'utf8')}\n`)
    }
  }
}

let manifest
if (!rebuildEngine) {
  if (!existsSync(join(dist, 'index.html'))) throw new Error('Run npm run build before packaging the release.')
  manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  if (manifest.upstreamCommit !== engineCommit || manifest.goVersion !== goVersion || manifest.patchSha256 !== textHash(patch)) {
    throw new Error('Engine source changed. Run npm run build:engine and commit the updated engine and manifest.')
  }
  verifyEngine(enginePublic, manifest)
  verifyEngine(join(dist, 'gcsim'), manifest)
}
const installedGo = run('go', ['version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
if (!installedGo.startsWith(`go version ${goVersion} `)) throw new Error(`Expected ${goVersion}, got ${installedGo}`)

const temporary = mkdtempSync(join(tmpdir(), 'teytey-release-'))
try {
  const bundle = join(temporary, 'teytey')
  const engineSource = join(bundle, 'engine-source')
  mkdirSync(engineSource, { recursive: true })

  // A local repository may provide the same immutable commit for offline packaging.
  const checkout = process.env.GCSIM_SOURCE_REPOSITORY || join(temporary, 'upstream')
  if (!process.env.GCSIM_SOURCE_REPOSITORY) {
    run('git', ['init', checkout])
    run('git', ['-C', checkout, 'fetch', '--depth=1', upstream, engineCommit])
  }
  const upstreamArchive = join(temporary, 'upstream.tar')
  // gcsim's standalone UI is ignored by its Go module and is not used by TeyTey's WASM build.
  run('git', ['-C', checkout, 'archive', '--format=tar', `--output=${upstreamArchive}`, engineCommit, '--', '.', ':(exclude)ui'])
  run('tar', ['-xf', upstreamArchive, '-C', engineSource])
  run('git', ['apply', '--check', patch], { cwd: engineSource })
  run('git', ['apply', patch], { cwd: engineSource })

  const goEnv = { ...process.env, GOOS: 'js', GOARCH: 'wasm', GOTOOLCHAIN: 'local' }
  run('go', ['mod', 'vendor'], { cwd: engineSource, env: goEnv })
  if (rebuildEngine) {
    const binary = join(temporary, 'engine.wasm')
    run('go', ['build', '-mod=vendor', '-trimpath', '-buildvcs=false', '-o', binary, './cmd/wasm'], {
      cwd: engineSource, env: { ...goEnv, GOPROXY: 'off' },
    })
    const wasm = readFileSync(binary)
    if (!WebAssembly.validate(wasm)) throw new Error('The rebuilt combat engine is not valid WebAssembly.')
    const goRoot = run('go', ['env', 'GOROOT'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] })
    writeFileSync(join(enginePublic, 'engine.wasm.gz'), gzipSync(wasm, { level: 9 }))
    copyFileSync(join(goRoot, 'lib/wasm/wasm_exec.js'), join(enginePublic, 'wasm_exec.js'))
    copyFileSync(join(goRoot, 'LICENSE'), join(enginePublic, 'GO_LICENSE.txt'))
    copyFileSync(join(engineSource, 'LICENSE'), join(enginePublic, 'LICENSE.txt'))
    copyFileSync(join(engineSource, 'LICENSE-MIT'), join(enginePublic, 'LICENSE-MIT.txt'))
    manifest = { upstreamCommit: engineCommit, goVersion, patchSha256: textHash(patch),
      wasmSha256: sha256(wasm), runtimeSha256: textHash(join(enginePublic, 'wasm_exec.js')) }
    writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
    console.log(`Rebuilt public/gcsim/engine.wasm.gz: ${manifest.wasmSha256}`)
  } else {
    // Explicit project files keep personal exports, local configuration and Git metadata out of the archive.
    const projectFiles = ['.github', '.gitignore', 'agents.md', 'index.html', 'LICENSE', 'NOTICE.md', 'SOURCE_BUILD.md',
      'README.md', 'README.en.md', 'README.ja.md', 'package.json', 'package-lock.json', 'tsconfig.json',
      'vite.config.ts', 'public', 'scripts', 'src']
    for (const name of projectFiles) cpSync(join(project, name), join(bundle, name), {
      recursive: true,
      filter: path => resolve(path) !== join(enginePublic, 'engine.wasm.gz'),
    })

    const sourceDist = join(dist, 'source')
    const dependencyList = join(sourceDist, 'browser-dependencies.json')
    const packages = JSON.parse(readFileSync(dependencyList, 'utf8'))
    if (!packages.length) throw new Error('The browser dependency list is empty.')
    const sources = JSON.parse(readFileSync(join(project, 'public/browser-sources.json'), 'utf8'))
    const unusedSources = new Set(Object.keys(sources))
    for (const packagePath of packages) {
      if (!packagePath.startsWith('node_modules/') || packagePath.split('/').includes('..')) {
        throw new Error(`Invalid browser dependency path: ${packagePath}`)
      }
      const { name, version } = JSON.parse(readFileSync(join(project, packagePath, 'package.json'), 'utf8'))
      const key = `${name}@${version}`
      if (!sources[key]) throw new Error(`Missing upstream source link for ${key} in public/browser-sources.json`)
      unusedSources.delete(key)
      const destination = join(bundle, 'browser-dependencies', packagePath)
      mkdirSync(dirname(destination), { recursive: true })
      cpSync(join(project, packagePath), destination, { recursive: true, verbatimSymlinks: true })
    }
    if (unusedSources.size) throw new Error(`Unused browser source links: ${[...unusedSources].join(', ')}`)
    copyFileSync(dependencyList, join(bundle, 'browser-dependencies.json'))

    const notices = ['Third-party license and copyright notices for the TeyTey release.\n']
    copyNotices(join(project, 'node_modules'), 'node_modules', notices)
    copyNotices(join(engineSource, 'vendor'), 'engine-source/vendor', notices)
    const noticesText = notices.join('')
    writeFileSync(join(bundle, 'THIRD_PARTY_NOTICES.txt'), noticesText)

    writeFileSync(join(sourceDist, 'THIRD_PARTY_NOTICES.txt'), noticesText)
    writeFileSync(join(bundle, 'ENGINE_SHA256.txt'), `${manifest.wasmSha256}  engine.wasm (uncompressed)\n`)
    copyFileSync(join(bundle, 'ENGINE_SHA256.txt'), join(sourceDist, 'ENGINE_SHA256.txt'))
    const archive = join(sourceDist, 'teytey-source.tar.gz')
    run('tar', ['-czf', archive, '-C', temporary, 'teytey'])
    console.log(`Existing release engine SHA-256: ${manifest.wasmSha256}`)
    console.log(`Corresponding source: ${relative(project, archive)}`)
  }
} finally {
  rmSync(temporary, { recursive: true, force: true })
}

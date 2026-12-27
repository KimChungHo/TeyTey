import { defineConfig, normalizePath, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

function browserDependencies(): Plugin {
  return {
    name: 'browser-dependencies',
    apply: 'build',
    generateBundle() {
      const packages = new Set<string>()
      for (const id of this.getModuleIds()) {
        const packagePath = normalizePath(id).match(/(?:^|\/)(node_modules\/(?:.*\/node_modules\/)?(?:@[^/]+\/)?[^/]+)\//)?.[1]
        if (packagePath) packages.add(packagePath)
      }
      this.emitFile({ type: 'asset', fileName: 'source/browser-dependencies.json', source: JSON.stringify([...packages].sort(), null, 2) })
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), browserDependencies()],
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
})

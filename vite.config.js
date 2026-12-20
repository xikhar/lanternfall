import {readFileSync} from 'node:fs'
import {defineConfig} from 'vite'

export default defineConfig({
  base: './',
  plugins: [{
    name: 'bundle-notices',
    generateBundle() {
      const packages = ['three', '@fontsource-variable/manrope', '@fontsource/cormorant-garamond']
      const licenses = packages.map(name => readFileSync(new URL('./node_modules/' + name + '/LICENSE', import.meta.url), 'utf8'))
      const credits = [
        'The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.',
        'Additional motion from the Quaternius Universal Animation Library and Universal Animation Library 2 (CC0).'
      ]
      this.emitFile({type: 'asset', fileName: 'notices.txt', source: [...credits, ...licenses].join('\n\n')})
    }
  }]
})

import('vite').then(({ build }) => {
  return import('@vitejs/plugin-react').then(({ default: react }) => {
    return build({
      configFile: false,
      logLevel: 'info',
      plugins: [react()],
      build: { outDir: 'dist' }
    })
  })
}).then(() => {
  console.log('Build complete')
  process.exit(0)
}).catch(e => {
  console.error('Build failed:', e?.message)
  process.exit(1)
})

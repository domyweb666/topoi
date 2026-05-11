#!/usr/bin/env bash
set -e
npx tsc -b
node -e "import('vite').then(({build})=>import('@vitejs/plugin-react').then(({default:r})=>build({configFile:false,logLevel:'info',plugins:[r()],build:{outDir:'dist'}}))).then(()=>process.exit(0)).catch(e=>{console.error(e);process.exit(1)})"

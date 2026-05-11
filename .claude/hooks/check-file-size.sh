#!/usr/bin/env bash
# [check-file-size] reason: 強制執行 CLAUDE.md 第 2.1 節單檔 400 行上限
file=$(node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{try{console.log(JSON.parse(d).tool_input?.file_path||'')}catch(e){}})")
[ -z "$file" ] && exit 0
[ ! -f "$file" ] && exit 0
case "$file" in *.ts|*.tsx|*.js|*.jsx) ;; *) exit 0 ;; esac

lines=$(wc -l < "$file" | tr -d ' ')
if [ "$lines" -gt 400 ]; then
  echo "[check-file-size] $file 已 $lines 行,超過 CLAUDE.md 第 2.1 節 400 行上限,先停下提出拆檔計畫" >&2
  exit 2
elif [ "$lines" -gt 350 ]; then
  echo "[check-file-size] $file 已 $lines 行,接近 400 行上限,考慮拆檔" >&2
  exit 0
fi

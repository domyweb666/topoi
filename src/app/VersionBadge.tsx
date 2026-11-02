import { useEffect, useState } from 'react'
import { getVersion } from '@tauri-apps/api/app'
import { version as FALLBACK_VERSION } from '../../package.json'

// 右下角版本號小字(2026-06-28)。原本擺在 minimap 正上方,minimap 拿掉後懸在半空;
// 2026-11-03 改貼在縮放鈕(.cardbox-zoom,bottom 16、高 34)正上方、右緣對齊。
// Tauri 版用 getVersion() 讀 tauri.conf.json 的 version
// (更新後自動反映新版號);純瀏覽器(dev / e2e)讀不到就用 package.json 的 version
// 當 fallback,release 升版號時自動跟上,不用手動同步。

export function VersionBadge() {
  const [version, setVersion] = useState(FALLBACK_VERSION)

  useEffect(() => {
    let alive = true
    getVersion()
      .then((v) => {
        if (alive) setVersion(v)
      })
      .catch(() => {
        /* 非 Tauri 環境,維持 fallback */
      })
    return () => {
      alive = false
    }
  }, [])

  return (
    <div
      style={{
        position: 'fixed',
        right: 18, // 縮放鈕圓角 10px,往內收一點才像對齊
        bottom: 56, // 縮放鈕 bottom 16 + 高 34 + 6 間距
        fontSize: 'var(--fs-caption)',
        color: 'var(--ap-text-2)',
        opacity: 0.6,
        pointerEvents: 'none',
        userSelect: 'none',
        zIndex: 5,
      }}
      aria-label={`版本 ${version}`}
    >
      v{version}
    </div>
  )
}

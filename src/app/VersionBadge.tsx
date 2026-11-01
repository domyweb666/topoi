import { useEffect, useState } from 'react'
import { getVersion } from '@tauri-apps/api/app'
import { version as FALLBACK_VERSION } from '../../package.json'

// 右下角版本號小字(2026-06-28)。固定在 minimap(240×160,bottom/right 12px)正上方,
// 不擋畫布、不擋 minimap。Tauri 版用 getVersion() 讀 tauri.conf.json 的 version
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
        right: 16,
        bottom: 180, // minimap 高 160 + bottom 12 + 8 間距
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

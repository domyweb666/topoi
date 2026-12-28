import { isTauri } from '../../persistence/tauriEnv'
import { version as PACKAGE_VERSION } from '../../../package.json'
import type { DeviceInfo } from './supportApi'

// 跟著訊息送出的版本資訊。拿不到的欄位不帶,不猜。
export async function deviceInfo(): Promise<DeviceInfo> {
  const info: DeviceInfo = { app_version: PACKAGE_VERSION, locale: navigator.language || undefined }
  if (!isTauri()) return info
  try {
    const [{ invoke }, { getVersion }] = await Promise.all([
      import('@tauri-apps/api/core'),
      import('@tauri-apps/api/app'),
    ])
    info.app_version = await getVersion()
    const sys = await invoke<{ osVersion: string | null; arch: string }>('support_device')
    if (sys.osVersion) info.os_version = sys.osVersion
    if (sys.arch) info.device_model = sys.arch
  } catch (err) {
    console.warn('[support] 版本資訊沒讀到，照樣送出訊息', err)
  }
  return info
}

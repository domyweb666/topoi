// 系統強調色 → 介面互動色的純計算(2026-11-01,配 accentStore.ts)。
// 跟 WinUI 一樣挑:淺色主題底用「深 1」、字用「深 2」;深色主題底用「淺 2」、字用「淺 3」、
// 底上的字改黑。挑出來的色用 WCAG 對比把關,不過關那個主題就回 null(退回藕荷):
// 有人在 Windows 選了亮黃,按鈕上的白字才不會讀不到。

import { desktopTokens } from '../design/desktopTokens'

export type SystemAccent = {
  accent: string
  light1: string
  light2: string
  light3: string
  dark1: string
  dark2: string
  dark3: string
}

// 對應 CSS 的 --ap-accent* 七個代號
export type AccentVars = {
  accent: string
  hover: string
  text: string
  deep: string
  bg: string
  bgHover: string
  on: string
}

// --ap-surface,用來算字色對比
const SURFACE = {
  light: desktopTokens.neutral.light.surface,
  dark: desktopTokens.neutral.dark.surface,
} as const
const WHITE = '#ffffff'
const BLACK = '#000000'
const MIN_CONTRAST = 4.5

function rgb(hex: string): [number, number, number] | null {
  const m = /^#([0-9a-f]{6})$/i.exec(hex)
  if (!m) return null
  const n = parseInt(m[1], 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function luminance([r, g, b]: [number, number, number]): number {
  const lin = (v: number) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

export function contrast(a: string, b: string): number {
  const ra = rgb(a)
  const rb = rgb(b)
  if (!ra || !rb) return 0
  const [hi, lo] = [luminance(ra), luminance(rb)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

function alpha(hex: string, a: number): string {
  const c = rgb(hex)
  return c ? `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})` : hex
}

export function pickAccent(sys: SystemAccent, theme: 'light' | 'dark'): AccentVars | null {
  const v: AccentVars =
    theme === 'light'
      ? {
          accent: sys.dark1,
          hover: sys.dark2,
          text: sys.dark2,
          deep: sys.dark3,
          bg: alpha(sys.dark1, 0.12),
          bgHover: alpha(sys.dark1, 0.18),
          on: WHITE,
        }
      : {
          accent: sys.light2,
          hover: sys.light3,
          text: sys.light3,
          deep: sys.light3,
          bg: alpha(sys.light2, 0.24),
          bgHover: alpha(sys.light2, 0.32),
          on: BLACK,
        }
  const surface = SURFACE[theme]
  const ok =
    contrast(v.on, v.accent) >= MIN_CONTRAST &&
    contrast(v.on, v.hover) >= MIN_CONTRAST &&
    contrast(v.text, surface) >= MIN_CONTRAST &&
    contrast(v.deep, surface) >= MIN_CONTRAST
  return ok ? v : null
}

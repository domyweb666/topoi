// 吉祥物的姿勢:身體是八個關節角度,每個動作只是角度隨時間變化的一組數值。
// 從多米的火柴人動作庫搬來(docs/brand/mascot-candidates.html 有全部十二個動作可以對照),
// 這裡只留 app 用得到的五個;要加動作就從那一頁把對應的函式搬過來。
//
// 角度的定義:0° 是垂直向下,正值往畫面右邊轉;手肘與膝蓋是相對於上一節的角度。

export type Mouth = 'smile' | 'flat' | 'wavy' | 'o'

export type Pose = {
  // 身體傾斜、頭的轉角、頭與肩的上下位移
  lean: number
  head: number
  hy: number
  sh: number
  // 左右肩、肘
  lS: number
  lE: number
  rS: number
  rE: number
  // 左右髖、膝
  lH: number
  lK: number
  rH: number
  rK: number
  // 臉
  eyeH: number
  lookX: number
  lookY: number
  brow: number
  browY: number
  mouth: Mouth
  // 思考時頭旁邊的三顆泡泡
  bubble: boolean
  t: number
}

export type MascotAction = 'idle' | 'wave' | 'point' | 'think' | 'shrug'

function basePose(): Pose {
  return {
    lean: 0, head: 0, hy: 0, sh: 0,
    lS: -38, lE: 143, rS: 38, rE: -143,
    lH: -14, lK: 0, rH: 14, rK: 0,
    eyeH: 12, lookX: 0, lookY: 0, brow: 2, browY: 0,
    mouth: 'smile', bubble: false, t: 0,
  }
}

function smooth(a: number, b: number, x: number): number {
  const k = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return k * k * (3 - 2 * k)
}

const ANIMS: Record<MascotAction, (t: number) => Partial<Pose>> = {
  idle: (t) => {
    const b = Math.sin(t * 2.2)
    return {
      sh: -1.2 * b, hy: -1.2 * b, lean: 1.4 * Math.sin(t * 1.1), head: 1.5 * Math.sin(t * 0.9),
      // 每 3.6 秒眨一次眼
      eyeH: t % 3.6 > 3.46 ? 1.5 : 12,
    }
  },
  wave: (t) => ({
    rS: 110, rE: 40 + 22 * Math.sin(t * 9), lS: -16, lE: -6,
    head: 5 + 2 * Math.sin(t * 4.5), lean: 2, brow: 5, browY: -1,
    hy: -1 * Math.sin(t * 4.5), eyeH: t % 3.6 > 3.46 ? 1.5 : 12,
  }),
  // 往畫面右邊指。其他方向動作庫裡有,用到再搬
  point: (t) => ({
    rS: 92, rE: 0, lS: -40, lE: 100, lean: 3 + 1.5 * Math.sin(t * 5), head: 3, lookX: 3, brow: 4,
  }),
  think: (t) => ({
    rS: 42, rE: 165, lS: -30, lE: 120, head: -8 + 1.5 * Math.sin(t * 1.6), lean: -1.5,
    lookX: -2, lookY: -3, brow: 3, browY: -2, bubble: true, mouth: 'flat',
  }),
  shrug: (t) => {
    const c = t % 2.4
    const u = smooth(0, 0.3, c) * (1 - smooth(1.5, 1.9, c))
    return {
      sh: -6 * u, lS: -16 - 14 * u, lE: -6 - 82 * u, rS: 16 + 14 * u, rE: 6 + 82 * u,
      head: 8 * u, brow: 2 - 12 * u, browY: -3 * u, mouth: u > 0.4 ? 'wavy' : 'smile', lookY: -1 * u,
    }
  },
}

export function poseAt(action: MascotAction, t: number): Pose {
  return { ...basePose(), ...ANIMS[action](t), t }
}

// 「減少動態效果」開著時不跑動畫,每個動作停在這個時間點的樣子
// (聳肩在 0.6 秒時肩膀剛好抬到最高,其他動作任何時間點都看得出是什麼)
export const STILL_T = 0.6

# Cardbox

> 還原盧曼卡片盒筆記法本質精神的數位工具

## 這是什麼

一張**單一無限白板**,容納 5000-10000 張卡片,流暢編輯,沒有「換白板」這個概念。

不是又一個 Heptabase / Obsidian 複製品。我們想解決現有筆記軟體的三大原罪:

1. **沒有空間記憶** → 用單一無限白板的固定空間位置 + minimap 還原
2. **沒有偶然性** → 用時光機、附近卡片面板還原盧曼翻找卡片時的「順帶看到」
3. **沒有跨領域抽象連結** → 用本地 embedding + 語意搜尋,搜「成本最底層」也能找到「第一性原理」

## 技術棧

React 19 + TypeScript + Vite,自己刻無限畫布(不用 tldraw),Slate 富文本(只給編輯中的卡片用),Zustand 狀態管理,rbush 空間索引,Dexie IndexedDB 持久化,MiniSearch 全文搜尋,transformers.js 本地語意搜尋。

## 開發

```bash
npm install
npm run dev
```

## 文件

- [CLAUDE.md](./CLAUDE.md) — AI 協作規範(看這個)
- [PROGRESS.md](./PROGRESS.md) — 開發進度
- [DECISIONS.md](./DECISIONS.md) — 重要設計決策

## License

(待定)

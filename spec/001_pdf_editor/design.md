# 技術設計 - PDF編集ツール(ブラウザ版)

## 1. システム構成
- **フロントエンド**: HTML5, CSS3, JavaScript (Vanilla JS)
- **ライブラリ**: `pdf.js`, `pdf-lib`, `SortableJS`

## 2. アプリケーション構造
- `app-container` に `view-split` または `view-grid` クラスを付与。
- `modal` コンテナを body 直下に配置。

## 3. 主要機能の実現方法

### 3.1 PDFの挿入位置制御
- `handleFiles` 実行時に、`lastSelectedPageId` または選択中の最後のエレメントから挿入インデックスを特定。
- `pageList.splice(index, 0, ...newPages)` で一括挿入。
- `restoreState` を呼んで DOM を再構築。

### 3.2 ヘルプモーダル
- CSS による中央配置のオーバーレイ。
- `display: none` / `flex` での表示切り替え。
- `localStorage` を使用し、初回起動時に自動表示する。

### 3.3 状態復元 (Undo/Redo)
- `restoreState` による DOM 再利用（継続）。

## 4. UIデザイン案
- ヘッダー右端に「ヘルプ（？）」ボタン。
- モーダル内はグリッド形式でショートカットキーを表示。

## 5. データモデル
- `pages`: オブジェクト配列。
- `undoStack` / `redoStack`: スナップショット履歴。
- `isFirstVisit`: localStorage 用。

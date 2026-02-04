# 技術設計 - PDF編集ツール(ブラウザ版)

## 1. システム構成
- **フロントエンド**: HTML5, CSS3, JavaScript (Vanilla JS)
- **ライブラリ**: `pdf.js`, `pdf-lib`, `SortableJS`

## 2. アプリケーション構造
- `app-container` に `view-split` または `view-grid` クラスを付与してレイアウトを切り替える。
- 初期表示は `view-split` とする。

## 3. 主要機能の実現方法

### 3.1 表示モードの切り替え
- **分割表示モード**: `aside`（サイドバー）を表示。メインエリアには全ページのプレビューを並べる。
- **ギャラリー表示モード**: `aside` を非表示（またはメインエリア化）。サイドバーにあるサムネイルリストを CSS Grid で大きく表示。

### 3.2 複数選択ロジック
- `selectedPageIds`: `Set` オブジェクトで管理。
- **Ctrl + クリック**: `Set` への追加・削除（トグル）。
- **Shift + クリック**: `lastSelectedPageId` から現在のクリック位置までの全ページを `Set` に追加。
- **通常クリック**: `Set` をクリアして新しいIDのみを追加。

### 3.3 ショートカットキー
- `document.addEventListener('keydown')` でキャプチャ。
- 選択中の全ページに対して、ループ処理で回転・削除を適用。

### 3.4 連続スクロールと遅延レンダリング
- `IntersectionObserver` による遅延レンダリング（継続）。
- サムネイルとプレビューの同期（継続）。

## 4. データモデル
- `selectedPageIds`: 現在選択されているページのIDリスト（Set）。
- `lastSelectedPageId`: 範囲選択の起点となる最後に選択されたページID。
- `pages`: オブジェクトの配列（内部管理用）。

# 技術設計 - PDF編集ツール(ブラウザ版)

## 1. システム構成
- **フロントエンド**: HTML5, CSS3, JavaScript (Vanilla JS)
- **ライブラリ**: `pdf.js`, `pdf-lib`, `SortableJS`

## 2. アプリケーション構造
- `app-container` に `view-split` または `view-grid` クラスを付与してレイアウトを切り替える。
- 初期表示は `view-split` とする。

## 3. 主要機能の実現方法

### 3.1 Undo/Redo (操作履歴)
- **履歴データ**: `pageList` のディープコピー（参照を含むため、構造のみのコピー）を配列に保持。
- **スタック**: `undoStack` と `redoStack`。
- **保存タイミング**:
    - ファイル読み込み完了時
    - 回転操作の前
    - 削除操作の前
    - 並び替え操作の完了時
- **復元処理**: `pageList` を過去の状態に置き換え、`thumbnail-container` と `preview-list` を完全に作り直すことで不整合を防ぐ。

### 3.2 連続スクロールと遅延レンダリング
- `IntersectionObserver` による遅延レンダリング。
- `isRendered` フラグで二重描画を防止。
- ページ順序が変わった際は、対応するプレビューコンテナの DOM 順序を同期させる。

### 3.3 複数選択ロジック
- `Set` による複数ID管理。
- Ctrl/Shift キーを併用した選択範囲の拡張。

## 4. UIデザイン案
- ヘッダーに Undo/Redo ボタンを追加（任意だが、今回はショートカットキーを主とする）。

## 5. データモデル
- `pageList`: `[{ id, originalDoc, pdfjsDoc, pageNumber, rotation, fileName, isRendered }]`
- `undoStack`: `[pageList_snapshot1, pageList_snapshot2, ...]`
- `redoStack`: `[...]`

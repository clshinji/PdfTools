# 技術設計 - PDF編集ツール(ブラウザ版)

## 1. システム構成
- **フロントエンド**: HTML5, CSS3, JavaScript (Vanilla JS)
- **ライブラリ**:
    - **pdf.js**: PDFのレンダリング（表示）に使用。
    - **pdf-lib**: PDFの作成・編集（結合、回転、ページ操作）に使用。
    - **SortableJS**: サムネイルのドラッグ＆ドロップによる並び替えに使用。

## 2. アプリケーション構造
```text
/
├── index.html          # メイン画面
├── css/
│   └── style.css       # アプリのデザイン
├── js/
│   └── app.js          # アプリケーションロジック
├── lib/                # 外部ライブラリを格納（オフライン対応）
│   ├── pdf.min.js
│   ├── pdf.worker.min.js
│   ├── pdf-lib.min.js
│   └── Sortable.min.js
└── spec/               # SDD関連ドキュメント
```

## 3. 主要機能の実現方法

### 3.1 PDFの読み込みと表示
1. `<input type="file" multiple>` でPDFファイルを選択。
2. `pdf.js` を使用してPDFを1ページずつ読み込む。
3. 各ページを `<canvas>` にレンダリングし、データURLまたはCanvas自体をサムネイルとして表示。
4. 各サムネイルには、元ファイル名とページ番号を紐付けたメタデータを持たせる。

### 3.2 ページ操作
- **並び替え**: `SortableJS` をリストに適用。DOMの順番が変わることでページの並び順を管理。
- **回転**: 各サムネイルに `data-rotation` 属性を持たせ、CSSの `transform: rotate()` で見た目を変えつつ、保存時にその値を参照。
- **削除**: サムネイルをDOMから削除し、管理リストからも除外。

### 3.3 PDFの生成と保存
1. 現在表示されているサムネイルの順番と回転情報を取得。
2. `pdf-lib` を使って新しい `PDFDocument` を作成。
3. 元のPDFファイル（`ArrayBuffer`として保持）から、必要なページを順番にコピー（`copyPages`）。
4. 各ページに回転角を適用（`setRotation`）。
5. `save` メソッドでバイトデータを生成し、`Blob` オブジェクトとしてダウンロード。

## 4. UIデザイン案
- ヘッダー: タイトルと「PDFを追加」ボタン、「保存」ボタン。
- メインエリア: サムネイルが並ぶグリッド。
- サムネイル: 
    - ページ番号表示
    - 回転ボタン（左/右）
    - 削除ボタン

## 5. データモデル
- `pages`: オブジェクトの配列
  ```javascript
  {
    id: "unique-id",
    originalDoc: pdfLibDoc, // 元のPDFドキュメント参照
    pageNumber: 0,          // 元のページ番号
    rotation: 0,            // 回転角 (0, 90, 180, 270)
    thumbnail: canvasElement // 表示用
  }
  ```

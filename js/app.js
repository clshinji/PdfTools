// pdf.js のワーカー設定
pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';

const { PDFDocument, degrees } = PDFLib;

// 状態管理
let pageList = []; // { id, originalDoc, pageNumber, rotation, thumbnailCanvas }

// DOM要素
const pdfUpload = document.getElementById('pdf-upload');
const addPdfBtn = document.getElementById('add-pdf-btn');
const savePdfBtn = document.getElementById('save-pdf-btn');
const thumbnailContainer = document.getElementById('thumbnail-container');
const dropZone = document.getElementById('drop-zone');

// SortableJS の初期化
const sortable = new Sortable(thumbnailContainer, {
    animation: 150,
    ghostClass: 'sortable-ghost',
    draggable: '.page-item',
    onEnd: function() {
        updatePageOrder();
    }
});

// イベントリスナー
addPdfBtn.addEventListener('click', () => pdfUpload.click());

pdfUpload.addEventListener('change', (e) => {
    handleFiles(e.target.files);
});

// ドラッグ＆ドロップイベント
thumbnailContainer.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('dragover');
});

thumbnailContainer.addEventListener('dragleave', () => {
    dropZone.classList.remove('dragover');
});

thumbnailContainer.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('dragover');
    if (e.dataTransfer.files.length > 0) {
        handleFiles(e.dataTransfer.files);
    }
});

// ファイル処理
async function handleFiles(files) {
    for (const file of files) {
        if (file.type !== 'application/pdf') continue;
        await loadPdf(file);
    }
    pdfUpload.value = ''; // リセット
}

// PDF読み込み
async function loadPdf(file) {
    const arrayBuffer = await file.arrayBuffer();
    
    // pdf.js でレンダリング用
    // cMapUrl, cMapPacked を指定（日本語フォントなどの文字化け対策）
    const loadingTask = pdfjsLib.getDocument({
        data: arrayBuffer,
        cMapUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@2.16.105/cmaps/',
        cMapPacked: true,
    });
    const pdf = await loadingTask.promise;
    
    // pdf-lib で編集用
    const pdfDoc = await PDFDocument.load(arrayBuffer);
    
    // ドロップゾーンを隠す（最初のファイル読み込み時）
    if (pageList.length === 0) {
        dropZone.style.display = 'none';
    }

    for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const viewport = page.getViewport({ scale: 0.5 }); // サムネイルサイズ
        
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        canvas.height = viewport.height;
        canvas.width = viewport.width;
        
        await page.render({ canvasContext: context, viewport: viewport }).promise;
        
        const pageId = Math.random().toString(36).substr(2, 9);
        const pageData = {
            id: pageId,
            originalDoc: pdfDoc,
            pageNumber: i - 1, // 0-indexed
            rotation: 0,
            fileName: file.name
        };
        
        pageList.push(pageData);
        addThumbnailToUI(pageId, canvas, file.name, i);
    }
}

// サムネイルをUIに追加
function addThumbnailToUI(id, canvas, fileName, pageNum) {
    const item = document.createElement('div');
    item.className = 'page-item';
    item.dataset.id = id;
    
    item.innerHTML = `
        <div class="thumbnail-wrapper">
            <!-- Canvasがここに挿入される -->
        </div>
        <div class="page-info" title="${fileName}">${fileName} - P.${pageNum}</div>
        <div class="page-actions">
            <button class="action-btn" onclick="rotatePage('${id}', -90)">左回転</button>
            <button class="action-btn" onclick="rotatePage('${id}', 90)">右回転</button>
            <button class="action-btn btn-delete" onclick="deletePage('${id}')">削除</button>
        </div>
    `;
    
    item.querySelector('.thumbnail-wrapper').appendChild(canvas);
    thumbnailContainer.appendChild(item);
}

// 回転処理
window.rotatePage = function(id, angle) {
    const pageData = pageList.find(p => p.id === id);
    if (pageData) {
        pageData.rotation = (pageData.rotation + angle + 360) % 360;
        const item = document.querySelector(`.page-item[data-id="${id}"]`);
        const canvas = item.querySelector('canvas');
        canvas.style.transform = `rotate(${pageData.rotation}deg)`;
        
        // 回転に合わせてクラスを付与（CSSでのサイズ調整用）
        canvas.classList.remove('rotate-90', 'rotate-180', 'rotate-270');
        if (pageData.rotation !== 0) {
            canvas.classList.add(`rotate-${pageData.rotation}`);
        }
    }
};

// 削除処理
window.deletePage = function(id) {
    pageList = pageList.filter(p => p.id !== id);
    const item = document.querySelector(`.page-item[data-id="${id}"]`);
    item.remove();
    
    if (pageList.length === 0) {
        dropZone.style.display = 'flex';
    }
};

// 並び順の同期
function updatePageOrder() {
    const newOrder = Array.from(thumbnailContainer.querySelectorAll('.page-item'))
        .map(item => item.dataset.id);
    
    const newPageList = newOrder.map(id => pageList.find(p => p.id === id));
    pageList = newPageList;
}

// PDF保存・ダウンロード
savePdfBtn.addEventListener('click', async () => {
    if (pageList.length === 0) {
        alert('ページがありません。');
        return;
    }
    
    savePdfBtn.disabled = true;
    savePdfBtn.textContent = '生成中...';
    
    try {
        const outPdf = await PDFDocument.create();
        
        // 全ページを処理
        for (const p of pageList) {
            const [copiedPage] = await outPdf.copyPages(p.originalDoc, [p.pageNumber]);
            
            // 回転の適用 (元の回転 + 指定された回転)
            const currentRotation = copiedPage.getRotation().angle;
            copiedPage.setRotation(degrees((currentRotation + p.rotation) % 360));
            
            outPdf.addPage(copiedPage);
        }
        
        const pdfBytes = await outPdf.save();
        const blob = new Blob([pdfBytes], { type: 'application/pdf' });
        const url = URL.createObjectURL(blob);
        
        const a = document.createElement('a');
        a.href = url;
        a.download = 'edited_pdf.pdf';
        a.click();
        
        URL.revokeObjectURL(url);
    } catch (err) {
        console.error(err);
        alert('PDFの生成中にエラーが発生しました。');
    } finally {
        savePdfBtn.disabled = false;
        savePdfBtn.textContent = '保存してダウンロード';
    }
});

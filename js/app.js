// pdf.js のワーカー設定
pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';

const { PDFDocument, degrees } = PDFLib;

// 状態管理
let pageList = []; // { id, originalDoc, pageNumber, rotation, fileName, pdfjsDoc }
let selectedPageId = null;

// DOM要素
const pdfUpload = document.getElementById('pdf-upload');
const addPdfBtn = document.getElementById('add-pdf-btn');
const savePdfBtn = document.getElementById('save-pdf-btn');
const thumbnailContainer = document.getElementById('thumbnail-container');
const dropZone = document.getElementById('drop-zone');
const previewArea = document.getElementById('preview-area');
const previewToolbar = document.getElementById('preview-toolbar');
const emptyState = document.getElementById('empty-state');
const pageLabel = document.getElementById('page-label');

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
        const viewport = page.getViewport({ scale: 0.3 }); // サムネイルサイズ
        
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        canvas.height = viewport.height;
        canvas.width = viewport.width;
        
        await page.render({ canvasContext: context, viewport: viewport }).promise;
        
        const pageId = Math.random().toString(36).substr(2, 9);
        const pageData = {
            id: pageId,
            originalDoc: pdfDoc,
            pdfjsDoc: pdf,
            pageNumber: i - 1, // 0-indexed
            rotation: 0,
            fileName: file.name
        };
        
        pageList.push(pageData);
        addThumbnailToUI(pageId, canvas, file.name, i);
        
        // 最初に追加されたページを自動選択
        if (!selectedPageId) {
            selectPage(pageId);
        }
    }
}

// サムネイルをUIに追加
function addThumbnailToUI(id, canvas, fileName, pageNum) {
    const item = document.createElement('div');
    item.className = 'page-item';
    item.dataset.id = id;
    item.onclick = () => selectPage(id);
    
    item.innerHTML = `
        <div class="thumbnail-wrapper">
            <!-- Canvasがここに挿入される -->
        </div>
        <div class="page-info">P.${pageNum}</div>
    `;
    
    item.querySelector('.thumbnail-wrapper').appendChild(canvas);
    thumbnailContainer.appendChild(item);
}

// ページ選択処理
async function selectPage(id) {
    selectedPageId = id;
    
    // UIのハイライト更新
    document.querySelectorAll('.page-item').forEach(item => {
        item.classList.toggle('selected', item.dataset.id === id);
    });
    
    const pageData = pageList.find(p => p.id === id);
    if (!pageData) return;

    // プレビューの表示
    emptyState.style.display = 'none';
    previewToolbar.style.display = 'flex';
    pageLabel.textContent = `${pageData.fileName} - ページ ${pageData.pageNumber + 1}`;
    
    await renderPreview(pageData);
}

// プレビューレンダリング
async function renderPreview(pageData) {
    previewArea.querySelectorAll('.preview-wrapper').forEach(el => el.remove());
    
    const page = await pageData.pdfjsDoc.getPage(pageData.pageNumber + 1);
    const viewport = page.getViewport({ scale: 1.5 }); // 高解像度
    
    const wrapper = document.createElement('div');
    wrapper.className = 'preview-wrapper';
    
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    canvas.height = viewport.height;
    canvas.width = viewport.width;
    
    await page.render({ canvasContext: context, viewport: viewport }).promise;
    
    // 回転の適用
    applyRotationToElement(canvas, pageData.rotation);
    
    wrapper.appendChild(canvas);
    previewArea.appendChild(wrapper);
}

function applyRotationToElement(el, rotation) {
    el.classList.remove('rotate-90', 'rotate-180', 'rotate-270');
    if (rotation !== 0) {
        el.classList.add(`rotate-${rotation}`);
    }
}

// 回転処理 (選択中のページに対して)
window.rotateSelectedPage = function(angle) {
    if (!selectedPageId) return;
    
    const pageData = pageList.find(p => p.id === selectedPageId);
    if (pageData) {
        pageData.rotation = (pageData.rotation + angle + 360) % 360;
        
        // サムネイルの回転更新
        const thumbItem = document.querySelector(`.page-item[data-id="${selectedPageId}"]`);
        const thumbCanvas = thumbItem.querySelector('canvas');
        applyRotationToElement(thumbCanvas, pageData.rotation);
        
        // プレビューの回転更新
        const previewCanvas = previewArea.querySelector('canvas');
        if (previewCanvas) {
            applyRotationToElement(previewCanvas, pageData.rotation);
        }
    }
};

// 削除処理 (選択中のページに対して)
window.deleteSelectedPage = function() {
    if (!selectedPageId) return;
    
    const index = pageList.findIndex(p => p.id === selectedPageId);
    if (index === -1) return;
    
    const idToDelete = selectedPageId;
    pageList.splice(index, 1);
    
    const thumbItem = document.querySelector(`.page-item[data-id="${idToDelete}"]`);
    thumbItem.remove();
    
    // 次のページを選択
    if (pageList.length > 0) {
        const nextSelectIndex = Math.min(index, pageList.length - 1);
        selectPage(pageList[nextSelectIndex].id);
    } else {
        selectedPageId = null;
        previewArea.querySelectorAll('.preview-wrapper').forEach(el => el.remove());
        emptyState.style.display = 'block';
        previewToolbar.style.display = 'none';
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
        
        for (const p of pageList) {
            const [copiedPage] = await outPdf.copyPages(p.originalDoc, [p.pageNumber]);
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

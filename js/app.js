// pdf.js のワーカー設定
pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';

const { PDFDocument, degrees } = PDFLib;

// 状態管理
let pageList = []; // { id, originalDoc, pageNumber, rotation, fileName, pdfjsDoc }
let selectedPageIds = new Set(); // 選択中のID集合
let lastSelectedPageId = null; // Shift選択の起点用
let currentViewMode = 'split'; // デフォルトは分割表示

// DOM要素
const appContainer = document.getElementById('app-container');
const pdfUpload = document.getElementById('pdf-upload');
const addPdfBtn = document.getElementById('add-pdf-btn');
const savePdfBtn = document.getElementById('save-pdf-btn');
const thumbnailContainer = document.getElementById('thumbnail-container');
const dropZone = document.getElementById('drop-zone');
const previewArea = document.getElementById('preview-area');
const previewList = document.getElementById('preview-list');
const emptyState = document.getElementById('empty-state');
const pageLabel = document.getElementById('page-label');
const viewGridBtn = document.getElementById('view-grid-btn');
const viewSplitBtn = document.getElementById('view-split-btn');

// SortableJS の初期化
const sortable = new Sortable(thumbnailContainer, {
    animation: 150,
    ghostClass: 'sortable-ghost',
    draggable: '.page-item',
    onEnd: function() {
        updatePageOrder();
        syncPreviewOrder();
    }
});

// IntersectionObserver (遅延レンダリング用)
const previewObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
        if (entry.isIntersecting) {
            const wrapper = entry.target;
            const pageId = wrapper.dataset.id;
            renderPageOnDemand(pageId, wrapper);
        }
    });
}, { root: previewArea, rootMargin: '500px' });

// イベントリスナー
addPdfBtn.addEventListener('click', () => pdfUpload.click());
pdfUpload.addEventListener('change', (e) => handleFiles(e.target.files));

viewGridBtn.addEventListener('click', () => setViewMode('grid'));
viewSplitBtn.addEventListener('click', () => setViewMode('split'));

// ショートカットキーの実装
document.addEventListener('keydown', (e) => {
    // 入力フォーム等にフォーカスがある場合は無効
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

    if (e.key === 'Delete' || e.key === 'Backspace') {
        deleteSelectedPage();
    } else if (e.ctrlKey && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        rotateSelectedPage(90);
    } else if (e.ctrlKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        rotateSelectedPage(-90);
    }
});

// ドラッグ＆ドロップイベント
thumbnailContainer.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.classList.add('dragover');
});
thumbnailContainer.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
thumbnailContainer.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.classList.remove('dragover');
    if (e.dataTransfer.files.length > 0) {
        handleFiles(e.dataTransfer.files);
    }
});

// プレビューエリアのスクロールを監視してハイライトを更新
previewArea.addEventListener('scroll', () => {
    if (currentViewMode !== 'split' || selectedPageIds.size > 1) return;
    updateHighlightOnScroll();
});

// 初期化
setViewMode('split');

// ビューモード切り替え
function setViewMode(mode) {
    currentViewMode = mode;
    appContainer.className = `app-container view-${mode}`;
    viewGridBtn.classList.toggle('active', mode === 'grid');
    viewSplitBtn.classList.toggle('active', mode === 'split');
    
    if (mode === 'split' && selectedPageIds.size > 0) {
        const firstSelected = Array.from(selectedPageIds)[0];
        scrollToPage(firstSelected);
    }
}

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
    
    const loadingTask = pdfjsLib.getDocument({
        data: arrayBuffer,
        cMapUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@2.16.105/cmaps/',
        cMapPacked: true,
    });
    const pdf = await loadingTask.promise;
    const pdfDoc = await PDFDocument.load(arrayBuffer);
    
    if (pageList.length === 0) {
        dropZone.style.display = 'none';
        emptyState.style.display = 'none';
    }

    for (let i = 1; i <= pdf.numPages; i++) {
        const pageId = Math.random().toString(36).substr(2, 9);
        const pageData = {
            id: pageId,
            originalDoc: pdfDoc,
            pdfjsDoc: pdf,
            pageNumber: i - 1,
            rotation: 0,
            fileName: file.name,
            isRendered: false
        };
        
        pageList.push(pageData);
        
        // サムネイル生成
        const page = await pdf.getPage(i);
        const viewport = page.getViewport({ scale: 0.3 });
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d');
        canvas.height = viewport.height;
        canvas.width = viewport.width;
        await page.render({ canvasContext: context, viewport: viewport }).promise;
        
        addThumbnailToUI(pageId, canvas, i);
        addPreviewPlaceholderToUI(pageId);
        
        // 最初に追加されたページを自動選択
        if (selectedPageIds.size === 0) {
            selectPage(pageId);
        }
    }
}

// サムネイルをUIに追加
function addThumbnailToUI(id, canvas, pageNum) {
    const item = document.createElement('div');
    item.className = 'page-item';
    item.dataset.id = id;
    item.onclick = (e) => {
        selectPage(id, e.ctrlKey, e.shiftKey);
        if (currentViewMode === 'split') {
            scrollToPage(id);
        }
    };
    
    item.innerHTML = `
        <div class="thumbnail-wrapper"></div>
        <div class="page-info">P.${pageNum}</div>
    `;
    
    item.querySelector('.thumbnail-wrapper').appendChild(canvas);
    thumbnailContainer.appendChild(item);
}

// プレビュープレースホルダーをUIに追加
function addPreviewPlaceholderToUI(id) {
    const wrapper = document.createElement('div');
    wrapper.className = 'preview-wrapper';
    wrapper.dataset.id = id;
    previewList.appendChild(wrapper);
    previewObserver.observe(wrapper);
}

// 必要に応じてページをレンダリング
async function renderPageOnDemand(id, wrapper) {
    const pageData = pageList.find(p => p.id === id);
    if (!pageData || pageData.isRendered) return;

    const page = await pageData.pdfjsDoc.getPage(pageData.pageNumber + 1);
    const viewport = page.getViewport({ scale: 1.5 });
    
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    canvas.height = viewport.height;
    canvas.width = viewport.width;
    
    await page.render({ canvasContext: context, viewport: viewport }).promise;
    applyRotationToElement(canvas, pageData.rotation);
    
    wrapper.innerHTML = '';
    wrapper.appendChild(canvas);
    pageData.isRendered = true;
}

// ページ選択処理 (複数選択対応)
function selectPage(id, isCtrl = false, isShift = false) {
    if (isShift && lastSelectedPageId) {
        // 範囲選択
        const allIds = pageList.map(p => p.id);
        const startIdx = allIds.indexOf(lastSelectedPageId);
        const endIdx = allIds.indexOf(id);
        const [min, max] = startIdx < endIdx ? [startIdx, endIdx] : [endIdx, startIdx];
        
        if (!isCtrl) selectedPageIds.clear();
        for (let i = min; i <= max; i++) {
            selectedPageIds.add(allIds[i]);
        }
    } else if (isCtrl) {
        // 個別トグル
        if (selectedPageIds.has(id)) {
            selectedPageIds.delete(id);
        } else {
            selectedPageIds.add(id);
        }
        lastSelectedPageId = id;
    } else {
        // 単一選択
        selectedPageIds.clear();
        selectedPageIds.add(id);
        lastSelectedPageId = id;
    }
    
    updateSelectionUI();
}

// 選択状態のUI更新
function updateSelectionUI() {
    document.querySelectorAll('.page-item').forEach(item => {
        item.classList.toggle('selected', selectedPageIds.has(item.dataset.id));
    });
    
    if (selectedPageIds.size === 1) {
        const id = Array.from(selectedPageIds)[0];
        const pageData = pageList.find(p => p.id === id);
        pageLabel.textContent = `${pageData.fileName} - ページ ${pageData.pageNumber + 1}`;
    } else if (selectedPageIds.size > 1) {
        pageLabel.textContent = `${selectedPageIds.size} ページを選択中`;
    } else {
        pageLabel.textContent = 'ページを選択してください';
    }
}

// 特定のページまでスクロール
function scrollToPage(id) {
    const wrapper = previewList.querySelector(`.preview-wrapper[data-id="${id}"]`);
    if (wrapper) {
        wrapper.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
}

// スクロール位置からハイライトを更新
function updateHighlightOnScroll() {
    const wrappers = Array.from(previewList.querySelectorAll('.preview-wrapper'));
    const areaRect = previewArea.getBoundingClientRect();
    const areaCenter = areaRect.top + areaRect.height / 2;
    
    let closestId = null;
    let minDiff = Infinity;
    
    wrappers.forEach(wrapper => {
        const rect = wrapper.getBoundingClientRect();
        const center = rect.top + rect.height / 2;
        const diff = Math.abs(center - areaCenter);
        if (diff < minDiff) {
            minDiff = diff;
            closestId = wrapper.dataset.id;
        }
    });
    
    if (closestId && !selectedPageIds.has(closestId)) {
        selectedPageIds.clear();
        selectedPageIds.add(closestId);
        lastSelectedPageId = closestId;
        updateSelectionUI();
    }
}

function applyRotationToElement(el, rotation) {
    el.classList.remove('rotate-90', 'rotate-180', 'rotate-270');
    if (rotation !== 0) {
        el.classList.add(`rotate-${rotation}`);
    }
}

// 回転処理 (一括)
window.rotateSelectedPage = function(angle) {
    if (selectedPageIds.size === 0) return;
    
    selectedPageIds.forEach(id => {
        const pageData = pageList.find(p => p.id === id);
        if (pageData) {
            pageData.rotation = (pageData.rotation + angle + 360) % 360;
            
            // サムネイル更新
            const thumbCanvas = document.querySelector(`.page-item[data-id="${id}"] canvas`);
            if (thumbCanvas) applyRotationToElement(thumbCanvas, pageData.rotation);
            
            // プレビュー更新
            const previewCanvas = previewList.querySelector(`.preview-wrapper[data-id="${id}"] canvas`);
            if (previewCanvas) applyRotationToElement(previewCanvas, pageData.rotation);
        }
    });
};

// 削除処理 (一括)
window.deleteSelectedPage = function() {
    if (selectedPageIds.size === 0) return;
    
    const idsToDelete = Array.from(selectedPageIds);
    
    // UIからの削除
    idsToDelete.forEach(id => {
        const thumbItem = document.querySelector(`.page-item[data-id="${id}"]`);
        if (thumbItem) thumbItem.remove();
        
        const previewItem = document.querySelector(`.preview-wrapper[data-id="${id}"]`);
        if (previewItem) previewItem.remove();
    });
    
    // リストからの削除
    pageList = pageList.filter(p => !selectedPageIds.has(p.id));
    selectedPageIds.clear();
    lastSelectedPageId = null;
    
    if (pageList.length > 0) {
        // 最初のページを選択
        selectPage(pageList[0].id);
        if (currentViewMode === 'split') scrollToPage(pageList[0].id);
    } else {
        emptyState.style.display = 'block';
        dropZone.style.display = 'flex';
        pageLabel.textContent = 'ページを選択してください';
    }
}

// 並び順同期
function updatePageOrder() {
    const newOrder = Array.from(thumbnailContainer.querySelectorAll('.page-item'))
        .map(item => item.dataset.id);
    pageList = newOrder.map(id => pageList.find(p => p.id === id));
}

function syncPreviewOrder() {
    pageList.forEach(pageData => {
        const wrapper = previewList.querySelector(`.preview-wrapper[data-id="${pageData.id}"]`);
        if (wrapper) previewList.appendChild(wrapper);
    });
}

// 保存
savePdfBtn.addEventListener('click', async () => {
    if (pageList.length === 0) return;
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
        alert('保存に失敗しました。');
    } finally {
        savePdfBtn.disabled = false;
        savePdfBtn.textContent = '保存してダウンロード';
    }
});

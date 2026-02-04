// pdf.js のワーカー設定
pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';

const { PDFDocument, degrees } = PDFLib;

// 状態管理
let pageList = []; // { id, originalDoc, pageNumber, rotation, fileName, pdfjsDoc, isRendered }
let selectedPageIds = new Set();
let lastSelectedPageId = null;
let currentViewMode = 'split';

// 履歴管理 (Undo/Redo)
let undoStack = [];
let redoStack = [];
const MAX_HISTORY = 50;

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

// モーダル要素
const helpBtn = document.getElementById('help-btn');
const helpModal = document.getElementById('help-modal');
const closeModalBtn = document.getElementById('close-modal-btn');
const confirmModalBtn = document.getElementById('confirm-modal-btn');

// SortableJS の初期化
const sortable = new Sortable(thumbnailContainer, {
    animation: 150,
    ghostClass: 'sortable-ghost',
    draggable: '.page-item',
    onEnd: function() {
        pushHistory();
        updatePageOrder();
        syncPreviewOrder();
    }
});

// IntersectionObserver
let previewObserver = createObserver();
function createObserver() {
    return new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                const wrapper = entry.target;
                const pageId = wrapper.dataset.id;
                renderPageOnDemand(pageId, wrapper);
            }
        });
    }, { root: previewArea, rootMargin: '500px' });
}

// イベントリスナー
addPdfBtn.addEventListener('click', () => pdfUpload.click());
pdfUpload.addEventListener('change', (e) => handleFiles(e.target.files));
viewGridBtn.addEventListener('click', () => setViewMode('grid'));
viewSplitBtn.addEventListener('click', () => setViewMode('split'));

// ヘルプモーダル関連
helpBtn.addEventListener('click', () => showModal());
closeModalBtn.addEventListener('click', () => hideModal());
confirmModalBtn.addEventListener('click', () => hideModal());
helpModal.addEventListener('click', (e) => { if (e.target === helpModal) hideModal(); });

function showModal() { helpModal.style.display = 'flex'; }
function hideModal() { helpModal.style.display = 'none'; }

// ショートカットキー
document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

    if (e.key === 'Delete' || e.key === 'Backspace') {
        deleteSelectedPage();
    } else if (e.ctrlKey && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        rotateSelectedPage(90);
    } else if (e.ctrlKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        rotateSelectedPage(-90);
    } else if (e.ctrlKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
    } else if (e.ctrlKey && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
    } else if (e.key === '?' || (e.key === '/' && e.shiftKey)) {
        showModal();
    }
});

// ドラッグ＆ドロップ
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

previewArea.addEventListener('scroll', () => {
    if (currentViewMode !== 'split' || selectedPageIds.size > 1) return;
    updateHighlightOnScroll();
});

// 初期化
setViewMode('split');

// 履歴保存 (スナップショット)
function pushHistory() {
    const snapshot = pageList.map(p => ({ ...p }));
    undoStack.push(snapshot);
    if (undoStack.length > MAX_HISTORY) undoStack.shift();
    redoStack = [];
}

function undo() {
    if (undoStack.length === 0) return;
    redoStack.push(pageList.map(p => ({ ...p })));
    restoreState(undoStack.pop());
}

function redo() {
    if (redoStack.length === 0) return;
    undoStack.push(pageList.map(p => ({ ...p })));
    restoreState(redoStack.pop());
}

// 状態復元とUI再構築 (高速化版)
async function restoreState(state) {
    const thumbMap = new Map();
    document.querySelectorAll('.page-item').forEach(el => thumbMap.set(el.dataset.id, el));
    const previewMap = new Map();
    document.querySelectorAll('.preview-wrapper').forEach(el => previewMap.set(el.dataset.id, el));

    pageList = state;
    selectedPageIds.clear();
    lastSelectedPageId = null;

    thumbnailContainer.innerHTML = '';
    thumbnailContainer.appendChild(dropZone);
    previewList.innerHTML = '';
    
    previewObserver.disconnect();
    previewObserver = createObserver();

    if (pageList.length === 0) {
        dropZone.style.display = 'flex';
        emptyState.style.display = 'block';
        pageLabel.textContent = 'ページを選択してください';
        return;
    }

    dropZone.style.display = 'none';
    emptyState.style.display = 'none';

    for (let i = 0; i < pageList.length; i++) {
        const p = pageList[i];
        
        let thumbEl = thumbMap.get(p.id);
        if (thumbEl) {
            const canvas = thumbEl.querySelector('canvas');
            if (canvas) applyRotationToElement(canvas, p.rotation);
            const info = thumbEl.querySelector('.page-info');
            if (info) info.textContent = `P.${i + 1}`;
            thumbnailContainer.appendChild(thumbEl);
        } else {
            const page = await p.pdfjsDoc.getPage(p.pageNumber + 1);
            const viewport = page.getViewport({ scale: 0.3 });
            const canvas = document.createElement('canvas');
            const context = canvas.getContext('2d');
            canvas.height = viewport.height;
            canvas.width = viewport.width;
            await page.render({ canvasContext: context, viewport: viewport }).promise;
            applyRotationToElement(canvas, p.rotation);
            addThumbnailToUI(p.id, canvas, i + 1);
        }

        let previewEl = previewMap.get(p.id);
        if (previewEl) {
            const canvas = previewEl.querySelector('canvas');
            if (canvas) applyRotationToElement(canvas, p.rotation);
            previewList.appendChild(previewEl);
            previewObserver.observe(previewEl);
        } else {
            addPreviewPlaceholderToUI(p.id);
        }
    }

    if (pageList.length > 0) {
        selectPage(pageList[0].id);
        if (currentViewMode === 'split') scrollToPage(pageList[0].id);
    }
}

function setViewMode(mode) {
    currentViewMode = mode;
    appContainer.className = `app-container view-${mode}`;
    viewGridBtn.classList.toggle('active', mode === 'grid');
    viewSplitBtn.classList.toggle('active', mode === 'split');
}

async function handleFiles(files) {
    if (files.length === 0) return;
    pushHistory(); // 操作前に履歴を保存

    // 挿入位置の決定
    let insertIndex = pageList.length;
    if (selectedPageIds.size > 0) {
        // 最後に選択されたページの直後を取得
        const lastId = lastSelectedPageId || Array.from(selectedPageIds).pop();
        const idx = pageList.findIndex(p => p.id === lastId);
        if (idx !== -1) insertIndex = idx + 1;
    }

    const newPagesBatch = [];
    for (const file of files) {
        if (file.type !== 'application/pdf') continue;
        const pages = await loadPdfPages(file);
        newPagesBatch.push(...pages);
    }

    // 指定位置に一括挿入
    pageList.splice(insertIndex, 0, ...newPagesBatch);
    
    // UI更新 (高速化されたrestoreStateを利用)
    await restoreState(pageList.map(p => ({ ...p })));
    
    // 追加された最初のページを選択
    if (newPagesBatch.length > 0) {
        selectPage(newPagesBatch[0].id);
        if (currentViewMode === 'split') scrollToPage(newPagesBatch[0].id);
    }

    pdfUpload.value = '';
}

// PDF読み込み (ページデータの配列を返す)
async function loadPdfPages(file) {
    const arrayBuffer = await file.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({
        data: arrayBuffer,
        cMapUrl: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@2.16.105/cmaps/',
        cMapPacked: true,
    });
    const pdf = await loadingTask.promise;
    const pdfDoc = await PDFDocument.load(arrayBuffer);
    
    const pages = [];
    for (let i = 1; i <= pdf.numPages; i++) {
        const pageId = Math.random().toString(36).substr(2, 9);
        pages.push({
            id: pageId,
            originalDoc: pdfDoc,
            pdfjsDoc: pdf,
            pageNumber: i - 1,
            rotation: 0,
            fileName: file.name,
            isRendered: false
        });
    }
    return pages;
}

function addThumbnailToUI(id, canvas, pageNum) {
    const item = document.createElement('div');
    item.className = 'page-item';
    item.dataset.id = id;
    item.onclick = (e) => {
        selectPage(id, e.ctrlKey, e.shiftKey);
        if (currentViewMode === 'split') scrollToPage(id);
    };
    item.innerHTML = `<div class="thumbnail-wrapper"></div><div class="page-info">P.${pageNum}</div>`;
    item.querySelector('.thumbnail-wrapper').appendChild(canvas);
    thumbnailContainer.appendChild(item);
}

function addPreviewPlaceholderToUI(id) {
    const wrapper = document.createElement('div');
    wrapper.className = 'preview-wrapper';
    wrapper.dataset.id = id;
    previewList.appendChild(wrapper);
    previewObserver.observe(wrapper);
}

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

function selectPage(id, isCtrl = false, isShift = false) {
    if (isShift && lastSelectedPageId) {
        const allIds = pageList.map(p => p.id);
        const startIdx = allIds.indexOf(lastSelectedPageId);
        const endIdx = allIds.indexOf(id);
        const [min, max] = startIdx < endIdx ? [startIdx, endIdx] : [endIdx, startIdx];
        if (!isCtrl) selectedPageIds.clear();
        for (let i = min; i <= max; i++) selectedPageIds.add(allIds[i]);
    } else if (isCtrl) {
        if (selectedPageIds.has(id)) selectedPageIds.delete(id);
        else selectedPageIds.add(id);
        lastSelectedPageId = id;
    } else {
        selectedPageIds.clear();
        selectedPageIds.add(id);
        lastSelectedPageId = id;
    }
    updateSelectionUI();
}

function updateSelectionUI() {
    document.querySelectorAll('.page-item').forEach(item => {
        item.classList.toggle('selected', selectedPageIds.has(item.dataset.id));
    });
    if (selectedPageIds.size === 1) {
        const id = Array.from(selectedPageIds)[0];
        const pageData = pageList.find(p => p.id === id);
        if (pageData) pageLabel.textContent = `${pageData.fileName} - ページ ${pageData.pageNumber + 1}`;
    } else if (selectedPageIds.size > 1) {
        pageLabel.textContent = `${selectedPageIds.size} ページを選択中`;
    } else {
        pageLabel.textContent = 'ページを選択してください';
    }
}

function scrollToPage(id) {
    const wrapper = previewList.querySelector(`.preview-wrapper[data-id="${id}"]`);
    if (wrapper) wrapper.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function updateHighlightOnScroll() {
    const wrappers = Array.from(previewList.querySelectorAll('.preview-wrapper'));
    if (wrappers.length === 0) return;
    const areaRect = previewArea.getBoundingClientRect();
    const areaCenter = areaRect.top + areaRect.height / 2;
    let closestId = null, minDiff = Infinity;
    wrappers.forEach(wrapper => {
        const rect = wrapper.getBoundingClientRect();
        const center = rect.top + rect.height / 2;
        const diff = Math.abs(center - areaCenter);
        if (diff < minDiff) { minDiff = diff; closestId = wrapper.dataset.id; }
    });
    if (closestId && !selectedPageIds.has(closestId)) {
        selectedPageIds.clear(); selectedPageIds.add(closestId);
        lastSelectedPageId = closestId; updateSelectionUI();
    }
}

function applyRotationToElement(el, rotation) {
    el.classList.remove('rotate-90', 'rotate-180', 'rotate-270');
    if (rotation !== 0) el.classList.add(`rotate-${rotation}`);
}

window.rotateSelectedPage = function(angle) {
    if (selectedPageIds.size === 0) return;
    pushHistory();
    selectedPageIds.forEach(id => {
        const pageData = pageList.find(p => p.id === id);
        if (pageData) {
            pageData.rotation = (pageData.rotation + angle + 360) % 360;
            const thumbCanvas = document.querySelector(`.page-item[data-id="${id}"] canvas`);
            if (thumbCanvas) applyRotationToElement(thumbCanvas, pageData.rotation);
            const previewCanvas = previewList.querySelector(`.preview-wrapper[data-id="${id}"] canvas`);
            if (previewCanvas) applyRotationToElement(previewCanvas, pageData.rotation);
        }
    });
};

window.deleteSelectedPage = function() {
    if (selectedPageIds.size === 0) return;
    pushHistory();
    const idsToDelete = Array.from(selectedPageIds);
    idsToDelete.forEach(id => {
        const thumbItem = document.querySelector(`.page-item[data-id="${id}"]`);
        if (thumbItem) thumbItem.remove();
        const previewItem = document.querySelector(`.preview-wrapper[data-id="${id}"]`);
        if (previewItem) previewItem.remove();
    });
    pageList = pageList.filter(p => !selectedPageIds.has(p.id));
    selectedPageIds.clear();
    lastSelectedPageId = null;
    if (pageList.length > 0) {
        selectPage(pageList[0].id);
        if (currentViewMode === 'split') scrollToPage(pageList[0].id);
    } else {
        emptyState.style.display = 'block'; dropZone.style.display = 'flex';
        pageLabel.textContent = 'ページを選択してください';
    }
}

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
        a.href = url; a.download = 'edited_pdf.pdf'; a.click();
        URL.revokeObjectURL(url);
    } catch (err) { console.error(err); alert('保存に失敗しました。'); }
    finally { savePdfBtn.disabled = false; savePdfBtn.textContent = '保存してダウンロード'; }
});

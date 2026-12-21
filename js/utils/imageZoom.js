/**
 * ImageZoomViewer — Controlador reutilizável de zoom, pan e rotação para modais de imagem.
 *
 * Sem dependências externas.
 * Interações suportadas:
 *  - Scroll do mouse (wheel): zoom suave ancorado no cursor (1x a 5x)
 *  - Arrastar (pointerdown/move/up): pan com clamping quando zoom > 1x
 *  - Duplo clique (dblclick): alterna 1x <-> 2.5x no ponto clicado
 *  - Pinça (touch 2 dedos) e arraste (touch 1 dedo)
 *  - Atalhos de teclado: +, =, -, 0 (reset), r (rotacionar 90°)
 *  - Barra de controles flutuante opcional: − | 100% | + | ↻
 */
(function () {
    if (window.ImageZoomViewer && window.ImageZoomViewer.__initialized) return;

    const MIN_SCALE = 1;
    const MAX_SCALE = 5;
    const STEP_SCALE = 0.25;
    const DOUBLE_CLICK_SCALE = 2.5;

    function clamp(val, min, max) {
        return Math.min(max, Math.max(min, val));
    }

    function attach(viewportEl, imgEl, options = {}) {
        if (!viewportEl || !imgEl) return null;

        // Evita múltiplas instâncias no mesmo par
        if (viewportEl._imageZoomController) {
            return viewportEl._imageZoomController;
        }

        const showToolbar = options.showToolbar !== false;
        const minScale = typeof options.minScale === 'number' ? options.minScale : MIN_SCALE;
        const maxScale = typeof options.maxScale === 'number' ? options.maxScale : MAX_SCALE;
        const doubleClickScale = typeof options.doubleClickScale === 'number' ? options.doubleClickScale : DOUBLE_CLICK_SCALE;

        let scale = 1;
        let tx = 0;
        let ty = 0;
        let rotation = 0;

        let isDragging = false;
        let dragStartX = 0;
        let dragStartY = 0;
        let dragStartTx = 0;
        let dragStartTy = 0;

        let activePointers = new Map();
        let initialPinchDist = 0;
        let initialPinchScale = 1;

        // Garante estilo adequado no viewport e imagem
        viewportEl.classList.add('overflow-hidden', 'select-none');
        viewportEl.style.touchAction = 'none';
        imgEl.setAttribute('draggable', 'false');
        imgEl.style.transformOrigin = 'center center';
        imgEl.style.willChange = 'transform';

        // Barra de controles flutuante
        let toolbarEl = null;
        let labelEl = null;
        let btnOut = null;
        let btnIn = null;
        let btnReset = null;
        let btnRotate = null;

        function updateCursor() {
            if (isDragging) {
                imgEl.style.cursor = 'grabbing';
                viewportEl.style.cursor = 'grabbing';
            } else if (scale > 1) {
                imgEl.style.cursor = 'grab';
                viewportEl.style.cursor = 'grab';
            } else {
                imgEl.style.cursor = 'zoom-in';
                viewportEl.style.cursor = '';
            }
        }

        function clampTranslation() {
            if (scale <= 1) {
                tx = 0;
                ty = 0;
                return;
            }
            const rect = viewportEl.getBoundingClientRect();
            const isRotated = rotation % 180 !== 0;
            const imgW = imgEl.offsetWidth || rect.width || 0;
            const imgH = imgEl.offsetHeight || rect.height || 0;
            const effW = isRotated ? imgH : imgW;
            const effH = isRotated ? imgW : imgH;

            const maxTx = Math.max(0, (effW * scale - rect.width) / 2);
            const maxTy = Math.max(0, (effH * scale - rect.height) / 2);

            tx = clamp(tx, -maxTx, maxTx);
            ty = clamp(ty, -maxTy, maxTy);
        }

        function applyTransform(animate = false) {
            clampTranslation();
            imgEl.style.transition = animate ? 'transform 0.18s cubic-bezier(0.22, 1, 0.36, 1)' : 'none';
            imgEl.style.transform = `translate3d(${tx}px, ${ty}px, 0) scale(${scale}) rotate(${rotation}deg)`;

            if (labelEl) {
                labelEl.textContent = `${Math.round(scale * 100)}%`;
            }
            if (btnOut) btnOut.disabled = scale <= minScale + 0.001;
            if (btnIn) btnIn.disabled = scale >= maxScale - 0.001;

            updateCursor();
        }

        function setZoom(nextScale, focusClientX, focusClientY, animate = false) {
            const clamped = clamp(nextScale, minScale, maxScale);
            if (clamped <= 1) {
                scale = 1;
                tx = 0;
                ty = 0;
                applyTransform(animate);
                return;
            }

            if (typeof focusClientX === 'number' && typeof focusClientY === 'number') {
                const rect = viewportEl.getBoundingClientRect();
                const cx = rect.left + rect.width / 2;
                const cy = rect.top + rect.height / 2;
                const dx = focusClientX - cx;
                const dy = focusClientY - cy;
                const ratio = clamped / scale;
                tx = dx - (dx - tx) * ratio;
                ty = dy - (dy - ty) * ratio;
            }

            scale = clamped;
            applyTransform(animate);
        }

        function zoomIn(step = STEP_SCALE) {
            setZoom(scale + step, undefined, undefined, true);
        }

        function zoomOut(step = STEP_SCALE) {
            setZoom(scale - step, undefined, undefined, true);
        }

        function rotate() {
            rotation = (rotation + 90) % 360;
            applyTransform(true);
        }

        function reset(animate = false) {
            scale = 1;
            tx = 0;
            ty = 0;
            rotation = 0;
            applyTransform(animate);
        }

        // Toolbar UI
        if (showToolbar) {
            toolbarEl = document.createElement('div');
            toolbarEl.setAttribute('data-zoom-toolbar', 'true');
            toolbarEl.className = 'absolute bottom-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 px-2 py-1 rounded-full bg-slate-950/80 backdrop-blur-md border border-white/15 shadow-xl text-white select-none';
            toolbarEl.innerHTML = `
                <button type="button" data-zoom-action="out" title="Diminuir zoom (-)" class="w-7 h-7 rounded-full hover:bg-white/15 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center transition-colors cursor-pointer">
                    <span class="material-symbols-outlined text-[18px]">remove</span>
                </button>
                <button type="button" data-zoom-action="reset" title="Resetar zoom (0)" class="px-2 h-7 rounded-full hover:bg-white/15 text-[11px] font-mono font-bold min-w-[46px] text-center transition-colors cursor-pointer">100%</button>
                <button type="button" data-zoom-action="in" title="Aumentar zoom (+)" class="w-7 h-7 rounded-full hover:bg-white/15 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center transition-colors cursor-pointer">
                    <span class="material-symbols-outlined text-[18px]">add</span>
                </button>
                <span class="w-px h-4 bg-white/20 mx-0.5"></span>
                <button type="button" data-zoom-action="rotate" title="Rotacionar 90° (R)" class="w-7 h-7 rounded-full hover:bg-white/15 flex items-center justify-center transition-colors cursor-pointer">
                    <span class="material-symbols-outlined text-[17px]">rotate_right</span>
                </button>
            `;
            toolbarEl.addEventListener('click', (e) => e.stopPropagation());
            toolbarEl.addEventListener('dblclick', (e) => e.stopPropagation());
            toolbarEl.addEventListener('pointerdown', (e) => e.stopPropagation());

            btnOut = toolbarEl.querySelector('[data-zoom-action="out"]');
            btnReset = toolbarEl.querySelector('[data-zoom-action="reset"]');
            btnIn = toolbarEl.querySelector('[data-zoom-action="in"]');
            btnRotate = toolbarEl.querySelector('[data-zoom-action="rotate"]');
            labelEl = btnReset;

            btnOut.addEventListener('click', () => zoomOut());
            btnIn.addEventListener('click', () => zoomIn());
            btnReset.addEventListener('click', () => reset(true));
            btnRotate.addEventListener('click', () => rotate());

            viewportEl.appendChild(toolbarEl);
        }

        // Eventos do mouse / wheel
        function onWheel(e) {
            e.preventDefault();
            e.stopPropagation();
            const delta = e.deltaY < 0 ? STEP_SCALE : -STEP_SCALE;
            setZoom(scale + delta, e.clientX, e.clientY, false);
        }

        function onDblClick(e) {
            if (e.target.closest('[data-zoom-toolbar]') || e.target.closest('button')) return;
            e.preventDefault();
            e.stopPropagation();
            if (scale > 1.05) {
                reset(true);
            } else {
                setZoom(doubleClickScale, e.clientX, e.clientY, true);
            }
        }

        function getPinchDistance() {
            const pts = Array.from(activePointers.values());
            if (pts.length < 2) return 0;
            const dx = pts[0].x - pts[1].x;
            const dy = pts[0].y - pts[1].y;
            return Math.hypot(dx, dy);
        }

        function getPinchCenter() {
            const pts = Array.from(activePointers.values());
            if (pts.length < 2) return { x: 0, y: 0 };
            return {
                x: (pts[0].x + pts[1].x) / 2,
                y: (pts[0].y + pts[1].y) / 2
            };
        }

        function onPointerDown(e) {
            if (e.target.closest('[data-zoom-toolbar]') || e.target.closest('button')) return;
            if (e.pointerType === 'mouse' && e.button !== 0) return;

            activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

            if (activePointers.size === 2) {
                isDragging = false;
                initialPinchDist = getPinchDistance();
                initialPinchScale = scale;
                return;
            }

            if (activePointers.size === 1 && scale > 1) {
                isDragging = true;
                dragStartX = e.clientX;
                dragStartY = e.clientY;
                dragStartTx = tx;
                dragStartTy = ty;
                if (typeof viewportEl.setPointerCapture === 'function') {
                    try { viewportEl.setPointerCapture(e.pointerId); } catch (_) {}
                }
                updateCursor();
            }
        }

        function onPointerMove(e) {
            if (!activePointers.has(e.pointerId)) return;
            activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

            if (activePointers.size === 2 && initialPinchDist > 0) {
                const dist = getPinchDistance();
                const center = getPinchCenter();
                const next = initialPinchScale * (dist / initialPinchDist);
                setZoom(next, center.x, center.y, false);
                return;
            }

            if (isDragging && activePointers.size === 1) {
                tx = dragStartTx + (e.clientX - dragStartX);
                ty = dragStartTy + (e.clientY - dragStartY);
                applyTransform(false);
            }
        }

        function onPointerUp(e) {
            activePointers.delete(e.pointerId);
            if (activePointers.size < 2) {
                initialPinchDist = 0;
            }
            if (activePointers.size === 0 && isDragging) {
                isDragging = false;
                if (typeof viewportEl.releasePointerCapture === 'function') {
                    try { viewportEl.releasePointerCapture(e.pointerId); } catch (_) {}
                }
                updateCursor();
            }
        }

        function isOwnerModalTop() {
            const modalRoot = viewportEl.closest('[id]');
            if (!modalRoot) return false;
            const modalOverlay = viewportEl.closest('.fixed.inset-0') || modalRoot;
            if (modalOverlay.classList.contains('hidden')) return false;
            if (window.ModalStackManager && typeof window.ModalStackManager.getStack === 'function') {
                const stack = window.ModalStackManager.getStack();
                if (stack.length > 0 && stack[stack.length - 1] !== modalOverlay) {
                    return false;
                }
            }
            return true;
        }

        function onKeydown(e) {
            if (!isOwnerModalTop()) return;
            const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : '';
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

            if (e.key === '+' || e.key === '=') {
                e.preventDefault();
                zoomIn();
            } else if (e.key === '-') {
                e.preventDefault();
                zoomOut();
            } else if (e.key === '0') {
                e.preventDefault();
                reset(true);
            } else if (e.key === 'r' || e.key === 'R') {
                e.preventDefault();
                rotate();
            }
        }

        viewportEl.addEventListener('wheel', onWheel, { passive: false });
        viewportEl.addEventListener('dblclick', onDblClick);
        viewportEl.addEventListener('pointerdown', onPointerDown);
        window.addEventListener('pointermove', onPointerMove);
        window.addEventListener('pointerup', onPointerUp);
        window.addEventListener('pointercancel', onPointerUp);
        window.addEventListener('keydown', onKeydown);

        // Reset inicial
        applyTransform(false);

        const controller = {
            zoomIn,
            zoomOut,
            rotate,
            reset,
            setZoom,
            getState() {
                return { scale, tx, ty, rotation };
            },
            destroy() {
                viewportEl.removeEventListener('wheel', onWheel);
                viewportEl.removeEventListener('dblclick', onDblClick);
                viewportEl.removeEventListener('pointerdown', onPointerDown);
                window.removeEventListener('pointermove', onPointerMove);
                window.removeEventListener('pointerup', onPointerUp);
                window.removeEventListener('pointercancel', onPointerUp);
                window.removeEventListener('keydown', onKeydown);
                if (toolbarEl && toolbarEl.parentNode) {
                    toolbarEl.parentNode.removeChild(toolbarEl);
                }
                reset(false);
                delete viewportEl._imageZoomController;
            }
        };

        viewportEl._imageZoomController = controller;
        return controller;
    }

    window.ImageZoomViewer = {
        __initialized: true,
        MIN_SCALE,
        MAX_SCALE,
        STEP_SCALE,
        DOUBLE_CLICK_SCALE,
        attach
    };
})();

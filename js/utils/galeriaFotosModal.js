(function () {
    let galeriaFotosAtualList = [];
    let galeriaFotosIndexAtual = 0;
    let galeriaZoomCtrl = null;
    let galeriaFullscreen = false;

    function ensureGaleriaModalDOM() {
        let elModal = document.getElementById('modalGaleriaFotosCloudinary');
        if (elModal) {
            if (elModal.parentElement !== document.body) {
                document.body.appendChild(elModal);
            }
            attachZoomIfReady();
            return elModal;
        }
        const wrapper = document.createElement('div');
        wrapper.innerHTML = `
<div id="modalGaleriaFotosCloudinary" onclick="if (event.target === this) window.fecharGaleriaFotosModal()" class="fixed inset-0 bg-black/85 backdrop-blur-md z-[120000] hidden flex-col items-center justify-center p-4 transition-all duration-300">
    <div id="galeriaModalCard" class="relative w-full max-w-4xl max-h-[90vh] flex flex-col bg-slate-900 rounded-2xl overflow-hidden border border-slate-700/60 shadow-2xl transition-all duration-200">
        <!-- Header -->
        <div class="flex items-center justify-between px-5 py-3.5 bg-slate-950/80 border-b border-slate-800 text-white shrink-0">
            <div class="flex items-center gap-2.5 min-w-0">
                <span class="material-symbols-outlined text-amber-400 text-xl shrink-0">photo_camera</span>
                <div class="min-w-0">
                    <h3 id="galeriaModalProtocolo" class="text-sm font-bold text-white leading-tight truncate">Fotos da OS #---</h3>
                    <p id="galeriaModalTituloFoto" class="text-[11px] text-slate-400 font-medium truncate">Estágio / Ponto</p>
                </div>
            </div>
            <div class="flex items-center gap-2 shrink-0">
                <span id="galeriaModalCounter" class="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-800 text-slate-300 border border-slate-700">1 / 1</span>
                <a id="galeriaModalLinkCloudinary" href="#" target="_blank" rel="noopener noreferrer" class="text-slate-400 hover:text-white transition-colors p-1.5 rounded-lg hover:bg-slate-800 flex items-center justify-center" title="Abrir imagem original em nova aba">
                    <span class="material-symbols-outlined text-[20px]">open_in_new</span>
                </a>
                <button type="button" id="btnGaleriaFullscreen" onclick="window.toggleGaleriaFullscreen()" class="text-slate-400 hover:text-white transition-colors p-1.5 rounded-lg hover:bg-slate-800 cursor-pointer flex items-center justify-center" title="Expandir / Tela cheia">
                    <span id="iconGaleriaFullscreen" class="material-symbols-outlined text-[20px]">open_in_full</span>
                </button>
                <button type="button" data-modal-close onclick="window.fecharGaleriaFotosModal()" class="text-slate-400 hover:text-white transition-colors p-1.5 rounded-lg hover:bg-slate-800 cursor-pointer flex items-center justify-center" title="Fechar (Esc)">
                    <span class="material-symbols-outlined text-2xl">close</span>
                </button>
            </div>
        </div>

        <!-- Canvas Principal -->
        <div id="galeriaModalViewport" class="relative flex-1 flex items-center justify-center p-4 bg-slate-950/90 min-h-[350px] max-h-[70vh] overflow-hidden select-none">
            <button type="button" id="btnGaleriaPrev" onclick="window.navegarGaleriaFotos(-1)" class="absolute left-4 z-20 w-10 h-10 rounded-full bg-black/60 text-white hover:bg-black/90 hover:scale-110 border border-white/20 transition-all flex items-center justify-center cursor-pointer">
                <span class="material-symbols-outlined text-2xl">chevron_left</span>
            </button>

            <img id="galeriaModalImgPrincipal" src="" alt="Evidência Cloudinary" draggable="false" class="max-w-full max-h-[65vh] object-contain rounded-lg shadow-2xl select-none" />

            <button type="button" id="btnGaleriaNext" onclick="window.navegarGaleriaFotos(1)" class="absolute right-4 z-20 w-10 h-10 rounded-full bg-black/60 text-white hover:bg-black/90 hover:scale-110 border border-white/20 transition-all flex items-center justify-center cursor-pointer">
                <span class="material-symbols-outlined text-2xl">chevron_right</span>
            </button>
        </div>

        <!-- Thumbnails Strip -->
        <div id="galeriaModalThumbnailsStrip" class="flex items-center gap-2 px-4 py-3 bg-slate-950/95 border-t border-slate-800 overflow-x-auto shrink-0">
            <!-- Thumbnails geradas via JS -->
        </div>
    </div>
</div>`.trim();
        elModal = wrapper.firstElementChild;
        document.body.appendChild(elModal);
        attachZoomIfReady();
        return elModal;
    }

    function attachZoomIfReady() {
        if (!window.ImageZoomViewer) return;
        const viewportEl = document.getElementById('galeriaModalViewport');
        const imgEl = document.getElementById('galeriaModalImgPrincipal');
        if (!viewportEl || !imgEl) return;
        galeriaZoomCtrl = window.ImageZoomViewer.attach(viewportEl, imgEl, { showToolbar: true });
    }

    function applyFullscreenState(enable) {
        galeriaFullscreen = !!enable;
        const modal = document.getElementById('modalGaleriaFotosCloudinary');
        const card = document.getElementById('galeriaModalCard');
        const viewport = document.getElementById('galeriaModalViewport');
        const img = document.getElementById('galeriaModalImgPrincipal');
        const icon = document.getElementById('iconGaleriaFullscreen');

        if (modal) {
            modal.classList.toggle('p-0', galeriaFullscreen);
            modal.classList.toggle('p-4', !galeriaFullscreen);
        }
        if (card) {
            if (galeriaFullscreen) {
                card.classList.remove('max-w-4xl', 'max-h-[90vh]', 'rounded-2xl', 'border');
                card.classList.add('w-screen', 'h-screen', 'max-w-none', 'max-h-none', 'rounded-none', 'border-0');
            } else {
                card.classList.remove('w-screen', 'h-screen', 'max-w-none', 'max-h-none', 'rounded-none', 'border-0');
                card.classList.add('max-w-4xl', 'max-h-[90vh]', 'rounded-2xl', 'border');
            }
        }
        if (viewport) {
            viewport.classList.toggle('max-h-[70vh]', !galeriaFullscreen);
            viewport.classList.toggle('max-h-none', galeriaFullscreen);
        }
        if (img) {
            img.classList.toggle('max-h-[65vh]', !galeriaFullscreen);
            img.classList.toggle('max-h-[calc(100vh-140px)]', galeriaFullscreen);
        }
        if (icon) {
            icon.textContent = galeriaFullscreen ? 'close_fullscreen' : 'open_in_full';
        }
        if (galeriaZoomCtrl) {
            galeriaZoomCtrl.reset(true);
        }
    }

    window.toggleGaleriaFullscreen = function () {
        applyFullscreenState(!galeriaFullscreen);
    };

    function normalizePhotosList(rawList) {
        if (!Array.isArray(rawList)) return [];
        return rawList
            .map((item, idx) => {
                if (!item) return null;
                if (typeof item === 'string') {
                    return { url: item, titulo: `Evidência Fotográfica ${idx + 1}` };
                }
                if (item.url) {
                    return {
                        url: item.url,
                        titulo: item.titulo || `Evidência Fotográfica ${idx + 1}`
                    };
                }
                return null;
            })
            .filter(Boolean);
    }

    function findOSByProtocolo(protocolo) {
        const cleanProt = String(protocolo || '').replace(/^#/, '').trim().toUpperCase();
        if (!cleanProt) return null;

        const matchesProt = (o) => {
            if (!o) return false;
            const p = String(o.protocolo || '').replace(/^#/, '').trim().toUpperCase();
            const id = String(o.id || '').replace(/^#/, '').trim().toUpperCase();
            return p === cleanProt || id === cleanProt;
        };

        let fallbackFound = null;

        // 1. Prioriza o item enriquecido atualmente aberto no modal de detalhes
        if (window._ultimoItemDetalhesOS && matchesProt(window._ultimoItemDetalhesOS)) {
            const candidate = window._ultimoItemDetalhesOS._originalModel || window._ultimoItemDetalhesOS;
            if (extractPhotosFromOS(candidate).length > 0) return candidate;
            fallbackFound = candidate;
        }

        const sources = [
            window.auditoriaController && window.auditoriaController.completedPagination && window.auditoriaController.completedPagination.items,
            window.auditoriaController && window.auditoriaController.chamadosList,
            window.painelController && window.painelController.chamadosList,
            window.medicaoController && window.medicaoController.chamadosList,
            window.relatorioController && window.relatorioController.chamadosList,
            window.chamadosListCache,
            window.dadosOSsAbertasCache
        ];

        for (const list of sources) {
            if (!Array.isArray(list) || list.length === 0) continue;
            const found = list.find(matchesProt);
            if (found) {
                const candidate = found._originalModel || found;
                if (extractPhotosFromOS(candidate).length > 0) return candidate;
                if (!fallbackFound) fallbackFound = candidate;
            }
        }
        return fallbackFound;
    }

    function extractPhotosFromOS(osObj) {
        if (!osObj) return [];
        if (typeof window.obterFotosEvidenciasOS === 'function') {
            const extra = window.obterFotosEvidenciasOS(osObj);
            if (Array.isArray(extra) && extra.length > 0) return normalizePhotosList(extra);
        }
        if (Array.isArray(osObj.fotosEvidencias) && osObj.fotosEvidencias.length > 0) {
            return normalizePhotosList(osObj.fotosEvidencias);
        }
        if (Array.isArray(osObj.fotos) && osObj.fotos.length > 0) {
            return normalizePhotosList(osObj.fotos);
        }
        return [];
    }

    function renderizarFotoModalAtual() {
        if (!galeriaFotosAtualList || galeriaFotosAtualList.length === 0) return;

        if (galeriaFotosIndexAtual < 0) galeriaFotosIndexAtual = 0;
        if (galeriaFotosIndexAtual >= galeriaFotosAtualList.length) {
            galeriaFotosIndexAtual = galeriaFotosAtualList.length - 1;
        }

        const foto = galeriaFotosAtualList[galeriaFotosIndexAtual];

        const imgEl = document.getElementById('galeriaModalImgPrincipal');
        const tituloEl = document.getElementById('galeriaModalTituloFoto');
        const counterEl = document.getElementById('galeriaModalCounter');
        const linkCloudinaryEl = document.getElementById('galeriaModalLinkCloudinary');
        const stripEl = document.getElementById('galeriaModalThumbnailsStrip');

        if (imgEl) imgEl.src = foto.url;
        if (galeriaZoomCtrl) galeriaZoomCtrl.reset(false);
        if (tituloEl) tituloEl.innerText = foto.titulo || `Evidência Fotográfica ${galeriaFotosIndexAtual + 1}`;
        if (counterEl) counterEl.innerText = `${galeriaFotosIndexAtual + 1} / ${galeriaFotosAtualList.length}`;
        if (linkCloudinaryEl) linkCloudinaryEl.href = foto.url;

        if (stripEl) {
            stripEl.innerHTML = '';
            galeriaFotosAtualList.forEach((f, idx) => {
                const isSelected = idx === galeriaFotosIndexAtual;
                const thumbDiv = document.createElement('div');
                thumbDiv.className = `w-14 h-10 rounded-lg overflow-hidden border-2 cursor-pointer transition-all flex-shrink-0 ${
                    isSelected
                        ? 'border-amber-400 scale-105 shadow-md'
                        : 'border-slate-700 opacity-60 hover:opacity-100'
                }`;
                thumbDiv.onclick = (e) => {
                    e.stopPropagation();
                    galeriaFotosIndexAtual = idx;
                    renderizarFotoModalAtual();
                };
                thumbDiv.innerHTML = `<img src="${f.url}" class="w-full h-full object-cover" alt="Thumb ${idx + 1}" />`;
                stripEl.appendChild(thumbDiv);
            });
        }

        const btnPrev = document.getElementById('btnGaleriaPrev');
        const btnNext = document.getElementById('btnGaleriaNext');
        if (btnPrev && btnNext) {
            btnPrev.onclick = () => window.navegarGaleriaFotos(-1);
            btnNext.onclick = () => window.navegarGaleriaFotos(1);
            if (galeriaFotosAtualList.length <= 1) {
                btnPrev.style.display = 'none';
                btnNext.style.display = 'none';
            } else {
                btnPrev.style.display = 'flex';
                btnNext.style.display = 'flex';
            }
        }
    }

    window.abrirGaleriaFotosModal = function (protocoloOuLista, indexInicial, tituloOpcional) {
        const elModal = ensureGaleriaModalDOM();
        if (!elModal) return;

        let listFotos = [];
        let titleProt = tituloOpcional || 'Fotos da OS';

        if (Array.isArray(protocoloOuLista)) {
            listFotos = normalizePhotosList(protocoloOuLista);
            if (!tituloOpcional) titleProt = 'Evidência Fotográfica';
        } else {
            const osObj = findOSByProtocolo(protocoloOuLista);
            if (osObj) {
                listFotos = extractPhotosFromOS(osObj);
                if (!tituloOpcional) titleProt = `Fotos da OS #${osObj.protocolo || protocoloOuLista}`;
            }
        }

        if (!listFotos || listFotos.length === 0) {
            if (typeof window.showAlertModal === 'function') {
                window.showAlertModal('Nenhuma foto de evidência disponível para esta Ordem de Serviço.');
            }
            return;
        }

        galeriaFotosAtualList = listFotos;
        galeriaFotosIndexAtual = (typeof indexInicial === 'number' && indexInicial >= 0) ? indexInicial : 0;

        const elProt = document.getElementById('galeriaModalProtocolo');
        if (elProt) elProt.innerText = titleProt;

        attachZoomIfReady();
        renderizarFotoModalAtual();

        elModal.classList.remove('hidden');
        elModal.classList.add('flex');

        if (window.ModalStackManager && typeof window.ModalStackManager.bringToFront === 'function') {
            window.ModalStackManager.bringToFront(elModal);
        } else {
            elModal.style.setProperty('z-index', '120000', 'important');
        }
    };

    window.renderizarFotoModalAtual = renderizarFotoModalAtual;

    window.navegarGaleriaFotos = function (delta) {
        if (!galeriaFotosAtualList || galeriaFotosAtualList.length <= 1) return;
        galeriaFotosIndexAtual = (galeriaFotosIndexAtual + delta + galeriaFotosAtualList.length) % galeriaFotosAtualList.length;
        renderizarFotoModalAtual();
    };

    window.fecharGaleriaFotosModal = function () {
        const elModal = document.getElementById('modalGaleriaFotosCloudinary');
        if (elModal) {
            elModal.classList.add('hidden');
            elModal.classList.remove('flex');
        }
        if (galeriaZoomCtrl) galeriaZoomCtrl.reset(false);
        if (galeriaFullscreen) applyFullscreenState(false);
    };

    // Navegação por setas (Escape é tratado centralmente pelo ModalStackManager)
    document.addEventListener('keydown', (e) => {
        const modalGaleria = document.getElementById('modalGaleriaFotosCloudinary');
        if (!modalGaleria || modalGaleria.classList.contains('hidden')) return;
        if (e.key === 'ArrowLeft') window.navegarGaleriaFotos(-1);
        if (e.key === 'ArrowRight') window.navegarGaleriaFotos(1);
    });

    window.__galeriaFotosModalReady = true;
})();

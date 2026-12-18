(function () {
    let galeriaFotosAtualList = [];
    let galeriaFotosIndexAtual = 0;

    function ensureGaleriaModalDOM() {
        if (document.getElementById('modalGaleriaFotosCloudinary')) return;
        const wrapper = document.createElement('div');
        wrapper.innerHTML = `
<div id="modalGaleriaFotosCloudinary" onclick="if (event.target === this) window.fecharGaleriaFotosModal()" class="fixed inset-0 bg-black/85 backdrop-blur-md z-[70000] hidden flex-col items-center justify-center p-4 transition-all duration-300">
    <div class="relative w-full max-w-4xl max-h-[90vh] flex flex-col bg-slate-900 rounded-2xl overflow-hidden border border-slate-700/60 shadow-2xl">
        <!-- Header -->
        <div class="flex items-center justify-between px-5 py-3.5 bg-slate-950/80 border-b border-slate-800 text-white">
            <div class="flex items-center gap-2.5">
                <span class="material-symbols-outlined text-amber-400 text-xl">photo_camera</span>
                <div>
                    <h3 id="galeriaModalProtocolo" class="text-sm font-bold text-white leading-tight">Fotos da OS #---</h3>
                    <p id="galeriaModalTituloFoto" class="text-[11px] text-slate-400 font-medium">Estágio / Ponto</p>
                </div>
            </div>
            <div class="flex items-center gap-3">
                <span id="galeriaModalCounter" class="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-800 text-slate-300 border border-slate-700">1 / 1</span>
                <button type="button" onclick="window.fecharGaleriaFotosModal()" class="text-slate-400 hover:text-white transition-colors p-1 rounded-lg hover:bg-slate-800 cursor-pointer">
                    <span class="material-symbols-outlined text-2xl">close</span>
                </button>
            </div>
        </div>

        <!-- Canvas Principal -->
        <div class="relative flex-1 flex items-center justify-center p-4 bg-slate-950/90 min-h-[350px] max-h-[70vh] select-none">
            <button type="button" id="btnGaleriaPrev" onclick="window.navegarGaleriaFotos(-1)" class="absolute left-4 z-10 w-10 h-10 rounded-full bg-black/60 text-white hover:bg-black/90 hover:scale-110 border border-white/20 transition-all flex items-center justify-center cursor-pointer">
                <span class="material-symbols-outlined text-2xl">chevron_left</span>
            </button>

            <img id="galeriaModalImgPrincipal" src="" alt="Evidência Cloudinary" class="max-w-full max-h-[65vh] object-contain rounded-lg shadow-2xl transition-opacity duration-200" />

            <button type="button" id="btnGaleriaNext" onclick="window.navegarGaleriaFotos(1)" class="absolute right-4 z-10 w-10 h-10 rounded-full bg-black/60 text-white hover:bg-black/90 hover:scale-110 border border-white/20 transition-all flex items-center justify-center cursor-pointer">
                <span class="material-symbols-outlined text-2xl">chevron_right</span>
            </button>
        </div>

        <!-- Thumbnails Strip -->
        <div id="galeriaModalThumbnailsStrip" class="flex items-center gap-2 px-4 py-3 bg-slate-950/95 border-t border-slate-800 overflow-x-auto">
            <!-- Thumbnails geradas via JS -->
        </div>
    </div>
</div>`.trim();
        document.body.appendChild(wrapper.firstElementChild);
    }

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

    window.abrirGaleriaFotosModal = function (protocoloOuLista, indexInicial, tituloOpcional) {
        ensureGaleriaModalDOM();

        let listFotos = [];
        let titleProt = tituloOpcional || 'Fotos da OS';

        if (Array.isArray(protocoloOuLista)) {
            listFotos = normalizePhotosList(protocoloOuLista);
            if (!tituloOpcional) titleProt = 'Evidência Fotográfica';
        } else {
            const list = (
                window.chamadosListCache ||
                (window.painelController ? window.painelController.chamadosList : null) ||
                (window.auditoriaController ? window.auditoriaController.chamadosList : null) ||
                []
            );
            const osObj = list.find(
                o =>
                    String(o.protocolo || '').toUpperCase() === String(protocoloOuLista || '').toUpperCase() ||
                    String(o.id || '') === String(protocoloOuLista)
            );

            if (osObj && osObj.fotosEvidencias && osObj.fotosEvidencias.length > 0) {
                listFotos = normalizePhotosList(osObj.fotosEvidencias);
                if (!tituloOpcional) titleProt = `Fotos da OS #${osObj.protocolo}`;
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

        const elModal = document.getElementById('modalGaleriaFotosCloudinary');
        if (!elModal) return;

        const elProt = document.getElementById('galeriaModalProtocolo');
        if (elProt) elProt.innerText = titleProt;

        window.renderizarFotoModalAtual();

        elModal.classList.remove('hidden');
        elModal.classList.add('flex');
    };

    window.renderizarFotoModalAtual = function () {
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
                    window.renderizarFotoModalAtual();
                };
                thumbDiv.innerHTML = `<img src="${f.url}" class="w-full h-full object-cover" alt="Thumb ${idx + 1}" />`;
                stripEl.appendChild(thumbDiv);
            });
        }

        const btnPrev = document.getElementById('btnGaleriaPrev');
        const btnNext = document.getElementById('btnGaleriaNext');
        if (btnPrev && btnNext) {
            if (galeriaFotosAtualList.length <= 1) {
                btnPrev.style.display = 'none';
                btnNext.style.display = 'none';
            } else {
                btnPrev.style.display = 'flex';
                btnNext.style.display = 'flex';
            }
        }
    };

    window.navegarGaleriaFotos = function (delta) {
        if (!galeriaFotosAtualList || galeriaFotosAtualList.length <= 1) return;
        galeriaFotosIndexAtual = (galeriaFotosIndexAtual + delta + galeriaFotosAtualList.length) % galeriaFotosAtualList.length;
        window.renderizarFotoModalAtual();
    };

    window.fecharGaleriaFotosModal = function () {
        const elModal = document.getElementById('modalGaleriaFotosCloudinary');
        if (elModal) {
            elModal.classList.add('hidden');
            elModal.classList.remove('flex');
        }
    };

    document.addEventListener('keydown', (e) => {
        const modalGaleria = document.getElementById('modalGaleriaFotosCloudinary');
        if (modalGaleria && !modalGaleria.classList.contains('hidden')) {
            if (e.key === 'Escape') {
                e.stopImmediatePropagation();
                window.fecharGaleriaFotosModal();
            }
            if (e.key === 'ArrowLeft') window.navegarGaleriaFotos(-1);
            if (e.key === 'ArrowRight') window.navegarGaleriaFotos(1);
        }
    });
})();

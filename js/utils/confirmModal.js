(function () {
    let pendingActionCallback = null;
    let pendingPromiseResolve = null;
    let selectedFiles = [];
    let selectedPreviewUrls = [];
    let isSubmitting = false;

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function buildImageUploadInnerHTML() {
        return `
            <label class="block text-label-sm font-medium text-on-surface-variant mb-0.5">
                Provas com Imagens <span class="text-xs opacity-60 font-normal">(Opcional)</span>
            </label>
            <p class="text-[11px] text-on-surface-variant/80 mb-2">
                Anexe quantas imagens quiser para comprovar o motivo (sem limite de quantidade).
            </p>
            <input type="file" id="modal-image-upload-input" accept="image/*" multiple class="hidden">
            <div class="flex items-center justify-between gap-2">
                <button type="button" id="modal-image-upload-btn" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-dashed border-outline-variant hover:border-primary bg-surface-container-low hover:bg-surface-container-high text-xs font-semibold text-on-surface transition-colors cursor-pointer">
                    <span class="material-symbols-outlined text-[18px] text-primary">add_photo_alternate</span>
                    <span>Adicionar imagens</span>
                </button>
                <span id="modal-image-upload-count" class="text-[11px] font-medium text-on-surface-variant">0 imagens selecionadas</span>
            </div>
            <div id="modal-image-preview-grid" class="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5 hidden"></div>
        `.trim();
    }

    function renderImagePreviews() {
        const countEl = document.getElementById('modal-image-upload-count');
        const gridEl = document.getElementById('modal-image-preview-grid');
        const total = selectedFiles.length;

        if (countEl) {
            countEl.textContent = total === 1
                ? '1 imagem selecionada'
                : `${total} imagens selecionadas`;
        }

        if (!gridEl) return;
        gridEl.innerHTML = '';

        if (total === 0) {
            gridEl.classList.add('hidden');
            return;
        }

        gridEl.classList.remove('hidden');
        selectedFiles.forEach((itemData, idx) => {
            const file = itemData && itemData.file;
            const comentario = itemData && typeof itemData.comentario === 'string' ? itemData.comentario : '';
            const url = selectedPreviewUrls[idx];

            const card = document.createElement('div');
            card.className = 'flex flex-col rounded-xl overflow-hidden border border-outline-variant/60 bg-surface-container-low shadow-2xs';

            const thumbWrap = document.createElement('div');
            thumbWrap.className = 'relative h-24 w-full bg-surface-container-high overflow-hidden cursor-pointer group';
            thumbWrap.title = 'Clique para ampliar / ver em tela cheia';

            const img = document.createElement('img');
            img.src = url;
            img.alt = (file && file.name) || `Imagem ${idx + 1}`;
            img.className = 'h-24 w-full object-cover transition-transform duration-300 group-hover:scale-105';

            const zoomHint = document.createElement('span');
            zoomHint.setAttribute('aria-hidden', 'true');
            zoomHint.className = 'pointer-events-none absolute top-1.5 left-1.5 w-6 h-6 rounded-full bg-slate-900/75 text-white flex items-center justify-center shadow opacity-0 group-hover:opacity-100 transition-opacity duration-200';
            zoomHint.innerHTML = '<span class="material-symbols-outlined text-[15px]">zoom_in</span>';

            const removeBtn = document.createElement('button');
            removeBtn.type = 'button';
            removeBtn.title = 'Remover imagem';
            removeBtn.setAttribute('aria-label', 'Remover imagem');
            removeBtn.className = 'modal-image-remove-btn absolute top-1.5 right-1.5 z-10 w-5 h-5 rounded-full bg-inverse-surface/85 hover:bg-error text-on-error text-xs font-bold leading-none flex items-center justify-center shadow transition-colors cursor-pointer';
            removeBtn.textContent = '×';
            removeBtn.disabled = isSubmitting;
            removeBtn.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (isSubmitting) return;
                removeImageAt(idx);
            };

            thumbWrap.onclick = () => {
                const listaFotos = selectedFiles.map((it, i) => {
                    const com = String((it && it.comentario) || '').trim();
                    const nome = (it && it.file && it.file.name) ? it.file.name : `Imagem ${i + 1}`;
                    return {
                        url: selectedPreviewUrls[i],
                        titulo: com ? `Foto ${i + 1} — ${com}` : `Foto ${i + 1} (${nome})`
                    };
                }).filter(f => Boolean(f.url));

                if (typeof window.abrirGaleriaFotosModal === 'function' && listaFotos.length > 0) {
                    const targetIdx = listaFotos.findIndex(f => f.url === url);
                    window.abrirGaleriaFotosModal(
                        listaFotos,
                        targetIdx >= 0 ? targetIdx : idx,
                        'Pré-visualização — Provas da Reabertura'
                    );
                } else if (url) {
                    window.open(url, '_blank');
                }
            };

            thumbWrap.appendChild(img);
            thumbWrap.appendChild(zoomHint);
            thumbWrap.appendChild(removeBtn);

            const inputWrap = document.createElement('div');
            inputWrap.className = 'p-1.5 bg-surface-container-lowest border-t border-outline-variant/40';

            const commentInput = document.createElement('input');
            commentInput.type = 'text';
            commentInput.value = comentario;
            commentInput.placeholder = 'Comentário desta foto (opcional)...';
            commentInput.maxLength = 300;
            commentInput.disabled = isSubmitting;
            commentInput.setAttribute('aria-label', `Comentário da foto ${idx + 1}`);
            commentInput.className = 'modal-image-comment-input w-full px-2 py-1 rounded-lg bg-surface-container-low border border-outline-variant/70 focus:border-primary focus:ring-1 focus:ring-primary outline-none text-[11px] text-on-surface placeholder:text-on-surface-variant/50 transition-colors';
            if (isSubmitting) {
                commentInput.classList.add('opacity-60', 'cursor-not-allowed');
            }
            commentInput.oninput = () => {
                if (selectedFiles[idx]) {
                    selectedFiles[idx].comentario = commentInput.value;
                }
            };

            inputWrap.appendChild(commentInput);
            card.appendChild(thumbWrap);
            card.appendChild(inputWrap);
            gridEl.appendChild(card);
        });
    }

    function removeImageAt(index) {
        if (index < 0 || index >= selectedFiles.length) return;
        const [removedUrl] = selectedPreviewUrls.splice(index, 1);
        selectedFiles.splice(index, 1);
        if (removedUrl) {
            try { URL.revokeObjectURL(removedUrl); } catch (_) {}
        }
        renderImagePreviews();
    }

    function clearSelectedImages() {
        selectedPreviewUrls.forEach((url) => {
            try { URL.revokeObjectURL(url); } catch (_) {}
        });
        selectedFiles = [];
        selectedPreviewUrls = [];

        const inputEl = document.getElementById('modal-image-upload-input');
        if (inputEl) inputEl.value = '';

        renderImagePreviews();
    }

    function bindImageUploadEvents() {
        const inputEl = document.getElementById('modal-image-upload-input');
        const uploadBtn = document.getElementById('modal-image-upload-btn');
        if (!inputEl || !uploadBtn) return;

        uploadBtn.onclick = () => {
            if (isSubmitting) return;
            inputEl.click();
        };

        inputEl.onchange = () => {
            const files = Array.from(inputEl.files || []);
            files.forEach((file) => {
                if (!file) return;
                if (typeof file.type !== 'string' || !file.type.startsWith('image/')) return;
                selectedFiles.push({ file, comentario: '' });
                selectedPreviewUrls.push(URL.createObjectURL(file));
            });
            inputEl.value = '';
            renderImagePreviews();
        };
    }

    function ensureImageUploadContainer(modalBox, modalConfirmBtn) {
        if (!modalBox) return null;
        let container = document.getElementById('modal-image-upload-container');
        if (!container) {
            container = document.createElement('div');
            container.id = 'modal-image-upload-container';
            container.className = 'mt-4 pt-3 border-t border-outline-variant/40 hidden';
            container.innerHTML = buildImageUploadInnerHTML();

            const actionsContainer = modalBox.querySelector('[data-confirm-actions]') || modalBox.querySelector('.mt-6.flex') || (modalConfirmBtn ? modalConfirmBtn.parentElement : null);

            if (actionsContainer && actionsContainer.parentElement === modalBox) {
                modalBox.insertBefore(container, actionsContainer);
            } else {
                modalBox.appendChild(container);
            }
        }
        bindImageUploadEvents();
        return container;
    }

    function setActionError(modalBox, modalConfirmBtn, errorMessage) {
        if (!modalBox) return;
        let errEl = modalBox.querySelector('.modal-confirm-action-error');
        if (!errorMessage) {
            if (errEl) errEl.classList.add('hidden');
            return;
        }
        if (!errEl) {
            errEl = document.createElement('p');
            errEl.className = 'modal-confirm-action-error mt-3 text-[11px] text-rose-600 font-semibold bg-rose-500/10 border border-rose-500/25 rounded-lg px-2.5 py-2 flex items-start gap-1.5';
            const actionsContainer = modalBox.querySelector('[data-confirm-actions]') || modalBox.querySelector('.mt-6.flex') || (modalConfirmBtn ? modalConfirmBtn.parentElement : null);
            if (actionsContainer && actionsContainer.parentElement === modalBox) {
                modalBox.insertBefore(errEl, actionsContainer);
            } else {
                modalBox.appendChild(errEl);
            }
        }
        errEl.innerHTML = `<span class="material-symbols-outlined text-[15px] shrink-0">error</span><span>${escapeHtml(errorMessage)}</span>`;
        errEl.classList.remove('hidden');
    }

    function setSubmittingState(submitting, modalConfirmBtn, modalCancelBtn, originalConfirmText) {
        isSubmitting = Boolean(submitting);

        if (modalConfirmBtn) {
            modalConfirmBtn.disabled = isSubmitting;
            modalConfirmBtn.classList.toggle('opacity-75', isSubmitting);
            modalConfirmBtn.classList.toggle('cursor-not-allowed', isSubmitting);
            modalConfirmBtn.classList.toggle('cursor-pointer', !isSubmitting);
            if (!isSubmitting) {
                modalConfirmBtn.textContent = originalConfirmText;
            }
        }

        if (modalCancelBtn) {
            modalCancelBtn.disabled = isSubmitting;
            modalCancelBtn.classList.toggle('opacity-50', isSubmitting);
            modalCancelBtn.classList.toggle('cursor-not-allowed', isSubmitting);
            modalCancelBtn.classList.toggle('cursor-pointer', !isSubmitting);
        }

        const uploadBtn = document.getElementById('modal-image-upload-btn');
        if (uploadBtn) {
            uploadBtn.disabled = isSubmitting;
            uploadBtn.classList.toggle('opacity-50', isSubmitting);
            uploadBtn.classList.toggle('cursor-not-allowed', isSubmitting);
            uploadBtn.classList.toggle('cursor-pointer', !isSubmitting);
        }

        const inputEl = document.getElementById('modal-image-upload-input');
        if (inputEl) inputEl.disabled = isSubmitting;

        document.querySelectorAll('#modal-image-preview-grid .modal-image-remove-btn').forEach((btn) => {
            btn.disabled = isSubmitting;
            btn.classList.toggle('opacity-40', isSubmitting);
        });

        document.querySelectorAll('#modal-image-preview-grid .modal-image-comment-input').forEach((input) => {
            input.disabled = isSubmitting;
            input.classList.toggle('opacity-60', isSubmitting);
            input.classList.toggle('cursor-not-allowed', isSubmitting);
        });
    }

    function ensureConfirmModalDOM() {
        if (document.getElementById('confirm-modal')) return;
        const wrapper = document.createElement('div');
        wrapper.innerHTML = `
<div id="confirm-modal" class="modal-mobile-sheet fixed inset-0 z-[70000] hidden flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-md transition-opacity duration-300">
    <div class="bg-surface-container-lowest border border-outline-variant/60 rounded-2xl shadow-2xl max-w-md w-full max-h-[90vh] overflow-y-auto p-6 text-on-surface transform transition-all duration-300 scale-95 opacity-0" id="confirm-modal-box">
        <div class="flex items-start gap-4">
            <div id="modal-icon-bg" class="w-12 h-12 rounded-full flex items-center justify-center flex-shrink-0 bg-emerald-100 text-emerald-700">
                <span id="modal-icon" class="material-symbols-outlined text-[24px]">check</span>
            </div>
            <div class="flex-1">
                <h3 id="modal-title" class="text-title-md font-title-md font-bold text-on-surface mb-1">Confirmar Ação</h3>
                <p id="modal-message" class="text-body-md text-on-surface-variant leading-relaxed">Deseja prosseguir com essa alteração?</p>
            </div>
        </div>

        <div class="mt-4" id="modal-justification-container">
            <label for="modal-justification-input" class="block text-label-sm font-medium text-on-surface-variant mb-1.5">
                Justificativa / Observação <span class="text-xs opacity-60 font-normal">(Opcional)</span>:
            </label>
            <textarea id="modal-justification-input" rows="2" class="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/80 focus:border-primary focus:ring-1 focus:ring-primary outline-none text-body-md text-on-surface placeholder:text-on-surface-variant/50 resize-none transition-colors text-xs" placeholder="Informe o motivo ou observação..."></textarea>
        </div>

        <div id="modal-date-option-container" class="mt-4 pt-3 border-t border-outline-variant/40 hidden">
            <label class="block text-label-sm font-medium text-on-surface-variant mb-2">
                Prazo de Atendimento (Data de Liberação à Empresa):
            </label>
            <div class="space-y-2">
                <label class="flex items-start gap-2.5 p-2.5 rounded-xl border border-outline-variant/60 bg-surface-container-low hover:bg-surface-container-high transition-colors cursor-pointer text-xs text-on-surface">
                    <input type="radio" name="modal-reopen-date-opt" value="atualizar" checked class="mt-0.5 text-primary focus:ring-primary cursor-pointer">
                    <div>
                        <span class="font-semibold block text-primary">Reiniciar prazo a partir de agora</span>
                        <span class="text-[11px] text-on-surface-variant leading-tight block mt-0.5">Atualiza a data de liberação/aviso à empresa; a data de abertura original continua preservada.</span>
                    </div>
                </label>
                <label class="flex items-start gap-2.5 p-2.5 rounded-xl border border-outline-variant/60 bg-surface-container-low hover:bg-surface-container-high transition-colors cursor-pointer text-xs text-on-surface">
                    <input type="radio" name="modal-reopen-date-opt" value="manter" class="mt-0.5 text-primary focus:ring-primary cursor-pointer">
                    <div>
                        <span class="font-semibold block">Manter a data de liberação anterior</span>
                        <span class="text-[11px] text-on-surface-variant leading-tight block mt-0.5">Preserva o marco de liberação anterior sem reiniciar o prazo.</span>
                    </div>
                </label>
            </div>
        </div>

        <div id="modal-image-upload-container" class="mt-4 pt-3 border-t border-outline-variant/40 hidden">
            ${buildImageUploadInnerHTML()}
        </div>

        <div data-confirm-actions="true" class="mt-6 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 sm:gap-3">
            <button id="modal-cancel-btn" onclick="closeConfirmModal()" class="w-full sm:w-auto min-h-[44px] sm:min-h-0 flex items-center justify-center px-4 py-2 rounded-xl text-label-md font-medium text-on-surface-variant hover:bg-surface-container-high transition-colors cursor-pointer">
                Cancelar
            </button>
            <button id="modal-confirm-btn" class="w-full sm:w-auto min-h-[44px] sm:min-h-0 flex items-center justify-center px-6 py-2 rounded-xl text-label-md font-semibold text-white bg-emerald-600 hover:bg-emerald-700 active:scale-95 transition-all shadow-sm cursor-pointer">
                Confirmar
            </button>
        </div>
    </div>
</div>`.trim();
        document.body.appendChild(wrapper.firstElementChild);
    }

    window.showConfirmModal = function (arg, options = {}) {
        const isStringCall = typeof arg !== 'object' || arg === null;
        const cfg = isStringCall
            ? {
                title: (options && options.title) || 'Atenção',
                message: String(arg || 'Deseja prosseguir?'),
                icon: (options && options.icon) || (options && options.type === 'danger' ? 'delete' : 'warning'),
                iconBgClass: (options && options.iconBgClass) || (options && options.type === 'danger' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'),
                confirmBtnClass: (options && options.confirmBtnClass) || (options && options.type === 'danger' ? 'bg-rose-600 hover:bg-rose-700 text-white' : 'bg-amber-600 hover:bg-amber-700 text-white'),
                confirmText: (options && options.confirmText) || 'Confirmar',
                cancelText: (options && options.cancelText) || 'Cancelar',
                showJustification: false,
                requireJustification: false,
                showCancelBtn: true,
                showDateOption: false,
                showImageUpload: Boolean(options && options.showImageUpload),
                isPlainText: true
            }
            : arg;

        const {
            title,
            message,
            icon,
            iconBgClass,
            confirmBtnClass,
            confirmText,
            cancelText,
            onConfirm,
            showJustification = true,
            requireJustification = false,
            showCancelBtn = true,
            showDateOption = false,
            showImageUpload = false,
            isPlainText = false
        } = cfg;

        ensureConfirmModalDOM();

        return new Promise((resolve) => {
            if (pendingPromiseResolve) {
                pendingPromiseResolve(false);
                pendingPromiseResolve = null;
            }
            pendingPromiseResolve = resolve;

            const modal = document.getElementById('confirm-modal');
            const modalBox = document.getElementById('confirm-modal-box');
            const modalIconBg = document.getElementById('modal-icon-bg');
            const modalIcon = document.getElementById('modal-icon');
            const modalTitle = document.getElementById('modal-title');
            const modalMessage = document.getElementById('modal-message');
            const modalConfirmBtn = document.getElementById('modal-confirm-btn');
            const modalCancelBtn = document.getElementById('modal-cancel-btn') || (modalConfirmBtn ? modalConfirmBtn.previousElementSibling : null);
            const modalJustificationInput = document.getElementById('modal-justification-input');
            const justificationContainer = document.getElementById('modal-justification-container') || (modalJustificationInput ? modalJustificationInput.closest('.mt-4') : null);
            const dateOptionContainer = document.getElementById('modal-date-option-container');

            if (!modal || !modalBox) {
                pendingPromiseResolve = null;
                resolve(false);
                return;
            }

            modal.classList.add('modal-mobile-sheet');

            isSubmitting = false;
            const imageUploadContainer = ensureImageUploadContainer(modalBox, modalConfirmBtn);
            clearSelectedImages();
            setActionError(modalBox, modalConfirmBtn, '');

            modalBox.classList.toggle('max-h-[90vh]', Boolean(showImageUpload));
            modalBox.classList.toggle('overflow-y-auto', Boolean(showImageUpload));

            if (imageUploadContainer) {
                imageUploadContainer.classList.toggle('hidden', !showImageUpload);
            }

            if (modalCancelBtn) {
                modalCancelBtn.classList.toggle('hidden', showCancelBtn === false);
                modalCancelBtn.textContent = cancelText || 'Cancelar';
            }

            if (dateOptionContainer) {
                if (showDateOption) {
                    dateOptionContainer.classList.remove('hidden');
                    const defaultRadio = dateOptionContainer.querySelector('input[name="modal-reopen-date-opt"][value="atualizar"]');
                    if (defaultRadio) defaultRadio.checked = true;
                } else {
                    dateOptionContainer.classList.add('hidden');
                }
            }

            if (modalTitle) modalTitle.textContent = title || 'Confirmar Ação';
            if (modalMessage) {
                if (isPlainText) {
                    modalMessage.classList.add('whitespace-pre-line');
                    modalMessage.textContent = String(message || 'Deseja prosseguir?').replace(/^✅\s*/, '').replace(/^⚠️\s*/, '');
                } else {
                    modalMessage.classList.remove('whitespace-pre-line');
                    modalMessage.innerHTML = message || 'Deseja prosseguir?';
                }
            }
            if (modalIcon) modalIcon.textContent = icon || 'help';
            if (modalIconBg) modalIconBg.className = `w-12 h-12 rounded-full flex items-center justify-center flex-shrink-0 ${iconBgClass || 'bg-primary/10 text-primary'}`;

            const originalConfirmText = confirmText || 'Confirmar';
            if (modalConfirmBtn) {
                modalConfirmBtn.className = `w-full sm:w-auto min-h-[44px] sm:min-h-0 inline-flex items-center justify-center px-6 py-2 rounded-xl text-label-md font-semibold ${confirmBtnClass || 'bg-primary text-white hover:bg-primary/90'} active:scale-95 transition-all shadow-sm cursor-pointer`;
                modalConfirmBtn.textContent = originalConfirmText;
            }
            setSubmittingState(false, modalConfirmBtn, modalCancelBtn, originalConfirmText);

            if (justificationContainer) {
                justificationContainer.classList.toggle('hidden', showJustification === false);

                const labelBadge = justificationContainer.querySelector('label span');
                if (labelBadge) {
                    if (requireJustification) {
                        labelBadge.textContent = '(Obrigatório)';
                        labelBadge.className = 'text-xs text-rose-600 font-bold ml-1';
                    } else {
                        labelBadge.textContent = '(Opcional)';
                        labelBadge.className = 'text-xs opacity-60 font-normal ml-1';
                    }
                }

                let errorMsg = justificationContainer.querySelector('.modal-justification-error');
                if (!errorMsg) {
                    errorMsg = document.createElement('p');
                    errorMsg.className = 'modal-justification-error text-[11px] text-rose-600 font-semibold mt-1 hidden flex items-center gap-1';
                    errorMsg.innerHTML = '<span class="material-symbols-outlined text-[14px]">error</span><span>Por favor, informe a justificativa para prosseguir.</span>';
                    justificationContainer.appendChild(errorMsg);
                }
                errorMsg.classList.add('hidden');
            }

            if (modalJustificationInput) {
                modalJustificationInput.value = '';
                modalJustificationInput.classList.remove('border-rose-500', 'ring-2', 'ring-rose-300');
                modalJustificationInput.oninput = () => {
                    const err = justificationContainer ? justificationContainer.querySelector('.modal-justification-error') : null;
                    if (err) err.classList.add('hidden');
                    modalJustificationInput.classList.remove('border-rose-500', 'ring-2', 'ring-rose-300');
                };
            }

            if (modalConfirmBtn) {
                modalConfirmBtn.onclick = () => {
                    if (isSubmitting) return;

                    const justification = (modalJustificationInput && showJustification !== false) ? modalJustificationInput.value.trim() : '';

                    if (requireJustification && showJustification !== false && !justification) {
                        if (modalJustificationInput) {
                            modalJustificationInput.classList.add('border-rose-500', 'ring-2', 'ring-rose-300');
                            modalJustificationInput.focus();
                        }
                        const err = justificationContainer ? justificationContainer.querySelector('.modal-justification-error') : null;
                        if (err) err.classList.remove('hidden');
                        return;
                    }

                    let dateOption = 'atualizar';
                    if (dateOptionContainer && showDateOption) {
                        const checkedRadio = dateOptionContainer.querySelector('input[name="modal-reopen-date-opt"]:checked');
                        if (checkedRadio) dateOption = checkedRadio.value;
                    }

                    const filesSnapshot = selectedFiles.map(item => ({
                        file: item.file,
                        comentario: String(item.comentario || '').trim()
                    }));
                    const cb = pendingActionCallback;
                    const res = pendingPromiseResolve;

                    if (typeof cb !== 'function') {
                        pendingActionCallback = null;
                        pendingPromiseResolve = null;
                        if (typeof res === 'function') res(true);
                        window.closeConfirmModal();
                        return;
                    }

                    let progressSet = false;
                    const setProgressText = (texto) => {
                        progressSet = true;
                        if (!modalConfirmBtn) return;
                        if (!texto) {
                            modalConfirmBtn.textContent = originalConfirmText;
                            return;
                        }
                        modalConfirmBtn.innerHTML = `<span class="inline-flex items-center justify-center gap-2"><span class="material-symbols-outlined text-[16px] animate-spin">progress_activity</span><span>${escapeHtml(texto)}</span></span>`;
                    };

                    let cbResult;
                    setActionError(modalBox, modalConfirmBtn, '');
                    try {
                        if (showImageUpload) {
                            setSubmittingState(true, modalConfirmBtn, modalCancelBtn, originalConfirmText);
                        }
                        cbResult = cb(justification, dateOption, filesSnapshot, setProgressText);
                    } catch (err) {
                        console.error('❌ [confirmModal] Erro síncrono ao executar onConfirm:', err);
                        setSubmittingState(false, modalConfirmBtn, modalCancelBtn, originalConfirmText);
                        setActionError(modalBox, modalConfirmBtn, (err && err.message) ? err.message : 'Ocorreu um erro ao processar a ação.');
                        return;
                    }

                    const isPromise = Boolean(cbResult && typeof cbResult.then === 'function');
                    if (isPromise || showImageUpload) {
                        setSubmittingState(true, modalConfirmBtn, modalCancelBtn, originalConfirmText);
                        if (isPromise && !progressSet) {
                            setProgressText('Salvando...');
                        }
                        Promise.resolve(cbResult).then(
                            () => {
                                setSubmittingState(false, modalConfirmBtn, modalCancelBtn, originalConfirmText);
                                pendingActionCallback = null;
                                pendingPromiseResolve = null;
                                if (typeof res === 'function') res(true);
                                window.closeConfirmModal();
                            },
                            (err) => {
                                console.error('❌ [confirmModal] Erro assíncrono ao executar onConfirm:', err);
                                setSubmittingState(false, modalConfirmBtn, modalCancelBtn, originalConfirmText);
                                setActionError(modalBox, modalConfirmBtn, (err && err.message) ? err.message : 'Ocorreu um erro ao processar a ação.');
                            }
                        );
                    } else {
                        pendingActionCallback = null;
                        pendingPromiseResolve = null;
                        if (typeof res === 'function') res(true);
                        window.closeConfirmModal();
                    }
                };
            }

            pendingActionCallback = onConfirm;

            modal.classList.remove('hidden');
            modal.classList.add('flex');
            setTimeout(() => {
                modalBox.classList.remove('scale-95', 'opacity-0');
                modalBox.classList.add('scale-100', 'opacity-100');
                if (showJustification !== false && modalJustificationInput) modalJustificationInput.focus();
            }, 10);
        });
    };

    window.closeConfirmModal = function () {
        if (isSubmitting) return;
        const modal = document.getElementById('confirm-modal');
        const modalBox = document.getElementById('confirm-modal-box');
        clearSelectedImages();
        setActionError(modalBox, null, '');
        if (pendingPromiseResolve) {
            const res = pendingPromiseResolve;
            pendingPromiseResolve = null;
            res(false);
        }
        pendingActionCallback = null;
        if (!modal || !modalBox) return;

        modalBox.classList.remove('scale-100', 'opacity-100');
        modalBox.classList.add('scale-95', 'opacity-0');

        setTimeout(() => {
            modal.classList.add('hidden');
            modal.classList.remove('flex');
        }, 200);
    };
})();

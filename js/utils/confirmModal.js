(function () {
    let pendingActionCallback = null;

    function ensureConfirmModalDOM() {
        if (document.getElementById('confirm-modal')) return;
        const wrapper = document.createElement('div');
        wrapper.innerHTML = `
<div id="confirm-modal" class="fixed inset-0 z-[99999] hidden flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-md transition-opacity duration-300">
    <div class="bg-surface-container-lowest border border-outline-variant/60 rounded-2xl shadow-2xl max-w-md w-full p-6 text-on-surface transform transition-all duration-300 scale-95 opacity-0" id="confirm-modal-box">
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

        <div class="mt-6 flex items-center justify-end gap-3">
            <button id="modal-cancel-btn" onclick="closeConfirmModal()" class="px-4 py-2 rounded-xl text-label-md font-medium text-on-surface-variant hover:bg-surface-container-high transition-colors cursor-pointer">
                Cancelar
            </button>
            <button id="modal-confirm-btn" class="px-6 py-2 rounded-xl text-label-md font-semibold text-white bg-emerald-600 hover:bg-emerald-700 active:scale-95 transition-all shadow-sm cursor-pointer">
                Confirmar
            </button>
        </div>
    </div>
</div>`.trim();
        document.body.appendChild(wrapper.firstElementChild);
    }

    window.showConfirmModal = function ({
        title,
        message,
        icon,
        iconBgClass,
        confirmBtnClass,
        confirmText,
        onConfirm,
        showJustification = true,
        requireJustification = false,
        showCancelBtn = true,
        showDateOption = false
    }) {
        ensureConfirmModalDOM();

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

        if (!modal || !modalBox) return;

        if (modalCancelBtn) {
            modalCancelBtn.classList.toggle('hidden', showCancelBtn === false);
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
        if (modalMessage) modalMessage.innerHTML = message || 'Deseja prosseguir?';
        if (modalIcon) modalIcon.textContent = icon || 'help';
        if (modalIconBg) modalIconBg.className = `w-12 h-12 rounded-full flex items-center justify-center flex-shrink-0 ${iconBgClass || 'bg-primary/10 text-primary'}`;
        if (modalConfirmBtn) {
            modalConfirmBtn.className = `px-6 py-2 rounded-xl text-label-md font-semibold ${confirmBtnClass || 'bg-primary text-white hover:bg-primary/90'} active:scale-95 transition-all shadow-sm cursor-pointer`;
            modalConfirmBtn.textContent = confirmText || 'Confirmar';
        }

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

                if (typeof pendingActionCallback === 'function') {
                    pendingActionCallback(justification, dateOption);
                }
                window.closeConfirmModal();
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
    };

    window.closeConfirmModal = function () {
        const modal = document.getElementById('confirm-modal');
        const modalBox = document.getElementById('confirm-modal-box');
        if (!modal || !modalBox) return;

        modalBox.classList.remove('scale-100', 'opacity-100');
        modalBox.classList.add('scale-95', 'opacity-0');

        setTimeout(() => {
            modal.classList.add('hidden');
            modal.classList.remove('flex');
            pendingActionCallback = null;
        }, 200);
    };
})();

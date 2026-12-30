(function () {
    if (window.showAlertModal && window.showConfirmModal) return;

    let activeResolve = null;
    let activeMode = 'alert'; // 'alert' | 'confirm' | 'prompt'

    function ensureModalExists() {
        if (document.getElementById('system-dialog-modal')) return;

        const wrapper = document.createElement('div');
        wrapper.innerHTML = `
<div id="system-dialog-modal" class="modal-mobile-sheet fixed inset-0 z-[70000] hidden flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-md transition-opacity duration-200">
    <div id="system-dialog-box" class="bg-surface-container-lowest border border-outline-variant rounded-2xl shadow-2xl max-w-md w-full p-6 text-on-surface transform transition-all duration-200 scale-95 opacity-0">
        <div class="flex items-start gap-4">
            <div id="system-dialog-icon-bg" class="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0 bg-secondary-fixed text-on-secondary-fixed-variant">
                <span id="system-dialog-icon" class="material-symbols-outlined text-[24px]">info</span>
            </div>
            <div class="flex-1 min-w-0">
                <h3 id="system-dialog-title" class="text-base font-bold text-on-surface mb-1">Aviso</h3>
                <p id="system-dialog-message" class="text-sm text-on-surface-variant leading-relaxed whitespace-pre-line break-words"></p>
                <input type="text" id="system-dialog-input" class="hidden mt-3 w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant focus:border-secondary focus:ring-1 focus:ring-secondary outline-none text-sm text-on-surface placeholder:text-on-surface-variant/60" />
                <div id="system-dialog-justification-container" class="hidden mt-4">
                    <label for="system-dialog-justification" class="block text-xs font-medium text-on-surface-variant mb-1.5">
                        Justificativa / Observação <span id="system-dialog-justification-badge" class="text-xs opacity-60 font-normal">(Opcional)</span>:
                    </label>
                    <textarea id="system-dialog-justification" rows="2" class="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-outline-variant focus:border-secondary focus:ring-1 focus:ring-secondary outline-none text-xs text-on-surface placeholder:text-on-surface-variant/60 resize-none" placeholder="Informe o motivo ou observação..."></textarea>
                    <p id="system-dialog-justification-error" class="hidden text-[11px] text-error font-semibold mt-1">Por favor, informe a justificativa para prosseguir.</p>
                </div>
            </div>
        </div>
        <div class="mt-6 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5">
            <button type="button" id="system-dialog-cancel-btn" class="hidden w-full sm:w-auto min-h-[44px] sm:min-h-0 flex items-center justify-center px-4 py-2 rounded-xl text-sm font-semibold text-on-surface-variant hover:bg-surface-container-high transition-colors cursor-pointer">
                Cancelar
            </button>
            <button type="button" id="system-dialog-confirm-btn" class="w-full sm:w-auto min-h-[44px] sm:min-h-0 flex items-center justify-center px-5 py-2 rounded-xl text-sm font-semibold text-on-secondary bg-secondary hover:bg-secondary-container active:scale-95 transition-all shadow-sm cursor-pointer">
                OK
            </button>
        </div>
    </div>
</div>`;
        document.body.appendChild(wrapper.firstElementChild);
    }

    function inferDialogStyle(message, explicitType) {
        if (explicitType) return explicitType;
        const msg = String(message || '').toLowerCase();
        if (msg.includes('✅') || msg.includes('sucesso') || msg.includes('reativada') || msg.includes('atualizada') || msg.includes('salva')) {
            return 'success';
        }
        if (msg.includes('erro') || msg.includes('não foi possível') || msg.includes('indisponível') || msg.includes('falha')) {
            return 'error';
        }
        if (msg.includes('⚠️') || msg.includes('obrigatória') || msg.includes('obrigatório') || msg.includes('inválid') || msg.includes('nenhum') || msg.includes('atenção')) {
            return 'warning';
        }
        return 'info';
    }

    function applyDialogTheme(type, isConfirm) {
        const iconBg = document.getElementById('system-dialog-icon-bg');
        const icon = document.getElementById('system-dialog-icon');
        const confirmBtn = document.getElementById('system-dialog-confirm-btn');

        const themes = {
            success: {
                bg: 'bg-success-container text-on-success-container',
                icon: 'check_circle',
                btn: 'bg-success hover:opacity-90 text-on-success',
                title: 'Sucesso'
            },
            error: {
                bg: 'bg-error-container text-on-error-container',
                icon: 'error',
                btn: 'bg-error hover:opacity-90 text-on-error',
                title: 'Erro'
            },
            warning: {
                bg: 'bg-warning-container text-on-warning-container',
                icon: 'warning',
                btn: 'bg-warning hover:opacity-90 text-on-warning',
                title: 'Atenção'
            },
            danger: {
                bg: 'bg-error-container text-on-error-container',
                icon: 'delete',
                btn: 'bg-error hover:opacity-90 text-on-error',
                title: 'Confirmar Exclusão'
            },
            info: {
                bg: 'bg-secondary-fixed text-on-secondary-fixed-variant',
                icon: isConfirm ? 'help' : 'info',
                btn: 'bg-secondary hover:bg-secondary-container text-on-secondary',
                title: isConfirm ? 'Confirmação' : 'Aviso'
            }
        };

        const t = themes[type] || themes.info;
        iconBg.className = `w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0 ${t.bg}`;
        icon.textContent = t.icon;
        confirmBtn.className = `w-full sm:w-auto min-h-[44px] sm:min-h-0 inline-flex items-center justify-center px-5 py-2 rounded-xl text-sm font-semibold active:scale-95 transition-all shadow-sm cursor-pointer ${t.btn}`;
        return t.title;
    }

    function closeDialog(result) {
        const modal = document.getElementById('system-dialog-modal');
        const box = document.getElementById('system-dialog-box');
        if (!modal || !box) return;

        box.classList.remove('scale-100', 'opacity-100');
        box.classList.add('scale-95', 'opacity-0');
        setTimeout(() => {
            modal.classList.add('hidden');
        }, 180);

        document.removeEventListener('keydown', handleKeydown);
        if (activeResolve) {
            const resolve = activeResolve;
            activeResolve = null;
            resolve(result);
        }
    }

    function handleKeydown(e) {
        if (e.key === 'Escape') {
            if (!window.ModalStackManager) {
                e.preventDefault();
                e.stopPropagation();
                e.stopImmediatePropagation();
                closeDialog(activeMode === 'confirm' ? false : (activeMode === 'prompt' ? null : undefined));
            }
        } else if (e.key === 'Enter') {
            if (document.activeElement && document.activeElement.tagName === 'TEXTAREA') return;
            e.preventDefault();
            const confirmBtn = document.getElementById('system-dialog-confirm-btn');
            if (confirmBtn && typeof confirmBtn.onclick === 'function') {
                confirmBtn.onclick();
            } else if (activeMode === 'prompt') {
                const inputEl = document.getElementById('system-dialog-input');
                closeDialog(inputEl ? inputEl.value : '');
            } else {
                closeDialog(activeMode === 'confirm' ? true : undefined);
            }
        }
    }

    function openSystemDialog({
        message,
        title,
        type,
        mode = 'alert',
        defaultValue = '',
        confirmText,
        cancelText,
        isHtml = false,
        icon,
        iconBgClass,
        confirmBtnClass,
        showCancelBtn = true,
        showJustification = false,
        requireJustification = false,
        onConfirm = null
    }) {
        ensureModalExists();
        return new Promise((resolve) => {
            if (activeResolve) {
                activeResolve(activeMode === 'confirm' ? false : (activeMode === 'prompt' ? null : undefined));
                activeResolve = null;
            }

            activeResolve = resolve;
            activeMode = mode;

            const modal = document.getElementById('system-dialog-modal');
            if (modal) modal.classList.add('modal-mobile-sheet');
            const box = document.getElementById('system-dialog-box');
            const iconBgEl = document.getElementById('system-dialog-icon-bg');
            const iconEl = document.getElementById('system-dialog-icon');
            const titleEl = document.getElementById('system-dialog-title');
            const msgEl = document.getElementById('system-dialog-message');
            const inputEl = document.getElementById('system-dialog-input');
            const justContainer = document.getElementById('system-dialog-justification-container');
            const justInput = document.getElementById('system-dialog-justification');
            const justBadge = document.getElementById('system-dialog-justification-badge');
            const justError = document.getElementById('system-dialog-justification-error');
            const cancelBtn = document.getElementById('system-dialog-cancel-btn');
            const confirmBtn = document.getElementById('system-dialog-confirm-btn');

            const isConfirmOrPrompt = mode === 'confirm' || mode === 'prompt';
            const resolvedType = inferDialogStyle(message, type);
            const defaultTitle = applyDialogTheme(resolvedType, isConfirmOrPrompt);

            if (icon && iconEl) iconEl.textContent = icon;
            if (iconBgClass && iconBgEl) iconBgEl.className = `w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0 ${iconBgClass}`;
            if (confirmBtnClass && confirmBtn) confirmBtn.className = `w-full sm:w-auto min-h-[44px] sm:min-h-0 inline-flex items-center justify-center px-5 py-2 rounded-xl text-sm font-semibold active:scale-95 transition-all shadow-sm cursor-pointer ${confirmBtnClass}`;

            titleEl.textContent = title || defaultTitle;
            if (isHtml) {
                msgEl.classList.remove('whitespace-pre-line');
                msgEl.innerHTML = String(message || '');
            } else {
                msgEl.classList.add('whitespace-pre-line');
                msgEl.textContent = String(message || '').replace(/^✅\s*/, '').replace(/^⚠️\s*/, '');
            }

            if (mode === 'prompt') {
                inputEl.classList.remove('hidden');
                inputEl.value = defaultValue || '';
            } else {
                inputEl.classList.add('hidden');
                inputEl.value = '';
            }

            if (justContainer && justInput) {
                if (showJustification) {
                    justContainer.classList.remove('hidden');
                    justInput.value = '';
                    justInput.classList.remove('border-error', 'ring-2', 'ring-error/30');
                    if (justError) justError.classList.add('hidden');
                    if (justBadge) {
                        justBadge.textContent = requireJustification ? '(Obrigatório)' : '(Opcional)';
                        justBadge.className = requireJustification ? 'text-xs text-error font-bold' : 'text-xs opacity-60 font-normal';
                    }
                    justInput.oninput = () => {
                        if (justError) justError.classList.add('hidden');
                        justInput.classList.remove('border-error', 'ring-2', 'ring-error/30');
                    };
                } else {
                    justContainer.classList.add('hidden');
                    justInput.value = '';
                }
            }

            if (isConfirmOrPrompt) {
                cancelBtn.classList.toggle('hidden', showCancelBtn === false);
                cancelBtn.textContent = cancelText || 'Cancelar';
                confirmBtn.textContent = confirmText || 'Confirmar';
            } else {
                cancelBtn.classList.add('hidden');
                confirmBtn.textContent = confirmText || 'OK';
            }

            cancelBtn.onclick = () => closeDialog(mode === 'confirm' ? false : null);
            confirmBtn.onclick = () => {
                if (showJustification && justInput) {
                    const justVal = justInput.value.trim();
                    if (requireJustification && !justVal) {
                        justInput.classList.add('border-error', 'ring-2', 'ring-error/30');
                        if (justError) justError.classList.remove('hidden');
                        justInput.focus();
                        return;
                    }
                    if (typeof onConfirm === 'function') onConfirm(justVal);
                    closeDialog(true);
                    return;
                }
                if (mode === 'prompt') {
                    closeDialog(inputEl.value);
                } else {
                    if (typeof onConfirm === 'function') onConfirm('');
                    closeDialog(mode === 'confirm' ? true : undefined);
                }
            };
            modal.onclick = (e) => {
                if (e.target === modal) closeDialog(mode === 'confirm' ? false : (mode === 'prompt' ? null : undefined));
            };

            if (window.ModalStackManager && typeof window.ModalStackManager.registerCloser === 'function') {
                window.ModalStackManager.registerCloser('system-dialog-modal', () => {
                    closeDialog(activeMode === 'confirm' ? false : (activeMode === 'prompt' ? null : undefined));
                });
            }

            document.addEventListener('keydown', handleKeydown);

            modal.classList.remove('hidden');
            requestAnimationFrame(() => {
                box.classList.remove('scale-95', 'opacity-0');
                box.classList.add('scale-100', 'opacity-100');
                if (mode === 'prompt') {
                    inputEl.focus();
                    inputEl.select();
                } else if (showJustification && justInput) {
                    justInput.focus();
                } else {
                    confirmBtn.focus();
                }
            });
        });
    }

    window.showAlertModal = function (message, options = {}) {
        return openSystemDialog({
            message,
            title: options.title,
            type: options.type,
            mode: 'alert',
            confirmText: options.confirmText || 'OK'
        });
    };

    if (typeof window.showConfirmModal !== 'function') {
        window.showConfirmModal = function (message, options = {}) {
            if (message && typeof message === 'object') {
                const cfg = message;
                return openSystemDialog({
                    message: cfg.message || 'Deseja prosseguir?',
                    title: cfg.title || 'Confirmar Ação',
                    type: cfg.type || 'warning',
                    mode: 'confirm',
                    isHtml: true,
                    icon: cfg.icon,
                    iconBgClass: cfg.iconBgClass,
                    confirmBtnClass: cfg.confirmBtnClass,
                    confirmText: cfg.confirmText || 'Confirmar',
                    cancelText: cfg.cancelText || 'Cancelar',
                    showCancelBtn: cfg.showCancelBtn !== false,
                    showJustification: cfg.showJustification !== false,
                    requireJustification: cfg.requireJustification === true,
                    onConfirm: cfg.onConfirm
                });
            }
            return openSystemDialog({
                message,
                title: options.title,
                type: options.type || 'warning',
                mode: 'confirm',
                confirmText: options.confirmText || 'Confirmar',
                cancelText: options.cancelText || 'Cancelar'
            });
        };
    }

    window.showPromptModal = function (message, defaultValue = '', options = {}) {
        return openSystemDialog({
            message,
            title: options.title || 'Entrada de Dados',
            type: options.type || 'info',
            mode: 'prompt',
            defaultValue,
            confirmText: options.confirmText || 'Confirmar',
            cancelText: options.cancelText || 'Cancelar'
        });
    };
})();

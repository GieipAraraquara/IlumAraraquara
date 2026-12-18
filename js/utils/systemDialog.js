(function () {
    if (window.showAlertModal && window.showConfirmModal) return;

    let activeResolve = null;
    let activeMode = 'alert'; // 'alert' | 'confirm' | 'prompt'

    function ensureModalExists() {
        if (document.getElementById('system-dialog-modal')) return;

        const wrapper = document.createElement('div');
        wrapper.innerHTML = `
<div id="system-dialog-modal" class="fixed inset-0 z-[90000] hidden flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-md transition-opacity duration-200">
    <div id="system-dialog-box" class="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-md w-full p-6 text-slate-900 transform transition-all duration-200 scale-95 opacity-0">
        <div class="flex items-start gap-4">
            <div id="system-dialog-icon-bg" class="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0 bg-blue-100 text-blue-700">
                <span id="system-dialog-icon" class="material-symbols-outlined text-[24px]">info</span>
            </div>
            <div class="flex-1 min-w-0">
                <h3 id="system-dialog-title" class="text-base font-bold text-slate-900 mb-1">Aviso</h3>
                <p id="system-dialog-message" class="text-sm text-slate-600 leading-relaxed whitespace-pre-line break-words"></p>
                <input type="text" id="system-dialog-input" class="hidden mt-3 w-full px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-300 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 outline-none text-sm text-slate-900" />
            </div>
        </div>
        <div class="mt-6 flex items-center justify-end gap-2.5">
            <button type="button" id="system-dialog-cancel-btn" class="hidden px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer">
                Cancelar
            </button>
            <button type="button" id="system-dialog-confirm-btn" class="px-5 py-2 rounded-xl text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 active:scale-95 transition-all shadow-sm cursor-pointer">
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
                bg: 'bg-emerald-100 text-emerald-700',
                icon: 'check_circle',
                btn: 'bg-emerald-600 hover:bg-emerald-700',
                title: 'Sucesso'
            },
            error: {
                bg: 'bg-rose-100 text-rose-700',
                icon: 'error',
                btn: 'bg-rose-600 hover:bg-rose-700',
                title: 'Erro'
            },
            warning: {
                bg: 'bg-amber-100 text-amber-700',
                icon: 'warning',
                btn: 'bg-amber-600 hover:bg-amber-700',
                title: 'Atenção'
            },
            danger: {
                bg: 'bg-rose-100 text-rose-700',
                icon: 'delete',
                btn: 'bg-rose-600 hover:bg-rose-700',
                title: 'Confirmar Exclusão'
            },
            info: {
                bg: 'bg-blue-100 text-blue-700',
                icon: isConfirm ? 'help' : 'info',
                btn: 'bg-blue-600 hover:bg-blue-700',
                title: isConfirm ? 'Confirmação' : 'Aviso'
            }
        };

        const t = themes[type] || themes.info;
        iconBg.className = `w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0 ${t.bg}`;
        icon.textContent = t.icon;
        confirmBtn.className = `px-5 py-2 rounded-xl text-sm font-semibold text-white active:scale-95 transition-all shadow-sm cursor-pointer ${t.btn}`;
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
            e.preventDefault();
            e.stopPropagation();
            e.stopImmediatePropagation();
            closeDialog(activeMode === 'confirm' ? false : (activeMode === 'prompt' ? null : undefined));
        } else if (e.key === 'Enter') {
            e.preventDefault();
            if (activeMode === 'prompt') {
                const inputEl = document.getElementById('system-dialog-input');
                closeDialog(inputEl ? inputEl.value : '');
            } else {
                closeDialog(activeMode === 'confirm' ? true : undefined);
            }
        }
    }

    function openSystemDialog({ message, title, type, mode = 'alert', defaultValue = '', confirmText, cancelText }) {
        ensureModalExists();
        return new Promise((resolve) => {
            if (activeResolve) {
                activeResolve(activeMode === 'confirm' ? false : (activeMode === 'prompt' ? null : undefined));
                activeResolve = null;
            }

            activeResolve = resolve;
            activeMode = mode;

            const modal = document.getElementById('system-dialog-modal');
            const box = document.getElementById('system-dialog-box');
            const titleEl = document.getElementById('system-dialog-title');
            const msgEl = document.getElementById('system-dialog-message');
            const inputEl = document.getElementById('system-dialog-input');
            const cancelBtn = document.getElementById('system-dialog-cancel-btn');
            const confirmBtn = document.getElementById('system-dialog-confirm-btn');

            const isConfirmOrPrompt = mode === 'confirm' || mode === 'prompt';
            const resolvedType = inferDialogStyle(message, type);
            const defaultTitle = applyDialogTheme(resolvedType, isConfirmOrPrompt);

            titleEl.textContent = title || defaultTitle;
            msgEl.textContent = String(message || '').replace(/^✅\s*/, '').replace(/^⚠️\s*/, '');

            if (mode === 'prompt') {
                inputEl.classList.remove('hidden');
                inputEl.value = defaultValue || '';
            } else {
                inputEl.classList.add('hidden');
                inputEl.value = '';
            }

            if (isConfirmOrPrompt) {
                cancelBtn.classList.remove('hidden');
                cancelBtn.textContent = cancelText || 'Cancelar';
                confirmBtn.textContent = confirmText || 'Confirmar';
            } else {
                cancelBtn.classList.add('hidden');
                confirmBtn.textContent = confirmText || 'OK';
            }

            cancelBtn.onclick = () => closeDialog(mode === 'confirm' ? false : null);
            confirmBtn.onclick = () => {
                if (mode === 'prompt') closeDialog(inputEl.value);
                else closeDialog(mode === 'confirm' ? true : undefined);
            };
            modal.onclick = (e) => {
                if (e.target === modal) closeDialog(mode === 'confirm' ? false : (mode === 'prompt' ? null : undefined));
            };

            document.addEventListener('keydown', handleKeydown);

            modal.classList.remove('hidden');
            requestAnimationFrame(() => {
                box.classList.remove('scale-95', 'opacity-0');
                box.classList.add('scale-100', 'opacity-100');
                if (mode === 'prompt') {
                    inputEl.focus();
                    inputEl.select();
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

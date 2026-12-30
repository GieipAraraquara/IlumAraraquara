/**
 * ModalStackManager — Gerenciador Global de Pilha de Modais, Z-Index e Tecla ESC
 *
 * Resolve dois problemas estruturais do sistema:
 * 1. Z-index / Backdrop parcial: todo modal/overlay visível recebe automaticamente um
 *    z-index dinâmico a partir de BASE_Z (110000, +10 por camada), garantindo que
 *    cubra 100% da viewport acima de sidebar, header, mapas, dropdowns e barras flutuantes,
 *    e que modais abertos sobre outros sempre fiquem na frente.
 * 2. Tecla ESC fechando a janela errada: intercepta Escape na fase de captura (capture)
 *    no window antes de qualquer listener espalhado nas páginas e fecha exclusivamente
 *    o modal do topo da pilha.
 */
(function () {
    if (window.ModalStackManager && window.ModalStackManager.__initialized) return;

    const BASE_Z = 110000;
    const Z_STEP = 10;

    // Pilha ordenada da base (index 0) até o topo (index length - 1)
    let stack = [];

    // Mapa de funções de fechamento conhecidas por ID de modal
    const knownClosers = {
        'system-dialog-modal': (el) => {
            const cancelBtn = document.getElementById('system-dialog-cancel-btn');
            const confirmBtn = document.getElementById('system-dialog-confirm-btn');
            if (cancelBtn && !cancelBtn.classList.contains('hidden')) {
                cancelBtn.click();
            } else if (confirmBtn) {
                confirmBtn.click();
            } else {
                hideGenericModal(el);
            }
        },
        'confirm-modal': (el) => {
            if (typeof window.closeConfirmModal === 'function') {
                window.closeConfirmModal();
            } else {
                hideGenericModal(el);
            }
        },
        'modalGaleriaFotosCloudinary': (el) => {
            if (typeof window.fecharGaleriaFotosModal === 'function') {
                window.fecharGaleriaFotosModal();
            } else {
                hideGenericModal(el);
            }
        },
        'modalDetalhesOSAuditoria': (el) => {
            if (typeof window.fecharDetalhesOSModal === 'function') {
                window.fecharDetalhesOSModal();
            } else {
                hideGenericModal(el);
            }
        },
        'modal-mapa-ponto': (el) => {
            if (typeof window.closeMapaPontoModal === 'function') {
                window.closeMapaPontoModal();
            } else {
                hideGenericModal(el);
            }
        },
        'modal-mapa-pendentes-aprovacao': (el) => {
            if (typeof window.fecharMapaPendentesAprovacaoModal === 'function') {
                window.fecharMapaPendentesAprovacaoModal();
            } else {
                hideGenericModal(el);
            }
        },
        'modal-historico-plaqueta': (el) => {
            if (typeof window.fecharModalHistoricoPlaqueta === 'function') {
                window.fecharModalHistoricoPlaqueta();
            } else {
                hideGenericModal(el);
            }
        },
        'modal-corrigir-plaqueta-os': (el) => {
            const btn = document.getElementById('corr-plaq-btn-fechar') || document.getElementById('corr-plaq-btn-cancelar');
            if (btn) btn.click();
            else hideGenericModal(el);
        },
        'modal-abertura-os': (el) => {
            if (typeof window.closeNovaOSModal === 'function') {
                window.closeNovaOSModal();
            } else {
                hideGenericModal(el);
            }
        },
        'modal-finalizar-os': (el) => {
            if (typeof window.closeFinalizarOSModal === 'function') {
                window.closeFinalizarOSModal();
            } else {
                hideGenericModal(el);
            }
        },
        'modal-foto-lightbox': (el) => {
            if (window.fotosController && typeof window.fotosController.closeLightbox === 'function') {
                window.fotosController.closeLightbox();
            } else {
                hideGenericModal(el);
            }
        },
        'modalSolicitarProrrogacao': (el) => {
            if (window.prorrogacoesController && typeof window.prorrogacoesController.fecharModalSolicitacao === 'function') {
                window.prorrogacoesController.fecharModalSolicitacao();
            } else {
                hideGenericModal(el);
            }
        },
        'modalAnalisarProrrogacao': (el) => {
            if (window.prorrogacoesController && typeof window.prorrogacoesController.fecharModalAnalise === 'function') {
                window.prorrogacoesController.fecharModalAnalise();
            } else {
                hideGenericModal(el);
            }
        },
        'modal-filtro-area': (el) => {
            if (typeof window.fecharModalFiltroArea === 'function') {
                window.fecharModalFiltroArea();
            } else if (window.relatorioController && typeof window.relatorioController.fecharModalFiltroArea === 'function') {
                window.relatorioController.fecharModalFiltroArea();
            } else {
                fallbackCloseModal(el);
            }
        },
        'modalCameraInterna': (el) => {
            if (typeof window.fecharCameraInterna === 'function') {
                window.fecharCameraInterna();
            } else {
                fallbackCloseModal(el);
            }
        }
    };

    // Closers customizados registrados em tempo de execução
    const customClosers = new Map();

    // Elementos que NÃO são modais (toasts, barras flutuantes, popovers, dropdowns, loaders não-bloqueantes)
    const IGNORED_IDS = new Set([
        'sidebar',
        'top-header',
        'audit-global-popover',
        'barra-flutuante-rota-painel',
        'barra-flutuante-rota-auditoria',
        'sistema-notificacao-toast',
        'scroll-to-top-btn',
        'mobile-bottom-nav',
        'sidebar-mobile-backdrop',
        'mobile-dropdown-backdrop',
        'btn-scroll-bottom'
    ]);

    function isModalOverlayElement(el) {
        if (!el || el.nodeType !== 1) return false;
        if (el.hasAttribute('data-modal-ignore')) return false;

        const id = el.id || '';
        if (IGNORED_IDS.has(id)) return false;
        if (id.includes('dropdown') || id.includes('popover') || id.includes('toast')) return false;

        const cls = typeof el.className === 'string' ? el.className : '';
        if (cls.includes('modal-overlay')) return true;

        // Padrão Tailwind predominante no sistema: fixed inset-0
        const hasFixedInset = cls.includes('fixed') && cls.includes('inset-0');
        if (hasFixedInset) return true;

        // Fallback via computedStyle para overlays sem Tailwind inset-0
        if (id && (id.toLowerCase().includes('modal') || id.toLowerCase().includes('dialog') || id.toLowerCase().includes('lightbox'))) {
            const style = window.getComputedStyle(el);
            if (style.position === 'fixed' && style.top === '0px' && style.left === '0px') {
                return true;
            }
        }

        return false;
    }

    function isElementVisible(el) {
        if (!el || !el.isConnected) return false;
        if (el.classList.contains('hidden')) return false;
        if (el.style.display === 'none') return false;
        if (el.getAttribute('aria-hidden') === 'true') return false;

        const computed = window.getComputedStyle(el);
        if (computed.display === 'none' || computed.visibility === 'hidden') return false;

        // Em Abrir.html, .modal-overlay usa opacity: 0 + pointer-events: none quando fechado
        if (el.classList.contains('modal-overlay') && !el.classList.contains('active') && !el.classList.contains('show')) {
            if (parseFloat(computed.opacity) === 0 && computed.pointerEvents === 'none') {
                return false;
            }
        }

        return true;
    }

    function hideGenericModal(el) {
        if (!el) return;
        el.classList.add('hidden');
        el.classList.remove('flex', 'active', 'show');
        if (el.classList.contains('modal-overlay')) {
            el.style.display = 'none';
        }
    }

    function fallbackCloseModal(el) {
        if (!el) return;

        // 1. Se o elemento tiver atributo data-modal-close em algum botão interno
        const explicitCloseBtn = el.querySelector('[data-modal-close]');
        if (explicitCloseBtn && typeof explicitCloseBtn.click === 'function') {
            explicitCloseBtn.click();
            return;
        }

        // 2. Se o próprio overlay tiver onclick de backdrop (ex: onclick="if (event.target === this) fecharX()")
        if (typeof el.onclick === 'function' || el.getAttribute('onclick')) {
            const evt = new MouseEvent('click', { bubbles: false, cancelable: true, view: window });
            el.dispatchEvent(evt);
            // Aguarda micro-verificação: se ainda estiver visível e sem animação de saída, tenta botão close
            if (!isElementVisible(el)) return;
        }

        // 3. Procura botão de fechar (ícone Material "close" ou título/texto Fechar/Cancelar)
        const buttons = Array.from(el.querySelectorAll('button'));
        const closeIconBtn = buttons.find((btn) => {
            const icon = btn.querySelector('.material-symbols-outlined');
            if (icon && icon.textContent.trim() === 'close') return true;
            const title = (btn.getAttribute('title') || btn.getAttribute('aria-label') || '').toLowerCase();
            return title.includes('fechar') || title.includes('close');
        });
        if (closeIconBtn) {
            closeIconBtn.click();
            return;
        }

        const cancelBtn = buttons.find((btn) => {
            const txt = (btn.textContent || '').trim().toLowerCase();
            return txt === 'cancelar' || txt === 'fechar' || txt === 'voltar';
        });
        if (cancelBtn) {
            cancelBtn.click();
            return;
        }

        // 4. Último recurso: oculta o overlay diretamente
        hideGenericModal(el);
    }

    function closeModalElement(el) {
        if (!el) return;

        // Modais explicitamente bloqueantes (ex: bloqueio de sessão / authGuard) podem optar por não fechar com ESC
        if (el.hasAttribute('data-modal-no-esc')) return;

        // 1. Closer customizado registrado via API
        if (customClosers.has(el)) {
            const fn = customClosers.get(el);
            if (typeof fn === 'function') {
                fn(el);
                return;
            }
        }
        if (el.id && customClosers.has(el.id)) {
            const fn = customClosers.get(el.id);
            if (typeof fn === 'function') {
                fn(el);
                return;
            }
        }

        // 2. Closer conhecido pelo ID
        if (el.id && typeof knownClosers[el.id] === 'function') {
            knownClosers[el.id](el);
            return;
        }

        // 3. Fallback inteligente (backdrop click / botão close / ocultar)
        fallbackCloseModal(el);
    }

    function applyStackZIndexes() {
        // Remove referências desconectadas ou ocultas
        stack = stack.filter((el) => el && el.isConnected && isElementVisible(el));

        stack.forEach((el, idx) => {
            const z = String(BASE_Z + (idx + 1) * Z_STEP);
            if (el.style.getPropertyValue('z-index') !== z || el.style.getPropertyPriority('z-index') !== 'important') {
                el.style.setProperty('z-index', z, 'important');
            }
            if (el.getAttribute('data-modal-stack-index') !== String(idx)) {
                el.setAttribute('data-modal-stack-index', String(idx));
            }
        });

        const drawerOpen = Boolean(document.body && document.body.classList.contains('sidebar-mobile-open'));
        if (document.documentElement) {
            document.documentElement.classList.toggle('modal-open-lock', stack.length > 0 || drawerOpen);
        }
    }

    function pushModal(el) {
        if (!el || !isModalOverlayElement(el) || !isElementVisible(el)) return;

        // Garante que o modal seja filho direto de document.body para não ficar preso em stacking contexts
        if (el.parentElement && el.parentElement !== document.body && !el.hasAttribute('data-modal-keep-parent')) {
            document.body.appendChild(el);
        }

        const existingIdx = stack.indexOf(el);
        if (existingIdx !== -1) {
            // Se já está no topo, apenas garante o z-index
            if (existingIdx === stack.length - 1) {
                applyStackZIndexes();
                return;
            }
            // Move para o topo apenas se foi reaberto
            stack.splice(existingIdx, 1);
        }

        stack.push(el);
        applyStackZIndexes();
        if (el.querySelector && el.querySelector('.mapboxgl-map, canvas.mapboxgl-canvas')) {
            setTimeout(() => {
                try {
                    window.dispatchEvent(new Event('resize'));
                } catch (e) {}
            }, 120);
        }
    }

    function removeModal(el) {
        const idx = stack.indexOf(el);
        if (idx !== -1) {
            stack.splice(idx, 1);
            if (el && el.removeAttribute) {
                el.removeAttribute('data-modal-stack-index');
            }
            applyStackZIndexes();
        }
    }

    function syncAllModals() {
        if (!document.body) return;

        // 1. Limpa da pilha os que ficaram ocultos ou desconectados
        const prevLen = stack.length;
        stack = stack.filter((el) => el && el.isConnected && isElementVisible(el));

        // 2. Verifica todos os filhos diretos do body que sejam modais visíveis
        const bodyChildren = Array.from(document.body.children);
        for (const el of bodyChildren) {
            if (!isModalOverlayElement(el)) continue;
            if (isElementVisible(el)) {
                if (!stack.includes(el)) {
                    stack.push(el);
                }
            }
        }

        if (stack.length > 0 || prevLen > 0) {
            applyStackZIndexes();
        }
    }

    // Observador para manter a pilha sincronizada automaticamente com todos os modais do sistema
    let observer = null;
    let observedElements = new WeakSet();

    function observeModalAttributes(el) {
        if (!observer || !el || observedElements.has(el)) return;
        observedElements.add(el);
        observer.observe(el, {
            attributes: true,
            attributeFilter: ['class', 'style', 'aria-hidden']
        });
    }

    function initObserver() {
        if (!document.body || observer) return;

        observer = new MutationObserver((mutations) => {
            let needsSync = false;

            for (const m of mutations) {
                if (m.type === 'childList') {
                    m.addedNodes.forEach((node) => {
                        if (node.nodeType !== 1) return;
                        if (isModalOverlayElement(node)) {
                            observeModalAttributes(node);
                            if (isElementVisible(node)) {
                                pushModal(node);
                            }
                        }
                    });
                    m.removedNodes.forEach((node) => {
                        if (node.nodeType !== 1) return;
                        if (stack.includes(node)) {
                            removeModal(node);
                        }
                    });
                } else if (m.type === 'attributes') {
                    const target = m.target;
                    if (!isModalOverlayElement(target)) continue;

                    const visible = isElementVisible(target);
                    const inStack = stack.includes(target);

                    if (visible && !inStack) {
                        pushModal(target);
                    } else if (!visible && inStack) {
                        removeModal(target);
                    } else if (visible && inStack) {
                        needsSync = true;
                    }
                }
            }

            if (needsSync) {
                applyStackZIndexes();
            }
        });

        // Observa filhos diretos do body (adição/remoção de modais dinâmicos ou navegação SPA)
        observer.observe(document.body, { childList: true });

        // Observa atributos dos modais já presentes no body
        Array.from(document.body.children).forEach((el) => {
            if (isModalOverlayElement(el)) {
                observeModalAttributes(el);
            }
        });

        // Sincronização inicial caso algum modal já tenha nascido aberto
        syncAllModals();
    }

    // Listener GLOBAL de Escape na fase de CAPTURA (executa antes de qualquer listener da página)
    function handleGlobalKeydown(e) {
        if (e.key !== 'Escape') return;

        // Sincroniza antes de decidir qual está no topo
        syncAllModals();

        if (stack.length === 0) {
            if (document.body && document.body.classList.contains('sidebar-mobile-open') && typeof window.closeMobileSidebar === 'function') {
                e.preventDefault();
                window.closeMobileSidebar();
            }
            return;
        }

        const topModal = stack[stack.length - 1];
        if (!topModal || !topModal.isConnected || !isElementVisible(topModal)) {
            syncAllModals();
            return;
        }

        // Impede que listeners antigos em document/window fechem modais de trás!
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();

        closeModalElement(topModal);
    }

    window.addEventListener('keydown', handleGlobalKeydown, true);

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initObserver, { once: true });
    } else {
        initObserver();
    }

    // API pública para controle explícito ou depuração
    window.ModalStackManager = {
        __initialized: true,
        BASE_Z,
        Z_STEP,
        registerCloser(idOrEl, closerFn) {
            customClosers.set(idOrEl, closerFn);
        },
        unregisterCloser(idOrEl) {
            customClosers.delete(idOrEl);
        },
        bringToFront(elOrId) {
            const el = typeof elOrId === 'string' ? document.getElementById(elOrId) : elOrId;
            if (!el) return;
            observeModalAttributes(el);
            pushModal(el);
        },
        closeTop() {
            syncAllModals();
            if (stack.length === 0) return false;
            const top = stack[stack.length - 1];
            closeModalElement(top);
            return true;
        },
        getStack() {
            syncAllModals();
            return stack.slice();
        },
        rescan() {
            if (!document.body) return;
            Array.from(document.body.children).forEach((el) => {
                if (isModalOverlayElement(el)) {
                    observeModalAttributes(el);
                }
            });
            syncAllModals();
        }
    };
})();

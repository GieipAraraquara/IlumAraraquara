/**
 * MobileTableCards — Engine de Mobile Card View, Toggle Cards | Tabela e Dropdowns Bottom-Sheet
 *
 * Responsável por:
 * 1. Portal de dropdowns em telas < 768px (bottom sheet ancorado com backdrop) e posicionamento
 *    ancorado ao gatilho em telas >= 768px.
 * 2. Conversão automática e não-destrutiva de tabelas operacionais em Mobile Card View (< 768px)
 *    via 6 perfis de domínio dedicados (v3), preservando 100% do layout desktop e sincronizando
 *    checkboxes, badges, filtros e ações.
 */
(function () {
    if (window.MobileTableCards && window.MobileTableCards.__initialized) return;

    const DEFAULT_TABLES = [
        'os-table',
        'pendentes-os-table',
        'pedidos-prorrogacao-table',
        'pedidos-reavaliacao-table',
        'praca-services-table',
        'completed-services-table',
        'emergencia-services-table',
        'medicao-materiais-table',
        'medicao-protocolos-table',
        'tabela-glosas-os',
        'tabela-ocorrencias-medicao',
        'plaquetas-table',
        'tabela-aprovacao-coord',
        'tabela-historico-movimentacoes',
        'tabela-catalogo-materiais',
        'tabela-whitelist-materiais',
        'tabela-usuarios',
    ];

    const STORAGE_PREFIX = 'mobile_table_view_';
    const observedTbodies = new WeakSet();
    const observedTheads = new WeakSet();
    const pendingSyncFrames = new Map();
    const tableConfigs = new Map();

    // =========================================================================
    // Parte 1 — Portal Dropdown Mobile Bottom Sheet
    // =========================================================================

    function closeDropdownBackdrop() {
        const backdrop = document.getElementById('mobile-dropdown-backdrop');
        if (backdrop) {
            backdrop.onclick = null;
            backdrop.remove();
        }
        document.querySelectorAll('.mobile-dropdown-sheet').forEach((el) => {
            el.classList.remove('mobile-dropdown-sheet');
            el.style.zIndex = '';
        });
    }

    function ensureMobileBackdrop() {
        let backdrop = document.getElementById('mobile-dropdown-backdrop');
        if (!backdrop) {
            backdrop = document.createElement('div');
            backdrop.id = 'mobile-dropdown-backdrop';
            backdrop.setAttribute('data-modal-ignore', 'true');
            backdrop.className = 'fixed inset-0 bg-slate-900/50 backdrop-blur-sm';
            document.body.appendChild(backdrop);
        }
        backdrop.classList.remove('hidden');
        backdrop.style.display = 'block';
        backdrop.style.zIndex = '99998';
        return backdrop;
    }

    function openDropdownMobileAware(triggerBtn, dropdownEl, options = {}) {
        if (!triggerBtn || !dropdownEl) return;

        if (dropdownEl.parentElement !== document.body) {
            document.body.appendChild(dropdownEl);
        }

        if (window.innerWidth < 768) {
            const backdrop = ensureMobileBackdrop();
            backdrop.onclick = function () {
                if (typeof options.onClose === 'function') {
                    options.onClose();
                } else {
                    dropdownEl.classList.add('hidden');
                    dropdownEl.style.display = 'none';
                }
                closeDropdownBackdrop();
            };

            dropdownEl.classList.add('mobile-dropdown-sheet');
            dropdownEl.classList.remove('hidden');
            dropdownEl.style.display = 'block';
            dropdownEl.style.position = 'fixed';
            dropdownEl.style.zIndex = '99999';
            dropdownEl.style.top = '';
            dropdownEl.style.left = '';
            dropdownEl.style.right = '';
            dropdownEl.style.bottom = '';
            return;
        }

        closeDropdownBackdrop();
        dropdownEl.classList.remove('mobile-dropdown-sheet');
        dropdownEl.classList.remove('hidden');
        dropdownEl.style.position = 'fixed';
        dropdownEl.style.zIndex = '99999';
        dropdownEl.style.display = 'block';
        dropdownEl.style.bottom = 'auto';

        const rect = triggerBtn.getBoundingClientRect();
        const ddRect = dropdownEl.getBoundingClientRect();
        const dropdownHeight = ddRect.height || dropdownEl.offsetHeight || 280;
        const spaceBelow = window.innerHeight - rect.bottom;
        const spaceAbove = rect.top;

        if (spaceBelow < dropdownHeight && spaceAbove > spaceBelow) {
            const topAbove = Math.max(12, rect.top - dropdownHeight - 6);
            dropdownEl.style.top = topAbove + 'px';
        } else {
            const maxTop = Math.max(12, window.innerHeight - dropdownHeight - 12);
            const topBelow = Math.min(rect.bottom + 6, maxTop);
            dropdownEl.style.top = Math.max(12, topBelow) + 'px';
        }

        if (options.alignRight) {
            dropdownEl.style.left = 'auto';
            const rightPos = Math.max(12, window.innerWidth - rect.right);
            dropdownEl.style.right = rightPos + 'px';
        } else {
            dropdownEl.style.right = 'auto';
            const maxLeft = Math.max(12, window.innerWidth - 300);
            const clampedLeft = Math.min(Math.max(12, rect.left), maxLeft);
            dropdownEl.style.left = clampedLeft + 'px';
        }
    }

    // =========================================================================
    // Parte 2 — Helpers de Persistência, DOM, Sanitização & Ações
    // =========================================================================

    function getViewMode(tableId) {
        try {
            const saved = sessionStorage.getItem(STORAGE_PREFIX + tableId);
            return saved === 'table' ? 'table' : 'cards';
        } catch (e) {
            return 'cards';
        }
    }

    function saveViewMode(tableId, mode) {
        const normalized = mode === 'table' ? 'table' : 'cards';
        try {
            sessionStorage.setItem(STORAGE_PREFIX + tableId, normalized);
        } catch (e) {
            // Ignora erro caso sessionStorage esteja indisponível
        }
    }

    function getTableWrapper(table) {
        if (!table) return null;
        return table.closest('.table-responsive-scroll, .overflow-x-auto') || table.parentElement;
    }

    function isElementHidden(el) {
        if (!el) return true;
        if (el.hidden || el.classList.contains('hidden')) return true;
        if (el.style && el.style.display === 'none') return true;
        return false;
    }

    function hasHiddenAncestorInside(el, boundary) {
        let cur = el;
        while (cur && cur !== boundary) {
            if (isElementHidden(cur)) return true;
            cur = cur.parentElement;
        }
        return false;
    }

    function extractHeaderLabel(th) {
        if (!th) return '';
        const vertEl = th.querySelector('.vertical-header-text');
        if (vertEl) {
            const childDivs = Array.from(vertEl.children).filter((ch) => ch.tagName === 'DIV');
            const raw = childDivs.length > 0
                ? childDivs.map((d) => (d.textContent || '').trim()).filter(Boolean).join(' ')
                : (vertEl.textContent || '');
            return raw.replace(/\s+/g, ' ').trim();
        }

        const clone = th.cloneNode(true);
        clone.querySelectorAll(
            '.header-tooltip, .resizer, [id*="dropdown"], [id*="Dropdown"], [id*="indicator"], [id*="dot"], .material-symbols-outlined, input, select, textarea, .hidden'
        ).forEach((n) => n.remove());
        return (clone.textContent || '').replace(/\s+/g, ' ').trim();
    }

    function extractCleanText(el) {
        if (!el) return '';
        const clone = el.cloneNode(true);
        clone.querySelectorAll(
            '.header-tooltip, .material-symbols-outlined, .resizer, [id*="dropdown"], [id*="Dropdown"], [id*="indicator"], [id*="dot"], input, select, textarea, .hidden'
        ).forEach((n) => n.remove());
        return (clone.textContent || '').replace(/\s+/g, ' ').trim();
    }

    function extractCellText(cell) {
        if (!cell) return '';
        const clone = cell.cloneNode(true);
        const origSelects = cell.querySelectorAll('select');
        const cloneSelects = clone.querySelectorAll('select');
        cloneSelects.forEach((cSel, idx) => {
            const origSel = origSelects[idx];
            let selText = '';
            if (origSel && origSel.options && origSel.selectedIndex >= 0 && origSel.options[origSel.selectedIndex]) {
                selText = (origSel.options[origSel.selectedIndex].textContent || '').replace(/\s+/g, ' ').trim();
            }
            const txtNode = document.createTextNode(selText ? ` ${selText} ` : '');
            if (cSel.parentNode) {
                cSel.parentNode.replaceChild(txtNode, cSel);
            }
        });
        clone.querySelectorAll('.material-symbols-outlined, input, textarea, .hidden').forEach((n) => n.remove());
        return (clone.textContent || '').replace(/\s+/g, ' ').trim();
    }

    function isInlineExpandToggle(el) {
        if (!el) return false;
        const oc = (el.getAttribute('onclick') || '').toLowerCase();
        if (oc.includes('toggleinlinepoints')) return true;
        const title = (el.getAttribute('title') || '').toLowerCase();
        if (title.includes('expandir/recolher')) return true;
        const btnTextEl = el.querySelector('.btn-text');
        if (btnTextEl && /^\+\d+$/.test((btnTextEl.textContent || '').trim())) return true;
        const cleanTxt = extractCleanText(el);
        return /^\+\d+$/.test(cleanTxt);
    }

    function extractInlineExpandCount(cell) {
        if (!cell) return null;
        const candidates = cell.querySelectorAll('button, a');
        for (const el of candidates) {
            if (hasHiddenAncestorInside(el, cell)) continue;
            if (!isInlineExpandToggle(el)) continue;
            const btnTextEl = el.querySelector('.btn-text');
            const label = btnTextEl ? (btnTextEl.textContent || '').trim() : extractCleanText(el);
            if (/^\+\d+$/.test(label)) {
                return { label, el };
            }
        }
        return null;
    }

    function cleanClonedBadgeClasses(cls) {
        const rawTokens = String(cls || '').split(/\s+/).filter(Boolean);
        const stripPattern = /^(?:w-\[\d+px\]|min-w-\[\d+px\]|max-w-full|w-full|inline-block|inline-flex|flex|block|truncate|px-3|px-2\.5|px-2|py-1\.5|py-1|py-0\.5|pr-6|text-center|text-left|appearance-none|\[background-image:none\]|bg-none|outline-none|focus:ring-0|cursor-pointer|cursor-not-allowed|pointer-events-none|opacity-50|problem-select|status-badge|border-0|rounded-full|rounded-md|rounded-lg|rounded|transition-colors|shadow-2xs|shadow-\[[^\]]+\])$/;
        const preserved = rawTokens.filter((tk) => !stripPattern.test(tk));
        return ['inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold max-w-full', ...preserved].join(' ');
    }

    function cloneSafeInlineSpan(el) {
        if (!el) return null;
        if (el.tagName === 'SELECT') {
            const opt = el.options && el.selectedIndex >= 0 ? el.options[el.selectedIndex] : null;
            const text = opt ? (opt.textContent || '').replace(/\s+/g, ' ').trim() : '';
            if (!text) return null;
            return {
                text,
                className: cleanClonedBadgeClasses(el.className),
                iconName: '',
            };
        }
        const iconEl = el.querySelector('.material-symbols-outlined');
        const iconName = iconEl && !isElementHidden(iconEl) ? (iconEl.textContent || '').trim() : '';
        const text = extractCleanText(el);
        if (!text) return null;
        return {
            text,
            className: cleanClonedBadgeClasses(el.className),
            iconName,
        };
    }

    const TONE_SUCCESS = 'bg-success-container/70 text-on-success-container border border-success/25 hover:bg-success-container';
    const TONE_INFO = 'bg-secondary-fixed/70 text-on-secondary-fixed-variant border border-secondary/20 hover:bg-secondary-fixed';
    const TONE_WARNING = 'bg-warning-container/70 text-on-warning-container border border-warning/25 hover:bg-warning-container';
    const TONE_ERROR = 'bg-error-container/70 text-on-error-container border border-error/25 hover:bg-error-container';
    const TONE_SPECIAL = 'bg-special-container/70 text-on-special-container border border-special/25 hover:bg-special-container';

    const BADGE_PRIORITY = {
        'badge-error': 5,
        'badge-warning': 4,
        'badge-special': 3,
        'badge-info': 2,
        'badge-success': 1,
        'badge-neutral': 0,
    };

    function describeAction(origEl, context = {}) {
        const iconEl = origEl ? origEl.querySelector('.material-symbols-outlined') : null;
        const iconName = iconEl ? (iconEl.textContent || '').trim() : '';
        const cls = origEl ? (origEl.className || '') : '';
        const title = origEl ? (origEl.getAttribute('title') || origEl.getAttribute('aria-label') || '').trim() : '';
        const tLower = title.toLowerCase();
        const visibleText = origEl ? extractCleanText(origEl) : '';

        let tableIsAuditoria = Boolean(context.isAuditoria);
        if (context.isAuditoria === undefined && origEl && origEl.closest) {
            const tbl = origEl.closest('table');
            if (tbl && tbl.id === 'os-table' && (tbl.querySelector('th.th-vertical, th.col-audit') || tbl.querySelector('tbody .audit-badge'))) {
                tableIsAuditoria = true;
            }
        }

        let spec = null;

        if (iconName === 'task_alt' || iconName === 'check_circle') {
            const label = (/concluir.*auditoria/i.test(title) || (cls.includes('btn-complete') && tableIsAuditoria)) ? 'Concluir' : 'Finalizar';
            spec = { label, iconColorClass: 'text-success', hoverBgClass: 'hover:bg-success-container/60', primaryToneClass: TONE_SUCCESS, priority: 10 };
        } else if (iconName === 'check' || iconName === 'thumb_up' || iconName === 'verified') {
            spec = { label: 'Aprovar', iconColorClass: 'text-success', hoverBgClass: 'hover:bg-success-container/60', primaryToneClass: TONE_SUCCESS, priority: 10 };
        } else if (iconName === 'lock_open') {
            spec = { label: 'Liberar', iconColorClass: 'text-success', hoverBgClass: 'hover:bg-success-container/60', primaryToneClass: TONE_SUCCESS, priority: 18 };
        } else if (iconName === 'visibility' || iconName === 'open_in_new') {
            spec = { label: 'Detalhes', iconColorClass: 'text-secondary', hoverBgClass: 'hover:bg-secondary-fixed/50', primaryToneClass: TONE_INFO, priority: 20 };
        } else if (iconName === 'rate_review') {
            spec = { label: 'Reavaliar', iconColorClass: 'text-special', hoverBgClass: 'hover:bg-special-container/60', primaryToneClass: TONE_SPECIAL, priority: 25 };
        } else if (iconName === 'edit' || iconName === 'edit_note') {
            spec = { label: 'Editar', iconColorClass: 'text-on-surface-variant hover:text-secondary', hoverBgClass: 'hover:bg-surface-container-high', primaryToneClass: TONE_INFO, priority: 30 };
        } else if (iconName === 'edit_location_alt') {
            spec = { label: 'Plaqueta', iconColorClass: 'text-warning', hoverBgClass: 'hover:bg-warning-container/60', primaryToneClass: TONE_WARNING, priority: 32 };
        } else if (iconName === 'more_time' || iconName === 'schedule') {
            spec = { label: 'Prorrogar', iconColorClass: 'text-warning', hoverBgClass: 'hover:bg-warning-container/60', primaryToneClass: TONE_WARNING, priority: 34 };
        } else if (iconName === 'lock') {
            spec = { label: 'Bloquear', iconColorClass: 'text-warning', hoverBgClass: 'hover:bg-warning-container/60', primaryToneClass: TONE_WARNING, priority: 35 };
        } else if (iconName === 'undo' || iconName === 'replay') {
            const label = (cls.includes('btn-uncomplete') || /desfazer/i.test(title)) ? 'Desfazer' : 'Reverter';
            spec = { label, iconColorClass: 'text-secondary', hoverBgClass: 'hover:bg-secondary-fixed/50', primaryToneClass: TONE_INFO, priority: 40 };
        } else if (iconName === 'map' || iconName === 'location_on') {
            spec = { label: 'Mapa', iconColorClass: 'text-secondary', hoverBgClass: 'hover:bg-secondary-fixed/50', primaryToneClass: TONE_INFO, priority: 42 };
        } else if (iconName === 'history') {
            spec = { label: 'Histórico', iconColorClass: 'text-special', hoverBgClass: 'hover:bg-special-container/60', primaryToneClass: TONE_SPECIAL, priority: 44 };
        } else if (iconName === 'photo_camera' || iconName === 'photo_library') {
            spec = { label: 'Fotos', iconColorClass: 'text-secondary', hoverBgClass: 'hover:bg-secondary-fixed/50', primaryToneClass: TONE_INFO, priority: 45 };
        } else if (iconName === 'gavel') {
            spec = { label: 'Glosa', iconColorClass: 'text-error', hoverBgClass: 'hover:bg-error-container/60', primaryToneClass: TONE_ERROR, priority: 46 };
        } else if (iconName === 'compare') {
            spec = { label: 'Comparar', iconColorClass: 'text-secondary', hoverBgClass: 'hover:bg-secondary-fixed/50', primaryToneClass: TONE_INFO, priority: 48 };
        } else if (iconName === 'download') {
            spec = { label: 'Baixar', iconColorClass: 'text-secondary', hoverBgClass: 'hover:bg-secondary-fixed/50', primaryToneClass: TONE_INFO, priority: 49 };
        } else if (iconName === 'close') {
            const isCancel = cls.includes('btn-reject') || /cancelar/i.test(tLower);
            spec = { label: isCancel ? 'Cancelar' : 'Fechar', iconColorClass: 'text-error', hoverBgClass: 'hover:bg-error-container/60', primaryToneClass: TONE_ERROR, priority: 60 };
        } else if (iconName === 'thumb_down') {
            spec = { label: 'Rejeitar', iconColorClass: 'text-error', hoverBgClass: 'hover:bg-error-container/60', primaryToneClass: TONE_ERROR, priority: 60 };
        } else if (iconName === 'delete' || iconName === 'cancel' || iconName === 'block') {
            const label = /excluir|remover|deletar/i.test(tLower) ? 'Excluir' : /bloquear/i.test(tLower) ? 'Bloquear' : 'Cancelar';
            spec = { label, iconColorClass: 'text-error', hoverBgClass: 'hover:bg-error-container/60', primaryToneClass: TONE_ERROR, priority: 60 };
        } else {
            let label = '';
            if (visibleText && visibleText.length <= 14) {
                label = visibleText;
            } else {
                const raw = (visibleText || title || 'Ação').replace(/\s+/g, ' ').trim();
                const words = raw.split(' ').slice(0, 2).join(' ').replace(/[.,:;!?…\-–—]+$/g, '').trim();
                label = words || 'Ação';
                if (label.length > 14) label = label.slice(0, 13).trim() + '…';
            }
            spec = {
                label,
                iconColorClass: 'text-on-surface-variant hover:text-secondary',
                hoverBgClass: 'hover:bg-surface-container-high',
                primaryToneClass: TONE_INFO,
                priority: 50,
            };
        }

        return {
            origEl,
            iconName,
            fullTitle: title || spec.label,
            ...spec,
        };
    }

    function inferRailClass(badgeClass) {
        switch (badgeClass) {
            case 'badge-error':
                return 'border-l-error';
            case 'badge-warning':
                return 'border-l-warning';
            case 'badge-special':
                return 'border-l-special';
            case 'badge-success':
                return 'border-l-success';
            case 'badge-info':
                return 'border-l-secondary';
            default:
                return 'border-l-outline-variant';
        }
    }

    function inferBadgeClass(cellEl, text) {
        const classesText = [
            cellEl ? cellEl.className || '' : '',
            ...Array.from(cellEl ? cellEl.querySelectorAll('span, div, p, strong') : []).map((el) => el.className || ''),
        ].join(' ').toLowerCase();

        const lower = (text || '').toLowerCase();

        if (/\bbadge-error\b|error-container|text-error|\brose\b/.test(classesText)) return 'badge-error';
        if (/\bbadge-warning\b|warning-container|text-warning|\bamber\b|\byellow\b|\borange\b/.test(classesText)) return 'badge-warning';
        if (/\bbadge-success\b|success-container|text-success|\bemerald\b|\bgreen\b/.test(classesText)) return 'badge-success';
        if (/\bbadge-special\b|special-container|text-special|\bpurple\b|\bviolet\b/.test(classesText)) return 'badge-special';
        if (/\bbadge-info\b|secondary-fixed|text-secondary|\bsky\b|\bindigo\b/.test(classesText)) return 'badge-info';

        if (/vencid|atrasad|reprovad|glosad|cr[ií]tic|cancelad|erro|bloquead|emerg[eê]ncia|rejeitad|diverg/.test(lower)) return 'badge-error';
        if (/pendente|aten[çc][ãa]o|alerta|vence|aguardando|prorroga/.test(lower)) return 'badge-warning';
        if (/conclu[ií]d|aprovad|no prazo|dentro|pago|normal|finalizad|conforme|^ok$|^sim$/.test(lower)) return 'badge-success';
        if (/em andamento|aberta|aberto|execu[çc][ãa]o|an[áa]lise|encaminhad|iniciado/.test(lower)) return 'badge-info';

        return 'badge-neutral';
    }

    function createMaterialIcon(name, extraClass) {
        const icon = document.createElement('span');
        icon.className = 'material-symbols-outlined ' + (extraClass || 'text-[16px]');
        icon.textContent = name;
        return icon;
    }

    function buildCheckboxProxy(origCheckbox) {
        const proxyChk = document.createElement('input');
        proxyChk.type = 'checkbox';
        proxyChk.checked = Boolean(origCheckbox.checked);
        proxyChk.className = 'w-5 h-5 rounded border-outline-variant text-secondary focus:ring-secondary cursor-pointer shrink-0';
        proxyChk.setAttribute('aria-label', 'Selecionar registro');
        proxyChk.addEventListener('click', (e) => {
            e.stopPropagation();
            origCheckbox.click();
            proxyChk.checked = Boolean(origCheckbox.checked);
        });
        return proxyChk;
    }

    function attachCardClick(article, tr) {
        article.addEventListener('click', (e) => {
            if (e.target && e.target.closest('button, a, input, select, label')) return;
            tr.click();
        });
    }

    function collectActionsExcludingInline(cell, excludedEls = new Set(), context = {}) {
        const results = [];
        const seen = new Set();
        if (!cell || isElementHidden(cell)) return results;

        cell.querySelectorAll('button, a[href]').forEach((el) => {
            if (seen.has(el) || excludedEls.has(el)) return;
            if (hasHiddenAncestorInside(el, cell)) return;
            if (isInlineExpandToggle(el)) return;
            const oc = (el.getAttribute('onclick') || '').toLowerCase();
            if (el.classList.contains('btn-mapa-endereco') || oc.includes('abrirmapaponto')) return;
            seen.add(el);
            results.push(describeAction(el, context));
        });
        return results;
    }

    function buildActionFooter(actions, fallbackTr, context = {}) {
        if ((!actions || actions.length === 0) && (!fallbackTr || (!fallbackTr.hasAttribute('onclick') && !fallbackTr.hasAttribute('data-id')))) {
            return null;
        }

        const footer = document.createElement('div');
        footer.className = 'flex items-center justify-between gap-1.5 pt-2 border-t border-outline-variant/40';

        if (!actions || actions.length === 0) {
            const detailsBtn = document.createElement('button');
            detailsBtn.type = 'button';
            detailsBtn.title = 'Detalhes';
            detailsBtn.setAttribute('aria-label', 'Detalhes');
            detailsBtn.className = `min-h-[38px] px-3 rounded-lg text-xs font-semibold flex-1 min-w-0 inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${TONE_INFO}`;
            detailsBtn.appendChild(createMaterialIcon('visibility', 'text-[16px] shrink-0'));
            const lblSpan = document.createElement('span');
            lblSpan.className = 'truncate';
            lblSpan.textContent = 'Detalhes';
            detailsBtn.appendChild(lblSpan);
            detailsBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                fallbackTr.click();
            });
            footer.appendChild(detailsBtn);
            return footer;
        }

        const prepared = actions
            .map((a, idx) => ({ ...a, _idx: idx }))
            .sort((a, b) => (a.priority - b.priority) || (a._idx - b._idx))
            .slice(0, 5);

        const primaryAct = prepared[0];
        const primaryBtn = document.createElement('button');
        primaryBtn.type = 'button';
        primaryBtn.title = primaryAct.fullTitle;
        primaryBtn.setAttribute('aria-label', primaryAct.fullTitle);
        primaryBtn.className = `min-h-[38px] px-3 rounded-lg text-xs font-semibold flex-1 min-w-0 inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${primaryAct.primaryToneClass}`;
        if (primaryAct.iconName) {
            primaryBtn.appendChild(createMaterialIcon(primaryAct.iconName, 'text-[16px] shrink-0'));
        }
        const primaryLbl = document.createElement('span');
        primaryLbl.className = 'truncate';
        primaryLbl.textContent = primaryAct.label;
        primaryBtn.appendChild(primaryLbl);
        primaryBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            primaryAct.origEl.click();
        });
        footer.appendChild(primaryBtn);

        if (prepared.length > 1) {
            const secGroup = document.createElement('div');
            secGroup.className = 'flex items-center gap-1 shrink-0';
            prepared.slice(1).forEach((act) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.title = act.fullTitle;
                btn.setAttribute('aria-label', act.fullTitle);
                if (act.iconName) {
                    btn.className = `w-9 h-9 rounded-lg inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer ${act.iconColorClass} ${act.hoverBgClass}`;
                    btn.appendChild(createMaterialIcon(act.iconName, 'text-[20px] icon-default'));
                } else {
                    btn.className = `min-h-[36px] px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer ${act.iconColorClass} ${act.hoverBgClass}`;
                    btn.textContent = act.label;
                }
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    act.origEl.click();
                });
                secGroup.appendChild(btn);
            });
            footer.appendChild(secGroup);
        }

        return footer;
    }

    function buildInlineExpandPill(expandInfo) {
        if (!expandInfo) return null;
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = 'inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-secondary/10 text-secondary hover:bg-secondary/20 border border-secondary/20 shrink-0 cursor-pointer active:scale-95 transition-all';
        pill.title = expandInfo.el.getAttribute('title') || 'Expandir/Recolher';
        pill.textContent = expandInfo.label;
        pill.addEventListener('click', (e) => {
            e.stopPropagation();
            expandInfo.el.click();
        });
        return pill;
    }

    function extractPrimaryPointText(cell) {
        if (!cell) return '';
        const clone = cell.cloneNode(true);
        clone.querySelectorAll('.extra-points, .material-symbols-outlined, input, textarea, .hidden').forEach((n) => n.remove());
        clone.querySelectorAll('button, a').forEach((b) => {
            if (isInlineExpandToggle(b)) b.remove();
        });
        return (clone.textContent || '').replace(/\s+/g, ' ').trim();
    }

    function buildLocationRow(cell, excludedEls) {
        if (!cell) return null;
        const locInteractiveEl = cell.querySelector('a, button:not([onclick*="toggleInlinePoints"])');
        const expandInfo = extractInlineExpandCount(cell);
        if (locInteractiveEl && excludedEls) excludedEls.add(locInteractiveEl);

        let mainText = '';
        if (locInteractiveEl && !isElementHidden(locInteractiveEl)) {
            mainText = extractCleanText(locInteractiveEl);
        }
        if (!mainText) {
            mainText = extractPrimaryPointText(cell);
        }
        if (!mainText || mainText === '--' || mainText === '-' || mainText === '—') {
            return null;
        }

        const wrap = document.createElement('div');
        wrap.className = 'space-y-1';

        const row = document.createElement('div');
        row.className = 'flex items-start justify-between gap-2 text-xs text-on-surface';

        const left = document.createElement('div');
        left.className = 'flex items-start gap-1.5 min-w-0 flex-1';
        left.appendChild(createMaterialIcon('location_on', 'text-[16px] text-secondary shrink-0 mt-0.5'));

        const txt = document.createElement('span');
        txt.className = locInteractiveEl
            ? 'text-on-surface font-medium line-clamp-2 hover:text-secondary transition-colors'
            : 'text-on-surface font-medium line-clamp-2';
        txt.textContent = mainText;
        left.appendChild(txt);

        if (locInteractiveEl) {
            left.classList.add('cursor-pointer');
            left.addEventListener('click', (e) => {
                e.stopPropagation();
                locInteractiveEl.click();
            });
        }

        row.appendChild(left);

        if (expandInfo) {
            const pill = buildInlineExpandPill(expandInfo);
            if (pill) row.appendChild(pill);
        }

        wrap.appendChild(row);

        // Renderiza pontos extras já expandidos no desktop, se visíveis
        const extraWrap = cell.querySelector('.extra-points');
        if (extraWrap && !isElementHidden(extraWrap)) {
            const extraList = document.createElement('div');
            extraList.className = 'pl-5 space-y-1 border-l border-secondary/30 ml-2';
            extraWrap.querySelectorAll('button, a').forEach((subBtn) => {
                if (excludedEls) excludedEls.add(subBtn);
                const subText = extractCleanText(subBtn);
                if (!subText) return;
                const subRow = document.createElement('button');
                subRow.type = 'button';
                subRow.className = 'flex items-start gap-1 text-[11px] text-on-surface-variant hover:text-secondary text-left cursor-pointer w-full';
                subRow.appendChild(createMaterialIcon('location_on', 'text-[14px] text-secondary/80 shrink-0 mt-0.5'));
                const subSpan = document.createElement('span');
                subSpan.className = 'line-clamp-2';
                subSpan.textContent = subText;
                subRow.appendChild(subSpan);
                subRow.addEventListener('click', (e) => {
                    e.stopPropagation();
                    subBtn.click();
                });
                extraList.appendChild(subRow);
            });
            if (extraList.childNodes.length > 0) {
                wrap.appendChild(extraList);
            }
        }

        return wrap;
    }

    // =========================================================================
    // Parte 3 — Chips de Filtro Rápidos
    // =========================================================================

    function findFilterTriggerInTh(th) {
        const candidates = th.querySelectorAll(
            '[id*="filter-trigger"], button[onclick*="Filter"], button[onclick*="Dropdown"], button[onclick*="filter"]'
        );
        for (const btn of candidates) {
            if (btn.closest('[id*="dropdown"], [id*="Dropdown"], [id*="menu"]')) continue;
            if (hasHiddenAncestorInside(btn, th)) continue;
            return btn;
        }
        return null;
    }

    function isFilterActiveInTh(th) {
        const indicators = th.querySelectorAll('[id*="indicator"], [id*="dot"], .bg-secondary');
        for (const ind of indicators) {
            if (ind.closest('[id*="dropdown"], [id*="Dropdown"]')) continue;
            if (ind.classList.contains('bg-secondary') && !ind.id.includes('indicator') && !ind.id.includes('dot') && !ind.classList.contains('rounded-full')) {
                continue;
            }
            if (!isElementHidden(ind)) return true;
        }
        return false;
    }

    function updateFilterChips(tableId) {
        const table = document.getElementById(tableId);
        const chipsContainer = document.querySelector(`[data-mobile-chips-for="${tableId}"]`);
        if (!table || !chipsContainer) return;

        const tHead = table.tHead || table.querySelector('thead');
        if (!tHead || !tHead.rows.length) {
            chipsContainer.replaceChildren();
            return;
        }

        const headerRow = tHead.rows[tHead.rows.length - 1];
        const fragment = document.createDocumentFragment();

        Array.from(headerRow.cells).forEach((th) => {
            if (isElementHidden(th)) return;
            const triggerBtn = findFilterTriggerInTh(th);
            if (!triggerBtn) return;

            const label = extractCleanText(triggerBtn) || extractHeaderLabel(th);
            if (!label) return;

            const active = isFilterActiveInTh(th);
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = [
                'shrink-0 inline-flex items-center gap-1.5 min-h-[34px] px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap',
                active
                    ? 'border-secondary bg-secondary-fixed text-on-secondary-fixed-variant'
                    : 'border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container-low',
            ].join(' ');

            if (active) {
                const dot = document.createElement('span');
                dot.className = 'w-1.5 h-1.5 rounded-full bg-secondary shrink-0';
                chip.appendChild(dot);
            }

            const txtSpan = document.createElement('span');
            txtSpan.textContent = label;
            chip.appendChild(txtSpan);

            chip.appendChild(createMaterialIcon('expand_more', active ? 'text-[14px] opacity-70' : 'text-[14px] opacity-60'));

            chip.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                triggerBtn.click();
            });

            fragment.appendChild(chip);
        });

        chipsContainer.replaceChildren(fragment);
    }

    // =========================================================================
    // Parte 4 — 6 Perfis de Renderização Especializada (v3)
    // =========================================================================

    function resolveProfile(tableId, table, headers) {
        const id = tableId || (table && table.id) || '';

        if (id === 'os-table' && table && (table.querySelector('th.th-vertical, th.col-audit') || table.querySelector('tbody .audit-badge'))) {
            return 'auditoria';
        }
        if (id === 'os-table' || id === 'pendentes-os-table') {
            return 'painel-os';
        }
        if (id === 'completed-services-table' || id === 'praca-services-table' || id === 'emergencia-services-table') {
            return 'completed';
        }
        if (
            id === 'medicao-materiais-table' ||
            id === 'medicao-protocolos-table' ||
            id === 'tabela-glosas-os' ||
            id === 'tabela-ocorrencias-medicao'
        ) {
            return 'medicao';
        }
        if (
            id === 'plaquetas-table' ||
            id === 'tabela-aprovacao-coord' ||
            id === 'tabela-historico-movimentacoes'
        ) {
            return 'plaquetas';
        }
        return 'generic';
    }

    // -------------------------------------------------------------------------
    // Perfil 1: Auditoria (#os-table em Auditoria.html)
    // -------------------------------------------------------------------------
    function buildAuditoriaCard(tr, headers, table) {
        const cells = Array.from(tr.cells || []);
        const article = document.createElement('article');
        const excludedEls = new Set();

        let origCheckbox = null;
        let checkboxCell = null;
        let protIdx = -1;
        let dataIdx = -1;
        let locIdx = -1;
        let actionIdx = -1;
        const divergences = [];

        cells.forEach((td, idx) => {
            const hdr = headers[idx] || { text: '', lowerText: '', isHidden: false, isAudit: false };
            const isAuditCol = td.classList.contains('col-audit') || Boolean(td.querySelector('.audit-badge')) || hdr.isAudit;

            if (isElementHidden(td) || hdr.isHidden) return;

            const chk = td.querySelector('input[type="checkbox"]');
            if (chk && !origCheckbox && !extractCellText(td)) {
                origCheckbox = chk;
                checkboxCell = td;
                return;
            }

            if (isAuditCol) {
                const sBadge = td.querySelector('.audit-badge.audit-s');
                if (sBadge && !isElementHidden(sBadge)) {
                    divergences.push({
                        label: hdr.text || `Critério ${idx + 1}`,
                        origBadgeEl: sBadge,
                    });
                }
                return;
            }

            if (actionIdx === -1 && (/a[çc][õo]es|op[çc][õo]es/.test(hdr.lowerText) || td.querySelector('.action-buttons'))) {
                actionIdx = idx;
                return;
            }

            if (protIdx === -1 && (/protocolo/.test(hdr.lowerText) || idx <= 1)) {
                protIdx = idx;
                return;
            }

            if (dataIdx === -1 && /data/.test(hdr.lowerText)) {
                dataIdx = idx;
                return;
            }

            if (locIdx === -1 && (/ponto|local|endere[çc]o|pra[çc]a/.test(hdr.lowerText) || td.querySelector('.material-symbols-outlined'))) {
                locIdx = idx;
            }
        });

        const isCompleted = tr.getAttribute('data-completed') === 'true' || tr.classList.contains('opacity-70');
        const railClass = divergences.length > 0 ? 'border-l-error' : 'border-l-success';

        article.className = [
            'bg-surface-container-lowest border border-outline-variant/70 border-l-[3px]',
            railClass,
            'rounded-xl p-3.5 shadow-xs space-y-2.5 cursor-pointer active:scale-[0.99] transition-transform',
            isCompleted ? 'opacity-80' : '',
        ].filter(Boolean).join(' ');

        // Top row: checkbox + Protocolo + Data | Conforme / N divergências + Auditada
        const topRow = document.createElement('div');
        topRow.className = 'flex items-start justify-between gap-2';

        const leftHead = document.createElement('div');
        leftHead.className = 'flex items-center gap-2 min-w-0 flex-1 flex-wrap';

        if (origCheckbox && checkboxCell && !isElementHidden(checkboxCell)) {
            leftHead.appendChild(buildCheckboxProxy(origCheckbox));
        }

        const protText = protIdx !== -1 ? (extractCellText(cells[protIdx]) || '—') : (tr.getAttribute('data-id') || '—');
        const protSpan = document.createElement('span');
        protSpan.className = 'font-mono font-bold text-[13.5px] text-on-surface tabular-nums truncate';
        protSpan.textContent = protText;
        leftHead.appendChild(protSpan);

        if (dataIdx !== -1) {
            const dataTxt = extractCellText(cells[dataIdx]);
            if (dataTxt) {
                const dataSpan = document.createElement('span');
                dataSpan.className = 'text-[11px] text-on-surface-variant tabular-nums shrink-0';
                dataSpan.textContent = dataTxt;
                leftHead.appendChild(dataSpan);
            }
        }

        topRow.appendChild(leftHead);

        const rightBadges = document.createElement('div');
        rightBadges.className = 'flex flex-wrap items-center justify-end gap-1 shrink-0';

        if (isCompleted) {
            const doneChip = document.createElement('span');
            doneChip.className = 'badge-neutral';
            doneChip.textContent = 'Auditada';
            rightBadges.appendChild(doneChip);
        }

        const statusBadge = document.createElement('span');
        if (divergences.length === 0) {
            statusBadge.className = 'badge-success inline-flex items-center gap-1';
            statusBadge.appendChild(createMaterialIcon('check_circle', 'text-[13px]'));
            const stTxt = document.createElement('span');
            stTxt.textContent = 'Conforme';
            statusBadge.appendChild(stTxt);
        } else {
            statusBadge.className = 'badge-error inline-flex items-center gap-1';
            statusBadge.appendChild(createMaterialIcon('error', 'text-[13px]'));
            const stTxt = document.createElement('span');
            stTxt.textContent = `${divergences.length} divergência${divergences.length > 1 ? 's' : ''}`;
            statusBadge.appendChild(stTxt);
        }
        rightBadges.appendChild(statusBadge);
        topRow.appendChild(rightBadges);
        article.appendChild(topRow);

        // Address row
        if (locIdx !== -1) {
            const locRow = buildLocationRow(cells[locIdx], excludedEls);
            if (locRow) article.appendChild(locRow);
        }

        // Divergences block
        if (divergences.length > 0) {
            const divWrap = document.createElement('div');
            divWrap.className = 'flex flex-wrap gap-1.5';
            divergences.forEach((divItem) => {
                const chip = document.createElement('button');
                chip.type = 'button';
                chip.className = 'inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold bg-error-container/60 text-on-error-container border border-error/20 active:opacity-80 cursor-pointer text-left';
                chip.textContent = divItem.label;
                chip.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (typeof divItem.origBadgeEl.click === 'function') {
                        divItem.origBadgeEl.click();
                    } else {
                        divItem.origBadgeEl.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
                    }
                });
                divWrap.appendChild(chip);
            });
            article.appendChild(divWrap);
        } else {
            const calm = document.createElement('p');
            calm.className = 'text-[11px] text-on-surface-variant';
            calm.textContent = 'Nenhuma divergência nos critérios ativos';
            article.appendChild(calm);
        }

        // Footer
        const actions = actionIdx !== -1 ? collectActionsExcludingInline(cells[actionIdx], excludedEls, { isAuditoria: true }) : [];
        const footer = buildActionFooter(actions, tr, { isAuditoria: true });
        if (footer) article.appendChild(footer);

        attachCardClick(article, tr);
        return article;
    }

    // -------------------------------------------------------------------------
    // Perfil 2: Painel OS (#os-table em Painel / Manutentor & #pendentes-os-table)
    // -------------------------------------------------------------------------
    function buildPainelOSCard(tr, headers, tableId) {
        const cells = Array.from(tr.cells || []);
        const article = document.createElement('article');
        const excludedEls = new Set();
        const isPendentes = tableId === 'pendentes-os-table';

        let origCheckbox = null;
        let checkboxCell = null;
        let protIdx = -1;
        let dataIdx = -1;
        let addrIdx = -1;
        let probIdx = -1;
        let statusIdx = -1;
        let actionIdx = -1;

        cells.forEach((td, idx) => {
            const hdr = headers[idx] || { text: '', lowerText: '', isHidden: false };
            if (isElementHidden(td) || hdr.isHidden) return;

            const chk = td.querySelector('input[type="checkbox"]');
            if (chk && !origCheckbox && !extractCellText(td)) {
                origCheckbox = chk;
                checkboxCell = td;
                return;
            }
            if (actionIdx === -1 && (/a[çc][õo]es|op[çc][õo]es/.test(hdr.lowerText) || td.querySelector('.action-buttons'))) {
                actionIdx = idx;
                return;
            }
            if (protIdx === -1 && (/protocolo/.test(hdr.lowerText) || idx <= 1)) {
                protIdx = idx;
                return;
            }
            if (dataIdx === -1 && /data/.test(hdr.lowerText)) {
                dataIdx = idx;
                return;
            }
            if (addrIdx === -1 && (/endere[çc]o|local|ponto|pra[çc]a/.test(hdr.lowerText) || td.querySelector('button[onclick*="abrirMapaPonto"]'))) {
                addrIdx = idx;
                return;
            }
            if (probIdx === -1 && (/problema/.test(hdr.lowerText) || td.querySelector('.problem-select'))) {
                probIdx = idx;
                return;
            }
            if (statusIdx === -1 && /status|motivo|situa[çc][ãa]o/.test(hdr.lowerText)) {
                statusIdx = idx;
            }
        });

        // 1. Extrai Protocolo + badge Emergencial
        let protText = '—';
        let emergText = '';
        if (protIdx !== -1) {
            const pCell = cells[protIdx];
            const firstSpan = pCell.querySelector('.font-mono');
            const emgIcon = Array.from(pCell.querySelectorAll('.material-symbols-outlined')).find((ic) => (ic.textContent || '').trim() === 'electric_bolt');
            if (firstSpan && emgIcon) {
                protText = extractCleanText(firstSpan) || '—';
                const emgWrap = emgIcon.parentElement;
                emergText = emgWrap ? extractCleanText(emgWrap) : 'Emergencial';
            } else {
                protText = extractCellText(pCell) || '—';
            }
        }

        // 2. Extrai Data + SLA badge
        let dateText = '';
        let slaInfo = null;
        if (dataIdx !== -1) {
            const dCell = cells[dataIdx];
            const allSpans = Array.from(dCell.querySelectorAll('span'));
            const slaSpan = allSpans.find((sp) => {
                if (isElementHidden(sp)) return false;
                const ic = sp.querySelector('.material-symbols-outlined');
                if (ic && /^(timer|warning|lock_clock|hourglass_empty)$/.test((ic.textContent || '').trim())) return true;
                return /\brounded\b/.test(sp.className || '') && /prazo|atras|vence|rest|pausad|emerg|dia|h\b/i.test(extractCleanText(sp));
            });
            if (slaSpan) {
                slaInfo = cloneSafeInlineSpan(slaSpan);
                const clone = dCell.cloneNode(true);
                clone.querySelectorAll('span').forEach((sp) => {
                    if (sp.querySelector('.material-symbols-outlined')) {
                        const icTxt = (sp.querySelector('.material-symbols-outlined').textContent || '').trim();
                        if (/^(timer|warning|lock_clock|hourglass_empty)$/.test(icTxt)) sp.remove();
                    }
                });
                clone.querySelectorAll('.material-symbols-outlined, .hidden').forEach((n) => n.remove());
                dateText = (clone.textContent || '').replace(/\s+/g, ' ').trim();
            } else {
                dateText = extractCellText(dCell);
            }
        }

        // 3. Extrai Problema (select ou span)
        let probInfo = null;
        if (probIdx !== -1) {
            const probCell = cells[probIdx];
            const sel = probCell.querySelector('select.problem-select, select');
            if (sel) {
                probInfo = cloneSafeInlineSpan(sel);
            } else {
                const sp = probCell.querySelector('span.rounded-full, span');
                probInfo = sp ? cloneSafeInlineSpan(sp) : null;
                if (!probInfo) {
                    const txt = extractCellText(probCell);
                    if (txt) probInfo = { text: txt, className: 'inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-surface-container-high text-on-surface-variant', iconName: '' };
                }
            }
        }

        // 4. Extrai Status & Prorrogação (ou Motivo em pendentes-os-table)
        let statusInfo = null;
        let prorrogInfo = null;
        let motivoCell = null;

        if (isPendentes) {
            statusInfo = {
                text: 'Pendente',
                className: 'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-warning-container text-on-warning-container border border-warning/25',
                iconName: '',
            };
            if (statusIdx !== -1) motivoCell = cells[statusIdx];
        } else if (statusIdx !== -1) {
            const sCell = cells[statusIdx];
            const stEl = sCell.querySelector('.status-badge') || sCell.querySelector('span.rounded-full');
            if (stEl && !isElementHidden(stEl)) {
                statusInfo = cloneSafeInlineSpan(stEl);
            }
            const extraSpans = Array.from(sCell.querySelectorAll('span.rounded-full')).filter((sp) => sp !== stEl && !sp.closest('.status-badge'));
            if (extraSpans.length > 0) {
                prorrogInfo = cloneSafeInlineSpan(extraSpans[0]);
            }
        }

        // 5. Rail 3px conforme prioridade
        const statusAndSlaLower = [statusInfo ? statusInfo.text : '', slaInfo ? slaInfo.text : ''].join(' ').toLowerCase();
        let railClass = 'border-l-secondary';
        if (/atrasad|vencid|cr[ií]tic|rejeitad/.test(statusAndSlaLower)) {
            railClass = 'border-l-error';
        } else if (/alerta|vence|andamento|bloquead|pendente/.test(statusAndSlaLower)) {
            railClass = 'border-l-warning';
        } else if (/conclu[ií]d|finalizad/.test(statusAndSlaLower)) {
            railClass = 'border-l-success';
        }

        article.className = `bg-surface-container-lowest border border-outline-variant/70 border-l-[3px] ${railClass} rounded-xl p-3.5 shadow-xs space-y-2.5 cursor-pointer active:scale-[0.99] transition-transform`;

        // Row 1: Checkbox + Protocolo (+ Emergencial micro-badge) + Status Pill
        const topRow = document.createElement('div');
        topRow.className = 'flex items-start justify-between gap-2';

        const leftHead = document.createElement('div');
        leftHead.className = 'flex items-center gap-2 min-w-0 flex-1 flex-wrap';
        if (origCheckbox && checkboxCell && !isElementHidden(checkboxCell)) {
            leftHead.appendChild(buildCheckboxProxy(origCheckbox));
        }

        const protEl = document.createElement('span');
        protEl.className = 'font-mono font-bold text-[13.5px] text-on-surface tabular-nums truncate';
        protEl.textContent = protText;
        leftHead.appendChild(protEl);

        if (emergText) {
            const emgChip = document.createElement('span');
            emgChip.className = 'inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-warning-container text-on-warning-container border border-warning/30 max-w-full truncate';
            emgChip.appendChild(createMaterialIcon('electric_bolt', 'text-[11px] shrink-0'));
            const emgLbl = document.createElement('span');
            emgLbl.className = 'truncate';
            emgLbl.textContent = emergText;
            emgChip.appendChild(emgLbl);
            leftHead.appendChild(emgChip);
        }

        topRow.appendChild(leftHead);

        if (statusInfo) {
            const stPill = document.createElement('span');
            stPill.className = statusInfo.className + ' shrink-0';
            if (statusInfo.iconName) stPill.appendChild(createMaterialIcon(statusInfo.iconName, 'text-[12px] shrink-0'));
            const stTxt = document.createElement('span');
            stTxt.textContent = statusInfo.text;
            stPill.appendChild(stTxt);
            topRow.appendChild(stPill);
        }
        article.appendChild(topRow);

        // Row 2: Address + inline +N expand count
        if (addrIdx !== -1) {
            const locRow = buildLocationRow(cells[addrIdx], excludedEls);
            if (locRow) article.appendChild(locRow);
        }

        // Row 3: Info strip (Problema pill + SLA badge + Prorrogação pill + Date)
        if (probInfo || slaInfo || prorrogInfo || dateText) {
            const strip = document.createElement('div');
            strip.className = 'flex flex-wrap items-center gap-1.5';

            if (probInfo) {
                const pBadge = document.createElement('span');
                pBadge.className = probInfo.className;
                pBadge.textContent = probInfo.text;
                strip.appendChild(pBadge);
            }

            if (slaInfo) {
                const sBadge = document.createElement('span');
                sBadge.className = slaInfo.className;
                if (slaInfo.iconName) sBadge.appendChild(createMaterialIcon(slaInfo.iconName, 'text-[12px] shrink-0'));
                const sTxt = document.createElement('span');
                sTxt.textContent = slaInfo.text;
                sBadge.appendChild(sTxt);
                strip.appendChild(sBadge);
            }

            if (prorrogInfo) {
                const prBadge = document.createElement('span');
                prBadge.className = prorrogInfo.className;
                prBadge.textContent = prorrogInfo.text;
                strip.appendChild(prBadge);
            }

            if (dateText) {
                const dSpan = document.createElement('span');
                dSpan.className = 'text-[11px] text-on-surface-variant tabular-nums ml-auto';
                dSpan.textContent = dateText;
                strip.appendChild(dSpan);
            }

            article.appendChild(strip);
        }

        // Row 4 (pendentes-os-table): Motivo block com links preservados
        if (isPendentes && motivoCell) {
            const motivoTxt = extractCellText(motivoCell);
            if (motivoTxt && !/sem motivo informado/i.test(motivoTxt)) {
                const motivoBox = document.createElement('div');
                motivoBox.className = 'bg-surface-container-low/80 border border-outline-variant/50 rounded-lg px-2.5 py-2 text-[11px] text-on-surface-variant space-y-1';

                const origBtns = Array.from(motivoCell.querySelectorAll('button, a'));
                const cloneMotivo = motivoCell.cloneNode(true);
                const cloneBtns = Array.from(cloneMotivo.querySelectorAll('button, a'));
                cloneBtns.forEach((cb, i) => {
                    if (origBtns[i]) {
                        excludedEls.add(origBtns[i]);
                        cb.addEventListener('click', (e) => {
                            e.stopPropagation();
                            origBtns[i].click();
                        });
                    }
                });
                while (cloneMotivo.firstChild) {
                    motivoBox.appendChild(cloneMotivo.firstChild);
                }
                article.appendChild(motivoBox);
            }
        }

        // Row 5: Action footer
        const actions = actionIdx !== -1 ? collectActionsExcludingInline(cells[actionIdx], excludedEls) : [];
        const footer = buildActionFooter(actions, tr);
        if (footer) article.appendChild(footer);

        attachCardClick(article, tr);
        return article;
    }

    // -------------------------------------------------------------------------
    // Perfil 3: Serviços Concluídos / Praças / Emergenciais
    // -------------------------------------------------------------------------
    function buildCompletedServiceCard(tr, headers, tableId) {
        const cells = Array.from(tr.cells || []);
        const article = document.createElement('article');
        const excludedEls = new Set();
        const isPraca = tableId === 'praca-services-table';
        const isEmergencia = tableId === 'emergencia-services-table';

        let origCheckbox = null;
        let checkboxCell = null;
        let protIdx = -1;
        let dataIdx = -1;
        let plaqOrPracaIdx = -1;
        let coordIdx = -1;
        let probIdx = -1;
        let qtdIdx = -1;
        let matIdx = -1;
        let statusIdx = -1;
        let actionIdx = -1;

        cells.forEach((td, idx) => {
            const hdr = headers[idx] || { text: '', lowerText: '', isHidden: false };
            if (isElementHidden(td) || hdr.isHidden) return;

            const chk = td.querySelector('input[type="checkbox"]');
            if (chk && !origCheckbox && !extractCellText(td)) {
                origCheckbox = chk;
                checkboxCell = td;
                return;
            }
            if (actionIdx === -1 && /a[çc][õo]es|op[çc][õo]es/.test(hdr.lowerText)) {
                actionIdx = idx;
                return;
            }
            if (protIdx === -1 && /protocolo/.test(hdr.lowerText)) {
                protIdx = idx;
                return;
            }
            if (dataIdx === -1 && /data/.test(hdr.lowerText)) {
                dataIdx = idx;
                return;
            }
            if (plaqOrPracaIdx === -1 && /plaqueta|pra[çc]a/.test(hdr.lowerText)) {
                plaqOrPracaIdx = idx;
                return;
            }
            if (coordIdx === -1 && /coordenada/.test(hdr.lowerText)) {
                coordIdx = idx;
                return;
            }
            if (probIdx === -1 && /problema/.test(hdr.lowerText)) {
                probIdx = idx;
                return;
            }
            if (qtdIdx === -1 && /qtd|quant/.test(hdr.lowerText)) {
                qtdIdx = idx;
                return;
            }
            if (statusIdx === -1 && /status|situa[çc][ãa]o/.test(hdr.lowerText)) {
                statusIdx = idx;
                return;
            }
            if (matIdx === -1 && /material|materiais/.test(hdr.lowerText)) {
                matIdx = idx;
            }
        });

        // Fallback posicional caso thead seja compacto
        if (protIdx === -1 && cells.length > 0) protIdx = origCheckbox ? 1 : 0;

        // Status (Praças) ou Distância (Viário)
        let statusInfo = null;
        if (statusIdx !== -1) {
            const stEl = cells[statusIdx].querySelector('.status-badge, span.rounded-full, span');
            if (stEl) statusInfo = cloneSafeInlineSpan(stEl);
        }

        let distInfo = null;
        let coordBtn = null;
        let coordText = '';
        let coordExpand = null;
        if (coordIdx !== -1) {
            const cCell = cells[coordIdx];
            coordExpand = extractInlineExpandCount(cCell);
            coordBtn = cCell.querySelector('button:not([onclick*="toggleInlinePoints"]), a');
            if (coordBtn) excludedEls.add(coordBtn);

            const straightenIc = Array.from(cCell.querySelectorAll('.material-symbols-outlined')).find((ic) => (ic.textContent || '').trim() === 'straighten');
            if (straightenIc && straightenIc.parentElement) {
                distInfo = cloneSafeInlineSpan(straightenIc.parentElement);
            }

            const clone = cCell.cloneNode(true);
            clone.querySelectorAll('.extra-points, .material-symbols-outlined, .hidden').forEach((n) => n.remove());
            clone.querySelectorAll('button, span').forEach((el) => {
                if (isInlineExpandToggle(el)) el.remove();
            });
            if (distInfo && distInfo.text) {
                // Remove o texto do badge de distância para não duplicar na linha da coordenada
                const distElClone = Array.from(clone.querySelectorAll('span')).find((s) => (s.textContent || '').includes(distInfo.text));
                if (distElClone) distElClone.remove();
            }
            coordText = (clone.textContent || '').replace(/\s+/g, ' ').trim();
        }

        let railClass = 'border-l-success';
        if (isEmergencia) {
            railClass = 'border-l-warning';
        } else if (statusInfo) {
            railClass = inferRailClass(inferBadgeClass(cells[statusIdx], statusInfo.text));
        } else if (distInfo && /\brose\b|error/i.test(distInfo.className)) {
            railClass = 'border-l-error';
        }

        article.className = `bg-surface-container-lowest border border-outline-variant/70 border-l-[3px] ${railClass} rounded-xl p-3.5 shadow-xs space-y-2.5 cursor-pointer active:scale-[0.99] transition-transform`;

        // Row 1: Checkbox + Protocolo + Data | Status or Distance badge
        const topRow = document.createElement('div');
        topRow.className = 'flex items-start justify-between gap-2';

        const leftHead = document.createElement('div');
        leftHead.className = 'flex items-center gap-2 min-w-0 flex-1 flex-wrap';
        if (origCheckbox && checkboxCell && !isElementHidden(checkboxCell)) {
            leftHead.appendChild(buildCheckboxProxy(origCheckbox));
        }
        const protTxt = protIdx !== -1 ? (extractCellText(cells[protIdx]) || '—') : '—';
        const protEl = document.createElement('span');
        protEl.className = 'font-mono font-bold text-[13.5px] text-on-surface tabular-nums truncate';
        protEl.textContent = protTxt;
        leftHead.appendChild(protEl);

        if (dataIdx !== -1) {
            const dtTxt = extractCellText(cells[dataIdx]);
            if (dtTxt) {
                const dtEl = document.createElement('span');
                dtEl.className = 'text-[11px] text-on-surface-variant tabular-nums shrink-0';
                dtEl.textContent = dtTxt;
                leftHead.appendChild(dtEl);
            }
        }
        topRow.appendChild(leftHead);

        const rightBadgeTarget = statusInfo || distInfo;
        if (rightBadgeTarget) {
            const pill = document.createElement('span');
            pill.className = rightBadgeTarget.className + ' shrink-0';
            if (rightBadgeTarget.iconName) pill.appendChild(createMaterialIcon(rightBadgeTarget.iconName, 'text-[12px] shrink-0'));
            const tSpan = document.createElement('span');
            tSpan.textContent = rightBadgeTarget.text;
            pill.appendChild(tSpan);
            topRow.appendChild(pill);
        }
        article.appendChild(topRow);

        // Row 2: Plaqueta ou Praça + Coordenada clicável
        if (plaqOrPracaIdx !== -1) {
            const pCell = cells[plaqOrPracaIdx];
            const pExpand = extractInlineExpandCount(pCell);
            const pInteractive = pCell.querySelector('button:not([onclick*="toggleInlinePoints"]), a');
            if (pInteractive) excludedEls.add(pInteractive);
            const pText = extractPrimaryPointText(pCell);
            if (pText && pText !== '--' && pText !== '-') {
                const pRow = document.createElement('div');
                pRow.className = 'flex items-center justify-between gap-2 text-xs';
                const pLeft = document.createElement('div');
                pLeft.className = 'flex items-center gap-1.5 min-w-0 flex-1';
                pLeft.appendChild(createMaterialIcon(isPraca ? 'location_on' : 'tag', isPraca ? 'text-[16px] text-secondary shrink-0' : 'text-[15px] text-secondary shrink-0'));
                const pSpan = document.createElement('span');
                pSpan.className = 'font-semibold text-on-surface truncate';
                pSpan.textContent = pText;
                pLeft.appendChild(pSpan);
                if (pInteractive) {
                    pLeft.classList.add('cursor-pointer', 'hover:text-secondary');
                    pLeft.addEventListener('click', (e) => {
                        e.stopPropagation();
                        pInteractive.click();
                    });
                }
                pRow.appendChild(pLeft);
                if (pExpand) {
                    const pill = buildInlineExpandPill(pExpand);
                    if (pill) pRow.appendChild(pill);
                }
                article.appendChild(pRow);
            }
        }

        if (coordText && coordText !== '--' && coordText !== '-') {
            const cRow = document.createElement('div');
            cRow.className = 'flex items-center justify-between gap-2 text-xs';
            const cLeft = document.createElement('div');
            cLeft.className = 'flex items-center gap-1.5 min-w-0 flex-1';
            cLeft.appendChild(createMaterialIcon('location_on', 'text-[15px] text-secondary shrink-0'));
            const cSpan = document.createElement('span');
            cSpan.className = 'font-mono text-[11px] text-on-surface-variant truncate tabular-nums';
            cSpan.textContent = coordText;
            cLeft.appendChild(cSpan);
            if (coordBtn) {
                cLeft.classList.add('cursor-pointer', 'hover:text-secondary');
                cLeft.addEventListener('click', (e) => {
                    e.stopPropagation();
                    coordBtn.click();
                });
            }
            cRow.appendChild(cLeft);
            if (coordExpand) {
                const pill = buildInlineExpandPill(coordExpand);
                if (pill) cRow.appendChild(pill);
            }
            article.appendChild(cRow);
        }

        // Row 3: Problema + Material (+N) + Qtd
        const probInfo = probIdx !== -1 ? cloneSafeInlineSpan(cells[probIdx].querySelector('span') || cells[probIdx]) : null;
        let matText = '';
        let matExpand = null;
        if (matIdx !== -1) {
            matExpand = extractInlineExpandCount(cells[matIdx]);
            matText = extractPrimaryPointText(cells[matIdx]);
        }
        const qtdText = qtdIdx !== -1 ? extractCellText(cells[qtdIdx]) : '';

        if (probInfo || (matText && !/^nenhum material$/i.test(matText)) || qtdText) {
            const strip = document.createElement('div');
            strip.className = 'flex flex-wrap items-center gap-1.5';

            if (probInfo) {
                const pPill = document.createElement('span');
                pPill.className = probInfo.className;
                pPill.textContent = probInfo.text;
                strip.appendChild(pPill);
            }

            if (matText && !/^nenhum material$/i.test(matText)) {
                const matWrap = document.createElement('span');
                matWrap.className = 'inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold bg-surface-container-low text-on-surface border border-outline-variant/70 max-w-full';
                matWrap.appendChild(createMaterialIcon('inventory_2', 'text-[13px] text-on-surface-variant shrink-0'));
                const mTxt = document.createElement('span');
                mTxt.className = 'truncate';
                mTxt.textContent = matText;
                matWrap.appendChild(mTxt);
                strip.appendChild(matWrap);

                if (matExpand) {
                    const pill = buildInlineExpandPill(matExpand);
                    if (pill) strip.appendChild(pill);
                }
            }

            if (qtdText && qtdText !== '--' && qtdText !== '-') {
                const qEl = document.createElement('span');
                qEl.className = 'px-1.5 py-0.5 rounded bg-surface-container-high text-[10.5px] font-semibold text-on-surface-variant tabular-nums ml-auto';
                qEl.textContent = `Qtd: ${qtdText}`;
                strip.appendChild(qEl);
            }

            article.appendChild(strip);
        }

        // Desktop actions if any
        const actions = actionIdx !== -1 ? collectActionsExcludingInline(cells[actionIdx], excludedEls) : [];
        if (actions.length > 0) {
            const footer = buildActionFooter(actions, tr);
            if (footer) article.appendChild(footer);
        }

        attachCardClick(article, tr);
        return article;
    }

    // -------------------------------------------------------------------------
    // Perfil 4: Medição (4 tabelas de Medicao.html)
    // -------------------------------------------------------------------------
    function buildMedicaoCard(tr, headers, tableId) {
        const cells = Array.from(tr.cells || []);
        const article = document.createElement('article');
        const excludedEls = new Set();

        let primaryIdx = -1;
        let badgeIdx = -1;
        let locIdx = -1;
        let actionIdx = -1;
        const financialItems = [];
        const contextMeta = [];

        cells.forEach((td, idx) => {
            const hdr = headers[idx] || { text: '', lowerText: '', isHidden: false };
            if (isElementHidden(td) || hdr.isHidden) return;

            const hLower = hdr.lowerText;
            const txt = extractCellText(td);

            if (actionIdx === -1 && /a[çc][õo]es|op[çc][õo]es/.test(hLower)) {
                actionIdx = idx;
                return;
            }

            if (primaryIdx === -1) {
                primaryIdx = idx;
                return;
            }

            if (badgeIdx === -1 && /status|conformidade|ocorr[êe]ncias/.test(hLower)) {
                badgeIdx = idx;
                return;
            }

            if (locIdx === -1 && /endere[çc]o|local|pra[çc]a/.test(hLower)) {
                locIdx = idx;
                return;
            }

            const isMoneyHdr = /bruto|glosa|l[ií]quido|unit|valor|impacto/.test(hLower);
            const hasCurrency = /r\$\s*[\d.,]+/i.test(txt);
            if (isMoneyHdr || (hasCurrency && !/material|materiais/.test(hLower))) {
                let moneyLabel = hdr.text || 'Valor';
                let moneyVal = txt;
                // Em medicao-protocolos-table e tabela-ocorrencias-medicao, a célula pode ter múltiplas linhas
                if (/valor da os/i.test(hLower)) {
                    const mainMoney = txt.match(/-?R\$\s*[\d.,]+/i);
                    if (mainMoney) moneyVal = mainMoney[0];
                } else if (/impacto/i.test(hLower)) {
                    const mainImpact = txt.match(/-?R\$\s*[\d.,]+/i);
                    if (mainImpact) moneyVal = mainImpact[0];
                } else if (/glosa/i.test(hLower)) {
                    const m = txt.match(/-?R\$\s*[\d.,]+/i);
                    if (m) moneyVal = m[0];
                }

                if (moneyVal && moneyVal !== '--' && moneyVal !== '-') {
                    let tone = 'text-on-surface';
                    if (/glosa|impacto/i.test(moneyLabel) && !/^r\$\s*0,00$/i.test(moneyVal) && moneyVal !== '—') {
                        tone = 'text-error';
                    } else if (/l[ií]quido/i.test(moneyLabel)) {
                        tone = 'text-success';
                    }
                    financialItems.push({ label: moneyLabel, value: moneyVal, tone });
                }
                return;
            }

            if (txt && txt !== '--' && txt !== '-' && txt !== '—') {
                contextMeta.push({ label: hdr.text || `Campo ${idx + 1}`, value: txt });
            }
        });

        // Badge principal
        let badgeInfo = null;
        let railClass = 'border-l-secondary';
        if (badgeIdx !== -1) {
            const bCell = cells[badgeIdx];
            const bSpan = bCell.querySelector('span.rounded-full, span.badge-pill, span');
            if (bSpan) badgeInfo = cloneSafeInlineSpan(bSpan);
            const inferred = inferBadgeClass(bCell, badgeInfo ? badgeInfo.text : extractCellText(bCell));
            railClass = inferRailClass(inferred);
        } else {
            const hasGlosaErr = financialItems.some((f) => /glosa|impacto/i.test(f.label) && f.tone === 'text-error');
            if (hasGlosaErr) railClass = 'border-l-error';
        }

        article.className = `bg-surface-container-lowest border border-outline-variant/70 border-l-[3px] ${railClass} rounded-xl p-3.5 shadow-xs space-y-2.5 cursor-pointer active:scale-[0.99] transition-transform`;

        // Top row: Primary title + Status/Conformidade/Impacto badge
        const topRow = document.createElement('div');
        topRow.className = 'flex items-start justify-between gap-2';

        const primaryText = primaryIdx !== -1 ? (extractCellText(cells[primaryIdx]) || '—') : '—';
        const primaryEl = document.createElement('div');
        primaryEl.className = 'font-bold text-[13px] text-on-surface leading-snug min-w-0 flex-1 line-clamp-2';
        if (/^#?[PI]?\d/i.test(primaryText)) primaryEl.classList.add('font-mono', 'tabular-nums');
        primaryEl.textContent = primaryText;
        topRow.appendChild(primaryEl);

        if (badgeInfo) {
            const bPill = document.createElement('span');
            bPill.className = badgeInfo.className + ' shrink-0';
            if (badgeInfo.iconName) bPill.appendChild(createMaterialIcon(badgeInfo.iconName, 'text-[12px] shrink-0'));
            const bTxt = document.createElement('span');
            bTxt.textContent = badgeInfo.text;
            bPill.appendChild(bTxt);
            topRow.appendChild(bPill);
        }
        article.appendChild(topRow);

        // Localização se existir
        if (locIdx !== -1) {
            const locRow = buildLocationRow(cells[locIdx], excludedEls);
            if (locRow) article.appendChild(locRow);
        }

        // Contexto secundário (até 3 itens concisos)
        if (contextMeta.length > 0) {
            const metaGrid = document.createElement('div');
            metaGrid.className = 'grid grid-cols-2 gap-x-3 gap-y-1.5';
            contextMeta.slice(0, 4).forEach((m) => {
                const item = document.createElement('div');
                item.className = 'min-w-0';
                const lbl = document.createElement('div');
                lbl.className = 'text-[10.5px] font-medium text-on-surface-variant truncate';
                lbl.textContent = m.label;
                const val = document.createElement('div');
                val.className = 'text-xs font-medium text-on-surface truncate' + (/\d/.test(m.value) ? ' tabular-nums' : '');
                val.textContent = m.value;
                item.appendChild(lbl);
                item.appendChild(val);
                metaGrid.appendChild(item);
            });
            article.appendChild(metaGrid);
        }

        // Financial strip
        if (financialItems.length > 0) {
            // Prioriza Bruto, Glosa, Líquido caso haja mais de 3
            let picked = financialItems;
            if (picked.length > 3) {
                const priorityOrder = (lbl) => {
                    const l = lbl.toLowerCase();
                    if (/bruto/.test(l)) return 0;
                    if (/glosa|impacto/.test(l)) return 1;
                    if (/l[ií]quido/.test(l)) return 2;
                    return 3;
                };
                picked = [...financialItems].sort((a, b) => priorityOrder(a.label) - priorityOrder(b.label)).slice(0, 3);
            }

            if (picked.length === 1) {
                const finRow = document.createElement('div');
                finRow.className = 'flex items-center justify-between pt-2 border-t border-outline-variant/40';
                const fLbl = document.createElement('span');
                fLbl.className = 'text-[11px] font-medium text-on-surface-variant';
                fLbl.textContent = picked[0].label;
                const fVal = document.createElement('span');
                fVal.className = `font-mono text-xs font-bold tabular-nums ${picked[0].tone}`;
                fVal.textContent = picked[0].value;
                finRow.appendChild(fLbl);
                finRow.appendChild(fVal);
                article.appendChild(finRow);
            } else {
                const finGrid = document.createElement('div');
                const colsCls = picked.length === 2 ? 'grid-cols-2' : 'grid-cols-3';
                finGrid.setAttribute('data-mobile-grid-ok', 'true');
                finGrid.className = `grid ${colsCls} gap-2 pt-2 border-t border-outline-variant/40`;
                picked.forEach((f) => {
                    const cellDiv = document.createElement('div');
                    cellDiv.className = 'min-w-0';
                    const lDiv = document.createElement('div');
                    lDiv.className = 'text-[10px] font-medium text-on-surface-variant truncate';
                    lDiv.textContent = f.label;
                    const vDiv = document.createElement('div');
                    vDiv.className = `font-mono text-xs font-bold tabular-nums truncate ${f.tone}`;
                    vDiv.textContent = f.value;
                    cellDiv.appendChild(lDiv);
                    cellDiv.appendChild(vDiv);
                    finGrid.appendChild(cellDiv);
                });
                article.appendChild(finGrid);
            }
        }

        // Ações (ex: tabela-ocorrencias-medicao)
        const actions = actionIdx !== -1 ? collectActionsExcludingInline(cells[actionIdx], excludedEls) : [];
        if (actions.length > 0) {
            const footer = buildActionFooter(actions, tr);
            if (footer) article.appendChild(footer);
        }

        attachCardClick(article, tr);
        return article;
    }

    // -------------------------------------------------------------------------
    // Perfil 5: Controle de Plaquetas (3 tabelas de Controle-Plaquetas.html)
    // -------------------------------------------------------------------------
    function buildPlaquetasCard(tr, headers, tableId) {
        const cells = Array.from(tr.cells || []);
        const article = document.createElement('article');
        const excludedEls = new Set();

        let origCheckbox = null;
        let checkboxCell = null;
        let primaryIdx = -1;
        let badgeIdx = -1;
        let locIdx = -1;
        let actionIdx = -1;
        const metaItems = [];

        cells.forEach((td, idx) => {
            const hdr = headers[idx] || { text: '', lowerText: '', isHidden: false };
            if (isElementHidden(td) || hdr.isHidden) return;

            const hLower = hdr.lowerText;
            const chk = td.querySelector('input[type="checkbox"]');
            if (chk && !origCheckbox && !extractCellText(td)) {
                origCheckbox = chk;
                checkboxCell = td;
                return;
            }
            if (actionIdx === -1 && /a[çc][õo]es|op[çc][õo]es/.test(hLower)) {
                actionIdx = idx;
                return;
            }
            if (primaryIdx === -1) {
                primaryIdx = idx;
                return;
            }
            if (badgeIdx === -1 && /motivo|alerta|desvio|dist[âa]ncia|status/.test(hLower)) {
                badgeIdx = idx;
                return;
            }
            if (locIdx === -1 && (/local|coord/.test(hLower) || td.querySelector('button[onclick*="abrirMapaPlaquetaModal"]'))) {
                locIdx = idx;
                return;
            }

            const txt = extractCellText(td);
            if (txt && txt !== '--' && txt !== '-' && txt !== '---') {
                metaItems.push({ label: hdr.text || `Campo ${idx + 1}`, value: txt });
            }
        });

        let badgeInfo = null;
        if (badgeIdx !== -1) {
            const bEl = cells[badgeIdx].querySelector('span.rounded-full, span.rounded, span');
            if (bEl) badgeInfo = cloneSafeInlineSpan(bEl);
        } else if (primaryIdx !== -1) {
            // Em plaquetas-table, status Desativada fica na própria célula da plaqueta
            const extraPill = Array.from(cells[primaryIdx].querySelectorAll('span')).find((sp) => /desativad/i.test(extractCleanText(sp)));
            if (extraPill) badgeInfo = cloneSafeInlineSpan(extraPill);
        }

        const railClass = badgeInfo
            ? inferRailClass(inferBadgeClass(badgeIdx !== -1 ? cells[badgeIdx] : cells[primaryIdx], badgeInfo.text))
            : 'border-l-secondary';

        article.className = `bg-surface-container-lowest border border-outline-variant/70 border-l-[3px] ${railClass} rounded-xl p-3.5 shadow-xs space-y-2.5 cursor-pointer active:scale-[0.99] transition-transform`;

        // Row 1: Checkbox + Primary ID + Badge
        const topRow = document.createElement('div');
        topRow.className = 'flex items-start justify-between gap-2';

        const leftHead = document.createElement('div');
        leftHead.className = 'flex items-center gap-2 min-w-0 flex-1';
        if (origCheckbox && checkboxCell && !isElementHidden(checkboxCell)) {
            leftHead.appendChild(buildCheckboxProxy(origCheckbox));
        }

        const primaryTxt = primaryIdx !== -1 ? (extractCellText(cells[primaryIdx]) || '—') : '—';
        const pSpan = document.createElement('span');
        pSpan.className = 'font-mono font-bold text-[13.5px] text-on-surface truncate tabular-nums';
        pSpan.textContent = primaryTxt;
        leftHead.appendChild(pSpan);
        topRow.appendChild(leftHead);

        if (badgeInfo) {
            const bPill = document.createElement('span');
            bPill.className = badgeInfo.className + ' shrink-0';
            if (badgeInfo.iconName) bPill.appendChild(createMaterialIcon(badgeInfo.iconName, 'text-[12px] shrink-0'));
            const bTxt = document.createElement('span');
            bTxt.textContent = badgeInfo.text;
            bPill.appendChild(bTxt);
            topRow.appendChild(bPill);
        }
        article.appendChild(topRow);

        // Location row
        if (locIdx !== -1) {
            const locRow = buildLocationRow(cells[locIdx], excludedEls);
            if (locRow) article.appendChild(locRow);
        }

        // Up to 4 metadata fields
        if (metaItems.length > 0) {
            const metaGrid = document.createElement('div');
            metaGrid.className = 'grid grid-cols-2 gap-x-3 gap-y-1.5';
            metaItems.slice(0, 4).forEach((m) => {
                const item = document.createElement('div');
                item.className = 'min-w-0';
                const lbl = document.createElement('div');
                lbl.className = 'text-[10.5px] font-medium text-on-surface-variant truncate';
                lbl.textContent = m.label;
                const val = document.createElement('div');
                val.className = 'text-xs font-medium text-on-surface truncate' + (/\d/.test(m.value) ? ' tabular-nums' : '');
                val.textContent = m.value;
                item.appendChild(lbl);
                item.appendChild(val);
                metaGrid.appendChild(item);
            });
            article.appendChild(metaGrid);
        }

        // Actions footer
        const actions = actionIdx !== -1 ? collectActionsExcludingInline(cells[actionIdx], excludedEls) : [];
        const footer = buildActionFooter(actions, tr);
        if (footer) article.appendChild(footer);

        attachCardClick(article, tr);
        return article;
    }

    // -------------------------------------------------------------------------
    // Perfil 6: Genérico (Prorrogações, Reavaliações, Configurações e fallback)
    // -------------------------------------------------------------------------
    function buildGenericCard(tr, headers, visibleColsCount) {
        const cells = Array.from(tr.cells || []);
        const article = document.createElement('article');
        const excludedEls = new Set();

        let checkboxIndex = -1;
        let origCheckbox = null;
        let primaryIndex = -1;
        let actionIndex = -1;
        let locationIndex = -1;
        const statusIndices = [];
        const usedIndices = new Set();

        cells.forEach((td, idx) => {
            const hdr = headers[idx] || { text: '', lowerText: '', isHidden: false };
            if (isElementHidden(td) || hdr.isHidden) return;

            const chk = td.querySelector('input[type="checkbox"]');
            if (chk && checkboxIndex === -1 && !extractCellText(td)) {
                checkboxIndex = idx;
                origCheckbox = chk;
                return;
            }
            if (actionIndex === -1 && /a[çc][õo]es|op[çc][õo]es/.test(hdr.lowerText)) {
                actionIndex = idx;
                return;
            }
            if (primaryIndex === -1) {
                primaryIndex = idx;
            }
            if (/status|sla|situa[çc][ãa]o|prazo|auditoria/.test(hdr.lowerText) && idx !== primaryIndex) {
                statusIndices.push(idx);
            }
            if (locationIndex === -1 && idx !== primaryIndex && (/endere[çc]o|local|rua|pra[çc]a|ponto/.test(hdr.lowerText) || Array.from(td.querySelectorAll('.material-symbols-outlined')).some((ic) => (ic.textContent || '').trim() === 'location_on'))) {
                locationIndex = idx;
            }
        });

        const headerDiv = document.createElement('div');
        headerDiv.className = 'flex items-start justify-between gap-2';

        const leftHeader = document.createElement('div');
        leftHeader.className = 'flex items-center gap-2 min-w-0 flex-1';

        if (origCheckbox) {
            usedIndices.add(checkboxIndex);
            leftHeader.appendChild(buildCheckboxProxy(origCheckbox));
        }

        if (primaryIndex !== -1) {
            usedIndices.add(primaryIndex);
            const primaryText = extractCellText(cells[primaryIndex]) || '—';
            const primaryEl = document.createElement('span');
            primaryEl.className = 'font-mono font-bold text-[13.5px] text-on-surface truncate tabular-nums';
            primaryEl.textContent = primaryText;
            leftHeader.appendChild(primaryEl);
        }
        headerDiv.appendChild(leftHeader);

        let highestBadgeClass = 'badge-neutral';
        if (statusIndices.length > 0) {
            const pillsWrap = document.createElement('div');
            pillsWrap.className = 'flex flex-wrap items-center justify-end gap-1 shrink-0 max-w-[52%]';
            for (const sIdx of statusIndices) {
                if (pillsWrap.childNodes.length >= 2) break;
                const sCell = cells[sIdx];
                const badgeEl = sCell.querySelector('.badge-pill, [class*="badge-"], [class*="rounded-full"], span');
                const badgeText = badgeEl ? extractCleanText(badgeEl) : extractCellText(sCell);
                if (badgeText && badgeText !== '--' && badgeText !== '-' && badgeText.length <= 28) {
                    usedIndices.add(sIdx);
                    const badgeCls = inferBadgeClass(badgeEl || sCell, badgeText);
                    if ((BADGE_PRIORITY[badgeCls] || 0) > (BADGE_PRIORITY[highestBadgeClass] || 0)) {
                        highestBadgeClass = badgeCls;
                    }
                    const pill = document.createElement('span');
                    pill.className = badgeCls + ' max-w-full truncate';
                    pill.textContent = badgeText;
                    pillsWrap.appendChild(pill);
                }
            }
            if (pillsWrap.childNodes.length > 0) {
                headerDiv.appendChild(pillsWrap);
            }
        }

        const railClass = inferRailClass(highestBadgeClass);
        article.className = `bg-surface-container-lowest border border-outline-variant/70 border-l-[3px] ${railClass} rounded-xl p-3.5 shadow-xs space-y-2.5 cursor-pointer active:scale-[0.99] transition-transform`;
        article.appendChild(headerDiv);

        if (locationIndex !== -1) {
            usedIndices.add(locationIndex);
            const locRow = buildLocationRow(cells[locationIndex], excludedEls);
            if (locRow) article.appendChild(locRow);
        }

        // Metadados úteis (até 4 pares)
        const metaItems = [];
        const isWideTable = visibleColsCount >= 10;
        for (let idx = 0; idx < cells.length; idx++) {
            if (metaItems.length >= 4) break;
            if (usedIndices.has(idx) || idx === actionIndex) continue;

            const td = cells[idx];
            const hdr = headers[idx] || { text: '', lowerText: '', isHidden: false };
            if (isElementHidden(td) || hdr.isHidden) continue;

            const val = extractCellText(td);
            if (!val || val === '--' || val === '-' || val === '—' || /^n\/?a$/i.test(val)) continue;
            if (isWideTable && /^(?:n[ãa]o|0)$/i.test(val)) continue;

            const item = document.createElement('div');
            item.className = 'min-w-0';

            const lbl = document.createElement('div');
            lbl.className = 'text-[10.5px] font-medium text-on-surface-variant truncate';
            lbl.textContent = hdr.text || `Coluna ${idx + 1}`;
            item.appendChild(lbl);

            const valEl = document.createElement('div');
            const numClass = /\d/.test(val) ? ' tabular-nums' : '';
            valEl.className = /^sim$/i.test(val)
                ? 'text-xs font-bold text-secondary truncate' + numClass
                : 'text-xs font-medium text-on-surface truncate' + numClass;
            valEl.textContent = val;
            item.appendChild(valEl);

            metaItems.push(item);
        }

        if (metaItems.length > 0) {
            const metaGrid = document.createElement('div');
            metaGrid.className = 'grid grid-cols-2 gap-x-3 gap-y-1.5';
            metaItems.forEach((item) => metaGrid.appendChild(item));
            article.appendChild(metaGrid);
        }

        // Rodapé de ações (excluindo inline toggles e links de mapa)
        let actions = [];
        if (actionIndex !== -1) {
            actions = collectActionsExcludingInline(cells[actionIndex], excludedEls);
        } else {
            cells.forEach((td, idx) => {
                if (idx === checkboxIndex || actions.length >= 5) return;
                const hdr = headers[idx];
                if (hdr && hdr.isHidden) return;
                actions.push(...collectActionsExcludingInline(td, excludedEls));
            });
        }

        const footer = buildActionFooter(actions, tr);
        if (footer) article.appendChild(footer);

        attachCardClick(article, tr);
        return article;
    }

    // -------------------------------------------------------------------------
    // Dispatcher & Lifecycle (sync, enhanceTable, setViewMode)
    // -------------------------------------------------------------------------

    function buildRowCard(tr, headers, visibleColsCount, tableId, table) {
        const resolvedTable = table || (tr && tr.closest ? tr.closest('table') : null);
        const resolvedId = tableId || (resolvedTable && resolvedTable.id) || '';
        const profile = resolveProfile(resolvedId, resolvedTable, headers);

        switch (profile) {
            case 'auditoria':
                return buildAuditoriaCard(tr, headers, resolvedTable);
            case 'painel-os':
                return buildPainelOSCard(tr, headers, resolvedId);
            case 'completed':
                return buildCompletedServiceCard(tr, headers, resolvedId);
            case 'medicao':
                return buildMedicaoCard(tr, headers, resolvedId);
            case 'plaquetas':
                return buildPlaquetasCard(tr, headers, resolvedId);
            default:
                return buildGenericCard(tr, headers, visibleColsCount);
        }
    }

    function updateMobileResultCount(tableId, knownCount) {
        const countEl = document.querySelector(`[data-mobile-count-for="${tableId}"]`);
        if (!countEl) return;

        let visibleCount = knownCount;
        if (typeof visibleCount !== 'number') {
            const table = document.getElementById(tableId);
            const tbody = table && ((table.tBodies && table.tBodies[0]) || table.querySelector('tbody'));
            visibleCount = tbody ? Array.from(tbody.rows || []).filter(isDataRowVisible).length : 0;
        }

        const chipsWrap = document.querySelector(`[data-mobile-chips-for="${tableId}"]`);
        const hasChips = Boolean(chipsWrap && chipsWrap.childNodes.length > 0);

        if (hasChips) {
            countEl.textContent = String(visibleCount);
            countEl.className = 'px-1.5 py-0.5 rounded-md bg-surface-container-high text-[10px] font-bold text-on-surface-variant whitespace-nowrap shrink-0 tabular-nums';
        } else {
            countEl.textContent = `${visibleCount} ${visibleCount === 1 ? 'registro' : 'registros'}`;
            countEl.className = 'text-[11px] font-semibold text-on-surface-variant whitespace-nowrap shrink-0 tabular-nums';
        }
    }

    function updateToggleButtonsVisual(tableId, mode) {
        const toggleEl = document.querySelector(`[data-mobile-view-toggle="${tableId}"]`);
        if (!toggleEl) return;

        toggleEl.querySelectorAll('button[data-mode]').forEach((btn) => {
            const isActive = btn.getAttribute('data-mode') === mode;
            btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
            btn.className = [
                'min-h-[34px] px-2 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors',
                isActive
                    ? 'bg-secondary text-on-secondary shadow-xs'
                    : 'text-on-surface-variant hover:text-on-surface',
            ].join(' ');
        });
    }

    function setViewMode(tableId, mode) {
        const normalized = mode === 'table' ? 'table' : 'cards';
        saveViewMode(tableId, normalized);
        updateToggleButtonsVisual(tableId, normalized);

        const table = document.getElementById(tableId);
        if (!table) return;
        const wrapper = getTableWrapper(table);
        const cardsEl = document.querySelector(`[data-mobile-cards-for="${tableId}"]`);
        const flatCard = table.closest('.mobile-flat-table-card');

        if (normalized === 'cards') {
            if (flatCard) flatCard.classList.remove('mobile-table-mode');
            if (wrapper) {
                wrapper.classList.add('hidden', 'md:block');
            }
            if (cardsEl) {
                cardsEl.classList.remove('hidden');
            }
            sync(tableId);
        } else {
            if (flatCard) flatCard.classList.add('mobile-table-mode');
            if (wrapper) {
                wrapper.classList.remove('hidden', 'md:block');
                wrapper.classList.add('table-responsive-scroll');
            }
            table.classList.add('table-sticky-first');
            if (cardsEl) {
                cardsEl.classList.add('hidden');
            }
            updateFilterChips(tableId);
            updateMobileResultCount(tableId);
        }
    }

    function isDataRowVisible(tr) {
        if (!tr || isElementHidden(tr)) return false;
        const id = (tr.id || '').toLowerCase();
        if (id.includes('no-') || id.includes('empty')) return false;

        const cells = Array.from(tr.cells || []);
        if (cells.length === 0) return false;
        if (cells.length === 1) {
            const colspan = Number(cells[0].getAttribute('colspan') || 1);
            if (colspan >= 4) return false;
        }
        return true;
    }

    function buildEmptyCard() {
        const empty = document.createElement('div');
        empty.className = 'bg-surface-container-lowest border border-outline-variant/70 rounded-xl p-6 text-center text-xs text-on-surface-variant';
        empty.appendChild(createMaterialIcon('inbox', 'text-[24px] text-on-surface-variant/60 block mb-1'));
        const msg = document.createElement('p');
        msg.textContent = 'Nenhum registro encontrado para os filtros atuais.';
        empty.appendChild(msg);
        return empty;
    }

    function sync(tableId) {
        updateFilterChips(tableId);

        const table = document.getElementById(tableId);
        if (!table) return;

        const tbody = (table.tBodies && table.tBodies[0]) || table.querySelector('tbody');
        const visibleRows = tbody ? Array.from(tbody.rows || []).filter(isDataRowVisible) : [];
        updateMobileResultCount(tableId, visibleRows.length);

        if (getViewMode(tableId) === 'table') return;

        const cardsEl = document.querySelector(`[data-mobile-cards-for="${tableId}"]`);
        if (!cardsEl || !tbody) return;

        const tHead = table.tHead || table.querySelector('thead');
        const headerRows = tHead ? Array.from(tHead.rows) : [];
        const lastHeaderRow = headerRows.length ? headerRows[headerRows.length - 1] : null;
        const headers = lastHeaderRow
            ? Array.from(lastHeaderRow.cells).map((th) => {
                const txt = extractHeaderLabel(th);
                return {
                    text: txt,
                    lowerText: txt.toLowerCase(),
                    isHidden: isElementHidden(th),
                    isAudit: th.classList.contains('th-vertical') || th.classList.contains('col-audit'),
                };
            })
            : [];

        const visibleColsCount = headers.filter((h) => !h.isHidden).length || (lastHeaderRow ? lastHeaderRow.cells.length : 0);

        const fragment = document.createDocumentFragment();
        if (visibleRows.length === 0) {
            fragment.appendChild(buildEmptyCard());
        } else {
            visibleRows.forEach((tr) => {
                fragment.appendChild(buildRowCard(tr, headers, visibleColsCount, tableId, table));
            });
        }

        cardsEl.replaceChildren(fragment);
    }

    function scheduleSync(tableId) {
        if (pendingSyncFrames.has(tableId)) return;
        const rafId = requestAnimationFrame(() => {
            pendingSyncFrames.delete(tableId);
            sync(tableId);
        });
        pendingSyncFrames.set(tableId, rafId);
    }

    function createToggleButton(tableId, mode, iconName, labelText) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('data-mode', mode);
        btn.className = 'min-h-[34px] px-2 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors text-on-surface-variant hover:text-on-surface';
        btn.appendChild(createMaterialIcon(iconName, 'text-[15px]'));
        const span = document.createElement('span');
        span.className = 'hidden min-[380px]:inline';
        span.textContent = labelText;
        btn.appendChild(span);
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            setViewMode(tableId, mode);
        });
        return btn;
    }

    function enhanceTable(tableId, config = {}) {
        const table = document.getElementById(tableId);
        if (!table) return;

        const wrapper = getTableWrapper(table);
        if (!wrapper || !wrapper.parentElement) return;

        tableConfigs.set(tableId, config);

        const existingBar = document.querySelector(`[data-mobile-enhanced-for="${tableId}"]`);
        const existingCards = document.querySelector(`[data-mobile-cards-for="${tableId}"]`);
        if (
            existingBar &&
            existingBar.isConnected &&
            existingCards &&
            existingCards.isConnected &&
            existingBar.parentElement === wrapper.parentElement &&
            existingCards.parentElement === wrapper.parentElement
        ) {
            return;
        }

        if (existingBar) existingBar.remove();
        if (existingCards) existingCards.remove();

        wrapper.classList.add('table-responsive-scroll');
        table.classList.add('table-sticky-first');

        // Barra mobile (contador + chips de filtro + toggle Cards | Tabela)
        const mobileBar = document.createElement('div');
        mobileBar.setAttribute('data-mobile-enhanced-for', tableId);
        mobileBar.className = 'md:hidden flex items-center justify-between gap-2 px-3 pt-2.5 pb-2 border-b border-outline-variant/40 bg-surface-container-low/40';

        const countEl = document.createElement('span');
        countEl.setAttribute('data-mobile-count-for', tableId);
        countEl.className = 'text-[11px] font-semibold text-on-surface-variant whitespace-nowrap shrink-0 tabular-nums';
        countEl.textContent = '';
        mobileBar.appendChild(countEl);

        const chipsWrap = document.createElement('div');
        chipsWrap.setAttribute('data-mobile-chips-for', tableId);
        chipsWrap.className = 'flex items-center gap-1.5 overflow-x-auto no-scrollbar flex-1 min-w-0 py-0.5';
        mobileBar.appendChild(chipsWrap);

        const toggleGroup = document.createElement('div');
        toggleGroup.setAttribute('data-mobile-view-toggle', tableId);
        toggleGroup.className = 'shrink-0 inline-flex items-center p-0.5 rounded-lg bg-surface-container-low border border-outline-variant';
        toggleGroup.appendChild(createToggleButton(tableId, 'cards', 'view_agenda', 'Cards'));
        toggleGroup.appendChild(createToggleButton(tableId, 'table', 'table_rows', 'Tabela'));
        mobileBar.appendChild(toggleGroup);

        wrapper.parentElement.insertBefore(mobileBar, wrapper);

        // Container de cards logo após o wrapper
        const cardsContainer = document.createElement('div');
        cardsContainer.className = 'mobile-card-list mobile-card-well md:hidden space-y-2.5';
        cardsContainer.setAttribute('data-mobile-cards-for', tableId);
        wrapper.insertAdjacentElement('afterend', cardsContainer);

        // MutationObserver leve no tbody e thead
        const tbody = (table.tBodies && table.tBodies[0]) || table.querySelector('tbody');
        if (tbody && !observedTbodies.has(tbody)) {
            observedTbodies.add(tbody);
            const observer = new MutationObserver(() => scheduleSync(tableId));
            observer.observe(tbody, {
                childList: true,
                subtree: true,
                attributes: true,
                attributeFilter: ['class', 'style', 'hidden'],
            });
        }

        const thead = table.tHead || table.querySelector('thead');
        if (thead && !observedTheads.has(thead)) {
            observedTheads.add(thead);
            const headObserver = new MutationObserver(() => scheduleSync(tableId));
            headObserver.observe(thead, {
                childList: true,
                subtree: true,
                attributes: true,
                attributeFilter: ['class', 'style', 'hidden'],
            });
        }

        setViewMode(tableId, getViewMode(tableId));
    }

    function enhanceAndSync(tableId, config = {}) {
        enhanceTable(tableId, config);
        sync(tableId);
    }

    function getAllKnownTableIds() {
        const ids = new Set(DEFAULT_TABLES);
        document.querySelectorAll('[data-mobile-cards-for]').forEach((el) => {
            const id = el.getAttribute('data-mobile-cards-for');
            if (id) ids.add(id);
        });
        return Array.from(ids);
    }

    function syncAll() {
        getAllKnownTableIds().forEach((tableId) => {
            if (document.getElementById(tableId)) {
                sync(tableId);
            }
        });
    }

    function rescan() {
        getAllKnownTableIds().forEach((tableId) => {
            if (document.getElementById(tableId)) {
                enhanceAndSync(tableId, tableConfigs.get(tableId) || {});
            }
        });
    }

    let resizeTimer = null;
    window.addEventListener('resize', () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
            if (window.innerWidth >= 768) {
                closeDropdownBackdrop();
            }
        }, 150);
    });

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            setTimeout(() => rescan(), 50);
        });
    } else {
        setTimeout(() => rescan(), 50);
    }

    window.MobileTableCards = {
        __initialized: true,
        DEFAULT_TABLES,
        openDropdownMobileAware,
        closeDropdownBackdrop,
        enhanceTable,
        setViewMode,
        sync,
        enhanceAndSync,
        syncAll,
        rescan,
        getViewMode,
        __internal: {
            extractHeaderLabel,
            extractCellText,
            isInlineExpandToggle,
            describeAction,
            resolveProfile,
            buildRowCard,
        },
    };
})();

/**
 * MobileTableCards — Engine de Mobile Card View, Toggle Cards | Tabela e Dropdowns Bottom-Sheet
 *
 * Responsável por:
 * 1. Portal de dropdowns em telas < 768px (bottom sheet ancorado com backdrop) e posicionamento
 *    ancorado ao gatilho em telas >= 768px.
 * 2. Conversão automática e não-destrutiva de tabelas operacionais em Mobile Card View (< 768px),
 *    preservando 100% do layout desktop e sincronizando checkboxes, badges, filtros e ações.
 */
(function () {
    if (window.MobileTableCards && window.MobileTableCards.__initialized) return;

    const DEFAULT_TABLES = [
        'os-table',
        'pendentes-os-table',
        'praca-services-table',
        'completed-services-table',
        'emergencia-services-table',
        'medicao-materiais-table',
        'medicao-protocolos-table',
        'tabela-glosas-os',
        'plaquetas-table',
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
    // Parte 2 — Helpers de Persistência, DOM & Sanitização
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

    function extractCleanText(el) {
        if (!el) return '';
        const clone = el.cloneNode(true);
        clone.querySelectorAll(
            '.material-symbols-outlined, .resizer, [id*="dropdown"], [id*="Dropdown"], [id*="indicator"], [id*="dot"], input, select, textarea, .hidden'
        ).forEach((n) => n.remove());
        return (clone.textContent || '').replace(/\s+/g, ' ').trim();
    }

    function extractCellText(cell) {
        if (!cell) return '';
        const clone = cell.cloneNode(true);
        clone.querySelectorAll('.material-symbols-outlined, input, select, textarea, .hidden').forEach((n) => n.remove());
        return (clone.textContent || '').replace(/\s+/g, ' ').trim();
    }

    const ICON_SHORT_LABELS = {
        visibility: 'Detalhes',
        open_in_new: 'Detalhes',
        task_alt: 'Finalizar',
        check_circle: 'Finalizar',
        edit: 'Editar',
        edit_note: 'Editar',
        map: 'Mapa',
        location_on: 'Mapa',
        pin_drop: 'Plaqueta',
        more_time: 'Prorrogar',
        schedule: 'Prorrogar',
        photo_camera: 'Fotos',
        photo_library: 'Fotos',
        gavel: 'Glosa',
        rate_review: 'Reavaliar',
        fact_check: 'Auditar',
        compare: 'Comparar',
        history: 'Histórico',
        delete: 'Cancelar',
        cancel: 'Cancelar',
        block: 'Bloquear',
        undo: 'Reabrir',
        replay: 'Reabrir',
        thumb_up: 'Aprovar',
        verified: 'Aprovar',
        thumb_down: 'Rejeitar',
        close: 'Fechar',
        download: 'Baixar',
    };

    const BADGE_PRIORITY = {
        'badge-error': 5,
        'badge-warning': 4,
        'badge-special': 3,
        'badge-info': 2,
        'badge-success': 1,
        'badge-neutral': 0,
    };

    function extractShortActionLabel(btn, iconName) {
        if (!btn) return 'Ação';
        const clone = btn.cloneNode(true);
        clone.querySelectorAll('.material-symbols-outlined, .hidden').forEach((n) => n.remove());
        const txt = (clone.textContent || '').replace(/\s+/g, ' ').trim();
        if (txt && txt.length <= 14) return txt;

        if (iconName && ICON_SHORT_LABELS[iconName]) {
            return ICON_SHORT_LABELS[iconName];
        }

        const raw = (txt || btn.getAttribute('title') || btn.getAttribute('aria-label') || 'Ação')
            .replace(/\s+/g, ' ')
            .trim();
        const words = raw.split(' ').slice(0, 2).join(' ').replace(/[.,:;!?…\-–—]+$/g, '').trim();
        const base = words || 'Ação';
        if (base.length <= 14) return base;
        return base.slice(0, 13).trim() + '…';
    }

    function getActionPriority(label, iconName) {
        if (/^(finalizar|aprovar)$/i.test(label) || /^(task_alt|thumb_up|check_circle|verified)$/.test(iconName)) return 10;
        if (/^detalhes$/i.test(label) || /^(visibility|open_in_new)$/.test(iconName)) return 20;
        if (/^(editar|reavaliar)$/i.test(label) || /^(edit|edit_note|rate_review)$/.test(iconName)) return 30;
        if (/^(mapa|fotos|comparar|hist[oó]rico)$/i.test(label) || /^(map|location_on|photo_camera|photo_library|compare|history)$/.test(iconName)) return 40;
        if (/^(cancelar|rejeitar)$/i.test(label) || /^(delete|cancel|thumb_down)$/.test(iconName)) return 60;
        return 50;
    }

    function getPrimaryActionTone(label, iconName) {
        if (/finalizar|aprovar/i.test(label) || /^(task_alt|thumb_up|verified|check_circle)$/.test(iconName)) {
            return 'bg-success-container/70 text-on-success-container border border-success/25 hover:bg-success-container';
        }
        if (/cancelar|rejeitar|bloquear|excluir/i.test(label) || /^(delete|cancel|block|thumb_down)$/.test(iconName)) {
            return 'bg-error-container/70 text-on-error-container border border-error/25 hover:bg-error-container';
        }
        return 'bg-secondary-fixed/70 text-on-secondary-fixed-variant border border-secondary/20 hover:bg-secondary-fixed';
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

    function extractPrimaryStatusAndMeta(cell) {
        if (!cell) return { badgeText: '', extraText: '', badgeEl: null };

        const selector = '.badge-pill, [class*="badge-"], [class*="rounded-full"]';
        const candidates = Array.from(cell.querySelectorAll(selector));
        let matchIdx = -1;
        let badgeEl = null;
        let badgeText = '';

        for (let i = 0; i < candidates.length; i++) {
            const el = candidates[i];
            if (hasHiddenAncestorInside(el, cell)) continue;
            const clean = extractCleanText(el);
            if (!clean || /^[•·\-|—]+$/.test(clean) || clean.length > 26) continue;
            matchIdx = i;
            badgeEl = el;
            badgeText = clean;
            break;
        }

        if (badgeEl) {
            const clone = cell.cloneNode(true);
            const cloneCandidates = clone.querySelectorAll(selector);
            if (cloneCandidates[matchIdx]) {
                cloneCandidates[matchIdx].remove();
            }
            clone.querySelectorAll('.material-symbols-outlined, input, select, textarea, .hidden').forEach((n) => n.remove());
            const extraText = (clone.textContent || '')
                .replace(/\s+/g, ' ')
                .trim()
                .replace(/^[\s•·\-|—]+|[\s•·\-|—]+$/g, '')
                .trim();
            return { badgeText, extraText, badgeEl };
        }

        const full = extractCellText(cell);
        if (!full || full === '--' || full === '-') {
            return { badgeText: '', extraText: '', badgeEl: null };
        }
        if (full.length <= 24) {
            return { badgeText: full, extraText: '', badgeEl: null };
        }

        const parts = full.split(/\s*[•·|]\s*/).map((p) => p.trim()).filter(Boolean);
        if (parts.length > 1 && parts[0].length <= 24) {
            return {
                badgeText: parts[0],
                extraText: parts.slice(1).join(' • '),
                badgeEl: null,
            };
        }

        return {
            badgeText: full.slice(0, 22).trim() + '…',
            extraText: full,
            badgeEl: null,
        };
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

        if (/vencid|atrasad|reprovad|glosad|cr[ií]tic|cancelad|erro|bloquead|emerg[eê]ncia/.test(lower)) return 'badge-error';
        if (/pendente|aten[çc][ãa]o|alerta|vence|aguardando|prorroga/.test(lower)) return 'badge-warning';
        if (/conclu[ií]d|aprovad|no prazo|dentro|pago|normal|finalizad|^ok$|^sim$/.test(lower)) return 'badge-success';
        if (/em andamento|aberta|execu[çc][ãa]o|an[áa]lise|encaminhad/.test(lower)) return 'badge-info';

        return 'badge-neutral';
    }

    function createMaterialIcon(name, extraClass) {
        const icon = document.createElement('span');
        icon.className = 'material-symbols-outlined ' + (extraClass || 'text-[16px]');
        icon.textContent = name;
        return icon;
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

            const label = extractCleanText(triggerBtn) || extractCleanText(th);
            if (!label) return;

            const active = isFilterActiveInTh(th);
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = [
                'shrink-0 inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap',
                active
                    ? 'border-secondary bg-secondary-fixed text-on-secondary-fixed-variant'
                    : 'border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container-low',
            ].join(' ');

            chip.appendChild(createMaterialIcon('filter_alt', 'text-[14px]'));

            const txtSpan = document.createElement('span');
            txtSpan.textContent = label;
            chip.appendChild(txtSpan);

            if (active) {
                const dot = document.createElement('span');
                dot.className = 'w-2 h-2 rounded-full bg-secondary shrink-0';
                chip.appendChild(dot);
            }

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
    // Parte 4 — Renderização dos Cards Mobile & Toggle
    // =========================================================================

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
                'min-h-[36px] px-2.5 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors',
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

        if (normalized === 'cards') {
            if (wrapper) {
                wrapper.classList.add('hidden', 'md:block');
            }
            if (cardsEl) {
                cardsEl.classList.remove('hidden');
            }
            sync(tableId);
        } else {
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

    function buildRowCard(tr, headers, visibleColsCount) {
        const cells = Array.from(tr.cells || []);
        const article = document.createElement('article');

        let checkboxIndex = -1;
        let origCheckbox = null;
        let primaryIndex = -1;
        let actionIndex = -1;
        let locationIndex = -1;
        const statusIndices = [];
        const usedIndices = new Set();

        // Identifica colunas estruturais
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

        // Ordena colunas de status para priorizar Status/Situação sobre Auditoria e SLA/Prazo
        statusIndices.sort((a, b) => {
            const rank = (idx) => {
                const lt = (headers[idx] && headers[idx].lowerText) || '';
                if (/status|situa[çc][ãa]o/.test(lt)) return 0;
                if (/auditoria/.test(lt)) return 1;
                return 2;
            };
            return rank(a) - rank(b) || a - b;
        });

        // Cabeçalho do card: checkbox + identificador principal + pills primários de status/SLA
        const headerDiv = document.createElement('div');
        headerDiv.className = 'flex items-start justify-between gap-2';

        const leftHeader = document.createElement('div');
        leftHeader.className = 'flex items-center gap-2 min-w-0 flex-1';

        if (origCheckbox) {
            usedIndices.add(checkboxIndex);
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
            leftHeader.appendChild(proxyChk);
        }

        if (primaryIndex !== -1) {
            usedIndices.add(primaryIndex);
            const primaryText = extractCellText(cells[primaryIndex]) || '—';
            const primaryEl = document.createElement('span');
            primaryEl.className = 'font-mono font-bold text-sm text-secondary truncate tabular-nums';
            primaryEl.textContent = primaryText;
            leftHeader.appendChild(primaryEl);
        }

        headerDiv.appendChild(leftHeader);

        let highestBadgeClass = 'badge-neutral';
        const slaMetaParts = [];

        if (statusIndices.length > 0) {
            const pillsWrap = document.createElement('div');
            pillsWrap.className = 'flex flex-wrap items-center justify-end gap-1 shrink-0 max-w-[52%]';

            for (const sIdx of statusIndices) {
                if (pillsWrap.childNodes.length >= 2) break;
                const sCell = cells[sIdx];
                const { badgeText, extraText, badgeEl } = extractPrimaryStatusAndMeta(sCell);

                if (badgeText && badgeText !== '--' && badgeText !== '-') {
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

                if (extraText && extraText !== '--' && extraText !== '-' && extraText !== '—') {
                    usedIndices.add(sIdx);
                    if (!slaMetaParts.includes(extraText)) {
                        slaMetaParts.push(extraText);
                    }
                }
            }

            if (pillsWrap.childNodes.length > 0) {
                headerDiv.appendChild(pillsWrap);
            }
        }

        const railClass = inferRailClass(highestBadgeClass);
        article.className = `bg-surface-container-lowest border border-outline-variant/70 border-l-[3px] ${railClass} rounded-xl p-3.5 shadow-xs space-y-2 cursor-pointer active:scale-[0.99] transition-transform`;

        article.appendChild(headerDiv);

        // Localização / Endereço
        let locationInteractiveEl = null;
        if (locationIndex !== -1) {
            const locCell = cells[locationIndex];
            const locText = extractCellText(locCell);
            if (locText && locText !== '--' && locText !== '-') {
                usedIndices.add(locationIndex);
                locationInteractiveEl = locCell.querySelector('a, button, [onclick]');

                const locRow = document.createElement('div');
                locRow.className = 'flex items-start gap-1.5 text-xs text-on-surface';
                locRow.appendChild(createMaterialIcon('location_on', 'text-[16px] text-on-surface-variant shrink-0 mt-0.5'));

                const locSpan = document.createElement('span');
                locSpan.className = locationInteractiveEl ? 'text-secondary font-medium line-clamp-2' : 'text-on-surface line-clamp-2';
                locSpan.textContent = locText;
                locRow.appendChild(locSpan);

                if (locationInteractiveEl) {
                    locRow.classList.add('cursor-pointer');
                    locRow.addEventListener('click', (e) => {
                        e.stopPropagation();
                        locationInteractiveEl.click();
                    });
                }

                article.appendChild(locRow);
            }
        }

        // Linha dedicada para metadados de SLA / datas / prazos
        if (slaMetaParts.length > 0) {
            const slaRow = document.createElement('div');
            slaRow.className = 'flex items-center gap-1.5 text-[11px] text-on-surface-variant tabular-nums';
            slaRow.appendChild(createMaterialIcon('schedule', 'text-[14px] shrink-0'));

            const slaSpan = document.createElement('span');
            slaSpan.className = 'truncate';
            slaSpan.textContent = slaMetaParts.join(' • ');
            slaRow.appendChild(slaSpan);

            article.appendChild(slaRow);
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
            lbl.className = 'text-[11px] font-medium text-on-surface-variant truncate';
            lbl.textContent = hdr.text || `Coluna ${idx + 1}`;
            item.appendChild(lbl);

            const valEl = document.createElement('div');
            const numClass = /\d/.test(val) ? ' tabular-nums' : '';
            if (/^sim$/i.test(val)) {
                valEl.className = 'text-xs font-bold text-secondary truncate' + numClass;
            } else {
                valEl.className = 'text-xs font-medium text-on-surface truncate' + numClass;
            }
            valEl.textContent = val;
            item.appendChild(valEl);

            metaItems.push(item);
        }

        if (metaItems.length > 0) {
            const metaGrid = document.createElement('div');
            metaGrid.className = 'grid grid-cols-2 gap-x-3 gap-y-2 pt-1';
            metaItems.forEach((item) => metaGrid.appendChild(item));
            article.appendChild(metaGrid);
        }

        // Rodapé de ações (1 linha: 1 ação primária semântica + até 3 ações secundárias compactas)
        const collectedActions = [];
        const seenActionEls = new Set();

        function collectInteractiveFromCell(cell) {
            if (!cell || isElementHidden(cell)) return;
            cell.querySelectorAll('button, a[href]').forEach((el) => {
                if (collectedActions.length >= 4) return;
                if (seenActionEls.has(el)) return;
                if (el === locationInteractiveEl) return;
                if (hasHiddenAncestorInside(el, cell)) return;
                seenActionEls.add(el);
                collectedActions.push(el);
            });
        }

        if (actionIndex !== -1) {
            collectInteractiveFromCell(cells[actionIndex]);
        }
        cells.forEach((td, idx) => {
            if (idx === actionIndex || idx === checkboxIndex) return;
            const hdr = headers[idx];
            if (hdr && hdr.isHidden) return;
            collectInteractiveFromCell(td);
        });

        if (collectedActions.length > 0) {
            const preparedActions = collectedActions.map((origEl, idx) => {
                const origIcon = origEl.querySelector('.material-symbols-outlined');
                const iconName = origIcon ? (origIcon.textContent || '').trim() : '';
                const label = extractShortActionLabel(origEl, iconName);
                const fullTitle = (origEl.getAttribute('title') || origEl.getAttribute('aria-label') || label).trim();
                return {
                    origEl,
                    iconName,
                    label,
                    fullTitle,
                    priority: getActionPriority(label, iconName),
                    idx,
                };
            });
            preparedActions.sort((a, b) => (a.priority - b.priority) || (a.idx - b.idx));

            const footer = document.createElement('div');
            footer.className = 'flex items-center gap-2 pt-2 border-t border-outline-variant/40';

            preparedActions.forEach((act, index) => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.title = act.fullTitle;
                btn.setAttribute('aria-label', act.fullTitle);

                if (index === 0) {
                    const toneClass = getPrimaryActionTone(act.label, act.iconName);
                    btn.className = `min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold flex-1 inline-flex items-center justify-center gap-1.5 cursor-pointer truncate transition-colors ${toneClass}`;
                    if (act.iconName) {
                        btn.appendChild(createMaterialIcon(act.iconName, 'text-[16px] shrink-0'));
                    }
                    const lblSpan = document.createElement('span');
                    lblSpan.className = 'truncate';
                    lblSpan.textContent = act.label;
                    btn.appendChild(lblSpan);
                } else if (act.iconName) {
                    btn.className = 'w-10 h-10 rounded-lg border border-outline-variant/80 bg-surface-container-low text-on-surface-variant hover:text-secondary hover:bg-surface-container-high inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors';
                    btn.appendChild(createMaterialIcon(act.iconName, 'text-[18px]'));
                } else {
                    btn.className = 'min-h-[40px] px-2.5 rounded-lg border border-outline-variant/80 bg-surface-container-low text-on-surface-variant hover:text-secondary hover:bg-surface-container-high text-[11px] font-semibold inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors';
                    btn.textContent = act.label;
                }

                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    act.origEl.click();
                });

                footer.appendChild(btn);
            });

            article.appendChild(footer);
        } else if (tr.hasAttribute('onclick') || tr.hasAttribute('data-id')) {
            const footer = document.createElement('div');
            footer.className = 'flex items-center gap-2 pt-2 border-t border-outline-variant/40';

            const detailsBtn = document.createElement('button');
            detailsBtn.type = 'button';
            detailsBtn.title = 'Detalhes';
            detailsBtn.setAttribute('aria-label', 'Detalhes');
            detailsBtn.className = `min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold flex-1 inline-flex items-center justify-center gap-1.5 cursor-pointer truncate transition-colors ${getPrimaryActionTone('Detalhes', 'visibility')}`;
            detailsBtn.appendChild(createMaterialIcon('visibility', 'text-[16px] shrink-0'));

            const lblSpan = document.createElement('span');
            lblSpan.className = 'truncate';
            lblSpan.textContent = 'Detalhes';
            detailsBtn.appendChild(lblSpan);

            detailsBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                tr.click();
            });

            footer.appendChild(detailsBtn);
            article.appendChild(footer);
        }

        article.addEventListener('click', (e) => {
            if (e.target && e.target.closest('button, a, input, label')) return;
            tr.click();
        });

        return article;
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
                const txt = extractCleanText(th);
                return {
                    text: txt,
                    lowerText: txt.toLowerCase(),
                    isHidden: isElementHidden(th),
                };
            })
            : [];

        const visibleColsCount = headers.filter((h) => !h.isHidden).length || (lastHeaderRow ? lastHeaderRow.cells.length : 0);

        const fragment = document.createDocumentFragment();
        if (visibleRows.length === 0) {
            fragment.appendChild(buildEmptyCard());
        } else {
            visibleRows.forEach((tr) => {
                fragment.appendChild(buildRowCard(tr, headers, visibleColsCount));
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
        btn.className = 'min-h-[36px] px-2.5 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors text-on-surface-variant hover:text-on-surface';
        btn.appendChild(createMaterialIcon(iconName, 'text-[15px]'));
        const span = document.createElement('span');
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
    };
})();

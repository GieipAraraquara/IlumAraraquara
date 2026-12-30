(function() {
    if (window.SmartSearchBar) return;

    const HISTORY_STORAGE_KEY = 'smart_search_history_v1';
    const MAX_HISTORY_ITEMS = 5;

    class SmartSearchBar {
        constructor(options = {}) {
            this.inputId = options.inputId || 'search-input';
            this.context = options.context || 'painel';
            this.onChange = typeof options.onChange === 'function' ? options.onChange : null;
            this.getItems = typeof options.getItems === 'function' ? options.getItems : (() => {
                if (this.context === 'plaquetas') {
                    return typeof window.getPlaquetasSmartItems === 'function' ? (window.getPlaquetasSmartItems() || []) : [];
                }
                if (this.context === 'fotos') {
                    return window.fotosController ? (window.fotosController.chamadosList || []) : (window.chamadosListCache || []);
                }
                if (this.context === 'medicao') {
                    return window.medicaoController ? (window.medicaoController.chamadosList || []) : (window.chamadosListCache || []);
                }
                if (this.context === 'auditoria') {
                    return window.osController ? (window.osController.chamadosList || []) : (window.chamadosListCache || []);
                }
                return (
                    window.osController
                        ? window.osController.chamadosList
                        : (window.medicaoController
                            ? (window.medicaoController.chamadosList || [])
                            : (window.chamadosListCache || []))
                );
            });
            this.isManutentor = typeof options.isManutentor === 'function' ? options.isManutentor : (() => {
                if (this.context === 'medicao' || this.context === 'plaquetas') return false;
                return Boolean(window.isManutentorView) ||
                    Boolean(window.osController && typeof window.osController.isManutentorUser === 'function' && window.osController.isManutentorUser());
            });

            this.state = {
                activeMode: 'auto',
                liveText: '',
                chips: [],
                includeAllStatuses: true
            };

            this.activeSuggestionIndex = -1;
            this.currentSuggestions = [];
            this.debounceTimer = null;
            this.historySaveTimer = null;
            this.isPopoverOpen = false;
            this.isHelpOpen = false;
            this.novaOsSuggestions = [];
            this.novaOsLoading = false;
            this.novaOsTimer = null;
            this.novaOsLastQuery = '';

            this.bindDOM();
        }

        isNovaOsEnabled() {
            return this.context === 'mapa'
                && typeof window.buscarEnderecosNovaOSMapa === 'function'
                && window.currentUserRole === 'admin';
        }

        get engine() {
            return window.SmartSearchEngine;
        }

        getHistory() {
            try {
                const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
                const parsed = raw ? JSON.parse(raw) : [];
                return Array.isArray(parsed) ? parsed : [];
            } catch (e) {
                return [];
            }
        }

        saveHistoryEntry(text, mode = 'auto') {
            const clean = String(text || '').trim();
            if (!clean || clean.length < 2) return;
            try {
                const current = this.getHistory().filter(
                    h => !(h.text.toLowerCase() === clean.toLowerCase() && h.mode === mode)
                );
                current.unshift({ text: clean, mode, ts: Date.now() });
                localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(current.slice(0, MAX_HISTORY_ITEMS)));
            } catch (e) {}
        }

        clearHistory() {
            try {
                localStorage.removeItem(HISTORY_STORAGE_KEY);
            } catch (e) {}
            this.renderPopover();
        }

        bindDOM() {
            this.wrapper = document.getElementById('smart-search-wrapper');
            this.box = document.getElementById('smart-search-box');
            this.input = document.getElementById(this.inputId);
            this.modeBtn = document.getElementById('smart-mode-btn');
            this.modeIcon = document.getElementById('smart-mode-icon');
            this.modeLabel = document.getElementById('smart-mode-label');
            this.chipsContainer = document.getElementById('smart-chips-container');
            this.clearBtn = document.getElementById('smart-clear-btn');
            this.kbdHint = document.getElementById('smart-kbd-hint');
            this.helpBtn = document.getElementById('smart-help-btn');
            this.popover = document.getElementById('smart-search-popover');
            this.helpPopover = document.getElementById('smart-help-popover');

            if (!this.input || !this.wrapper || !this.engine) return;

            this.attachEvents();
            this.renderUI();
        }

        attachEvents() {
            this.modeBtn?.addEventListener('click', (e) => {
                e.stopPropagation();
                this.closeHelp();
                if (this.isPopoverOpen) {
                    this.renderPopover();
                } else {
                    this.openPopover();
                }
                this.input.focus();
            });

            this.input.addEventListener('focus', () => {
                this.closeHelp();
                this.openPopover();
            });

            this.input.addEventListener('input', (e) => {
                const raw = e.target.value || '';
                const triggerRes = this.engine.consumePrefixTrigger(raw);

                if (triggerRes.triggered && triggerRes.mode && (triggerRes.mode !== 'nova_os' || this.isNovaOsEnabled())) {
                    this.state.activeMode = triggerRes.mode;
                    this.state.liveText = triggerRes.rest;
                    this.input.value = triggerRes.rest;
                } else {
                    this.state.liveText = raw;
                }

                this.activeSuggestionIndex = -1;
                this.renderUI();
                this.openPopover();

                if (this.state.activeMode === 'nova_os') {
                    this.fetchNovaOsSuggestions(this.state.liveText);
                    return;
                }

                this.emitChangeDebounced(160);

                clearTimeout(this.historySaveTimer);
                if (this.state.liveText.trim().length >= 3) {
                    const txtSnap = this.state.liveText.trim();
                    const modeSnap = this.state.activeMode;
                    this.historySaveTimer = setTimeout(() => {
                        this.saveHistoryEntry(txtSnap, modeSnap);
                    }, 1500);
                }
            });

            this.input.addEventListener('keydown', (e) => {
                if (e.key === 'ArrowDown') {
                    if (this.currentSuggestions.length > 0) {
                        e.preventDefault();
                        this.openPopover();
                        this.activeSuggestionIndex = (this.activeSuggestionIndex + 1) % this.currentSuggestions.length;
                        this.renderPopover();
                    }
                    return;
                }

                if (e.key === 'ArrowUp') {
                    if (this.currentSuggestions.length > 0) {
                        e.preventDefault();
                        this.openPopover();
                        this.activeSuggestionIndex = (this.activeSuggestionIndex - 1 + this.currentSuggestions.length) % this.currentSuggestions.length;
                        this.renderPopover();
                    }
                    return;
                }

                if (e.key === 'Tab' && this.state.activeMode === 'auto' && this.state.liveText.trim()) {
                    const intent = this.engine.detectQueryIntent(this.state.liveText, 'auto');
                    if (intent.detectedMode && intent.detectedMode !== 'auto') {
                        e.preventDefault();
                        this.state.activeMode = intent.detectedMode;
                        this.renderUI();
                        this.renderPopover();
                    }
                    return;
                }

                if (e.key === 'Enter') {
                    e.preventDefault();
                    if (this.state.activeMode === 'nova_os') {
                        if (this.activeSuggestionIndex >= 0 && this.currentSuggestions[this.activeSuggestionIndex]) {
                            this.applySuggestion(this.currentSuggestions[this.activeSuggestionIndex]);
                        } else if (this.currentSuggestions.length > 0) {
                            this.applySuggestion(this.currentSuggestions[0]);
                        }
                        return;
                    }
                    if (this.activeSuggestionIndex >= 0 && this.currentSuggestions[this.activeSuggestionIndex]) {
                        this.applySuggestion(this.currentSuggestions[this.activeSuggestionIndex]);
                        return;
                    }
                    if (this.state.liveText.trim()) {
                        this.saveHistoryEntry(this.state.liveText.trim(), this.state.activeMode);
                        this.commitLiveTextAsChip();
                    } else {
                        this.closePopover();
                    }
                    return;
                }

                if (e.key === 'Backspace' && !this.input.value) {
                    if (this.state.chips.length > 0) {
                        e.preventDefault();
                        this.state.chips.pop();
                        this.renderUI();
                        this.renderPopover();
                        this.emitChangeImmediate();
                    } else if (this.state.activeMode !== 'auto') {
                        e.preventDefault();
                        this.state.activeMode = 'auto';
                        this.renderUI();
                        this.renderPopover();
                        this.emitChangeImmediate();
                    }
                    return;
                }

                if (e.key === 'Escape') {
                    this.closePopover();
                    this.closeHelp();
                    this.input.blur();
                }
            });

            this.clearBtn?.addEventListener('click', (e) => {
                e.stopPropagation();
                this.clear();
                this.input.focus();
            });

            this.helpBtn?.addEventListener('click', (e) => {
                e.stopPropagation();
                this.closePopover();
                this.toggleHelp();
            });

            if (!window._smartSearchGlobalShortcutBound) {
                window._smartSearchGlobalShortcutBound = true;
                document.addEventListener('keydown', (e) => {
                    const activeEl = document.activeElement;
                    const isTypingElsewhere = activeEl && (
                        activeEl.tagName === 'INPUT' ||
                        activeEl.tagName === 'TEXTAREA' ||
                        activeEl.tagName === 'SELECT' ||
                        activeEl.isContentEditable
                    );

                    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                        e.preventDefault();
                        const inst = window.smartSearchBar;
                        if (inst && inst.input) {
                            inst.input.focus();
                            inst.input.select();
                        }
                        return;
                    }

                    if (e.key === '/' && !isTypingElsewhere) {
                        e.preventDefault();
                        const inst = window.smartSearchBar;
                        if (inst && inst.input) {
                            inst.input.focus();
                        }
                    }
                });
            }

            document.addEventListener('click', (e) => {
                if (this.wrapper && !this.wrapper.contains(e.target)) {
                    this.closePopover();
                    this.closeHelp();
                }
            });
        }

        setMode(modeId) {
            if (!this.engine.MODES[modeId]) return;
            if (modeId === 'nova_os' && !this.isNovaOsEnabled()) return;
            const prevMode = this.state.activeMode;
            this.state.activeMode = modeId;
            this.activeSuggestionIndex = -1;
            if (modeId === 'nova_os') {
                this.novaOsSuggestions = [];
                this.novaOsLoading = false;
                this.renderUI();
                this.openPopover();
                if (this.state.liveText.trim().length >= 3) {
                    this.fetchNovaOsSuggestions(this.state.liveText);
                }
                this.input?.focus();
                return;
            }
            if (prevMode === 'nova_os') {
                clearTimeout(this.novaOsTimer);
                this.novaOsSuggestions = [];
                this.novaOsLoading = false;
            }
            this.renderUI();
            this.renderPopover();
            this.emitChangeImmediate();
            this.input?.focus();
        }

        activateNovaOsMode(prefillText = '') {
            if (!this.isNovaOsEnabled()) return;
            this.closeHelp();
            this.state.activeMode = 'nova_os';
            this.state.liveText = String(prefillText || '');
            this.activeSuggestionIndex = -1;
            this.novaOsSuggestions = [];
            this.novaOsLoading = false;
            if (this.input) {
                this.input.value = this.state.liveText;
            }
            this.renderUI();
            this.openPopover();
            if (this.state.liveText.trim().length >= 3) {
                this.fetchNovaOsSuggestions(this.state.liveText);
            }
            if (this.input) {
                this.input.focus();
                const len = this.input.value.length;
                try { this.input.setSelectionRange(len, len); } catch (e) {}
            }
        }

        fetchNovaOsSuggestions(query) {
            clearTimeout(this.novaOsTimer);
            const q = String(query || '').trim();
            this.novaOsLastQuery = q;

            if (q.length < 3) {
                this.novaOsSuggestions = [];
                this.novaOsLoading = false;
                this.renderPopover();
                return;
            }

            this.novaOsLoading = true;
            this.renderPopover();

            this.novaOsTimer = setTimeout(async () => {
                try {
                    const results = await window.buscarEnderecosNovaOSMapa(q);
                    if (this.state.activeMode !== 'nova_os' || this.novaOsLastQuery !== q) return;
                    this.novaOsSuggestions = Array.isArray(results) ? results : [];
                } catch (err) {
                    this.novaOsSuggestions = [];
                } finally {
                    if (this.state.activeMode === 'nova_os' && this.novaOsLastQuery === q) {
                        this.novaOsLoading = false;
                        this.activeSuggestionIndex = -1;
                        this.renderPopover();
                    }
                }
            }, 250);
        }

        syncExternalChips({ removeModes = [], addChips = [], emit = true } = {}) {
            const removeSet = new Set(Array.isArray(removeModes) ? removeModes : []);
            this.state.chips = this.state.chips.filter(c => !removeSet.has(c.mode));

            (Array.isArray(addChips) ? addChips : []).forEach(c => {
                if (!c || !c.mode || !c.value) return;
                const valStr = String(c.value).trim();
                if (!valStr) return;
                const normVal = this.engine.cleanStr(valStr);
                const exists = this.state.chips.some(x => x.mode === c.mode && this.engine.cleanStr(x.value) === normVal);
                if (!exists) {
                    this.state.chips.push({
                        id: `${c.mode}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                        mode: c.mode,
                        value: valStr,
                        label: c.label || valStr,
                        source: c.source || 'external'
                    });
                }
            });

            if (this.state.activeMode === 'nova_os') {
                this.state.activeMode = 'auto';
                this.state.liveText = '';
                if (this.input) this.input.value = '';
                this.novaOsSuggestions = [];
                this.novaOsLoading = false;
            }

            this.renderUI();
            if (this.isPopoverOpen) this.renderPopover();
            if (emit) this.emitChangeImmediate();
        }

        addChip(mode, value, label) {
            const valStr = String(value || '').trim();
            if (!valStr) return;
            const normVal = this.engine.cleanStr(valStr);
            const exists = this.state.chips.some(c => c.mode === mode && this.engine.cleanStr(c.value) === normVal);
            if (!exists) {
                this.state.chips.push({
                    id: `${mode}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                    mode,
                    value: valStr,
                    label: label || valStr
                });
            }
            this.emitChangeImmediate();
        }

        removeChip(chipId) {
            this.state.chips = this.state.chips.filter(c => c.id !== chipId);
            this.renderUI();
            this.renderPopover();
            this.emitChangeImmediate();
            this.input?.focus();
        }

        commitLiveTextAsChip() {
            const raw = this.state.liveText.trim();
            if (!raw) return;

            const intent = this.engine.detectQueryIntent(raw, this.state.activeMode);
            let targetMode = this.state.activeMode !== 'auto' ? this.state.activeMode : intent.detectedMode;
            if (!targetMode || targetMode === 'auto') targetMode = 'auto';

            // Keep composite status+date phrases (e.g. "concluidas hoje") in auto mode so composite matcher runs!
            if (this.state.activeMode === 'auto') {
                const comp = this.engine.extractCompositeClauses(raw);
                if (comp.statusCodes.length > 0 && comp.dateSpecs.length > 0) {
                    targetMode = 'auto';
                }
            }

            let displayLabel = raw;
            if (targetMode === 'data' && intent.parsedDate) {
                displayLabel = intent.parsedDate.label;
            } else if (targetMode === 'status' && intent.matchedStatusCodes?.length === 1) {
                const found = this.engine.STATUS_CATALOG.find(s => s.code === intent.matchedStatusCodes[0]);
                if (found) displayLabel = found.label;
            } else if (targetMode === 'problema' && intent.matchedProblemCodes?.length === 1) {
                const found = this.engine.PROBLEM_CATALOG.find(p => p.code === intent.matchedProblemCodes[0]);
                if (found) displayLabel = found.label;
            }

            this.state.liveText = '';
            this.input.value = '';
            this.state.activeMode = 'auto';
            this.activeSuggestionIndex = -1;

            this.addChip(targetMode, raw, displayLabel);
            this.renderUI();
            this.renderPopover();
        }

        applySuggestion(sug) {
            if (!sug) return;
            if (sug.mode === 'nova_os' && sug.feature) {
                clearTimeout(this.novaOsTimer);
                this.novaOsSuggestions = [];
                this.novaOsLoading = false;
                this.activeSuggestionIndex = -1;
                if (typeof window.selecionarEnderecoNovaOSMapa === 'function') {
                    const accepted = window.selecionarEnderecoNovaOSMapa(sug.feature);
                    if (accepted !== false) {
                        this.state.liveText = '';
                        if (this.input) this.input.value = '';
                        this.state.activeMode = 'auto';
                        this.renderUI();
                        this.closePopover();
                        this.input?.blur();
                    }
                }
                return;
            }
            this.saveHistoryEntry(sug.value, sug.mode);
            this.state.liveText = '';
            this.input.value = '';
            this.state.activeMode = 'auto';
            this.activeSuggestionIndex = -1;
            this.addChip(sug.mode, sug.value, sug.label);
            this.renderUI();
            this.renderPopover();
            this.input.focus();
        }

        applyExample(text, mode = 'auto') {
            this.saveHistoryEntry(text, mode);
            this.state.activeMode = mode;
            this.state.liveText = text;
            if (this.input) this.input.value = text;
            this.closeHelp();
            this.renderUI();
            this.openPopover();
            this.emitChangeImmediate();
            this.input?.focus();
        }

        applyPreset(text, label) {
            this.saveHistoryEntry(text, 'auto');
            this.state.liveText = '';
            if (this.input) this.input.value = '';
            this.state.activeMode = 'auto';
            this.addChip('auto', text, label || text);
            this.renderUI();
            this.renderPopover();
            this.input?.focus();
        }

        activatePrefixMode(modeId) {
            this.closeHelp();
            this.setMode(modeId);
            this.openPopover();
        }

        toggleIncludeAllStatuses() {
            this.state.includeAllStatuses = !this.state.includeAllStatuses;
            this.renderUI();
            this.emitChangeImmediate();
        }

        clear(keepFocus = false) {
            clearTimeout(this.novaOsTimer);
            this.novaOsSuggestions = [];
            this.novaOsLoading = false;
            this.novaOsLastQuery = '';
            this.state.activeMode = 'auto';
            this.state.liveText = '';
            this.state.chips = [];
            this.state.includeAllStatuses = true;
            this.activeSuggestionIndex = -1;
            if (this.input) this.input.value = '';
            this.renderUI();
            this.renderPopover();
            this.emitChangeImmediate();
            if (!keepFocus) this.closePopover();
        }

        getState() {
            return {
                activeMode: this.state.activeMode,
                liveText: this.state.liveText,
                chips: [...this.state.chips],
                includeAllStatuses: this.state.includeAllStatuses
            };
        }

        emitChangeDebounced(ms = 160) {
            clearTimeout(this.debounceTimer);
            this.debounceTimer = setTimeout(() => {
                this.emitChangeImmediate();
            }, ms);
        }

        emitChangeImmediate() {
            clearTimeout(this.debounceTimer);
            const snapshot = this.getState();
            if (this.onChange) {
                this.onChange(snapshot);
            } else if (this.context === 'plaquetas' && typeof window.plaquetasSmartSearchChanged === 'function') {
                window.plaquetasSmartSearchChanged(snapshot);
            } else if (this.context === 'fotos' && window.fotosController && typeof window.fotosController.setSmartSearchState === 'function') {
                window.fotosController.setSmartSearchState(snapshot);
            } else if (this.context === 'medicao' && window.medicaoController && typeof window.medicaoController.setSmartSearchState === 'function') {
                window.medicaoController.setSmartSearchState(snapshot);
            } else if (this.context === 'auditoria' && window.osController && typeof window.osController.setSmartSearchState === 'function') {
                window.osController.setSmartSearchState(snapshot);
            } else if (this.context === 'mapa' && typeof window.mapaSmartSearchChanged === 'function') {
                window.mapaSmartSearchChanged(snapshot);
            } else if (window.osController && typeof window.osController.setSmartSearchState === 'function') {
                window.osController.setSmartSearchState(snapshot);
            } else if (window.medicaoController && typeof window.medicaoController.setSmartSearchState === 'function') {
                window.medicaoController.setSmartSearchState(snapshot);
            } else if (typeof window.mapaSmartSearchChanged === 'function') {
                window.mapaSmartSearchChanged(snapshot);
            }
        }

        openPopover() {
            if (!this.popover) return;
            this.isPopoverOpen = true;
            this.popover.classList.remove('hidden');
            this.renderPopover();
        }

        closePopover() {
            if (!this.popover) return;
            this.isPopoverOpen = false;
            this.popover.classList.add('hidden');
        }

        toggleHelp() {
            if (!this.helpPopover) return;
            if (this.isHelpOpen) {
                this.closeHelp();
            } else {
                this.isHelpOpen = true;
                this.helpPopover.classList.remove('hidden');
                this.renderHelpPopover();
            }
        }

        closeHelp() {
            if (!this.helpPopover) return;
            this.isHelpOpen = false;
            this.helpPopover.classList.add('hidden');
        }

        renderUI() {
            if (!this.engine || !this.input) return;

            const intent = this.engine.detectQueryIntent(this.state.liveText, this.state.activeMode);
            const activeModeMeta = this.engine.MODES[this.state.activeMode] || this.engine.MODES.auto;

            if (this.modeBtn && this.modeIcon && this.modeLabel) {
                this.modeIcon.textContent = intent.icon || activeModeMeta.icon;
                this.modeLabel.textContent = intent.badgeLabel || activeModeMeta.shortLabel;
                this.modeBtn.className = `inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold border transition-all cursor-pointer shrink-0 select-none ${intent.pillClass}`;
                this.modeBtn.title = `${intent.reason} (clique para trocar o modo de busca)`;
            }

            if (this.state.activeMode === 'nova_os') {
                this.input.placeholder = activeModeMeta.placeholder;
            } else if (this.state.chips.length > 0) {
                this.input.placeholder = 'Adicionar mais filtros ou texto...';
            } else {
                this.input.placeholder = activeModeMeta.placeholder;
            }

            if (this.chipsContainer) {
                if (this.state.chips.length === 0) {
                    this.chipsContainer.innerHTML = '';
                    this.chipsContainer.classList.add('hidden');
                } else {
                    this.chipsContainer.classList.remove('hidden');
                    this.chipsContainer.innerHTML = this.state.chips.map(chip => {
                        const meta = this.engine.MODES[chip.mode] || this.engine.MODES.auto;
                        const escapedLabel = this.engine.escapeHtml(chip.label);
                        const prefixLabel = chip.mode === 'auto' ? 'Filtro' : meta.shortLabel;
                        return `
                            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border shrink-0 max-w-[180px] ${meta.chipClass}" title="${prefixLabel}: ${escapedLabel}">
                                <span class="material-symbols-outlined text-[13px] shrink-0">${meta.icon}</span>
                                <span class="opacity-75 font-medium shrink-0">${prefixLabel}:</span>
                                <span class="truncate font-bold">${escapedLabel}</span>
                                <button type="button" data-remove-chip="${chip.id}" class="ml-0.5 hover:bg-black/10 rounded p-0.2 flex items-center justify-center cursor-pointer" title="Remover filtro">
                                    <span class="material-symbols-outlined text-[13px]">close</span>
                                </button>
                            </span>
                        `;
                    }).join('');

                    this.chipsContainer.querySelectorAll('[data-remove-chip]').forEach(btn => {
                        btn.addEventListener('click', (e) => {
                            e.stopPropagation();
                            this.removeChip(btn.getAttribute('data-remove-chip'));
                        });
                    });
                }
            }

            const hasAnything = Boolean(this.state.liveText.trim() || this.state.chips.length > 0 || this.state.activeMode !== 'auto');
            if (this.clearBtn) {
                this.clearBtn.classList.toggle('hidden', !hasAnything);
            }
            if (this.kbdHint) {
                this.kbdHint.classList.add('hidden');
                this.kbdHint.classList.toggle('sm:inline-flex', !hasAnything);
            }
        }

        renderPopover() {
            if (!this.popover || !this.isPopoverOpen || !this.engine) return;

            const isMedicao = this.context === 'medicao';
            const isPlaquetas = this.context === 'plaquetas';
            const isFotos = this.context === 'fotos';
            const items = this.getItems() || [];
            const isManutentor = this.isManutentor();
            const intent = this.engine.detectQueryIntent(this.state.liveText, this.state.activeMode);
            const isNovaOsMode = this.state.activeMode === 'nova_os' && this.isNovaOsEnabled();
            let suggestions = isNovaOsMode
                ? this.novaOsSuggestions
                : (isPlaquetas
                    ? this.buildPlaquetasSuggestions(items, this.state.liveText, this.state.activeMode)
                    : this.engine.buildSuggestions(items, this.state.liveText, this.state.activeMode, this.state.chips, isManutentor));

            if (!isNovaOsMode && isMedicao && window.medicaoController) {
                suggestions = this.enrichMedicaoSuggestions(suggestions, this.state.liveText, this.state.activeMode);
            }
            this.currentSuggestions = suggestions;

            const modesOrder = isPlaquetas
                ? ['auto', 'plaqueta', 'empresa', 'material', 'observacao', 'protocolo', 'status', 'data', 'tecnico']
                : (isFotos
                    ? ['auto', 'protocolo', 'plaqueta', 'endereco', 'tecnico', 'data', 'problema', 'material', 'status']
                    : (isMedicao
                        ? ['auto', 'material', 'marca', 'protocolo', 'glosa', 'tecnico', 'endereco', 'data']
                        : (this.context === 'auditoria'
                            ? ['auto', 'protocolo', 'endereco', 'problema', 'data', 'material', 'tecnico', 'plaqueta', 'status']
                            : (this.isNovaOsEnabled()
                                ? ['auto', 'protocolo', 'endereco', 'problema', 'data', 'status', 'tecnico', 'plaqueta', 'nova_os']
                                : ['auto', 'protocolo', 'endereco', 'problema', 'data', 'status', 'tecnico', 'plaqueta']))));
            const modePillsHtml = modesOrder.map(mId => {
                const m = this.engine.MODES[mId];
                const isActive = this.state.activeMode === mId;
                const activeCls = isActive
                    ? 'bg-secondary text-white border-secondary shadow-xs'
                    : 'bg-surface-container-low text-on-surface-variant border-outline-variant/60 hover:bg-surface-container-high hover:text-on-surface';
                return `
                    <button type="button" data-pick-mode="${mId}" class="inline-flex items-center gap-1 px-2 py-1 min-h-[36px] sm:min-h-0 rounded-md text-[11px] font-semibold border transition-all cursor-pointer ${activeCls}" title="${m.prefix ? 'Atalho: ' + m.prefix : 'Detecção automática'}">
                        <span class="material-symbols-outlined text-[14px]">${m.icon}</span>
                        <span>${m.shortLabel}</span>
                        ${m.prefix ? `<span class="opacity-70 font-mono text-[10px]">${m.prefix}</span>` : ''}
                    </button>
                `;
            }).join('');

            const ambiguityHtml = intent.isAmbiguousProtocolOrPlaqueta ? `
                <button type="button" id="smart-switch-plaqueta-btn" class="ml-auto inline-flex items-center gap-1 px-2 py-0.5 min-h-[36px] sm:min-h-0 rounded bg-violet-100 text-violet-800 hover:bg-violet-200 text-[11px] font-semibold cursor-pointer transition-colors">
                    <span class="material-symbols-outlined text-[13px]">swap_horiz</span>
                    <span>Buscar só em Plaqueta</span>
                </button>
            ` : '';

            // Presets + Recent History when query is empty
            let presetsAndHistoryHtml = '';
            if (!isNovaOsMode && !this.state.liveText.trim()) {
                const presets = isPlaquetas ? [
                    { text: 'sem coordenadas', label: 'Sem Coordenadas', icon: 'location_off', cls: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100' },
                    { text: 'duplicado', label: 'Duplicadas (Obs)', icon: 'content_copy', cls: 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100' },
                    { text: 'inativa', label: 'Desativadas', icon: 'block', cls: 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100' },
                    { text: 'sem rele', label: 'Sem Relé', icon: 'power_off', cls: 'bg-surface-container text-on-surface border-outline-variant hover:bg-surface-container-high' },
                    { text: 'desvio alto', label: 'Desvio > 50m (Aprov.)', icon: 'straighten', cls: 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100' },
                    { text: 'conflito', label: 'Conflito Poste (Aprov.)', icon: 'warning', cls: 'bg-orange-50 text-orange-800 border-orange-200 hover:bg-orange-100' }
                ] : (isFotos ? [
                    { text: 'hoje', label: 'Fotos de Hoje', icon: 'today', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100' },
                    { text: 'foto reparo', label: 'Reparo Efetuado', icon: 'build', cls: 'bg-teal-50 text-teal-800 border-teal-200 hover:bg-teal-100' },
                    { text: 'foto problema', label: 'Problema (Antes)', icon: 'report_problem', cls: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100' },
                    { text: 'foto plaqueta', label: 'Plaqueta do Poste', icon: 'qr_code_2', cls: 'bg-secondary-fixed/60 text-on-secondary-fixed-variant border-secondary/30 hover:bg-secondary-fixed' },
                    { text: 'praca', label: 'Praças Públicas', icon: 'park', cls: 'bg-purple-50 text-purple-800 border-purple-200 hover:bg-purple-100' },
                    { text: '7d', label: 'Últimos 7 dias', icon: 'date_range', cls: 'bg-sky-50 text-sky-800 border-sky-200 hover:bg-sky-100' }
                ] : (isMedicao ? [
                    { text: 'com glosa', label: 'Com Glosa TR', icon: 'gavel', cls: 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100' },
                    { text: 'sem glosa', label: 'Sem Glosa / Conforme', icon: 'verified', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100' },
                    { text: 'mao de obra', label: 'Mão de Obra (Horas)', icon: 'engineering', cls: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100' },
                    { text: 'somente materiais', label: 'Somente Insumos', icon: 'inventory_2', cls: 'bg-cyan-50 text-cyan-800 border-cyan-200 hover:bg-cyan-100' },
                    { text: '7.6.3', label: 'TR 7.6.3 (Plaqueta)', icon: 'qr_code_2', cls: 'bg-violet-50 text-violet-800 border-violet-200 hover:bg-violet-100' },
                    { text: '7.1.4', label: 'TR 7.1.4 (Atraso)', icon: 'schedule', cls: 'bg-orange-50 text-orange-800 border-orange-200 hover:bg-orange-100' }
                ] : (this.context === 'auditoria' ? [
                    { text: 'concluidas hoje', label: 'Concluídas hoje', icon: 'task_alt', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100' },
                    { text: 'reincidencia', label: 'Reincidência / Garantia', icon: 'history', cls: 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100' },
                    { text: 'distancia', label: 'Distância > 100m', icon: 'straighten', cls: 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100' },
                    { text: 'plaqueta divergente', label: 'Plaqueta Divergente', icon: 'qr_code_2', cls: 'bg-violet-50 text-violet-800 border-violet-200 hover:bg-violet-100' },
                    { text: 'material divergente', label: 'Material Divergente', icon: 'inventory_2', cls: 'bg-cyan-50 text-cyan-800 border-cyan-200 hover:bg-cyan-100' },
                    { text: 'emergencial', label: 'Emergenciais', icon: 'electric_bolt', cls: 'bg-orange-50 text-orange-800 border-orange-200 hover:bg-orange-100' }
                ] : [
                    { text: 'concluidas hoje', label: 'Concluídas hoje', icon: 'task_alt', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100' },
                    { text: 'atrasada', label: 'SLA Atrasado', icon: 'warning', cls: 'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100' },
                    { text: 'vencendo', label: 'Vencendo SLA', icon: 'timer', cls: 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100' },
                    { text: 'emergencial', label: 'Emergenciais', icon: 'electric_bolt', cls: 'bg-orange-50 text-orange-800 border-orange-200 hover:bg-orange-100' }
                ])));
                if (!isPlaquetas && !isFotos && !isMedicao && this.context !== 'auditoria' && !isManutentor) {
                    presets.push({ text: 'duplicata', label: 'Duplicatas', icon: 'content_copy', cls: 'bg-purple-50 text-purple-800 border-purple-200 hover:bg-purple-100' });
                    presets.push({ text: 'reparo recente', label: 'Reincidência', icon: 'history', cls: 'bg-indigo-50 text-indigo-800 border-indigo-200 hover:bg-indigo-100' });
                }

                const historyList = this.getHistory();
                const historyHtml = historyList.length > 0 ? `
                    <div class="pt-2 mt-1 border-t border-outline-variant/40">
                        <div class="px-1 pb-1 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-on-surface-variant/80">
                            <span>Buscas recentes</span>
                            <button type="button" id="smart-clear-history-btn" class="text-[10px] text-error hover:underline font-semibold cursor-pointer">Limpar</button>
                        </div>
                        <div class="flex flex-wrap gap-1.5">
                            ${historyList.map((h, idx) => {
                                const m = this.engine.MODES[h.mode] || this.engine.MODES.auto;
                                return `
                                    <button type="button" data-history-idx="${idx}" class="inline-flex items-center gap-1 px-2 py-1 min-h-[36px] sm:min-h-0 max-w-full min-w-0 rounded-md text-[11px] font-medium bg-surface-container-low hover:bg-surface-container-high border border-outline-variant/60 text-on-surface cursor-pointer transition-colors">
                                        <span class="material-symbols-outlined text-[13px] text-on-surface-variant shrink-0">schedule</span>
                                        ${h.mode !== 'auto' ? `<span class="text-[10px] font-bold opacity-75 shrink-0">${m.shortLabel}:</span>` : ''}
                                        <span class="truncate max-w-[140px]">${this.engine.escapeHtml(h.text)}</span>
                                    </button>
                                `;
                            }).join('')}
                        </div>
                    </div>
                ` : '';

                presetsAndHistoryHtml = `
                    <div class="py-2">
                        <div class="px-1 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-on-surface-variant/80">Atalhos operacionais rápidos</div>
                        <div class="flex flex-wrap gap-1.5">
                            ${presets.map((p, idx) => `
                                <button type="button" data-preset-idx="${idx}" data-preset-text="${this.engine.escapeHtml(p.text)}" data-preset-label="${this.engine.escapeHtml(p.label)}" class="inline-flex items-center gap-1 px-2.5 py-1 min-h-[36px] sm:min-h-0 max-w-full min-w-0 rounded-md text-[11px] font-semibold border transition-colors cursor-pointer ${p.cls}">
                                    <span class="material-symbols-outlined text-[14px] shrink-0">${p.icon}</span>
                                    <span class="min-w-0 break-words">${this.engine.escapeHtml(p.label)}</span>
                                </button>
                            `).join('')}
                        </div>
                        ${historyHtml}
                    </div>
                `;
            }

            let suggestionsHtml = '';
            if (isNovaOsMode) {
                const qTrim = this.state.liveText.trim();
                if (qTrim.length < 3) {
                    suggestionsHtml = `
                        <div class="pt-2 px-2 py-2.5 text-xs text-on-surface-variant flex items-center gap-2">
                            <span class="material-symbols-outlined text-[18px] text-secondary shrink-0">add_location_alt</span>
                            <span>Digite pelo menos <strong>3 caracteres</strong> do endereço com número (ex.: <strong>Rua Voluntários da Pátria, 1400</strong>) para abrir uma nova OS no mapa.</span>
                        </div>
                    `;
                } else if (this.novaOsLoading) {
                    suggestionsHtml = `
                        <div class="pt-2 px-2 py-3 text-xs text-on-surface-variant flex items-center gap-2">
                            <span class="material-symbols-outlined text-[16px] text-secondary animate-spin">progress_activity</span>
                            <span>Buscando endereços em Araraquara...</span>
                        </div>
                    `;
                } else if (suggestions.length > 0) {
                    suggestionsHtml = `
                        <div class="pt-2">
                            <div class="px-2 pb-1 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-on-surface-variant/80">
                                <span>Endereços encontrados (clique ou pressione Enter)</span>
                                <span>${suggestions.length} resultado(s)</span>
                            </div>
                            <div class="flex flex-col gap-0.5 max-h-60 overflow-y-auto">
                                ${suggestions.map((sug, idx) => {
                                    const isHighlighted = idx === this.activeSuggestionIndex;
                                    const semNumBadge = sug.hasNumber === false
                                        ? '<span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-error/10 text-error shrink-0">⚠️ Sem nº</span>'
                                        : '<span class="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-secondary-fixed text-secondary shrink-0">Abrir OS</span>';
                                    return `
                                        <button type="button" data-apply-sug="${idx}" class="w-full min-h-[40px] sm:min-h-0 flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-left transition-colors cursor-pointer ${isHighlighted ? 'bg-secondary/10 text-secondary' : 'hover:bg-surface-container-low text-on-surface'}">
                                            <div class="flex items-center gap-2 min-w-0 flex-1">
                                                <span class="inline-flex items-center justify-center w-6 h-6 rounded-md border shrink-0 bg-secondary-fixed/70 text-secondary border-secondary/30">
                                                    <span class="material-symbols-outlined text-[15px]">location_on</span>
                                                </span>
                                                <span class="text-xs font-semibold min-w-0 break-words sm:truncate">${this.engine.escapeHtml(sug.label)}</span>
                                            </div>
                                            ${semNumBadge}
                                        </button>
                                    `;
                                }).join('')}
                            </div>
                        </div>
                    `;
                } else {
                    suggestionsHtml = `
                        <div class="pt-2 px-2 py-3 text-xs text-on-surface-variant min-w-0 break-words">
                            Nenhum endereço encontrado para <strong>"${this.engine.escapeHtml(qTrim)}"</strong>.
                        </div>
                    `;
                }
            } else if (suggestions.length > 0) {
                suggestionsHtml = `
                    <div class="pt-2">
                        <div class="px-2 pb-1 flex items-center justify-between gap-2 flex-wrap text-[10px] font-bold uppercase tracking-wider text-on-surface-variant/80">
                            <span>${this.state.liveText.trim() ? 'Sugestões inteligentes (Enter ou clique para fixar)' : 'Filtros por categoria'}</span>
                            <span>${items.length} ${isPlaquetas ? 'registro(s) carregado(s)' : 'OS carregadas'}</span>
                        </div>
                        <div class="flex flex-col gap-0.5 max-h-56 overflow-y-auto">
                            ${suggestions.map((sug, idx) => {
                                const m = this.engine.MODES[sug.mode] || this.engine.MODES.auto;
                                const isHighlighted = idx === this.activeSuggestionIndex;
                                return `
                                    <button type="button" data-apply-sug="${idx}" class="w-full min-h-[40px] sm:min-h-0 flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${isHighlighted ? 'bg-secondary/10 text-secondary' : 'hover:bg-surface-container-low text-on-surface'}">
                                        <div class="flex items-center gap-2 min-w-0 flex-1">
                                            <span class="inline-flex items-center justify-center w-6 h-6 rounded-md border shrink-0 ${m.chipClass}">
                                                <span class="material-symbols-outlined text-[15px]">${sug.icon || m.icon}</span>
                                            </span>
                                            <div class="flex flex-col min-w-0 flex-1">
                                                <div class="flex items-center gap-1.5 min-w-0 flex-wrap sm:flex-nowrap">
                                                    <span class="text-[10px] font-bold uppercase tracking-wider opacity-70 shrink-0">${m.shortLabel}</span>
                                                    <span class="text-xs font-semibold min-w-0 break-words sm:truncate">${this.engine.escapeHtml(sug.label)}</span>
                                                </div>
                                            </div>
                                        </div>
                                        <span class="text-[11px] font-medium text-on-surface-variant shrink-0 max-w-[40%] truncate sm:max-w-none">${this.engine.escapeHtml(sug.sublabel || '')}</span>
                                    </button>
                                `;
                            }).join('')}
                        </div>
                    </div>
                `;
            } else if (this.state.liveText.trim()) {
                suggestionsHtml = `
                    <div class="pt-2 px-2 py-2 text-xs text-on-surface-variant flex items-center justify-between min-w-0">
                        <span class="min-w-0 break-words">Pressione <kbd class="px-1.5 py-0.5 bg-surface-container-high border border-outline-variant rounded text-[10px] font-mono">Enter</kbd> para fixar <strong>"${this.engine.escapeHtml(this.state.liveText.trim())}"</strong> como filtro.</span>
                    </div>
                `;
            }

            this.popover.innerHTML = `
                <div class="flex flex-col divide-y divide-outline-variant/40">
                    <div class="pb-2">
                        <div class="flex items-center justify-between gap-1 flex-wrap min-w-0 mb-1.5 px-1">
                            <span class="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">Modo de Busca (Gatilhos)</span>
                            <span class="text-[10px] text-on-surface-variant min-w-0 break-words">Use ${isPlaquetas
                                ? '<code class="font-mono bg-surface-container-high px-1 rounded">pl:</code> <code class="font-mono bg-surface-container-high px-1 rounded">emp:</code> <code class="font-mono bg-surface-container-high px-1 rounded">mat:</code> <code class="font-mono bg-surface-container-high px-1 rounded">obs:</code> <code class="font-mono bg-surface-container-high px-1 rounded">p:</code> <code class="font-mono bg-surface-container-high px-1 rounded">s:</code> <code class="font-mono bg-surface-container-high px-1 rounded">d:</code>'
                                : (isFotos
                                    ? '<code class="font-mono bg-surface-container-high px-1 rounded">p:</code> <code class="font-mono bg-surface-container-high px-1 rounded">pl:</code> <code class="font-mono bg-surface-container-high px-1 rounded">e:</code> <code class="font-mono bg-surface-container-high px-1 rounded">tec:</code> <code class="font-mono bg-surface-container-high px-1 rounded">d:</code> <code class="font-mono bg-surface-container-high px-1 rounded">prob:</code> <code class="font-mono bg-surface-container-high px-1 rounded">mat:</code>'
                                    : (isMedicao
                                        ? '<code class="font-mono bg-surface-container-high px-1 rounded">mat:</code> <code class="font-mono bg-surface-container-high px-1 rounded">marca:</code> <code class="font-mono bg-surface-container-high px-1 rounded">glosa:</code> <code class="font-mono bg-surface-container-high px-1 rounded">p:</code> <code class="font-mono bg-surface-container-high px-1 rounded">tec:</code> <code class="font-mono bg-surface-container-high px-1 rounded">e:</code> <code class="font-mono bg-surface-container-high px-1 rounded">d:</code>'
                                        : `<code class="font-mono bg-surface-container-high px-1 rounded">p:</code> <code class="font-mono bg-surface-container-high px-1 rounded">e:</code> <code class="font-mono bg-surface-container-high px-1 rounded">prob:</code> <code class="font-mono bg-surface-container-high px-1 rounded">d:</code> ${this.context === 'auditoria' ? '<code class="font-mono bg-surface-container-high px-1 rounded">mat:</code> ' : '<code class="font-mono bg-surface-container-high px-1 rounded">s:</code> '}<code class="font-mono bg-surface-container-high px-1 rounded">tec:</code>`))}</span>
                        </div>
                        <div class="flex flex-wrap gap-1.5">
                            ${modePillsHtml}
                        </div>
                    </div>
                    <div class="py-1.5 px-1 flex items-center gap-2 flex-wrap min-w-0 text-xs">
                        <span class="material-symbols-outlined text-[16px] text-secondary shrink-0">${intent.icon}</span>
                        <span class="text-on-surface-variant font-medium min-w-0 break-words sm:truncate">${this.engine.escapeHtml(intent.reason)}</span>
                        ${ambiguityHtml}
                    </div>
                    ${presetsAndHistoryHtml}
                    ${suggestionsHtml}
                    <div class="sm:hidden pt-2 px-1 flex items-center justify-between gap-2">
                        <button type="button" id="smart-mobile-help-btn" class="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 py-1 rounded-lg text-[11px] font-semibold text-secondary bg-secondary-fixed/50 border border-secondary/20 cursor-pointer">
                            <span class="material-symbols-outlined text-[15px]">help</span>
                            <span>Como usar atalhos e filtros</span>
                        </button>
                        <button type="button" id="smart-mobile-close-btn" class="min-h-[38px] px-3 py-1 rounded-lg text-[11px] font-semibold text-on-surface-variant bg-surface-container-low border border-outline-variant/70 cursor-pointer">Fechar</button>
                    </div>
                </div>
            `;

            this.popover.querySelectorAll('[data-pick-mode]').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.setMode(btn.getAttribute('data-pick-mode'));
                });
            });

            this.popover.querySelectorAll('[data-preset-idx]').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.applyPreset(btn.getAttribute('data-preset-text'), btn.getAttribute('data-preset-label'));
                });
            });

            const historyList = this.getHistory();
            this.popover.querySelectorAll('[data-history-idx]').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const idx = parseInt(btn.getAttribute('data-history-idx'), 10);
                    if (!isNaN(idx) && historyList[idx]) {
                        this.applyExample(historyList[idx].text, historyList[idx].mode || 'auto');
                    }
                });
            });

            this.popover.querySelector('#smart-clear-history-btn')?.addEventListener('click', (e) => {
                e.stopPropagation();
                this.clearHistory();
            });

            this.popover.querySelectorAll('[data-apply-sug]').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    const idx = parseInt(btn.getAttribute('data-apply-sug'), 10);
                    if (!isNaN(idx) && this.currentSuggestions[idx]) {
                        this.applySuggestion(this.currentSuggestions[idx]);
                    }
                });
            });

            const switchPlaqBtn = this.popover.querySelector('#smart-switch-plaqueta-btn');
            if (switchPlaqBtn) {
                switchPlaqBtn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.setMode('plaqueta');
                });
            }

            this.popover.querySelector('#smart-mobile-help-btn')?.addEventListener('click', (e) => {
                e.stopPropagation();
                this.closePopover();
                this.toggleHelp();
            });

            this.popover.querySelector('#smart-mobile-close-btn')?.addEventListener('click', (e) => {
                e.stopPropagation();
                this.closePopover();
                this.input?.blur();
            });
        }

        enrichMedicaoSuggestions(baseSuggestions, liveText, activeMode) {
            const list = Array.isArray(baseSuggestions) ? [...baseSuggestions] : [];
            const ctrl = window.medicaoController;
            const consolidated = Array.isArray(ctrl?.medicaoConsolidadoAllItems) ? ctrl.medicaoConsolidadoAllItems : [];
            if (consolidated.length === 0) return list;

            const raw = String(liveText || '').trim();
            const q = this.engine.cleanStr(raw.replace(/^(mat|material|marca|fab|fabricante|glosa|gl|tr|infracao):/i, ''));
            const extra = [];

            // Sugestões de Marca / Fabricante quando modo marca ou termo >= 2 chars
            if (activeMode === 'marca' || (activeMode === 'auto' && q.length >= 2)) {
                const brandCounts = new Map();
                consolidated.forEach(m => {
                    const marca = String(m.marca || '').trim();
                    if (!marca || marca === 'PRÓPRIO' || marca === 'SERVIÇO / MÃO DE OBRA') return;
                    if (q && !this.engine.cleanStr(marca).includes(q)) return;
                    const count = m.qtdOSsSet ? m.qtdOSsSet.size : 1;
                    brandCounts.set(marca, (brandCounts.get(marca) || 0) + count);
                });
                Array.from(brandCounts.entries())
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, activeMode === 'marca' ? 6 : 3)
                    .forEach(([marca, count]) => {
                        extra.push({
                            mode: 'marca',
                            value: marca,
                            label: marca,
                            sublabel: `${count} ocorrência(s) · Marca`,
                            icon: 'verified'
                        });
                    });
            }

            // Sugestões de Materiais / Insumos do Contrato quando modo material ou auto
            if (activeMode === 'material' || (activeMode === 'auto' && q.length >= 2)) {
                consolidated
                    .filter(m => !q || this.engine.cleanStr(`${m.descricao} ${m.marca || ''}`).includes(q))
                    .slice(0, activeMode === 'material' ? 6 : 3)
                    .forEach(m => {
                        const count = m.qtdOSsSet ? m.qtdOSsSet.size : 1;
                        extra.push({
                            mode: 'material',
                            value: m.descricao,
                            label: m.descricao,
                            sublabel: `${m.marca && m.marca !== 'PRÓPRIO' ? `${m.marca} · ` : ''}${count} OS`,
                            icon: m.isMaoDeObra ? 'engineering' : 'inventory_2'
                        });
                    });
            }

            if (activeMode === 'glosa' && !q) {
                [
                    { value: 'com glosa', label: 'Somente com glosa aplicada', sublabel: 'OS penalizadas', icon: 'gavel' },
                    { value: 'sem glosa', label: 'Sem glosa / Conforme', sublabel: '100% conformes', icon: 'verified' },
                    { value: '7.1.4', label: 'Item 7.1.4 (Atraso SLA)', sublabel: 'Regra TR', icon: 'schedule' },
                    { value: '7.6.3', label: 'Item 7.6.3 (Sem Plaqueta)', sublabel: 'Regra TR', icon: 'qr_code_2' },
                    { value: 'anistiada', label: 'Glosa Anistiada / Relevada', sublabel: 'Fiscalização', icon: 'balance' }
                ].forEach(g => extra.push({ mode: 'glosa', ...g }));
            }

            if (extra.length === 0) return list;
            const seen = new Set(extra.map(e => `${e.mode}:${this.engine.cleanStr(e.value)}`));
            const merged = [...extra];
            list.forEach(item => {
                const k = `${item.mode}:${this.engine.cleanStr(item.value)}`;
                if (!seen.has(k)) {
                    seen.add(k);
                    merged.push(item);
                }
            });
            return merged.slice(0, 8);
        }

        buildPlaquetasSuggestions(items, liveText, activeMode) {
            const q = this.engine.cleanStr(String(liveText || '').trim().replace(/^(pl|plaqueta|emp|empresa|mat|material|lum|luminaria|rele|obs|observacao|p|os|s|status|d|data|tec|tecnico):/i, ''));
            const sugs = [];

            if (activeMode === 'empresa' || (activeMode === 'auto' && !q)) {
                ['FORTNORT', 'ILUMITERRA'].forEach(emp => {
                    if (!q || this.engine.cleanStr(emp).includes(q)) {
                        sugs.push({ mode: 'empresa', value: emp, label: emp, sublabel: 'Empresa cadastrada', icon: 'business' });
                    }
                });
            }

            if (activeMode === 'status' || (activeMode === 'auto' && !q)) {
                [
                    { value: 'ativa', label: 'Apenas Ativas', sublabel: 'Status', icon: 'check_circle' },
                    { value: 'inativa', label: 'Apenas Desativadas', sublabel: 'Status', icon: 'block' },
                    { value: 'sem coordenadas', label: 'Sem Coordenadas', sublabel: 'Localização', icon: 'location_off' },
                    { value: 'sem luminaria', label: 'Sem Luminária', sublabel: 'Equipamento', icon: 'lightbulb' },
                    { value: 'sem rele', label: 'Sem Relé', sublabel: 'Equipamento', icon: 'power_off' }
                ].forEach(s => {
                    if (!q || this.engine.cleanStr(`${s.value} ${s.label}`).includes(q)) {
                        sugs.push({ mode: 'status', ...s });
                    }
                });
            }

            if (activeMode === 'material' || (activeMode === 'auto' && q.length >= 2)) {
                const presetsMat = ['60W', '100W', '120W', 'PHILIPS', 'OSRAM', 'EXATRON'];
                const dynamicMats = new Set();
                items.forEach(it => {
                    if (it.potencia_luminaria) dynamicMats.add(String(it.potencia_luminaria).trim());
                    if (it.marca_luminaria) dynamicMats.add(String(it.marca_luminaria).trim());
                    if (it.marca_rele) dynamicMats.add(String(it.marca_rele).trim());
                });
                Array.from(new Set([...dynamicMats, ...presetsMat]))
                    .filter(val => !q || this.engine.cleanStr(val).includes(q))
                    .slice(0, 5)
                    .forEach(val => {
                        sugs.push({ mode: 'material', value: val, label: val, sublabel: 'Luminária / Relé', icon: 'bolt' });
                    });
            }

            if (activeMode === 'observacao') {
                ['DUPLICADO', 'POSTE', 'TROCA'].forEach(obs => {
                    if (!q || this.engine.cleanStr(obs).includes(q)) {
                        sugs.push({ mode: 'observacao', value: obs, label: obs, sublabel: 'Observação', icon: 'info' });
                    }
                });
            }

            if (q.length >= 2 && (activeMode === 'plaqueta' || activeMode === 'auto' || activeMode === 'protocolo' || activeMode === 'tecnico')) {
                const seen = new Set();
                items.forEach(it => {
                    if (sugs.length >= 8) return;
                    const code = it.identificacao || it.plaquetaId || '';
                    const emp = it.empresa || it.operador || '';
                    const osCode = it.ultima_os_manutencao || it.protocolo || it.numero_os || '';
                    if (activeMode !== 'protocolo' && activeMode !== 'tecnico' && code && this.engine.cleanStr(code).includes(q) && !seen.has('pl:' + code)) {
                        seen.add('pl:' + code);
                        sugs.push({ mode: 'plaqueta', value: code, label: code, sublabel: emp || 'Plaqueta', icon: 'qr_code_2' });
                    } else if ((activeMode === 'protocolo' || activeMode === 'auto') && osCode && this.engine.cleanStr(osCode).includes(q) && !seen.has('os:' + osCode)) {
                        seen.add('os:' + osCode);
                        sugs.push({ mode: 'protocolo', value: osCode, label: `#${osCode}`, sublabel: code ? `Plaqueta ${code}` : 'OS vinculada', icon: 'tag' });
                    }
                });
            }

            return sugs.slice(0, 8);
        }

        renderHelpPopover() {
            if (!this.helpPopover) return;
            const isMedicao = this.context === 'medicao';
            const isPlaquetas = this.context === 'plaquetas';
            const isFotos = this.context === 'fotos';
            const naturalExamplesHtml = isFotos ? `
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            <button type="button" data-help-example="foto reparo hoje" data-help-mode="auto" class="min-h-[40px] sm:min-h-0 flex items-center justify-between gap-2 min-w-0 px-2.5 py-1.5 rounded-lg bg-surface-container-low hover:bg-secondary/10 border border-outline-variant/50 text-left cursor-pointer transition-colors">
                                <span class="min-w-0 break-words"><code class="font-mono font-bold text-emerald-700">foto reparo hoje</code></span>
                                <span class="text-[10px] text-on-surface-variant shrink-0">Estágio + data</span>
                            </button>
                            <button type="button" data-help-example="foto problema -praca" data-help-mode="auto" class="min-h-[40px] sm:min-h-0 flex items-center justify-between gap-2 min-w-0 px-2.5 py-1.5 rounded-lg bg-surface-container-low hover:bg-secondary/10 border border-outline-variant/50 text-left cursor-pointer transition-colors">
                                <span class="min-w-0 break-words"><code class="font-mono font-bold text-amber-700">foto problema -praca</code></span>
                                <span class="text-[10px] text-on-surface-variant shrink-0">Com exclusão (-)</span>
                            </button>
                            <button type="button" data-help-example="pl:C0012" data-help-mode="plaqueta" class="min-h-[40px] sm:min-h-0 flex items-center justify-between gap-2 min-w-0 px-2.5 py-1.5 rounded-lg bg-surface-container-low hover:bg-secondary/10 border border-outline-variant/50 text-left cursor-pointer transition-colors">
                                <span class="min-w-0 break-words"><code class="font-mono font-bold text-violet-700">pl:C0012</code></span>
                                <span class="text-[10px] text-on-surface-variant shrink-0">Por plaqueta</span>
                            </button>
                            <button type="button" data-help-example="tec:fernando" data-help-mode="tecnico" class="min-h-[40px] sm:min-h-0 flex items-center justify-between gap-2 min-w-0 px-2.5 py-1.5 rounded-lg bg-surface-container-low hover:bg-secondary/10 border border-outline-variant/50 text-left cursor-pointer transition-colors">
                                <span class="min-w-0 break-words"><code class="font-mono font-bold text-orange-700">tec:fernando</code></span>
                                <span class="text-[10px] text-on-surface-variant shrink-0">Por técnico</span>
                            </button>
                            <button type="button" data-help-example="praca 7d" data-help-mode="auto" class="min-h-[40px] sm:min-h-0 flex items-center justify-between gap-2 min-w-0 px-2.5 py-1.5 rounded-lg bg-surface-container-low hover:bg-secondary/10 border border-outline-variant/50 text-left cursor-pointer transition-colors">
                                <span class="min-w-0 break-words"><code class="font-mono font-bold text-purple-700">praca 7d</code></span>
                                <span class="text-[10px] text-on-surface-variant shrink-0">Praças últimos 7 dias</span>
                            </button>
                            <button type="button" data-help-example="foto plaqueta" data-help-mode="auto" class="min-h-[40px] sm:min-h-0 flex items-center justify-between gap-2 min-w-0 px-2.5 py-1.5 rounded-lg bg-surface-container-low hover:bg-secondary/10 border border-outline-variant/50 text-left cursor-pointer transition-colors">
                                <span class="min-w-0 break-words"><code class="font-mono font-bold text-secondary">foto plaqueta</code></span>
                                <span class="text-[10px] text-on-surface-variant shrink-0">Tipo de evidência</span>
                            </button>
                        </div>` : (isPlaquetas ? `
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            <button type="button" data-help-example="C0012 C0013" data-help-mode="plaqueta" class="min-h-[40px] sm:min-h-0 flex items-center justify-between gap-2 min-w-0 px-2.5 py-1.5 rounded-lg bg-surface-container-low hover:bg-secondary/10 border border-outline-variant/50 text-left cursor-pointer transition-colors">
                                <span class="min-w-0 break-words"><code class="font-mono font-bold text-violet-700">C0012 C0013</code></span>
                                <span class="text-[10px] text-on-surface-variant shrink-0">Várias plaquetas</span>
                            </button>
                            <button type="button" data-help-example="emp:fortnort -duplicado" data-help-mode="auto" class="min-h-[40px] sm:min-h-0 flex items-center justify-between gap-2 min-w-0 px-2.5 py-1.5 rounded-lg bg-surface-container-low hover:bg-secondary/10 border border-outline-variant/50 text-left cursor-pointer transition-colors">
                                <span class="min-w-0 break-words"><code class="font-mono font-bold text-secondary">emp:fortnort -duplicado</code></span>
                                <span class="text-[10px] text-on-surface-variant shrink-0">Empresa + exclusão</span>
                            </button>
                            <button type="button" data-help-example="sem coordenadas" data-help-mode="status" class="min-h-[40px] sm:min-h-0 flex items-center justify-between gap-2 min-w-0 px-2.5 py-1.5 rounded-lg bg-surface-container-low hover:bg-secondary/10 border border-outline-variant/50 text-left cursor-pointer transition-colors">
                                <span class="min-w-0 break-words"><code class="font-mono font-bold text-amber-700">sem coordenadas</code> · <code class="font-mono font-bold text-rose-700">inativa</code></span>
                                <span class="text-[10px] text-on-surface-variant shrink-0">Status / Geo</span>
                            </button>
                            <button type="button" data-help-example="120W" data-help-mode="material" class="min-h-[40px] sm:min-h-0 flex items-center justify-between gap-2 min-w-0 px-2.5 py-1.5 rounded-lg bg-surface-container-low hover:bg-secondary/10 border border-outline-variant/50 text-left cursor-pointer transition-colors">
                                <span class="min-w-0 break-words"><code class="font-mono font-bold text-cyan-800">120W</code> · <code class="font-mono font-bold text-cyan-800">sem rele</code></span>
                                <span class="text-[10px] text-on-surface-variant shrink-0">Luminária / Relé</span>
                            </button>
                            <button type="button" data-help-example="desvio alto" data-help-mode="auto" class="min-h-[40px] sm:min-h-0 flex items-center justify-between gap-2 min-w-0 px-2.5 py-1.5 rounded-lg bg-surface-container-low hover:bg-secondary/10 border border-outline-variant/50 text-left cursor-pointer transition-colors">
                                <span class="min-w-0 break-words"><code class="font-mono font-bold text-indigo-700">desvio alto</code> · <code class="font-mono font-bold text-orange-700">conflito</code></span>
                                <span class="text-[10px] text-on-surface-variant shrink-0">Aprovação de OS</span>
                            </button>
                            <button type="button" data-help-example="obs:duplicado" data-help-mode="observacao" class="min-h-[40px] sm:min-h-0 flex items-center justify-between gap-2 min-w-0 px-2.5 py-1.5 rounded-lg bg-surface-container-low hover:bg-secondary/10 border border-outline-variant/50 text-left cursor-pointer transition-colors">
                                <span class="min-w-0 break-words"><code class="font-mono font-bold text-amber-800">obs:duplicado</code></span>
                                <span class="text-[10px] text-on-surface-variant shrink-0">Observações</span>
                            </button>
                        </div>` : (isMedicao ? `
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            <button type="button" data-help-example="com glosa" data-help-mode="glosa" class="min-h-[40px] sm:min-h-0 flex items-center justify-between gap-2 min-w-0 px-2.5 py-1.5 rounded-lg bg-surface-container-low hover:bg-secondary/10 border border-outline-variant/50 text-left cursor-pointer transition-colors">
                                <span class="min-w-0 break-words"><code class="font-mono font-bold text-rose-700">com glosa</code> · <code class="font-mono font-bold text-emerald-700">sem glosa</code></span>
                                <span class="text-[10px] text-on-surface-variant shrink-0">Glosa TR</span>
                            </button>
                            <button type="button" data-help-example="marca:philips" data-help-mode="marca" class="min-h-[40px] sm:min-h-0 flex items-center justify-between gap-2 min-w-0 px-2.5 py-1.5 rounded-lg bg-surface-container-low hover:bg-secondary/10 border border-outline-variant/50 text-left cursor-pointer transition-colors">
                                <span class="min-w-0 break-words"><code class="font-mono font-bold text-purple-700">marca:philips</code></span>
                                <span class="text-[10px] text-on-surface-variant shrink-0">Por fabricante</span>
                            </button>
                            <button type="button" data-help-example="mao de obra" data-help-mode="auto" class="min-h-[40px] sm:min-h-0 flex items-center justify-between gap-2 min-w-0 px-2.5 py-1.5 rounded-lg bg-surface-container-low hover:bg-secondary/10 border border-outline-variant/50 text-left cursor-pointer transition-colors">
                                <span class="min-w-0 break-words"><code class="font-mono font-bold text-amber-700">mao de obra</code> · <code class="font-mono font-bold text-cyan-700">insumos</code></span>
                                <span class="text-[10px] text-on-surface-variant shrink-0">Tipo de custo</span>
                            </button>
                            <button type="button" data-help-example="7.6.3" data-help-mode="glosa" class="min-h-[40px] sm:min-h-0 flex items-center justify-between gap-2 min-w-0 px-2.5 py-1.5 rounded-lg bg-surface-container-low hover:bg-secondary/10 border border-outline-variant/50 text-left cursor-pointer transition-colors">
                                <span class="min-w-0 break-words"><code class="font-mono font-bold text-rose-700">7.6.3</code> · <code class="font-mono font-bold text-rose-700">7.1.4</code></span>
                                <span class="text-[10px] text-on-surface-variant shrink-0">Cláusula do TR</span>
                            </button>
                            <button type="button" data-help-example="luminaria -led" data-help-mode="material" class="min-h-[40px] sm:min-h-0 flex items-center justify-between gap-2 min-w-0 px-2.5 py-1.5 rounded-lg bg-surface-container-low hover:bg-secondary/10 border border-outline-variant/50 text-left cursor-pointer transition-colors">
                                <span class="min-w-0 break-words"><code class="font-mono font-bold text-cyan-800">luminaria -led</code></span>
                                <span class="text-[10px] text-on-surface-variant shrink-0">Material + exclusão</span>
                            </button>
                            <button type="button" data-help-example="anistiada" data-help-mode="glosa" class="min-h-[40px] sm:min-h-0 flex items-center justify-between gap-2 min-w-0 px-2.5 py-1.5 rounded-lg bg-surface-container-low hover:bg-secondary/10 border border-outline-variant/50 text-left cursor-pointer transition-colors">
                                <span class="min-w-0 break-words"><code class="font-mono font-bold text-teal-700">anistiada</code> · <code class="font-mono font-bold text-rose-700">glosa total</code></span>
                                <span class="text-[10px] text-on-surface-variant shrink-0">Fiscalização TR</span>
                            </button>
                        </div>` : `
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                            <button type="button" data-help-example="concluidas hoje" data-help-mode="auto" class="min-h-[40px] sm:min-h-0 flex items-center justify-between gap-2 min-w-0 px-2.5 py-1.5 rounded-lg bg-surface-container-low hover:bg-secondary/10 border border-outline-variant/50 text-left cursor-pointer transition-colors">
                                <span class="min-w-0 break-words"><code class="font-mono font-bold text-emerald-700">concluidas hoje</code></span>
                                <span class="text-[10px] text-on-surface-variant shrink-0">Por data de fechamento</span>
                            </button>
                            <button type="button" data-help-example="abertas 7d -praca" data-help-mode="auto" class="min-h-[40px] sm:min-h-0 flex items-center justify-between gap-2 min-w-0 px-2.5 py-1.5 rounded-lg bg-surface-container-low hover:bg-secondary/10 border border-outline-variant/50 text-left cursor-pointer transition-colors">
                                <span class="min-w-0 break-words"><code class="font-mono font-bold text-sky-700">abertas 7d -praca</code></span>
                                <span class="text-[10px] text-on-surface-variant shrink-0">Com exclusão (-)</span>
                            </button>
                            <button type="button" data-help-example="atrasada" data-help-mode="auto" class="min-h-[40px] sm:min-h-0 flex items-center justify-between gap-2 min-w-0 px-2.5 py-1.5 rounded-lg bg-surface-container-low hover:bg-secondary/10 border border-outline-variant/50 text-left cursor-pointer transition-colors">
                                <span class="min-w-0 break-words"><code class="font-mono font-bold text-rose-700">atrasada</code> · <code class="font-mono font-bold text-amber-700">vencendo</code></span>
                                <span class="text-[10px] text-on-surface-variant shrink-0">SLA</span>
                            </button>
                            <button type="button" data-help-example="emergencial" data-help-mode="auto" class="min-h-[40px] sm:min-h-0 flex items-center justify-between gap-2 min-w-0 px-2.5 py-1.5 rounded-lg bg-surface-container-low hover:bg-secondary/10 border border-outline-variant/50 text-left cursor-pointer transition-colors">
                                <span class="min-w-0 break-words"><code class="font-mono font-bold text-orange-700">emergencial</code> · <code class="font-mono font-bold text-purple-700">duplicata</code></span>
                                <span class="text-[10px] text-on-surface-variant shrink-0">Origem / Motivo</span>
                            </button>
                            <button type="button" data-help-example="queimada" data-help-mode="auto" class="min-h-[40px] sm:min-h-0 flex items-center justify-between gap-2 min-w-0 px-2.5 py-1.5 rounded-lg bg-surface-container-low hover:bg-secondary/10 border border-outline-variant/50 text-left cursor-pointer transition-colors">
                                <span class="min-w-0 break-words"><code class="font-mono font-bold text-amber-800">queimada</code> · <code class="font-mono font-bold text-amber-800">acesa dia</code></span>
                                <span class="text-[10px] text-on-surface-variant shrink-0">Problema</span>
                            </button>
                            <button type="button" data-help-example="26/11" data-help-mode="auto" class="min-h-[40px] sm:min-h-0 flex items-center justify-between gap-2 min-w-0 px-2.5 py-1.5 rounded-lg bg-surface-container-low hover:bg-secondary/10 border border-outline-variant/50 text-left cursor-pointer transition-colors">
                                <span class="min-w-0 break-words"><code class="font-mono font-bold text-teal-700">hoje</code> · <code class="font-mono font-bold text-teal-700">26/11</code> · <code class="font-mono font-bold text-teal-700">01/11 a 15/11</code></span>
                                <span class="text-[10px] text-on-surface-variant shrink-0">Datas / Períodos</span>
                            </button>
                        </div>`));
            const prefixButtonsHtml = isPlaquetas ? `
                        <div class="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                            <button type="button" data-help-prefix="plaqueta" class="min-h-[40px] sm:min-h-0 min-w-0 flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-violet-50/70 hover:bg-violet-100 border border-violet-200 text-violet-900 cursor-pointer transition-colors">
                                <code class="font-mono font-bold shrink-0">pl:</code>
                                <span class="text-[11px] truncate">Plaqueta</span>
                            </button>
                            <button type="button" data-help-prefix="empresa" class="min-h-[40px] sm:min-h-0 min-w-0 flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-secondary-fixed/60 hover:bg-secondary-fixed border border-secondary/30 text-on-secondary-fixed-variant cursor-pointer transition-colors">
                                <code class="font-mono font-bold shrink-0">emp:</code>
                                <span class="text-[11px] truncate">Empresa</span>
                            </button>
                            <button type="button" data-help-prefix="material" class="min-h-[40px] sm:min-h-0 min-w-0 flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-cyan-50/70 hover:bg-cyan-100 border border-cyan-200 text-cyan-900 cursor-pointer transition-colors">
                                <code class="font-mono font-bold shrink-0">mat:</code> / <code class="font-mono font-bold shrink-0">lum:</code>
                                <span class="text-[11px] truncate">Lum. / Relé</span>
                            </button>
                            <button type="button" data-help-prefix="observacao" class="min-h-[40px] sm:min-h-0 min-w-0 flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-amber-50/70 hover:bg-amber-100 border border-amber-200 text-amber-900 cursor-pointer transition-colors">
                                <code class="font-mono font-bold shrink-0">obs:</code>
                                <span class="text-[11px] truncate">Observação</span>
                            </button>
                            <button type="button" data-help-prefix="protocolo" class="min-h-[40px] sm:min-h-0 min-w-0 flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-indigo-50/70 hover:bg-indigo-100 border border-indigo-200 text-indigo-900 cursor-pointer transition-colors">
                                <code class="font-mono font-bold shrink-0">p:</code> / <code class="font-mono font-bold shrink-0">os:</code>
                                <span class="text-[11px] truncate">OS / Prot.</span>
                            </button>
                            <button type="button" data-help-prefix="status" class="min-h-[40px] sm:min-h-0 min-w-0 flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-emerald-50/70 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 cursor-pointer transition-colors">
                                <code class="font-mono font-bold shrink-0">s:</code>
                                <span class="text-[11px] truncate">Status / Geo</span>
                            </button>
                            <button type="button" data-help-prefix="data" class="min-h-[40px] sm:min-h-0 min-w-0 flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-teal-50/70 hover:bg-teal-100 border border-teal-200 text-teal-900 cursor-pointer transition-colors">
                                <code class="font-mono font-bold shrink-0">d:</code>
                                <span class="text-[11px] truncate">Data</span>
                            </button>
                            <button type="button" data-help-prefix="tecnico" class="min-h-[40px] sm:min-h-0 min-w-0 flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-orange-50/70 hover:bg-orange-100 border border-orange-200 text-orange-900 cursor-pointer transition-colors">
                                <code class="font-mono font-bold shrink-0">tec:</code>
                                <span class="text-[11px] truncate">Operador</span>
                            </button>
                        </div>` : (isMedicao ? `
                        <div class="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                            <button type="button" data-help-prefix="material" class="min-h-[40px] sm:min-h-0 min-w-0 flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-cyan-50/70 hover:bg-cyan-100 border border-cyan-200 text-cyan-900 cursor-pointer transition-colors">
                                <code class="font-mono font-bold shrink-0">mat:</code>
                                <span class="text-[11px] truncate">Material</span>
                            </button>
                            <button type="button" data-help-prefix="marca" class="min-h-[40px] sm:min-h-0 min-w-0 flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-purple-50/70 hover:bg-purple-100 border border-purple-200 text-purple-900 cursor-pointer transition-colors">
                                <code class="font-mono font-bold shrink-0">marca:</code>
                                <span class="text-[11px] truncate">Marca</span>
                            </button>
                            <button type="button" data-help-prefix="glosa" class="min-h-[40px] sm:min-h-0 min-w-0 flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-rose-50/70 hover:bg-rose-100 border border-rose-200 text-rose-900 cursor-pointer transition-colors">
                                <code class="font-mono font-bold shrink-0">glosa:</code>
                                <span class="text-[11px] truncate">Glosa / TR</span>
                            </button>
                            <button type="button" data-help-prefix="protocolo" class="min-h-[40px] sm:min-h-0 min-w-0 flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-indigo-50/70 hover:bg-indigo-100 border border-indigo-200 text-indigo-900 cursor-pointer transition-colors">
                                <code class="font-mono font-bold shrink-0">p:</code> / <code class="font-mono font-bold shrink-0">#</code>
                                <span class="text-[11px] truncate">Protocolo</span>
                            </button>
                            <button type="button" data-help-prefix="tecnico" class="min-h-[40px] sm:min-h-0 min-w-0 flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-orange-50/70 hover:bg-orange-100 border border-orange-200 text-orange-900 cursor-pointer transition-colors">
                                <code class="font-mono font-bold shrink-0">tec:</code>
                                <span class="text-[11px] truncate">Técnico</span>
                            </button>
                            <button type="button" data-help-prefix="endereco" class="min-h-[40px] sm:min-h-0 min-w-0 flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-sky-50/70 hover:bg-sky-100 border border-sky-200 text-sky-900 cursor-pointer transition-colors">
                                <code class="font-mono font-bold shrink-0">e:</code> / <code class="font-mono font-bold shrink-0">@</code>
                                <span class="text-[11px] truncate">Endereço</span>
                            </button>
                            <button type="button" data-help-prefix="data" class="min-h-[40px] sm:min-h-0 min-w-0 flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-teal-50/70 hover:bg-teal-100 border border-teal-200 text-teal-900 cursor-pointer transition-colors">
                                <code class="font-mono font-bold shrink-0">d:</code>
                                <span class="text-[11px] truncate">Data</span>
                            </button>
                            <button type="button" data-help-prefix="problema" class="min-h-[40px] sm:min-h-0 min-w-0 flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-amber-50/70 hover:bg-amber-100 border border-amber-200 text-amber-900 cursor-pointer transition-colors">
                                <code class="font-mono font-bold shrink-0">prob:</code> / <code class="font-mono font-bold shrink-0">!</code>
                                <span class="text-[11px] truncate">Problema</span>
                            </button>
                        </div>` : `
                        <div class="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                            <button type="button" data-help-prefix="protocolo" class="min-h-[40px] sm:min-h-0 min-w-0 flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-indigo-50/70 hover:bg-indigo-100 border border-indigo-200 text-indigo-900 cursor-pointer transition-colors">
                                <code class="font-mono font-bold shrink-0">p:</code> / <code class="font-mono font-bold shrink-0">#</code>
                                <span class="text-[11px] truncate">Protocolo</span>
                            </button>
                            <button type="button" data-help-prefix="endereco" class="min-h-[40px] sm:min-h-0 min-w-0 flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-sky-50/70 hover:bg-sky-100 border border-sky-200 text-sky-900 cursor-pointer transition-colors">
                                <code class="font-mono font-bold shrink-0">e:</code> / <code class="font-mono font-bold shrink-0">@</code>
                                <span class="text-[11px] truncate">Endereço</span>
                            </button>
                            <button type="button" data-help-prefix="problema" class="min-h-[40px] sm:min-h-0 min-w-0 flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-amber-50/70 hover:bg-amber-100 border border-amber-200 text-amber-900 cursor-pointer transition-colors">
                                <code class="font-mono font-bold shrink-0">prob:</code> / <code class="font-mono font-bold shrink-0">!</code>
                                <span class="text-[11px] truncate">Problema</span>
                            </button>
                            <button type="button" data-help-prefix="data" class="min-h-[40px] sm:min-h-0 min-w-0 flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-teal-50/70 hover:bg-teal-100 border border-teal-200 text-teal-900 cursor-pointer transition-colors">
                                <code class="font-mono font-bold shrink-0">d:</code>
                                <span class="text-[11px] truncate">Data</span>
                            </button>
                            <button type="button" data-help-prefix="status" class="min-h-[40px] sm:min-h-0 min-w-0 flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-emerald-50/70 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 cursor-pointer transition-colors">
                                <code class="font-mono font-bold shrink-0">s:</code>
                                <span class="text-[11px] truncate">Status</span>
                            </button>
                            <button type="button" data-help-prefix="tecnico" class="min-h-[40px] sm:min-h-0 min-w-0 flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-orange-50/70 hover:bg-orange-100 border border-orange-200 text-orange-900 cursor-pointer transition-colors">
                                <code class="font-mono font-bold shrink-0">tec:</code>
                                <span class="text-[11px] truncate">Técnico</span>
                            </button>
                            <button type="button" data-help-prefix="material" class="min-h-[40px] sm:min-h-0 min-w-0 flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-cyan-50/70 hover:bg-cyan-100 border border-cyan-200 text-cyan-900 cursor-pointer transition-colors">
                                <code class="font-mono font-bold shrink-0">mat:</code>
                                <span class="text-[11px] truncate">Material</span>
                            </button>
                            <button type="button" data-help-prefix="plaqueta" class="min-h-[40px] sm:min-h-0 min-w-0 flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-violet-50/70 hover:bg-violet-100 border border-violet-200 text-violet-900 cursor-pointer transition-colors">
                                <code class="font-mono font-bold shrink-0">pl:</code>
                                <span class="text-[11px] truncate">Plaqueta</span>
                            </button>
                        </div>`);

            this.helpPopover.innerHTML = `
                <div class="flex flex-col gap-3 text-xs text-on-surface max-h-[75vh] overflow-y-auto min-w-0">
                    <div class="flex items-start justify-between gap-2 border-b border-outline-variant/50 pb-2 min-w-0">
                        <div class="min-w-0">
                            <div class="font-bold text-sm text-on-surface flex items-center gap-1.5">
                                <span class="material-symbols-outlined text-[18px] text-secondary shrink-0">auto_awesome</span>
                                <span class="break-words">Como funciona a Busca Inteligente</span>
                            </div>
                            <p class="text-[11px] text-on-surface-variant mt-0.5 break-words">Digite frases naturais, use prefixos para travar um campo, ou exclua termos com <code class="font-mono bg-surface-container-high px-1 rounded">-</code>.</p>
                        </div>
                        <button type="button" id="smart-help-close-btn" class="p-1 min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 shrink-0 flex items-center justify-center rounded hover:bg-surface-container-high text-on-surface-variant cursor-pointer" title="Fechar ajuda">
                            <span class="material-symbols-outlined text-[16px]">close</span>
                        </button>
                    </div>

                    <div>
                        <div class="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant mb-1.5">1. Frases naturais &amp; combinações (clique para testar)</div>
                        ${naturalExamplesHtml}
                    </div>

                    <div>
                        <div class="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant mb-1.5">2. Gatilhos por prefixo (trocam o modo na hora — clique para ativar)</div>
                        ${prefixButtonsHtml}
                    </div>

                    <div class="bg-surface-container-low rounded-lg p-2.5 border border-outline-variant/50 flex flex-col gap-1 text-[11px] text-on-surface-variant min-w-0 break-words">
                        <div class="font-semibold text-on-surface">3. Combine filtros e navegue rápido pelo teclado:</div>
                        <div>• Pressione <kbd class="px-1 py-0.5 bg-surface-container-lowest border border-outline-variant rounded font-mono text-[10px]">Enter</kbd> (ou clique numa sugestão) para transformar o filtro em etiqueta e combinar com outros.</div>
                        <div>• Use <code class="font-mono bg-surface-container-lowest px-1 rounded border border-outline-variant/60">-praca</code> ou <code class="font-mono bg-surface-container-lowest px-1 rounded border border-outline-variant/60">-concluida</code> para excluir resultados rapidamente.</div>
                        <div>• Use <kbd class="px-1 py-0.5 bg-surface-container-lowest border border-outline-variant rounded font-mono text-[10px]">Ctrl+K</kbd> ou <kbd class="px-1 py-0.5 bg-surface-container-lowest border border-outline-variant rounded font-mono text-[10px]">/</kbd> para focar na busca de qualquer lugar, e <kbd class="px-1 py-0.5 bg-surface-container-lowest border border-outline-variant rounded font-mono text-[10px]">Tab</kbd> para travar o modo detectado.</div>
                    </div>
                </div>
            `;

            this.helpPopover.querySelector('#smart-help-close-btn')?.addEventListener('click', (e) => {
                e.stopPropagation();
                this.closeHelp();
            });

            this.helpPopover.querySelectorAll('[data-help-example]').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.applyExample(btn.getAttribute('data-help-example'), btn.getAttribute('data-help-mode') || 'auto');
                });
            });

            this.helpPopover.querySelectorAll('[data-help-prefix]').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    this.activatePrefixMode(btn.getAttribute('data-help-prefix'));
                });
            });
        }
    }

    window.SmartSearchBar = SmartSearchBar;
})();

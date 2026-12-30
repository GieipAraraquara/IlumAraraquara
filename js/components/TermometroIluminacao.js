(function() {
    if (customElements.get('termometro-iluminacao')) return;

    class TermometroIluminacao extends HTMLElement {
        connectedCallback() {
            if (this._rendered) return;
            this._rendered = true;
            this.innerHTML = `
    <!-- Termômetro da Iluminação Pública -->
    <div id="container-termometro-contratada" class="max-w-max-width-content mx-auto mb-card-gap opacity-0 animate-fade-in-up [animation-delay:515ms]">
        <div class="bg-surface-container-lowest rounded-lg border border-outline-variant shadow-[0_1px_3px_0_rgba(0,0,0,0.1)] overflow-hidden transition-shadow duration-300 hover:shadow-md">
            <!-- Header -->
            <div class="px-3 sm:px-5 py-2.5 sm:py-3 border-b border-outline-variant bg-surface-container-low/80 flex items-center justify-between flex-wrap gap-2">
                <div class="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1 md:flex-initial">
                    <div class="w-8 h-8 rounded-lg bg-secondary/10 text-secondary flex items-center justify-center flex-none">
                        <span class="material-symbols-outlined text-[20px]">device_thermostat</span>
                    </div>
                    <div class="min-w-0">
                        <div class="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                            <h3 class="font-data-tabular text-data-tabular font-bold text-on-surface leading-tight">Termômetro da Iluminação Pública</h3>
                            <span id="termometro-status-badge" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border bg-surface-container text-on-surface-variant border-outline-variant">
                                <span class="w-2 h-2 rounded-full bg-outline"></span>
                                Calculando...
                            </span>
                        </div>
                        <p id="termometro-subtitle" class="hidden sm:block text-[11px] text-on-surface-variant leading-tight mt-0.5">Saúde operacional, cumprimento de SLA e envelhecimento da fila em aberto</p>
                    </div>
                </div>

                <div id="termometro-controls-row" class="hidden md:flex items-center gap-2 flex-wrap order-3 md:order-2 w-full md:w-auto md:ml-auto">
                    <!-- Seletor de Período -->
                    <div class="inline-flex items-center bg-surface-container-low rounded-lg p-0.5 border border-outline-variant" role="group" aria-label="Período do Termômetro">
                        <button type="button" data-term-period="1" onclick="window.osController?.setTermometroPeriodo(1)" class="term-period-btn px-2.5 py-1 min-h-[36px] sm:min-h-0 text-[11px] font-bold rounded-md text-on-surface-variant hover:text-on-surface transition-all cursor-pointer">Hoje</button>
                        <button type="button" data-term-period="7" onclick="window.osController?.setTermometroPeriodo(7)" class="term-period-btn px-2.5 py-1 min-h-[36px] sm:min-h-0 text-[11px] font-bold rounded-md bg-secondary text-white shadow-sm transition-all cursor-pointer">7 dias</button>
                        <button type="button" data-term-period="30" onclick="window.osController?.setTermometroPeriodo(30)" class="term-period-btn px-2.5 py-1 min-h-[36px] sm:min-h-0 text-[11px] font-bold rounded-md text-on-surface-variant hover:text-on-surface transition-all cursor-pointer">30 dias</button>
                    </div>

                    <!-- Copiar Resumo -->
                    <button type="button" id="btn-termometro-copiar" onclick="window.osController?.copiarResumoTermometro()" class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border border-outline-variant bg-surface-container-lowest text-on-surface hover:bg-surface-container-low hover:border-secondary/40 transition-all cursor-pointer shadow-xs" title="Copiar resumo executivo para WhatsApp ou e-mail">
                        <span class="material-symbols-outlined text-[15px] text-secondary">content_copy</span>
                        <span class="hidden sm:inline">Copiar resumo</span>
                    </button>
                </div>

                <!-- Recolher / Expandir -->
                <button type="button" id="btn-termometro-toggle" onclick="window.osController?.toggleTermometroCollapse()" class="order-2 md:order-3 shrink-0 p-1.5 rounded-lg border border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low transition-all cursor-pointer" title="Recolher ou expandir o Termômetro">
                    <span id="icon-termometro-toggle" class="material-symbols-outlined text-[17px]">expand_less</span>
                </button>
            </div>

            <!-- Resumo compacto mobile -->
            <div id="termometro-mobile-summary" onclick="window.osController?.toggleTermometroCollapse()" class="md:hidden px-3 py-2 border-t border-outline-variant/50 bg-surface-container-lowest flex items-center justify-between gap-2 text-[11px] cursor-pointer active:bg-surface-container-low/70 transition-colors">
                <div class="flex items-center gap-3 min-w-0 tabular-nums">
                    <span class="flex items-center gap-1 whitespace-nowrap"><span class="w-1.5 h-1.5 rounded-full bg-error shrink-0"></span><span class="text-on-surface-variant">Vencidas</span> <strong id="term-mobile-vencidas" class="text-error">--</strong></span>
                    <span class="flex items-center gap-1 whitespace-nowrap"><span class="text-on-surface-variant">Entr.</span> <strong id="term-mobile-entraram" class="text-on-surface">--</strong></span>
                    <span class="flex items-center gap-1 whitespace-nowrap"><span class="text-on-surface-variant">Fech.</span> <strong id="term-mobile-fecharam" class="text-success">--</strong></span>
                </div>
                <span class="inline-flex items-center gap-0.5 font-semibold text-secondary shrink-0">
                    <span>Detalhes</span>
                    <span class="material-symbols-outlined text-[16px]" aria-hidden="true">expand_more</span>
                </span>
            </div>

            <!-- Body -->
            <div id="termometro-body" class="grid grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-outline-variant">
                <!-- Coluna 1: Balanço da Fila (Entrada × Vazão) -->
                <div class="col-span-12 lg:col-span-4 p-4 flex flex-col justify-between gap-3">
                    <div>
                        <div class="flex items-center justify-between mb-2.5">
                            <span class="font-label-md text-[11px] font-bold text-on-surface-variant uppercase tracking-wider flex items-center gap-1">
                                <span class="material-symbols-outlined text-[15px] text-secondary">swap_vert</span>
                                Balanço da Fila
                            </span>
                            <span id="term-balanco-periodo-label" class="text-[10px] font-semibold text-on-surface-variant">Últimos 7 dias</span>
                        </div>
                        <div data-mobile-grid-ok="true" class="grid grid-cols-3 gap-1.5 sm:gap-2">
                            <button type="button" data-term-filter="balanco:entraram" onclick="window.osController?.toggleTermometroFilter('balanco', 'entraram')" class="term-filter-btn rounded-lg bg-surface-container-low hover:bg-surface-container border border-outline-variant/60 px-2 sm:px-2.5 py-2 text-center cursor-pointer transition-all" title="Clique para filtrar as OSs abertas neste período">
                                <div class="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">Entraram</div>
                                <div id="term-entraram" class="text-lg font-bold text-on-surface leading-tight mt-0.5 tabular-nums">--</div>
                            </button>
                            <button type="button" data-term-filter="balanco:fecharam" onclick="window.osController?.toggleTermometroFilter('balanco', 'fecharam')" class="term-filter-btn rounded-lg bg-emerald-50 hover:bg-emerald-100/80 border border-emerald-200/80 px-2 sm:px-2.5 py-2 text-center cursor-pointer transition-all" title="Clique para filtrar as OSs concluídas neste período">
                                <div class="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Fecharam</div>
                                <div id="term-fecharam" class="text-lg font-bold text-emerald-700 leading-tight mt-0.5 tabular-nums">--</div>
                            </button>
                            <div id="term-saldo-box" class="rounded-lg bg-surface-container-low border border-outline-variant px-2 sm:px-2.5 py-2 text-center">
                                <div class="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">Saldo</div>
                                <div id="term-saldo" class="text-lg font-bold text-on-surface leading-tight mt-0.5 tabular-nums">--</div>
                            </div>
                        </div>
                    </div>

                    <!-- Mini-gráfico de Ritmo Diário -->
                    <div class="relative">
                        <div class="flex items-center justify-between text-[11px] mb-1">
                            <span class="text-on-surface-variant font-medium">Ritmo de entregas: <strong id="term-ritmo-medio" class="text-on-surface">--</strong></span>
                            <span id="term-saldo-hint" class="text-[10px] font-bold text-on-surface-variant"></span>
                        </div>
                        <div class="flex items-center gap-3 text-[9.5px] text-on-surface-variant mb-1 select-none">
                            <span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-[2px] bg-emerald-500"></span>Concluídas</span>
                            <span class="inline-flex items-center gap-1"><span class="w-2.5 h-[2px] rounded-full bg-on-surface"></span>Abertas</span>
                        </div>
                        <div id="term-sparkline-wrapper" class="relative">
                            <!-- Tooltip instantâneo ao passar o mouse -->
                            <div id="term-sparkline-tooltip" class="hidden pointer-events-none absolute -top-1 z-30 -translate-y-full whitespace-nowrap rounded-lg bg-inverse-surface text-inverse-on-surface px-2.5 py-1.5 shadow-lg text-[10px] leading-snug border border-outline/40"></div>
                            <div id="term-sparkline" class="flex items-end gap-1 h-16 w-full bg-surface-container-low/60 rounded-lg px-1.5 pt-2 pb-1.5 border border-outline-variant/40">
                                <div class="flex-1 h-full bg-surface-container-high animate-pulse rounded"></div>
                            </div>
                            <div id="term-sparkline-labels" class="flex items-center justify-between gap-1 mt-1 px-1.5 text-[9.5px] font-semibold text-on-surface-variant select-none"></div>
                        </div>
                    </div>
                </div>

                <!-- Coluna 2: Semáforo de SLA (Agora) -->
                <div class="col-span-12 lg:col-span-4 p-4 flex flex-col justify-between gap-2.5">
                    <div>
                        <div class="flex items-center justify-between mb-2">
                            <span class="font-label-md text-[11px] font-bold text-on-surface-variant uppercase tracking-wider flex items-center gap-1">
                                <span class="material-symbols-outlined text-[15px] text-secondary">timer</span>
                                Semáforo de SLA (Abertas)
                            </span>
                            <span class="text-[10px] font-medium text-on-surface-variant">clique p/ filtrar</span>
                        </div>

                        <div class="space-y-1.5">
                            <button type="button" data-term-filter="sla:atrasado" onclick="window.osController?.toggleTermometroFilter('sla', 'atrasado')" class="term-filter-btn w-full flex items-center justify-between px-3 py-1.5 rounded-lg border border-error/25 bg-error-container/50 hover:bg-error-container/80 transition-all cursor-pointer text-left">
                                <span class="flex items-center gap-2 text-xs font-semibold text-on-error-container">
                                    <span class="w-2.5 h-2.5 rounded-full bg-error flex-none"></span>
                                    Vencidas
                                </span>
                                <span class="flex items-center gap-1.5">
                                    <span id="term-sla-atrasado" class="text-sm font-bold text-on-error-container tabular-nums">--</span>
                                    <span id="term-sla-atrasado-pct" class="text-[10px] font-semibold text-on-error-container/80 tabular-nums w-8 text-right"></span>
                                </span>
                            </button>

                            <button type="button" data-term-filter="sla:alerta" onclick="window.osController?.toggleTermometroFilter('sla', 'alerta')" class="term-filter-btn w-full flex items-center justify-between px-3 py-1.5 rounded-lg border border-amber-200 bg-amber-50/70 hover:bg-amber-100/80 transition-all cursor-pointer text-left">
                                <span class="flex items-center gap-2 text-xs font-semibold text-amber-800">
                                    <span class="w-2.5 h-2.5 rounded-full bg-amber-500 flex-none"></span>
                                    Vencendo / Críticas
                                </span>
                                <span class="flex items-center gap-1.5">
                                    <span id="term-sla-alerta" class="text-sm font-bold text-amber-800 tabular-nums">--</span>
                                    <span id="term-sla-alerta-pct" class="text-[10px] font-semibold text-amber-700/80 tabular-nums w-8 text-right"></span>
                                </span>
                            </button>

                            <button type="button" data-term-filter="sla:ok" onclick="window.osController?.toggleTermometroFilter('sla', 'ok')" class="term-filter-btn w-full flex items-center justify-between px-3 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100/80 transition-all cursor-pointer text-left">
                                <span class="flex items-center gap-2 text-xs font-semibold text-emerald-800">
                                    <span class="w-2.5 h-2.5 rounded-full bg-emerald-600 flex-none"></span>
                                    No prazo
                                </span>
                                <span class="flex items-center gap-1.5">
                                    <span id="term-sla-ok" class="text-sm font-bold text-emerald-800 tabular-nums">--</span>
                                    <span id="term-sla-ok-pct" class="text-[10px] font-semibold text-emerald-700/80 tabular-nums w-8 text-right"></span>
                                </span>
                            </button>
                        </div>
                    </div>

                    <div class="flex items-center justify-between pt-2 border-t border-outline-variant/60 text-[11px]">
                        <span class="text-on-surface-variant font-medium">SLA cumprido nas concluídas:</span>
                        <span id="term-sla-cumprido" class="font-bold text-on-surface tabular-nums">--</span>
                    </div>
                </div>

                <!-- Coluna 3: Idade da Fila (Aging do Backlog) -->
                <div class="col-span-12 lg:col-span-4 p-4 flex flex-col justify-between gap-2.5">
                    <div>
                        <div class="flex items-center justify-between mb-2">
                            <span class="font-label-md text-[11px] font-bold text-on-surface-variant uppercase tracking-wider flex items-center gap-1">
                                <span class="material-symbols-outlined text-[15px] text-secondary">hourglass_bottom</span>
                                Idade da Fila (Abertas)
                            </span>
                            <span class="text-[10px] font-medium text-on-surface-variant">clique p/ filtrar</span>
                        </div>

                        <div class="space-y-1.5">
                            <button type="button" data-term-filter="aging:0-2" onclick="window.osController?.toggleTermometroFilter('aging', '0-2')" class="term-filter-btn w-full flex items-center gap-2 px-2 py-1 rounded-md hover:bg-surface-container-low transition-all cursor-pointer text-left">
                                <span class="text-[11px] font-bold text-on-surface-variant w-12 flex-none">0–2 d</span>
                                <div class="flex-1 h-2.5 bg-surface-container-high rounded-full overflow-hidden">
                                    <div id="term-aging-bar-0-2" class="h-full bg-emerald-500 rounded-full transition-all duration-500" style="width: 0%"></div>
                                </div>
                                <span id="term-aging-0-2" class="text-xs font-bold text-on-surface w-8 text-right tabular-nums">--</span>
                            </button>

                            <button type="button" data-term-filter="aging:3-5" onclick="window.osController?.toggleTermometroFilter('aging', '3-5')" class="term-filter-btn w-full flex items-center gap-2 px-2 py-1 rounded-md hover:bg-surface-container-low transition-all cursor-pointer text-left">
                                <span class="text-[11px] font-bold text-on-surface-variant w-12 flex-none">3–5 d</span>
                                <div class="flex-1 h-2.5 bg-surface-container-high rounded-full overflow-hidden">
                                    <div id="term-aging-bar-3-5" class="h-full bg-sky-500 rounded-full transition-all duration-500" style="width: 0%"></div>
                                </div>
                                <span id="term-aging-3-5" class="text-xs font-bold text-on-surface w-8 text-right tabular-nums">--</span>
                            </button>

                            <button type="button" data-term-filter="aging:6-10" onclick="window.osController?.toggleTermometroFilter('aging', '6-10')" class="term-filter-btn w-full flex items-center gap-2 px-2 py-1 rounded-md hover:bg-surface-container-low transition-all cursor-pointer text-left">
                                <span class="text-[11px] font-bold text-on-surface-variant w-12 flex-none">6–10 d</span>
                                <div class="flex-1 h-2.5 bg-surface-container-high rounded-full overflow-hidden">
                                    <div id="term-aging-bar-6-10" class="h-full bg-amber-500 rounded-full transition-all duration-500" style="width: 0%"></div>
                                </div>
                                <span id="term-aging-6-10" class="text-xs font-bold text-on-surface w-8 text-right tabular-nums">--</span>
                            </button>

                            <button type="button" data-term-filter="aging:10plus" onclick="window.osController?.toggleTermometroFilter('aging', '10plus')" class="term-filter-btn w-full flex items-center gap-2 px-2 py-1 rounded-md hover:bg-error-container/40 transition-all cursor-pointer text-left">
                                <span class="text-[11px] font-bold text-error w-12 flex-none">+10 d</span>
                                <div class="flex-1 h-2.5 bg-surface-container-high rounded-full overflow-hidden">
                                    <div id="term-aging-bar-10plus" class="h-full bg-error rounded-full transition-all duration-500" style="width: 0%"></div>
                                </div>
                                <span id="term-aging-10plus" class="text-xs font-bold text-error w-8 text-right tabular-nums">--</span>
                            </button>
                        </div>
                    </div>

                    <div class="flex items-center justify-between pt-2 border-t border-outline-variant/60 text-[11px]">
                        <span class="text-on-surface-variant font-medium">OS mais antiga em aberto:</span>
                        <span id="term-mais-antiga" class="font-bold text-on-surface tabular-nums">--</span>
                    </div>
                </div>
            </div>
        </div>
    </div>`;

            // Se os dados já estiverem carregados (ex.: navegação SPA), popula imediatamente
            if (window.osController && Array.isArray(window.osController.chamadosList) && window.osController.chamadosList.length > 0) {
                window.osController.updateTermometroContratada();
            }
        }
    }

    customElements.define('termometro-iluminacao', TermometroIluminacao);
})();

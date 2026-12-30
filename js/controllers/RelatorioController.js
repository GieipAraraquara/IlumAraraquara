(function() {
    if (window.RelatorioController && window.relatorioController) return;

class RelatorioController {
    constructor() {
        this.chamadosList = [];
        this.filteredList = [];
        this.charts = {};
        this.timelineGranularity = 'day'; // 'day' ou 'week'
        this.bairrosStatusFilter = 'all'; // 'all', 'aberta', 'concluida'
        this.bairrosGeoJson = null;
        this.activeTab = 'geral'; // 'geral' ou 'medicao'
        this.activeFilters = {
            search: '',
            dateType: 'all',
            dateField: 'abertura', // 'abertura', 'conclusao', 'ambas'
            rangeStart: '',
            rangeEnd: '',
            status: 'all',
            problem: 'all',
            type: 'all',
            polygon: null
        };
        this.areaMapInstance = null;
        this.areaMapMarkers = [];
        this.areaPolygonPoints = [];
        this.isDrawingArea = false;
        
        const now = new Date();
        const currentMonthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        
        this.medicaoFilters = {
            selectedMonth: currentMonthStr, // Formato 'YYYY-MM'
            status: 'concluida' // 'concluida', 'all'
        };
        this.selectedMedicaoItem = null;
        this.editingOS = null;
        this.materiaisContratoCache = [];
        this.medicaoSubView = 'material'; // 'material' ou 'protocolo'
        this.medicaoProtocoloSearch = '';
        this.medicaoProtocoloTipo = 'all'; // 'all', 'viaria', 'praca'
        this.medicaoMaterialFilter = '';
        this.medicaoColProtocolSearch = '';
        this.medicaoProtocolPrefix = '';
        this.medicaoStatusFilterList = [];
        this.medicaoProtocolosData = [];
        this.medicaoConsolidadoDescFilter = '';
        this.medicaoConsolidadoProtSearch = '';
        this.medicaoConsolidadoProtPrefix = '';
    }

    async init() {
        console.log('📊 [RelatorioController] Inicializando controlador com Widget de Calendário + Máscara DD/MM/YYYY...');
        
        if (window.ChamadosService) {
            this.service = new window.ChamadosService();
        } else {
            console.warn('⚠️ [RelatorioController] ChamadosService ainda não carregado. Tentando novamente...');
            setTimeout(() => this.init(), 300);
            return;
        }

        window.addEventListener('auth-ready', () => this.checkManutentorAccess());

        this.carregarMateriaisContrato();
        this.populateMedicaoMonthSelect();
        this.setupEventListeners();
        this.checkManutentorAccess();
        await this.loadData();
    }

    checkManutentorAccess() {
        let isManutentor = false;
        if (window.AuthGuard && window.AuthGuard._cachedAuthData) {
            const role = window.AuthGuard.getUserRole(window.AuthGuard._cachedAuthData.user, window.AuthGuard._cachedAuthData.profile);
            if (role === 'manutentor') isManutentor = true;
        }

        const sidebar = document.querySelector('app-sidebar');
        if (sidebar) {
            const mode = (sidebar.getAttribute('mode') || '').toLowerCase();
            const active = (sidebar.getAttribute('active') || '').toLowerCase();
            if (mode === 'manutentor' || active.includes('manutentor')) isManutentor = true;
        }

        const r1 = (localStorage.getItem('user_role') || '').toLowerCase();
        const r2 = (localStorage.getItem('supabase_user_role') || '').toLowerCase();
        if (r1.includes('manutentor') || r2.includes('manutentor')) isManutentor = true;

        if (document.body && document.body.classList.contains('manutentor-view')) isManutentor = true;
        if (window.isManutentorView || window.location.href.toLowerCase().includes('manutentor')) isManutentor = true;

        this.isManutentorUser = isManutentor;

        if (isManutentor) {
            console.log('🔄 [RelatorioController] Manutentor detectado em Relatório. Redirecionando para Medicao.html...');
            window.location.replace('Medicao.html');
            return;
        }
    }

    populateMedicaoMonthSelect() {
        const select = document.getElementById('medicao-month-select');
        if (!select) return;

        const nomesMeses = [
            'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
            'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
        ];

        const now = new Date();
        const currentY = now.getFullYear();
        const currentM = now.getMonth() + 1; // 1..12

        if (!this.medicaoFilters.selectedMonth) {
            this.medicaoFilters.selectedMonth = `${currentY}-${String(currentM).padStart(2, '0')}`;
        }

        select.innerHTML = '';

        // Gerar opções de 12 meses no futuro até 24 meses no passado
        const baseDate = new Date(currentY, currentM - 1, 1);

        for (let i = 12; i >= -24; i--) {
            const d = new Date(baseDate.getFullYear(), baseDate.getMonth() + i, 1);
            const y = d.getFullYear();
            const m = d.getMonth() + 1;
            const valStr = `${y}-${String(m).padStart(2, '0')}`;

            const labelText = `${nomesMeses[m - 1]} / ${y}`;

            const optionEl = document.createElement('option');
            optionEl.value = valStr;
            optionEl.textContent = labelText;
            if (valStr === this.medicaoFilters.selectedMonth) {
                optionEl.selected = true;
            }
            select.appendChild(optionEl);
        }
    }

    alterarMesMedicao(delta) {
        if (!this.medicaoFilters.selectedMonth || !this.medicaoFilters.selectedMonth.includes('-')) {
            const now = new Date();
            this.medicaoFilters.selectedMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        }

        const [y, m] = this.medicaoFilters.selectedMonth.split('-').map(Number);
        const d = new Date(y, m - 1 + delta, 1);
        const nextY = d.getFullYear();
        const nextM = d.getMonth() + 1;

        this.medicaoFilters.selectedMonth = `${nextY}-${String(nextM).padStart(2, '0')}`;

        const select = document.getElementById('medicao-month-select');
        if (select) select.value = this.medicaoFilters.selectedMonth;

        this.renderMedicaoMensal();
    }

    applyDateMask(inputEl) {
        if (!inputEl) return;
        inputEl.addEventListener('input', (e) => {
            let v = e.target.value.replace(/\D/g, ''); // Remove todos os não dígitos
            if (v.length > 8) v = v.substring(0, 8);
            
            if (v.length >= 5) {
                v = `${v.substring(0, 2)}/${v.substring(2, 4)}/${v.substring(4)}`;
            } else if (v.length >= 3) {
                v = `${v.substring(0, 2)}/${v.substring(2)}`;
            }
            
            e.target.value = v;
        });
    }

    setupDatePickerWidget(textInputId, pickerInputId, btnId) {
        const textInput = document.getElementById(textInputId);
        const pickerInput = document.getElementById(pickerInputId);
        const btn = document.getElementById(btnId);

        if (!textInput || !pickerInput) return;

        const openPicker = () => {
            if (textInput.disabled) return;
            
            // Sincroniza a data do campo texto para o datepicker antes de abrir
            if (textInput.value && textInput.value.length === 10 && textInput.value.includes('/')) {
                const [d, m, y] = textInput.value.split('/');
                if (d && m && y) {
                    pickerInput.value = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
                }
            }

            try {
                if (typeof pickerInput.showPicker === 'function') {
                    pickerInput.showPicker();
                } else {
                    pickerInput.click();
                }
            } catch (err) {
                console.warn('⚠️ [RelatorioController] Falha ao abrir showPicker:', err);
            }
        };

        if (btn) btn.addEventListener('click', openPicker);

        // Ao mudar a data no widget do calendário nativo, converte para dd/mm/aaaa
        pickerInput.addEventListener('change', (e) => {
            const val = e.target.value; // 'YYYY-MM-DD'
            if (val && val.includes('-')) {
                const [y, m, d] = val.split('-');
                textInput.value = `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`;
                textInput.dispatchEvent(new Event('input', { bubbles: true }));
            }
        });
    }

    parseDateBR(val, isEnd = false) {
        if (!val || typeof val !== 'string') return null;
        let y, m, d;
        if (val.includes('/')) {
            const parts = val.split('/');
            if (parts.length === 3) {
                d = parseInt(parts[0], 10);
                m = parseInt(parts[1], 10) - 1;
                y = parseInt(parts[2], 10);
            }
        } else if (val.includes('-')) {
            const parts = val.split('-');
            if (parts.length === 3) {
                y = parseInt(parts[0], 10);
                m = parseInt(parts[1], 10) - 1;
                d = parseInt(parts[2], 10);
            }
        }
        if (y && !isNaN(m) && d && y > 1900 && m >= 0 && m < 12 && d >= 1 && d <= 31) {
            return isEnd ? new Date(y, m, d, 23, 59, 59) : new Date(y, m, d, 0, 0, 0);
        }
        return null;
    }

    checkDateInPeriod(dateVal, dateType, rangeStart, rangeEnd) {
        if (!dateVal) return false;
        const date = (dateVal instanceof Date) ? dateVal : new Date(dateVal);
        if (isNaN(date.getTime())) return false;
        const now = new Date();

        if (dateType === 'hoje') {
            const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
            if (date < today) return false;
        } else if (dateType === 'ontem') {
            const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
            const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
            if (date < yesterday || date >= today) return false;
        } else if (dateType === '7dias') {
            const limit = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
            if (date < limit) return false;
        } else if (dateType === '15dias') {
            const limit = new Date(now.getTime() - 15 * 24 * 60 * 60 * 1000);
            if (date < limit) return false;
        } else if (dateType === '30dias') {
            const limit = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
            if (date < limit) return false;
        } else if (dateType === 'mes_atual') {
            if (date.getMonth() !== now.getMonth() || date.getFullYear() !== now.getFullYear()) return false;
        } else if (dateType === 'mes_anterior') {
            const prevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
            if (date.getMonth() !== prevMonth.getMonth() || date.getFullYear() !== prevMonth.getFullYear()) return false;
        } else if (dateType === 'ano_atual') {
            if (date.getFullYear() !== now.getFullYear()) return false;
        }

        if (dateType === 'custom' || rangeStart || rangeEnd) {
            if (rangeStart && rangeStart.length === 10) {
                const start = this.parseDateBR(rangeStart, false);
                if (start && date < start) return false;
            }
            if (rangeEnd && rangeEnd.length === 10) {
                const end = this.parseDateBR(rangeEnd, true);
                if (end && date > end) return false;
            }
        }

        return true;
    }

    async loadData() {
        try {
            console.log('🔄 [RelatorioController] Buscando chamados do serviço...');
            await Promise.all([
                this.carregarMateriaisContrato(),
                this.carregarBairrosGeoJson()
            ]);
            let list = await this.service.getChamadosList();
            
            if (!Array.isArray(list)) list = [];

            // Ordenar da data mais recente para a mais antiga
            list.sort((a, b) => {
                const dateA = a.dataAbertura ? new Date(a.dataAbertura).getTime() : 0;
                const dateB = b.dataAbertura ? new Date(b.dataAbertura).getTime() : 0;
                return dateB - dateA;
            });

            this.chamadosList = list;
            console.log(`✅ [RelatorioController] ${list.length} chamados carregados com sucesso.`);
            
            this.applyFilters();
            this.renderMedicaoMensal();
        } catch (err) {
            console.error('❌ [RelatorioController] Erro ao carregar dados:', err);
        }
    }

    switchTab(tabName) {
        if (this.isManutentorUser && tabName === 'geral') {
            tabName = 'medicao';
        }
        this.activeTab = tabName;
        const tabGeral = document.getElementById('view-tab-geral');
        const tabMedicao = document.getElementById('view-tab-medicao');
        const btnTabGeral = document.getElementById('btn-tab-geral');
        const btnTabMedicao = document.getElementById('btn-tab-medicao');

        if (tabName === 'geral') {
            if (tabGeral) tabGeral.classList.remove('hidden');
            if (tabMedicao) tabMedicao.classList.add('hidden');
            if (btnTabGeral) {
                btnTabGeral.className = "py-2.5 px-4 border-b-2 border-secondary font-bold text-secondary text-xs sm:text-sm flex items-center gap-2 cursor-pointer transition-all";
            }
            if (btnTabMedicao) {
                btnTabMedicao.className = "py-2.5 px-4 border-b-2 border-transparent font-medium text-on-surface-variant hover:text-on-surface text-xs sm:text-sm flex items-center gap-2 cursor-pointer transition-all";
            }
            this.renderCharts();
        } else if (tabName === 'medicao') {
            if (tabGeral) tabGeral.classList.add('hidden');
            if (tabMedicao) tabMedicao.classList.remove('hidden');
            if (btnTabGeral) {
                btnTabGeral.className = "py-2.5 px-4 border-b-2 border-transparent font-medium text-on-surface-variant hover:text-on-surface text-xs sm:text-sm flex items-center gap-2 cursor-pointer transition-all";
                if (this.isManutentorUser) {
                    btnTabGeral.style.setProperty('display', 'none', 'important');
                    btnTabGeral.classList.add('hidden');
                }
            }
            if (btnTabMedicao) {
                btnTabMedicao.className = "py-2.5 px-4 border-b-2 border-secondary font-bold text-secondary text-xs sm:text-sm flex items-center gap-2 cursor-pointer transition-all";
            }
            this.populateMedicaoMonthSelect();
            this.renderMedicaoMensal();
        }
    }

    applyFilters() {
        const { search, dateType, dateField, rangeStart, rangeEnd, status, problem, type, polygon } = this.activeFilters;
        const hasPolygonFilter = Array.isArray(polygon) && polygon.length >= 3;

        this.filteredList = this.chamadosList.filter(item => {
            // Termo de busca (Header Input + Dashboard Search)
            if (search) {
                const term = search.toLowerCase().trim();
                const fmt = window.ChamadoModel ? window.ChamadoModel.formatLocationText : (v => String(v || ''));
                const matchProtocol = fmt(item.protocolo).toLowerCase().includes(term);
                const matchPlaqueta = fmt(item.plaquetaInicial).toLowerCase().includes(term);
                const matchAddress = fmt(item.endereco).toLowerCase().includes(term);
                const matchMunicipe = fmt(item.municipeNome).toLowerCase().includes(term);
                const matchOperador = fmt(item.operador).toLowerCase().includes(term);
                if (!matchProtocol && !matchPlaqueta && !matchAddress && !matchMunicipe && !matchOperador) return false;
            }

            // 1. Type filter (Praça vs Viária)
            if (type === 'praca') {
                const prot = String(item.protocolo || '').toUpperCase();
                if (!prot.startsWith('P') && !item.isPraca) return false;
            } else if (type === 'viaria') {
                const prot = String(item.protocolo || '').toUpperCase();
                if (!prot.startsWith('I') && item.isPraca) return false;
            }

            // 2. Status filter
            if (status !== 'all') {
                if (item.normalizedStatus !== status) return false;
            }

            // 3. Problem filter
            if (problem !== 'all') {
                if (item.problemSelectValue !== problem) return false;
            }

            // 4. Filtro por Data e Período Customizado
            if (dateField === 'conclusao') {
                const dateConc = item.dataConclusao || item.dataAbertura;
                if (!this.checkDateInPeriod(dateConc, dateType, rangeStart, rangeEnd)) return false;
            } else if (dateField === 'ambas') {
                const inAbertura = this.checkDateInPeriod(item.dataAbertura, dateType, rangeStart, rangeEnd);
                const inConclusao = item.dataConclusao ? this.checkDateInPeriod(item.dataConclusao, dateType, rangeStart, rangeEnd) : false;
                if (!inAbertura && !inConclusao) return false;
            } else {
                // Default: 'abertura'
                if (!this.checkDateInPeriod(item.dataAbertura, dateType, rangeStart, rangeEnd)) return false;
            }

            // 5. Filtro Geográfico por Área (Point-in-Polygon)
            if (hasPolygonFilter) {
                if (!this.checkOSInPolygon(item, polygon)) return false;
            }

            return true;
        });

        this.updateIndicatorText();
        this.updateKPIs();
        this.renderCharts();
        this.updateSpatialFilterUI();
    }

    checkOSInPolygon(item, polygon) {
        if (!polygon || polygon.length < 3) return true;

        const pointsToCheck = [];

        if (item.coordenadasReparoList && Array.isArray(item.coordenadasReparoList)) {
            item.coordenadasReparoList.forEach(c => {
                const lng = parseFloat(c.lng);
                const lat = parseFloat(c.lat);
                if (!isNaN(lng) && !isNaN(lat)) pointsToCheck.push([lng, lat]);
            });
        }
        if (item.coordenadasInicialList && Array.isArray(item.coordenadasInicialList)) {
            item.coordenadasInicialList.forEach(c => {
                const lng = parseFloat(c.lng);
                const lat = parseFloat(c.lat);
                if (!isNaN(lng) && !isNaN(lat)) pointsToCheck.push([lng, lat]);
            });
        }

        const addStrCoord = (strCoord) => {
            if (!strCoord) return;
            const parsed = window.ChamadoModel ? window.ChamadoModel.parseLatLng(strCoord) : null;
            if (parsed && !isNaN(parsed.lat) && !isNaN(parsed.lng)) {
                pointsToCheck.push([parsed.lng, parsed.lat]);
            }
        };

        if (pointsToCheck.length === 0) {
            addStrCoord(item.coordenadaReparo);
            addStrCoord(item.coordenadaInicial);
        }

        if (pointsToCheck.length === 0 && item.pontosDetalhados && Array.isArray(item.pontosDetalhados)) {
            item.pontosDetalhados.forEach(p => {
                if (p.coordenadaFinal) addStrCoord(p.coordenadaFinal);
                if (p.coordenadaInicial) addStrCoord(p.coordenadaInicial);
            });
        }

        if (pointsToCheck.length === 0 && item.rawRow) {
            addStrCoord(item.rawRow.coordenada_reparo || item.rawRow.coordenada_inicial || item.rawRow.coordenada);
        }

        if (pointsToCheck.length === 0) return false;

        const pip = window.isPointInPolygon || (typeof isPointInPolygon === 'function' ? isPointInPolygon : null);
        if (!pip) return true;

        return pointsToCheck.some(pt => pip(pt, polygon));
    }

    updateIndicatorText() {
        const indText = document.getElementById('indicator-text');
        if (!indText) return;

        const count = this.filteredList.length;
        const total = this.chamadosList.length;

        const hasPolygon = Array.isArray(this.activeFilters.polygon) && this.activeFilters.polygon.length >= 3;

        if (count === total && this.activeFilters.dateType === 'all' && !this.activeFilters.rangeStart && !this.activeFilters.rangeEnd && this.activeFilters.status === 'all' && this.activeFilters.type === 'all' && !this.activeFilters.search && !hasPolygon) {
            indText.textContent = `Exibindo Todo o Histórico (${total} OSs)`;
        } else {
            indText.textContent = `Filtrado: ${count} de ${total} OSs encontradas${hasPolygon ? ' (Filtro por Área Ativo)' : ''}`;
        }
    }

    updateKPIs() {
        const total = this.filteredList.length;
        let emAbertoCount = 0;
        let concluidaCount = 0;
        let pendenteCount = 0;
        let totalResolutionTimeMs = 0;
        let resolvedCountWithDates = 0;

        this.filteredList.forEach(item => {
            const st = item.normalizedStatus;
            if (st === 'aberto' || st === 'em_andamento') emAbertoCount++;
            else if (st === 'pendente') pendenteCount++;
            else if (st === 'concluida') {
                concluidaCount++;
                if (item.dataAbertura && item.dataConclusao) {
                    const diffMs = item.dataConclusao.getTime() - item.dataAbertura.getTime();
                    if (diffMs > 0) {
                        totalResolutionTimeMs += diffMs;
                        resolvedCountWithDates++;
                    }
                }
            }
        });

        const rate = total > 0 ? Math.round((concluidaCount / total) * 100) : 0;
        let avgDays = total > 0 ? '2.1' : '0.0';
        if (resolvedCountWithDates > 0) {
            avgDays = (totalResolutionTimeMs / (1000 * 60 * 60 * 24 * resolvedCountWithDates)).toFixed(1);
        }

        const elTotal = document.getElementById('kpi-total-os');
        const elAbertas = document.getElementById('kpi-abertas');
        const elConcluidas = document.getElementById('kpi-concluidas');
        const elRate = document.getElementById('kpi-rate');
        const elAvg = document.getElementById('kpi-avg-time');
        const elBadgeCount = document.getElementById('count-filtered-badge');

        if (elTotal) elTotal.textContent = total.toLocaleString('pt-BR');
        if (elAbertas) elAbertas.textContent = (emAbertoCount + pendenteCount).toLocaleString('pt-BR');
        if (elConcluidas) elConcluidas.textContent = concluidaCount.toLocaleString('pt-BR');
        if (elRate) elRate.textContent = `${rate}%`;
        if (elAvg) elAvg.innerHTML = `${avgDays} <span class="text-body-lg font-body-lg">dias</span>`;
        if (elBadgeCount) elBadgeCount.textContent = `${total} registro(s) filtrados`;
    }

    setTimelineGranularity(granularity) {
        this.timelineGranularity = granularity === 'week' ? 'week' : 'day';
        const btnDay = document.getElementById('btn-timeline-day');
        const btnWeek = document.getElementById('btn-timeline-week');
        const activeCls = 'px-2.5 py-1 text-[11px] font-bold rounded-md bg-secondary text-white transition-all cursor-pointer';
        const inactiveCls = 'px-2.5 py-1 text-[11px] font-bold rounded-md text-on-surface-variant hover:text-on-surface transition-all cursor-pointer';
        if (btnDay) btnDay.className = this.timelineGranularity === 'day' ? activeCls : inactiveCls;
        if (btnWeek) btnWeek.className = this.timelineGranularity === 'week' ? activeCls : inactiveCls;
        this.renderTimelineChart();
    }

    setBairrosStatusFilter(status) {
        this.bairrosStatusFilter = ['aberta', 'concluida'].includes(status) ? status : 'all';
        const activeCls = 'px-2.5 py-1 text-[11px] font-bold rounded-md bg-secondary text-white transition-all cursor-pointer';
        const inactiveCls = 'px-2.5 py-1 text-[11px] font-bold rounded-md text-on-surface-variant hover:text-on-surface transition-all cursor-pointer';
        ['all', 'aberta', 'concluida'].forEach(st => {
            const btn = document.getElementById(`btn-bairros-${st}`);
            if (btn) btn.className = this.bairrosStatusFilter === st ? activeCls : inactiveCls;
        });
        this.renderBairrosChart();
    }

    async carregarBairrosGeoJson() {
        if (this.bairrosGeoJson) return this.bairrosGeoJson;
        try {
            const resp = await fetch('data/bairros_regionais.geojson');
            if (resp.ok) {
                this.bairrosGeoJson = await resp.json();
                console.log(`✅ [RelatorioController] ${this.bairrosGeoJson.features?.length || 0} bairros regionais carregados.`);
            }
        } catch (e) {
            console.warn('⚠️ [RelatorioController] Falha ao carregar bairros_regionais.geojson:', e);
        }
        return this.bairrosGeoJson;
    }

    pointInRing(lon, lat, ring) {
        let inside = false;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
            const xi = ring[i][0], yi = ring[i][1];
            const xj = ring[j][0], yj = ring[j][1];
            const intersect = ((yi > lat) !== (yj > lat)) &&
                (lon < (xj - xi) * (lat - yi) / ((yj - yi) || 1e-12) + xi);
            if (intersect) inside = !inside;
        }
        return inside;
    }

    findBairroByCoords(lat, lng) {
        if (!this.bairrosGeoJson || !Array.isArray(this.bairrosGeoJson.features)) return null;
        for (const feat of this.bairrosGeoJson.features) {
            const geom = feat.geometry;
            if (!geom) continue;
            let matched = false;
            if (geom.type === 'Polygon' && Array.isArray(geom.coordinates) && geom.coordinates[0]) {
                matched = this.pointInRing(lng, lat, geom.coordinates[0]);
            } else if (geom.type === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
                matched = geom.coordinates.some(poly => poly[0] && this.pointInRing(lng, lat, poly[0]));
            }
            if (matched) {
                const props = feat.properties || {};
                const rawName = (props.STRING || props.nome || '').trim();
                if (!rawName) return null;
                // Converte "BRASILIA (JD)" -> "JD BRASILIA"
                const parenMatch = rawName.match(/^(.+?)\s*\(([^)]+)\)$/);
                if (parenMatch) {
                    return `${parenMatch[2].trim()} ${parenMatch[1].trim()}`;
                }
                return rawName;
            }
        }
        return null;
    }

    parseLatLngFromItem(item) {
        const tryParse = (val) => {
            if (!val) return null;
            if (typeof val === 'object' && val.lat != null && val.lng != null) {
                const la = Number(val.lat), ln = Number(val.lng);
                if (!isNaN(la) && !isNaN(ln) && la !== 0 && ln !== 0) return { lat: la, lng: ln };
            }
            if (typeof val === 'string') {
                const m = val.match(/(-?\d{1,2}\.\d+)\s*[,;\s]\s*(-?\d{1,3}\.\d+)/);
                if (m) {
                    const la = Number(m[1]), ln = Number(m[2]);
                    if (!isNaN(la) && !isNaN(ln) && Math.abs(la) <= 90 && Math.abs(ln) <= 180) {
                        return { lat: la, lng: ln };
                    }
                }
            }
            return null;
        };

        const candidatos = [
            item.lat != null && item.lng != null ? { lat: item.lat, lng: item.lng } : null,
            item.coordenadaReparo,
            item.coordenadaInicial,
            item.coordenadas,
            Array.isArray(item.pontos) && item.pontos[0] ? (item.pontos[0].coordenadaFinal || item.pontos[0].coordenadaInicial) : null,
            item.rawRow ? (item.rawRow.coordenada_reparo || item.rawRow.coordenada_inicial || item.rawRow.coordenadas) : null
        ];

        for (const c of candidatos) {
            const parsed = tryParse(c);
            if (parsed) return parsed;
        }
        return null;
    }

    extractBairroRegional(item) {
        // 1. Cruzamento exato por coordenada com os polígonos dos bairros regionais
        if (this.bairrosGeoJson) {
            const coords = this.parseLatLngFromItem(item);
            if (coords) {
                const bairroGeo = this.findBairroByCoords(coords.lat, coords.lng);
                if (bairroGeo) return bairroGeo;
            }
        }
        const rawBairro = (item.bairro || (item.rawRow && item.rawRow.bairro) || '').trim();
        const pontoEnd = (Array.isArray(item.pontos) && item.pontos[0]) ? (item.pontos[0].enderecoInicial || item.pontos[0].enderecoFinal || '') : '';
        const endereco = (item.endereco || pontoEnd || (item.rawRow && item.rawRow.endereco) || '').trim();
        const referencia = (item.referencia || (item.rawRow && item.rawRow.referencia) || '').trim();
        const pracaNome = (item.pracaNome || (item.rawRow && item.rawRow.praca_nome) || '').trim();
        const textoCompleto = `${rawBairro} | ${endereco} | ${referencia} | ${pracaNome}`;

        const limparNome = (nome) => {
            return nome
                .replace(/\b\d{5}-?\d{3}\b/g, '')
                .replace(/\s*[-–,]\s*(SP|MG|RJ|PR|SC|RS|BA|GO|DF|ES|PE|CE|PA|MA|MT|MS|PB|RN|AL|PI|SE|TO|RO|AC|AP|RR)\b.*$/i, '')
                .replace(/\s+/g, ' ')
                .trim();
        };

        const isGenerico = (b) => {
            const norm = b.toLowerCase();
            return !norm || norm === 'centro' || norm === 'zona rural' || norm === 'não informado' || norm === 'nao informado';
        };

        // Prioriza nomes regionais explícitos no endereço/referência quando o bairro veio genérico (ex: "Centro" do Google)
        const regionalRegex = /\b((?:Vila|Jardim|Jd\.?|Parque|Pq\.?|Conjunto|Conj\.?|Residencial|Res\.?|Loteamento|Lot\.?|Distrito|Núcleo|Nucleo|Bairro|Chácara|Chacara|Recanto|Portal|Alto|Morada|Cidade)\s+[A-ZÀ-Úa-zà-ú0-9]+(?:\s+[A-ZÀ-Úa-zà-ú0-9]+){0,3})/i;
        if (isGenerico(rawBairro)) {
            const matchRef = `${endereco} ${referencia} ${pracaNome}`.match(regionalRegex);
            if (matchRef && matchRef[1]) {
                return limparNome(matchRef[1]);
            }
        }

        if (rawBairro) {
            return limparNome(rawBairro);
        }

        // 1. Tenta extrair do padrão "Rua X, 123 - Bairro, Cidade"
        const matchHifen = endereco.match(/\s[-–]\s([^,-]+)(?:,|$)/);
        if (matchHifen && matchHifen[1]) {
            const candidato = limparNome(matchHifen[1]);
            if (candidato && !/^\d+$/.test(candidato)) return candidato;
        }

        // 2. Tenta extrair do padrão separado por vírgulas (ex: "Rua X, 123, Bairro, Cidade - UF")
        if (endereco.includes(',')) {
            const partes = endereco.split(',').map(p => limparNome(p)).filter(Boolean);
            // Ignora a primeira parte (logradouro) e números puros; pega o primeiro candidato plausível de bairro
            for (let i = 1; i < partes.length; i++) {
                const p = partes[i];
                if (!/^\d+[a-zA-Z]?$/.test(p) && !/^(SP|MG|RJ|PR|SC|RS|Brasil)$/i.test(p) && p.length > 2) {
                    return p;
                }
            }
        }

        const matchTexto = textoCompleto.match(regionalRegex);
        if (matchTexto && matchTexto[1]) {
            return limparNome(matchTexto[1]);
        }

        if (pracaNome) {
            return limparNome(pracaNome);
        }

        return 'Não informado';
    }

    renderCharts() {
        if (typeof Chart === 'undefined') return;

        // 1. Chart Status OS (Doughnut)
        const ctxStatus = document.getElementById('chart-status');
        if (ctxStatus) {
            const statusCounts = {
                'Em Aberto': 0,
                'Em Andamento': 0,
                'Concluída': 0,
                'Pendente': 0,
                'Cancelada': 0,
                'Rejeitada': 0
            };

            this.filteredList.forEach(item => {
                const label = item.statusBadgeLabel || 'Outro';
                if (statusCounts[label] !== undefined) statusCounts[label]++;
                else if (item.normalizedStatus === 'aberto') statusCounts['Em Aberto']++;
                else if (item.normalizedStatus === 'em_andamento') statusCounts['Em Andamento']++;
                else if (item.normalizedStatus === 'concluida') statusCounts['Concluída']++;
                else if (item.normalizedStatus === 'pendente') statusCounts['Pendente']++;
                else if (item.normalizedStatus === 'cancelada') statusCounts['Cancelada']++;
                else if (item.normalizedStatus === 'rejeitada') statusCounts['Rejeitada']++;
            });

            if (this.charts.statusChart) this.charts.statusChart.destroy();
            this.charts.statusChart = new Chart(ctxStatus, {
                type: 'doughnut',
                data: {
                    labels: Object.keys(statusCounts),
                    datasets: [{
                        data: Object.values(statusCounts),
                        backgroundColor: ['#ef4444', '#f59e0b', '#10b981', '#64748b', '#94a3b8', '#e11d48'],
                        borderWidth: 2,
                        borderColor: '#ffffff'
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: {
                        legend: { position: 'bottom', labels: { boxWidth: 12, font: { family: 'Inter', size: 12 } } }
                    },
                    cutout: '65%'
                }
            });
        }

        // 2. Chart Problemas OS (Bar)
        const ctxProblem = document.getElementById('chart-problemas');
        if (ctxProblem) {
            const problemCounts = {
                'Lâmpada Queimada': 0,
                'Acesa Dia': 0,
                'Lâmpada Quebrada': 0,
                'Outro': 0
            };

            this.filteredList.forEach(item => {
                const val = item.problemSelectValue;
                if (val === 'lampada-queimada') problemCounts['Lâmpada Queimada']++;
                else if (val === 'acesa-dia') problemCounts['Acesa Dia']++;
                else if (val === 'lampada-quebrada') problemCounts['Lâmpada Quebrada']++;
                else problemCounts['Outro']++;
            });

            if (this.charts.problemChart) this.charts.problemChart.destroy();
            this.charts.problemChart = new Chart(ctxProblem, {
                type: 'bar',
                data: {
                    labels: Object.keys(problemCounts),
                    datasets: [{
                        label: 'Quantidade de Chamados',
                        data: Object.values(problemCounts),
                        backgroundColor: ['#f59e0b', '#3b82f6', '#ea580c', '#64748b'],
                        borderRadius: 8
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: { legend: { display: false } },
                    scales: {
                        y: { beginAtZero: true, ticks: { precision: 0 } },
                        x: { grid: { display: false } }
                    }
                }
            });
        }

        // 3. Chart Evolução Temporal (Line)
        this.renderTimelineChart();

        // 4. Chart Praça vs Viária (Pie)
        const ctxTipo = document.getElementById('chart-tipo-iluminacao');
        if (ctxTipo) {
            let pracaCount = 0;
            let viariaCount = 0;

            this.filteredList.forEach(item => {
                const prot = String(item.protocolo || '').toUpperCase();
                if (prot.startsWith('P') || item.isPraca) pracaCount++;
                else viariaCount++;
            });

            if (this.charts.tipoChart) this.charts.tipoChart.destroy();
            this.charts.tipoChart = new Chart(ctxTipo, {
                type: 'pie',
                data: {
                    labels: ['Iluminação de Praças (P)', 'Iluminação Viária (I)'],
                    datasets: [{
                        data: [pracaCount, viariaCount],
                        backgroundColor: ['#059669', '#0284c7'],
                        borderWidth: 2
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { family: 'Inter', size: 12 } } } }
                }
            });
        }

        // 5. Chart Top 10 Bairros / Regiões (Horizontal Bar)
        this.renderBairrosChart();

        // 6. Chart Distribuição de SLA (Histograma)
        this.renderSLAChart();

        // 7. Chart Pareto de Materiais Mais Utilizados (Top 10)
        this.renderParetoMateriaisChart();
    }

    renderTimelineChart() {
        const ctxTimeline = document.getElementById('chart-timeline');
        if (!ctxTimeline) return;
        const dateMap = {};

        const getFormatInfo = (d) => {
            if (!d) return null;
            const dateObj = (d instanceof Date) ? d : new Date(d);
            if (isNaN(dateObj.getTime())) return null;

            if (this.timelineGranularity === 'week') {
                const dayOfWeek = dateObj.getDay();
                const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
                const monday = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate() + diffToMonday);
                const y = monday.getFullYear();
                const m = String(monday.getMonth() + 1).padStart(2, '0');
                const day = String(monday.getDate()).padStart(2, '0');
                return {
                    isoKey: `${y}-${m}-${day}`,
                    label: `Sem ${day}/${m}`
                };
            }

            const y = dateObj.getFullYear();
            const m = String(dateObj.getMonth() + 1).padStart(2, '0');
            const day = String(dateObj.getDate()).padStart(2, '0');
            return {
                isoKey: `${y}-${m}-${day}`,
                label: `${day}/${m}`
            };
        };

        this.filteredList.forEach(item => {
            if (item.dataAbertura) {
                const infoAbertura = getFormatInfo(item.dataAbertura);
                if (infoAbertura) {
                    if (!dateMap[infoAbertura.isoKey]) {
                        dateMap[infoAbertura.isoKey] = { label: infoAbertura.label, abertas: 0, concluidas: 0 };
                    }
                    dateMap[infoAbertura.isoKey].abertas++;
                }
            }

            if (item.normalizedStatus === 'concluida') {
                const dateConc = item.dataConclusao || item.dataAbertura;
                if (dateConc) {
                    const infoConclusao = getFormatInfo(dateConc);
                    if (infoConclusao) {
                        if (!dateMap[infoConclusao.isoKey]) {
                            dateMap[infoConclusao.isoKey] = { label: infoConclusao.label, abertas: 0, concluidas: 0 };
                        }
                        dateMap[infoConclusao.isoKey].concluidas++;
                    }
                }
            }
        });

        const sortedIsoKeys = Object.keys(dateMap).sort();
        const recentKeys = sortedIsoKeys.slice(-10);

        const sortedLabels = recentKeys.map(k => dateMap[k].label);
        const abertasData = recentKeys.map(k => dateMap[k].abertas);
        const concluidasData = recentKeys.map(k => dateMap[k].concluidas);

        if (this.charts.timelineChart) this.charts.timelineChart.destroy();
        this.charts.timelineChart = new Chart(ctxTimeline, {
            type: 'line',
            data: {
                labels: sortedLabels.length > 0 ? sortedLabels : ['Sem Dados'],
                datasets: [
                    {
                        label: 'Abertas / Registradas',
                        data: abertasData.length > 0 ? abertasData : [0],
                        borderColor: '#00246a',
                        backgroundColor: 'rgba(0, 36, 106, 0.12)',
                        fill: true,
                        tension: 0.35
                    },
                    {
                        label: 'Concluídas',
                        data: concluidasData.length > 0 ? concluidasData : [0],
                        borderColor: '#059669',
                        backgroundColor: 'rgba(5, 150, 105, 0.1)',
                        fill: true,
                        tension: 0.35
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { position: 'bottom' } },
                scales: {
                    y: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: '#e2e8f0' } },
                    x: { grid: { display: false } }
                }
            }
        });
    }

    renderBairrosChart() {
        const ctxBairros = document.getElementById('chart-bairros');
        if (!ctxBairros) return;

        const bairroCounts = {};
        this.filteredList.forEach(item => {
            const bairro = this.extractBairroRegional(item);
            if (!bairroCounts[bairro]) {
                bairroCounts[bairro] = { total: 0, concluidas: 0, encerradasOutros: 0 };
            }
            bairroCounts[bairro].total++;
            if (item.normalizedStatus === 'concluida') {
                bairroCounts[bairro].concluidas++;
            } else if (item.normalizedStatus === 'rejeitada' || item.normalizedStatus === 'cancelada') {
                bairroCounts[bairro].encerradasOutros++;
            }
        });

        const sortedBairros = Object.entries(bairroCounts)
            .sort((a, b) => b[1].total - a[1].total)
            .slice(0, 10);

        if (this.charts.bairrosChart) this.charts.bairrosChart.destroy();
        this.charts.bairrosChart = new Chart(ctxBairros, {
            type: 'bar',
            data: {
                labels: sortedBairros.length > 0 ? sortedBairros.map(x => x[0]) : ['Sem Dados'],
                datasets: [
                    {
                        label: 'Concluídas',
                        data: sortedBairros.length > 0 ? sortedBairros.map(x => x[1].concluidas) : [0],
                        backgroundColor: '#059669',
                        borderRadius: 4,
                        barPercentage: 0.55,
                        stack: 'fechadas',
                        grouped: false,
                        order: 1
                    },
                    {
                        label: 'Rejeitadas / Canceladas',
                        data: sortedBairros.length > 0 ? sortedBairros.map(x => x[1].encerradasOutros) : [0],
                        backgroundColor: '#f59e0b',
                        borderRadius: 4,
                        barPercentage: 0.55,
                        stack: 'fechadas',
                        grouped: false,
                        order: 1
                    },
                    {
                        label: 'Total de OS',
                        data: sortedBairros.length > 0 ? sortedBairros.map(x => x[1].total) : [0],
                        backgroundColor: 'rgba(0, 36, 106, 0.2)',
                        borderColor: '#00246a',
                        borderWidth: 1.5,
                        borderRadius: 6,
                        barPercentage: 0.85,
                        stack: 'total',
                        grouped: false,
                        order: 2
                    }
                ]
            },
            options: {
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { position: 'bottom', labels: { boxWidth: 12, font: { family: 'Inter', size: 12 } } }
                },
                scales: {
                    x: { stacked: true, beginAtZero: true, ticks: { precision: 0 }, grid: { color: '#e2e8f0' } },
                    y: { stacked: true, grid: { display: false }, ticks: { font: { family: 'Inter', size: 11, weight: '600' } } }
                }
            }
        });
    }

    renderSLAChart() {
        const ctxSla = document.getElementById('chart-sla');
        if (!ctxSla) return;

        const buckets = {
            ate24: 0,
            de24a48: 0,
            de48a72: 0,
            acima72: 0
        };

        this.filteredList.forEach(item => {
            if (item.normalizedStatus !== 'concluida') return;
            if (!item.dataAbertura || !item.dataConclusao) return;

            const inicio = new Date(item.dataAbertura).getTime();
            const fim = new Date(item.dataConclusao).getTime();
            if (isNaN(inicio) || isNaN(fim) || fim < inicio) return;

            const diffHoras = (fim - inicio) / (1000 * 60 * 60);
            if (diffHoras <= 24) buckets.ate24++;
            else if (diffHoras <= 48) buckets.de24a48++;
            else if (diffHoras <= 72) buckets.de48a72++;
            else buckets.acima72++;
        });

        const totalConcluidas = buckets.ate24 + buckets.de24a48 + buckets.de48a72 + buckets.acima72;

        if (this.charts.slaChart) this.charts.slaChart.destroy();
        this.charts.slaChart = new Chart(ctxSla, {
            type: 'bar',
            data: {
                labels: ['Até 24h', '24h – 48h', '48h – 72h', '> 72h'],
                datasets: [{
                    label: 'OS Concluídas',
                    data: [buckets.ate24, buckets.de24a48, buckets.de48a72, buckets.acima72],
                    backgroundColor: ['#059669', '#2563eb', '#f59e0b', '#dc2626'],
                    borderRadius: 6
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        callbacks: {
                            label: (ctx) => {
                                const val = ctx.parsed.y || 0;
                                const pct = totalConcluidas > 0 ? ((val / totalConcluidas) * 100).toFixed(1) : '0.0';
                                return ` ${val} OS (${pct}%)`;
                            }
                        }
                    }
                },
                scales: {
                    y: { beginAtZero: true, ticks: { precision: 0 }, grid: { color: '#e2e8f0' } },
                    x: { grid: { display: false }, ticks: { font: { family: 'Inter', size: 11, weight: '600' } } }
                }
            }
        });
    }

    renderParetoMateriaisChart() {
        const ctxPareto = document.getElementById('chart-pareto-materiais');
        if (!ctxPareto) return;

        const matCounts = {};
        const addMaterial = (mItem) => {
            if (!mItem) return;
            let rawNome = typeof mItem === 'string' ? mItem : (mItem.nome || mItem.descricao || mItem.material || '');
            let qtd = typeof mItem === 'object' ? (Number(mItem.qtd || mItem.quantidade) || 1) : 1;

            if (typeof mItem === 'string') {
                const matchX = rawNome.match(/\(x(\d+)\)/i);
                if (matchX) {
                    qtd = parseInt(matchX[1], 10) || 1;
                    rawNome = rawNome.replace(/\(x\d+\)/gi, '').trim();
                }
            }

            rawNome = String(rawNome || '').trim();
            if (!rawNome || rawNome === '---' || rawNome.toLowerCase() === 'nenhum') return;

            let nomeFinal = rawNome;
            if (typeof this.resolveMarcaEMaterial === 'function') {
                const resolved = this.resolveMarcaEMaterial(rawNome);
                if (resolved && resolved.desc) nomeFinal = resolved.desc;
            }
            if (nomeFinal.length > 38) nomeFinal = nomeFinal.substring(0, 35) + '...';

            matCounts[nomeFinal] = (matCounts[nomeFinal] || 0) + qtd;
        };

        this.filteredList.forEach(item => {
            if (Array.isArray(item.fechamentosList) && item.fechamentosList.length > 0) {
                item.fechamentosList.forEach(fech => {
                    if (Array.isArray(fech.materiais)) fech.materiais.forEach(addMaterial);
                });
            } else if (Array.isArray(item.materiais) && item.materiais.length > 0) {
                item.materiais.forEach(addMaterial);
            } else if (Array.isArray(item.materialsList) && item.materialsList.length > 0) {
                item.materialsList.forEach(addMaterial);
            } else if (item.materialUtilizado) {
                String(item.materialUtilizado).split('|').forEach(s => addMaterial(s.trim()));
            }
        });

        const sortedAll = Object.entries(matCounts).sort((a, b) => b[1] - a[1]);
        const totalGeral = sortedAll.reduce((acc, cur) => acc + cur[1], 0);
        const top10 = sortedAll.slice(0, 10);

        let acumulado = 0;
        const pctAcumulada = top10.map(([, qtd]) => {
            acumulado += qtd;
            return totalGeral > 0 ? Number(((acumulado / totalGeral) * 100).toFixed(1)) : 0;
        });

        if (this.charts.paretoMateriaisChart) this.charts.paretoMateriaisChart.destroy();
        this.charts.paretoMateriaisChart = new Chart(ctxPareto, {
            data: {
                labels: top10.length > 0 ? top10.map(x => x[0]) : ['Sem Dados'],
                datasets: [
                    {
                        type: 'line',
                        label: '% Acumulado',
                        data: top10.length > 0 ? pctAcumulada : [0],
                        borderColor: '#f59e0b',
                        backgroundColor: '#f59e0b',
                        borderWidth: 2.5,
                        tension: 0.25,
                        yAxisID: 'y1',
                        order: 1
                    },
                    {
                        type: 'bar',
                        label: 'Quantidade',
                        data: top10.length > 0 ? top10.map(x => x[1]) : [0],
                        backgroundColor: '#00246a',
                        borderRadius: 6,
                        yAxisID: 'y',
                        order: 2
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { position: 'bottom', labels: { boxWidth: 12, font: { family: 'Inter', size: 12 } } }
                },
                scales: {
                    y: {
                        beginAtZero: true,
                        position: 'left',
                        ticks: { precision: 0 },
                        grid: { color: '#e2e8f0' }
                    },
                    y1: {
                        beginAtZero: true,
                        max: 100,
                        position: 'right',
                        grid: { drawOnChartArea: false },
                        ticks: { callback: (v) => `${v}%` }
                    },
                    x: {
                        grid: { display: false },
                        ticks: { font: { family: 'Inter', size: 10, weight: '600' } }
                    }
                }
            }
        });
    }

    // =========================================================================
    // CÁLCULO E RENDERIZAÇÃO DA MEDIÇÃO MENSAL DINÂMICA
    // =========================================================================

    // =========================================================================
    // CÁLCULO E RENDERIZAÇÃO DA MEDIÇÃO MENSAL DINÂMICA
    // =========================================================================

    getMedicaoPeriodDates(selectedMonthStr) {
        let targetY, targetM;

        if (selectedMonthStr && selectedMonthStr.includes('-')) {
            const parts = selectedMonthStr.split('-').map(Number);
            targetY = parts[0];
            targetM = parts[1]; // 1..12
        } else {
            const now = new Date();
            targetY = now.getFullYear();
            targetM = now.getMonth() + 1; // 1..12
        }

        // Recuperar parâmetros configuráveis da janela de medição (padrão: 21 a 20)
        let janelaConfig = { diaInicio: 21, diaFim: 20, mesmoMes: false };
        try {
            if (window.MedicaoService && typeof window.MedicaoService.carregarJanelaMedicaoConfig === 'function') {
                janelaConfig = window.MedicaoService.carregarJanelaMedicaoConfig();
            } else {
                const saved = localStorage.getItem('sistema_os_janela_medicao_config');
                if (saved) {
                    const parsed = JSON.parse(saved);
                    if (parsed && parsed.diaInicio && parsed.diaFim) {
                        janelaConfig = parsed;
                    }
                }
            }
        } catch (e) {
            console.warn('⚠️ [RelatorioController] Falha ao ler janela de medição:', e);
        }

        const dInicio = parseInt(janelaConfig.diaInicio, 10) || 21;
        const dFim = parseInt(janelaConfig.diaFim, 10) || 20;
        const mesmoMes = Boolean(janelaConfig.mesmoMes);

        let startDate, endDate;
        if (mesmoMes) {
            startDate = new Date(targetY, targetM - 1, dInicio, 0, 0, 0, 0);
            endDate = new Date(targetY, targetM - 1, dFim, 23, 59, 59, 999);
        } else {
            // Mês anterior até mês selecionado
            startDate = new Date(targetY, targetM - 2, dInicio, 0, 0, 0, 0);
            endDate = new Date(targetY, targetM - 1, dFim, 23, 59, 59, 999);
        }

        const formatBR = (d) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;

        return {
            startDate,
            endDate,
            periodLabelBR: `${formatBR(startDate)} a ${formatBR(endDate)}`
        };
    }

    async carregarMateriaisContrato() {
        if (this.materiaisContratoCache && this.materiaisContratoCache.length > 0) return this.materiaisContratoCache;
        try {
            const client = window.supabaseClient || (typeof obterSupabaseClient === 'function' ? obterSupabaseClient() : null);
            if (client) {
                const { data, error } = await client.from('materiais_contrato').select('*');
                if (!error && Array.isArray(data) && data.length > 0) {
                    this.materiaisContratoCache = data;
                    try { localStorage.setItem('os_cached_materiais_raw', JSON.stringify(data)); } catch(e){}
                    console.log(`✅ [RelatorioController] ${data.length} materiais do contrato carregados do Supabase.`);
                    return data;
                }
            }
        } catch (e) {
            console.warn('⚠️ [RelatorioController] Falha ao carregar materiais_contrato do Supabase:', e);
        }

        try {
            const cached = localStorage.getItem('os_cached_materiais_raw');
            if (cached) {
                const parsed = JSON.parse(cached);
                if (Array.isArray(parsed) && parsed.length > 0) {
                    this.materiaisContratoCache = parsed;
                    return parsed;
                }
            }
        } catch(e) {}

        this.materiaisContratoCache = [];
        return [];
    }

    normalizarTexto(str) {
        if (!str) return '';
        return String(str)
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .trim();
    }

    resolveMarcaEMaterial(rawNome, defaultUnidade = 'UN') {
        if (!rawNome) return { marca: 'PRÓPRIO', desc: '', unidade: defaultUnidade, valorUnitario: 0, valorUnitarioBdi: 0 };

        if (typeof rawNome === 'object') {
            const extracted = (rawNome.nome || rawNome.descricao || rawNome.material || rawNome.material_nome || '');
            rawNome = extracted ? String(extracted) : JSON.stringify(rawNome);
        } else {
            rawNome = String(rawNome);
        }

        let nomeClean = rawNome.replace(/\(x\d+\)/i, '').trim();
        if (!nomeClean) return { marca: 'PRÓPRIO', desc: rawNome, unidade: defaultUnidade, valorUnitario: 0, valorUnitarioBdi: 0 };

        // Remover aspas externas e sufixos de unidade como (UN), (M), (H) etc.
        nomeClean = nomeClean.replace(/^["'\s]+|["'\s]+$/g, '').trim();
        nomeClean = nomeClean.replace(/\s*\((UN|M|H|KG|PC|PÇ|CJ|JG)\)$/i, '').trim();

        const cleanNormUpper = nomeClean.toUpperCase();
        // Se for exatamente mão de obra de eletricista (ex: "ELETRICISTA COM ENCARGOS COMPLEMENTARES", "HORA DE ELETRICISTA", etc.)
        // e NÃO for serviço viário padrão ("Serviço de manutenção em iluminação pública viaria... incluindo eletricista...")
        const isServicoViario = cleanNormUpper.includes('SERVICO') || cleanNormUpper.includes('SERVIÇO') || cleanNormUpper.includes('PONTO DE REPARO') || cleanNormUpper.includes('PONTO DE TROCA');
        if (cleanNormUpper.includes('ELETRICISTA') && !isServicoViario) {
            let precoUnit = 0;
            let precoBdi = 0;
            if (this.materiaisContratoCache && this.materiaisContratoCache.length > 0) {
                const rowEl = this.materiaisContratoCache.find(r => {
                    const desc = (r['Material/Serviço'] || r.descricao || r.material || '').toUpperCase();
                    return desc.includes('ELETRICISTA COM ENCARGOS');
                }) || this.materiaisContratoCache.find(r => {
                    const desc = (r['Material/Serviço'] || r.descricao || r.material || '').toUpperCase();
                    return desc.includes('ELETRICISTA') && !desc.includes('SERVIÇO') && !desc.includes('SERVICO');
                });
                if (rowEl) {
                    precoUnit = Number(rowEl.valor_unitario) || 0;
                    precoBdi = Number(rowEl.valor_unitario_bdi) || 0;
                }
            }
            return {
                marca: 'MÃO DE OBRA',
                desc: 'ELETRICISTA COM ENCARGOS COMPLEMENTARES',
                unidade: 'H',
                valorUnitario: precoUnit,
                valorUnitarioBdi: precoBdi
            };
        }

        const cleanNorm = this.normalizarTexto(nomeClean);

        // 1. Tentar casar no cache da tabela materiais_contrato (sem distinção de acentos)
        if (this.materiaisContratoCache && this.materiaisContratoCache.length > 0) {
            for (const row of this.materiaisContratoCache) {
                const dbMarca = (row.Marca || row.marca || row.Fabricante || row.fabricante || '').trim();
                const dbDesc = (row['Material/Serviço'] || row.Material || row.Serviço || row.descricao || row.nome || row.material || row.item || row['material_servico'] || row['material/servico'] || '').trim();
                const dbUnid = (row['Unidade de Medida'] || row.Unidade || row.unidade || row.und || row['unidade_de_medida'] || '').trim();
                const dbValUnit = Number(row.valor_unitario || row.ValorUnitario || row.valor_unit || 0);
                const dbValBdi = Number(row.valor_unitario_bdi || row.ValorUnitarioBdi || row.valor_bdi || 0);

                if (dbDesc) {
                    const dbDescNorm = this.normalizarTexto(dbDesc);
                    if (cleanNorm === dbDescNorm || cleanNorm.includes(dbDescNorm) || dbDescNorm.includes(cleanNorm)) {
                        return {
                            marca: dbMarca || 'PRÓPRIO',
                            desc: dbDesc,
                            unidade: dbUnid || defaultUnidade,
                            valorUnitario: dbValUnit,
                            valorUnitarioBdi: dbValBdi
                        };
                    }
                }
            }
        }

        // 2. Fallback: se o nome estiver formatado como "MARCA - DESCRICAO"
        if (nomeClean.includes(' - ')) {
            const parts = nomeClean.split(' - ');
            const candidateMarca = parts[0].trim();
            const candidateDesc = parts.slice(1).join(' - ').trim();

            const nonBrandNouns = [
                'RELÉ', 'RELE', 'LUMINÁRIA', 'LUMINARIA', 'CONECTOR', 'PLACA', 'PLAQUETA',
                'CABO', 'POSTE', 'REATOR', 'CHAVE', 'DISJUNTOR', 'FITA', 'BRAÇO', 'BRACO',
                'PARAFUSO', 'TAMPA', 'CAIXA', 'ISOLADOR', 'LÂMPADA', 'LAMPADA', 'SERVIÇO',
                'SERVICO', 'FORNECIMENTO', 'INSTALAÇÃO', 'INSTALACAO', 'REFLETOR'
            ];

            const startsWithNoun = nonBrandNouns.some(noun => candidateMarca.toUpperCase().startsWith(noun));

            if (candidateMarca && candidateDesc && !startsWithNoun) {
                return {
                    marca: candidateMarca,
                    desc: candidateDesc,
                    unidade: defaultUnidade,
                    valorUnitario: 0,
                    valorUnitarioBdi: 0
                };
            }
        }

        return {
            marca: 'PRÓPRIO',
            desc: nomeClean,
            unidade: defaultUnidade,
            valorUnitario: 0,
            valorUnitarioBdi: 0
        };
    }

    calcularMedicaoMensal() {
        const { selectedMonth, status } = this.medicaoFilters;
        const { startDate, endDate, periodLabelBR } = this.getMedicaoPeriodDates(selectedMonth);

        // 1. Filtrar lista de chamados conforme o período de medição (dia 21 do mês anterior ao dia 20 do mês atual) e status
        const listToMeasure = this.chamadosList.filter(item => {
            if (status === 'concluida' && item.normalizedStatus !== 'concluida') {
                return false;
            }

            const refDate = item.dataConclusao || item.dataAbertura;
            if (!refDate) return false;

            const t = refDate.getTime();
            return t >= startDate.getTime() && t <= endDate.getTime();
        });

        // 2. Agregação dos Materiais e Horas de Eletricista (materiais_contrato)
        const materiaisMap = {};
        const countOSsComMaterial = new Set();
        let totalHorasEletricista = 0;
        let totalValorSemBdi = 0;
        let totalValorComBdi = 0;

        const registrarMaterial = (rawNome, qtd, protocolo, defaultUnidade = 'UN', categoria = 'Material Aplicado') => {
            if (!rawNome) return;

            const { marca, desc, unidade, valorUnitario, valorUnitarioBdi } = this.resolveMarcaEMaterial(rawNome, defaultUnidade);
            const finalUnidade = defaultUnidade !== 'UN' ? defaultUnidade : unidade;
            const key = `${marca.toUpperCase()}||${desc.toUpperCase()}`;

            if (!materiaisMap[key]) {
                materiaisMap[key] = {
                    marca: marca,
                    descricao: desc,
                    unidade: finalUnidade,
                    quantidadeTotal: 0,
                    valorUnitario: Number(valorUnitario) || 0,
                    valorUnitarioBdi: Number(valorUnitarioBdi) || 0,
                    valorTotalSemBdi: 0,
                    valorTotalComBdi: 0,
                    qtdOSsSet: new Set(),
                    protocolosSet: new Set(),
                    categoria: categoria
                };
            }

            const numQtd = Number(qtd) || 1;
            materiaisMap[key].quantidadeTotal += numQtd;
            materiaisMap[key].valorTotalSemBdi = materiaisMap[key].quantidadeTotal * materiaisMap[key].valorUnitario;
            materiaisMap[key].valorTotalComBdi = materiaisMap[key].quantidadeTotal * materiaisMap[key].valorUnitarioBdi;
            materiaisMap[key].qtdOSsSet.add(protocolo);
            materiaisMap[key].protocolosSet.add(protocolo);
            countOSsComMaterial.add(protocolo);
        };

        listToMeasure.forEach(item => {
            const prot = item.protocolo || 'OS-SEM-PROT';

            // A) MATERIAIS FÍSICOS UTILIZADOS NA OS (VIÁRIA E PRAÇA CONSOLIDADOS DE TODOS OS FECHAMENTOS)
            const rawMats = (item.materiaisConsolidados && Array.isArray(item.materiaisConsolidados) && item.materiaisConsolidados.length > 0)
                ? item.materiaisConsolidados
                : (item.materialsList || []);
            rawMats.forEach(matItem => {
                if (!matItem) return;
                let matStr = '';
                let qty = 1;

                if (typeof matItem === 'string') {
                    matStr = matItem;
                    const matchX = matStr.match(/\(x(\d+)\)/i);
                    if (matchX) {
                        qty = parseInt(matchX[1], 10) || 1;
                    } else {
                        const matchStartNum = matStr.match(/^(\d+)\s*x?\s+(.*)/i);
                        if (matchStartNum) {
                            qty = parseInt(matchStartNum[1], 10) || 1;
                            matStr = matchStartNum[2];
                        }
                    }
                } else if (typeof matItem === 'object') {
                    matStr = String(matItem.nome || matItem.descricao || matItem.material || matItem.material_nome || '').trim();
                    qty = Number(matItem.qtd || matItem.quantidade || matItem.qtd_usada) || 1;
                } else {
                    matStr = String(matItem).trim();
                }

                if (matStr) {
                    registrarMaterial(matStr, qty, prot, 'UN', 'Material de Aplicação');
                }
            });

            // B) SESSÕES DE PRAÇA PÚBLICA -> HORA DE ELETRICISTA (materiais_contrato)
            const isPraca = Boolean(item.isPraca || (prot.startsWith('P') && !prot.startsWith('IP')));
            const sessoes = isPraca ? (item.sessoesList || []) : [];
            sessoes.forEach(sess => {
                if (sess.desconsiderada) return;
                let durMin = sess.duracao_minutos;
                if ((durMin === null || durMin === undefined || isNaN(durMin)) && sess.inicio && sess.fim) {
                    const dtInc = new Date(sess.inicio);
                    const dtFim = new Date(sess.fim);
                    if (!isNaN(dtInc.getTime()) && !isNaN(dtFim.getTime())) {
                        durMin = Math.max(1, Math.round((dtFim.getTime() - dtInc.getTime()) / 60000));
                    }
                }

                if (durMin && durMin > 0) {
                    const horasSessao = durMin / 60;
                    const numEletricistas = parseInt(sess.qtd_eletricistas, 10) || 1;
                    const totalHorasCalculadas = horasSessao * numEletricistas;

                    totalHorasEletricista += totalHorasCalculadas;

                    registrarMaterial(
                        'ELETRICISTA COM ENCARGOS COMPLEMENTARES (H)',
                        totalHorasCalculadas,
                        prot,
                        'H',
                        'Sessão de Praça (Mão de Obra)'
                    );
                }

                const sessoesMateriaisJaProcessados = (rawMats && rawMats.length > 0);
                if (!sessoesMateriaisJaProcessados && sess.materiais && Array.isArray(sess.materiais)) {
                    sess.materiais.forEach(sMat => {
                        let mStr = typeof sMat === 'string' ? sMat : (sMat.nome || sMat.descricao || sMat.material || '');
                        let mQtd = typeof sMat === 'object' ? (sMat.qtd || sMat.quantidade || 1) : 1;
                        if (typeof sMat === 'string') {
                            const matchX = mStr.match(/\((?:x\s*(\d+)|\s*(\d+)\s*x?)\)$/i);
                            if (matchX) {
                                mQtd = parseInt(matchX[1] || matchX[2], 10) || 1;
                                mStr = mStr.replace(/\((?:x\s*\d+|\s*\d+\s*x?)\)$/i, '').trim();
                            } else {
                                const matchStartNum = mStr.match(/^(\d+)\s*x?\s+(.*)/i);
                                if (matchStartNum) {
                                    mQtd = parseInt(matchStartNum[1], 10) || 1;
                                    mStr = matchStartNum[2].trim();
                                }
                            }
                        }
                        registrarMaterial(mStr, mQtd, prot, 'UN', 'Material em Sessão Praça');
                    });
                }
            });
        });

        const arrayMateriais = Object.values(materiaisMap).sort((a, b) => b.quantidadeTotal - a.quantidadeTotal);

        totalValorSemBdi = arrayMateriais.reduce((acc, m) => acc + (m.valorTotalSemBdi || 0), 0);
        totalValorComBdi = arrayMateriais.reduce((acc, m) => acc + (m.valorTotalComBdi || 0), 0);

        return {
            items: arrayMateriais,
            totalOSsMedidas: countOSsComMaterial.size,
            totalHorasEletricista: totalHorasEletricista.toFixed(2),
            totalItensDiferentes: arrayMateriais.length,
            totalValorSemBdi: totalValorSemBdi,
            totalValorComBdi: totalValorComBdi,
            periodLabelBR: periodLabelBR
        };
    }

    renderMedicaoMensal() {
        const tbody = document.getElementById('medicao-tbody');
        const emptyState = document.getElementById('medicao-empty-state');
        if (!tbody) return;

        const medicaoData = this.calcularMedicaoMensal();

        // Atualizar Badge visual do período ativo de medição
        const badgePeriodo = document.getElementById('medicao-periodo-badge');
        if (badgePeriodo && medicaoData.periodLabelBR) {
            badgePeriodo.textContent = `Período: ${medicaoData.periodLabelBR}`;
        }

        // Atualiza KPIs da aba de medição
        const elTotalItens = document.getElementById('kpi-medicao-itens');
        const elTotalHoras = document.getElementById('kpi-medicao-horas');
        const elTotalOSs = document.getElementById('kpi-medicao-oss');
        const elTiposItens = document.getElementById('kpi-medicao-tipos');
        const elValorBdi = document.getElementById('kpi-medicao-valor-bdi');
        const elValorSemBdi = document.getElementById('kpi-medicao-valor-sem-bdi');

        const formatCurrency = (val) => {
            return (Number(val) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
        };

        if (elTotalItens) {
            const somaQtds = medicaoData.items.reduce((acc, i) => acc + i.quantidadeTotal, 0);
            elTotalItens.textContent = somaQtds.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
        }
        if (elTotalHoras) elTotalHoras.innerHTML = `${medicaoData.totalHorasEletricista} <span class="text-body-lg font-body-lg">H</span>`;
        if (elTotalOSs) elTotalOSs.textContent = medicaoData.totalOSsMedidas.toLocaleString('pt-BR');
        if (elTiposItens) elTiposItens.textContent = medicaoData.totalItensDiferentes.toLocaleString('pt-BR');
        if (elValorBdi) elValorBdi.textContent = formatCurrency(medicaoData.totalValorComBdi);
        if (elValorSemBdi) elValorSemBdi.textContent = `s/ BDI: ${formatCurrency(medicaoData.totalValorSemBdi)}`;

        if (this.medicaoSubView === 'protocolo') {
            this.renderMedicaoPorProtocolo();
        }

        const descFilter = this.normalizarTexto(this.medicaoConsolidadoDescFilter);
        const protSearch = this.normalizarTexto(this.medicaoConsolidadoProtSearch);
        const protPrefix = (this.medicaoConsolidadoProtPrefix || '').toUpperCase();

        // Indicador visual na coluna de descrição
        const indDesc = document.getElementById('medicao-mat-desc-filter-indicator');
        if (indDesc) {
            if (descFilter) indDesc.classList.remove('hidden');
            else indDesc.classList.add('hidden');
        }

        // Indicador visual na coluna de protocolos
        const indProt = document.getElementById('medicao-mat-prot-filter-indicator');
        if (indProt) {
            if (protSearch || protPrefix) indProt.classList.remove('hidden');
            else indProt.classList.add('hidden');
        }

        const filteredItems = medicaoData.items.filter(item => {
            // Filtro por descrição do item (ou marca)
            if (descFilter) {
                const descNorm = this.normalizarTexto(item.descricao);
                const marcaNorm = this.normalizarTexto(item.marca);
                if (!descNorm.includes(descFilter) && !marcaNorm.includes(descFilter)) {
                    return false;
                }
            }

            // Filtro por prefixo de protocolo (Praça P / Viária I)
            if (protPrefix) {
                const hasMatchingPrefix = Array.from(item.protocolosSet).some(p => {
                    const pUpper = String(p || '').toUpperCase().trim();
                    return pUpper.startsWith(protPrefix);
                });
                if (!hasMatchingPrefix) return false;
            }

            // Filtro por busca textual de protocolo
            if (protSearch) {
                const hasMatchingProt = Array.from(item.protocolosSet).some(p => 
                    this.normalizarTexto(p).includes(protSearch)
                );
                if (!hasMatchingProt) return false;
            }

            return true;
        });

        this.medicaoConsolidadoFilteredItems = filteredItems;

        tbody.innerHTML = '';
        const tfoot = document.getElementById('medicao-tfoot');
        if (tfoot) tfoot.innerHTML = '';

        if (filteredItems.length === 0) {
            if (emptyState) emptyState.classList.remove('hidden');
            return;
        }

        if (emptyState) emptyState.classList.add('hidden');

        let somaFiltradaQtd = 0;
        let somaFiltradaSemBdi = 0;
        let somaFiltradaComBdi = 0;

        filteredItems.forEach(item => {
            const tr = document.createElement('tr');
            tr.className = 'border-b border-outline-variant/60 hover:bg-purple-50/50 transition-colors align-middle cursor-pointer group';
            tr.onclick = (e) => {
                if (!e.target.closest('button')) {
                    this.abrirModalDetalhesMedicao(item);
                }
            };

            const isHoras = item.unidade === 'H' || (item.descricao && item.descricao.toUpperCase().includes('ELETRICISTA'));
            const qtdFmt = isHoras ? item.quantidadeTotal.toFixed(2) : item.quantidadeTotal.toLocaleString('pt-BR');
            const unitSemBdiFmt = item.valorUnitario > 0 ? formatCurrency(item.valorUnitario) : '<span class="text-on-surface-variant/60">R$ 0,00</span>';
            const unitComBdiFmt = item.valorUnitarioBdi > 0 ? formatCurrency(item.valorUnitarioBdi) : '<span class="text-on-surface-variant/60">R$ 0,00</span>';
            const totalComBdiFmt = item.valorTotalComBdi > 0 ? formatCurrency(item.valorTotalComBdi) : '<span class="text-on-surface-variant/60">R$ 0,00</span>';

            somaFiltradaQtd += item.quantidadeTotal;
            somaFiltradaSemBdi += (item.valorTotalSemBdi || 0);
            somaFiltradaComBdi += (item.valorTotalComBdi || 0);

            let badgeCategory = 'bg-secondary-fixed text-on-secondary-fixed-variant border border-secondary/30';
            if (isHoras) badgeCategory = 'bg-purple-100 text-purple-900 border border-purple-300 font-bold';

            const protList = Array.from(item.protocolosSet).slice(0, 3).join(', ') + (item.protocolosSet.size > 3 ? ` ... (+${item.protocolosSet.size - 3})` : '');

            let itemDisplayHtml = '';
            if (isHoras) {
                itemDisplayHtml = `
                    <div class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs bg-amber-50 text-amber-950 border border-amber-300/80 shadow-2xs">
                        <span class="material-symbols-outlined text-amber-700 text-[16px] shrink-0">engineering</span>
                        <span class="font-semibold text-xs leading-tight">${item.descricao}</span>
                    </div>
                `;
            } else {
                const temMarca = Boolean(item.marca && item.marca !== 'PRÓPRIO');
                itemDisplayHtml = `
                    <div class="inline-flex ${temMarca ? 'items-start' : 'items-center'} gap-2 px-2.5 py-1.5 rounded-lg text-xs bg-surface-container-lowest text-on-surface border border-outline-variant/70 shadow-2xs group-hover:border-purple-300 transition-colors max-w-full">
                        <span class="material-symbols-outlined text-secondary text-[16px] shrink-0 ${temMarca ? 'mt-0.5' : ''}">inventory_2</span>
                        <div class="flex flex-col items-start min-w-0 flex-1">
                            ${temMarca ? `
                                <span class="text-[9.5px] font-mono font-bold px-1.5 py-0.5 bg-purple-100 text-purple-800 border border-purple-200 rounded tracking-wide shadow-2xs leading-none mb-1">
                                    ${item.marca}
                                </span>
                            ` : ''}
                            <span class="font-semibold text-xs leading-snug text-on-surface break-words">${item.descricao}</span>
                        </div>
                    </div>
                `;
            }

            tr.innerHTML = `
                <td class="py-3 px-4 align-middle">
                    ${itemDisplayHtml}
                </td>
                <td class="py-3 px-3 text-center font-bold text-xs uppercase whitespace-nowrap align-middle">
                    <span class="px-2 py-0.5 rounded ${isHoras ? 'bg-purple-100 text-purple-800' : 'bg-surface-container-low text-on-surface-variant'}">
                        ${item.unidade}
                    </span>
                </td>
                <td class="py-3 px-3 text-right font-mono font-bold text-xs ${isHoras ? 'text-purple-700' : 'text-secondary'} whitespace-nowrap align-middle">
                    ${qtdFmt}
                </td>
                <td class="py-3 px-3 text-right font-mono text-xs text-on-surface-variant whitespace-nowrap align-middle">
                    ${unitSemBdiFmt}
                </td>
                <td class="py-3 px-3 text-right font-mono font-bold text-xs text-purple-900 whitespace-nowrap align-middle">
                    ${unitComBdiFmt}
                </td>
                <td class="py-3 px-3 text-right font-mono font-bold text-xs text-emerald-700 whitespace-nowrap align-middle">
                    ${totalComBdiFmt}
                </td>
                <td class="py-3 px-3 text-center font-bold text-xs whitespace-nowrap align-middle">${item.qtdOSsSet.size} OS(s)</td>
                <td class="py-3 px-4 whitespace-nowrap align-middle">
                    <span class="px-2.5 py-1 rounded-full text-[11px] font-semibold inline-block ${badgeCategory}">
                        ${item.categoria}
                    </span>
                </td>
                <td class="py-3 px-4 text-xs font-mono text-on-surface-variant truncate max-w-[200px] align-middle" title="${Array.from(item.protocolosSet).join(', ')}">
                    ${protList}
                </td>
            `;

            tbody.appendChild(tr);
        });

        // Renderiza linha de totais no tfoot
        if (tfoot) {
            tfoot.innerHTML = `
                <tr class="text-on-surface bg-surface-container border-t-2 border-outline-variant">
                    <td class="py-3 px-4 uppercase tracking-wider font-bold text-xs">Totalização Geral (${filteredItems.length} itens)</td>
                    <td class="py-3 px-3 text-center text-xs text-on-surface-variant font-normal">--</td>
                    <td class="py-3 px-3 text-right font-mono font-bold text-xs text-secondary">${somaFiltradaQtd.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}</td>
                    <td class="py-3 px-3 text-right font-mono font-bold text-xs text-on-surface-variant">${formatCurrency(somaFiltradaSemBdi)}</td>
                    <td class="py-3 px-3 text-right font-mono font-bold text-xs text-purple-900">--</td>
                    <td class="py-3 px-3 text-right font-mono font-bold text-xs text-emerald-800">${formatCurrency(somaFiltradaComBdi)}</td>
                    <td class="py-3 px-3 text-center font-bold text-xs">${medicaoData.totalOSsMedidas} OS(s)</td>
                    <td colspan="2" class="py-3 px-4 text-right text-[11px] text-on-surface-variant font-medium">BDI do Contrato: 21,50% incluso</td>
                </tr>
            `;
        }
    }

    exportarMedicaoMensalCSV() {
        const medicaoData = this.calcularMedicaoMensal();
        const items = this.medicaoConsolidadoFilteredItems || medicaoData.items;
        if (!items || items.length === 0) {
            window.showAlertModal('Nenhum dado de medição disponível para o mês/filtro selecionado.');
            return;
        }

        const headers = [
            'Marca',
            'Descrição do Item de Contrato / Material',
            'Unidade',
            'Quantidade Medida no Mês',
            'Valor Unitário (s/ BDI)',
            'Valor Unitário (c/ BDI)',
            'Valor Total (c/ BDI)',
            'Qtd. OSs Onde Foi Aplicado',
            'Origem / Tipo de Item',
            'Protocolos de Ordens de Serviço'
        ];

        let csvLines = [headers.join(';')];

        items.forEach(item => {
            const isHoras = item.unidade === 'H' || (item.descricao && item.descricao.toUpperCase().includes('ELETRICISTA'));
            const qtdFmt = isHoras ? item.quantidadeTotal.toFixed(2) : item.quantidadeTotal;
            const unitSemBdiFmt = (item.valorUnitario || 0).toFixed(2).replace('.', ',');
            const unitComBdiFmt = (item.valorUnitarioBdi || 0).toFixed(2).replace('.', ',');
            const totalComBdiFmt = (item.valorTotalComBdi || 0).toFixed(2).replace('.', ',');

            const row = [
                this.escapeCSVCell(item.marca),
                this.escapeCSVCell(item.descricao),
                this.escapeCSVCell(item.unidade),
                this.escapeCSVCell(qtdFmt),
                this.escapeCSVCell(`R$ ${unitSemBdiFmt}`),
                this.escapeCSVCell(`R$ ${unitComBdiFmt}`),
                this.escapeCSVCell(`R$ ${totalComBdiFmt}`),
                this.escapeCSVCell(item.qtdOSsSet.size),
                this.escapeCSVCell(item.categoria),
                this.escapeCSVCell(Array.from(item.protocolosSet).join(' | '))
            ];
            csvLines.push(row.join(';'));
        });

        const periodLabel = this.medicaoFilters.selectedMonth || 'Mes_Atual';
        const dateStr = new Date().toISOString().split('T')[0];
        this.downloadCSV(`Medicao_Mensal_Materiais_E_Sessoes_${periodLabel}_${dateStr}.csv`, csvLines.join('\n'));
    }

    // =========================================================================
    // VISÃO DE MEDIÇÃO DETALHADA POR PROTOCOLO (OS)
    // =========================================================================

    switchMedicaoSubView(subView) {
        this.medicaoSubView = subView;
        const btnMaterial = document.getElementById('btn-medicao-view-material');
        const btnProtocolo = document.getElementById('btn-medicao-view-protocolo');
        const containerMaterial = document.getElementById('container-medicao-por-material');
        const containerProtocolo = document.getElementById('container-medicao-por-protocolo');
        const toolbarProtocolo = document.getElementById('toolbar-medicao-protocolo');
        const txtBtnExportar = document.getElementById('txt-btn-exportar-medicao');

        if (subView === 'protocolo') {
            if (btnMaterial) {
                btnMaterial.className = "px-3.5 py-1.5 rounded-lg text-xs font-medium text-on-surface-variant hover:text-on-surface transition-all flex items-center gap-1.5 cursor-pointer";
            }
            if (btnProtocolo) {
                btnProtocolo.className = "px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 bg-surface-container-lowest text-secondary shadow-xs cursor-pointer";
            }
            if (containerMaterial) containerMaterial.classList.add('hidden');
            if (containerProtocolo) containerProtocolo.classList.remove('hidden');
            if (toolbarProtocolo) {
                toolbarProtocolo.classList.remove('hidden');
                toolbarProtocolo.classList.add('flex');
            }
            if (txtBtnExportar) {
                txtBtnExportar.textContent = 'Exportar (CSV)';
            }
            this.renderMedicaoPorProtocolo();
        } else {
            // Padrão: 'material'
            if (btnMaterial) {
                btnMaterial.className = "px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 bg-surface-container-lowest text-secondary shadow-xs cursor-pointer";
            }
            if (btnProtocolo) {
                btnProtocolo.className = "px-3.5 py-1.5 rounded-lg text-xs font-medium text-on-surface-variant hover:text-on-surface transition-all flex items-center gap-1.5 cursor-pointer";
            }
            if (containerMaterial) containerMaterial.classList.remove('hidden');
            if (containerProtocolo) containerProtocolo.classList.add('hidden');
            if (toolbarProtocolo) {
                toolbarProtocolo.classList.add('hidden');
                toolbarProtocolo.classList.remove('flex');
            }
            if (txtBtnExportar) {
                txtBtnExportar.textContent = 'Exportar (CSV)';
            }
            this.renderMedicaoMensal();
        }
    }

    calcularMedicaoPorProtocolo() {
        const { selectedMonth, status } = this.medicaoFilters;
        const { startDate, endDate, periodLabelBR } = this.getMedicaoPeriodDates(selectedMonth);

        // 1. Filtrar lista de chamados no período de medição e status
        const listToMeasure = this.chamadosList.filter(item => {
            if (status === 'concluida' && item.normalizedStatus !== 'concluida') {
                return false;
            }

            const refDate = item.dataConclusao || item.dataAbertura;
            if (!refDate) return false;

            const t = refDate.getTime();
            return t >= startDate.getTime() && t <= endDate.getTime();
        });

        const protocolosResult = [];

        listToMeasure.forEach(item => {
            const prot = item.protocolo || 'OS-SEM-PROT';
            const matsDaOS = [];
            let totalQtdOS = 0;
            let totalHorasOS = 0;

            // A) MATERIAIS FÍSICOS UTILIZADOS NA OS (VIÁRIA E PRAÇA CONSOLIDADOS DE TODOS OS FECHAMENTOS)
            const rawMats = (item.materiaisConsolidados && Array.isArray(item.materiaisConsolidados) && item.materiaisConsolidados.length > 0)
                ? item.materiaisConsolidados
                : (item.materialsList || []);

            rawMats.forEach(matItem => {
                if (!matItem) return;
                let matStr = '';
                let qty = 1;

                if (typeof matItem === 'string') {
                    matStr = matItem;
                    const matchX = matStr.match(/\(x(\d+)\)/i);
                    if (matchX) {
                        qty = parseInt(matchX[1], 10) || 1;
                    } else {
                        const matchStartNum = matStr.match(/^(\d+)\s*x?\s+(.*)/i);
                        if (matchStartNum) {
                            qty = parseInt(matchStartNum[1], 10) || 1;
                            matStr = matchStartNum[2];
                        }
                    }
                } else if (typeof matItem === 'object') {
                    matStr = String(matItem.nome || matItem.descricao || matItem.material || matItem.material_nome || '').trim();
                    qty = Number(matItem.qtd || matItem.quantidade || matItem.qtd_usada) || 1;
                } else {
                    matStr = String(matItem).trim();
                }

                if (matStr) {
                    const { marca, desc, unidade, valorUnitario, valorUnitarioBdi } = this.resolveMarcaEMaterial(matStr, 'UN');
                    const vUnit = Number(valorUnitario) || 0;
                    const vUnitBdi = Number(valorUnitarioBdi) || 0;
                    matsDaOS.push({
                        marca: marca,
                        descricao: desc,
                        unidade: unidade || 'UN',
                        quantidade: qty,
                        valorUnitario: vUnit,
                        valorUnitarioBdi: vUnitBdi,
                        subtotalComBdi: qty * vUnitBdi,
                        categoria: 'Material Aplicado',
                        isMaoDeObra: false
                    });
                    totalQtdOS += qty;
                }
            });

            // B) SESSÕES DE PRAÇA PÚBLICA -> HORA DE ELETRICISTA
            const isPraca = Boolean(item.isPraca || (prot.startsWith('P') && !prot.startsWith('IP')));
            const sessoes = isPraca ? (item.sessoesList || []) : [];
            sessoes.forEach(sess => {
                if (sess.desconsiderada) return;
                let durMin = sess.duracao_minutos;
                if ((durMin === null || durMin === undefined || isNaN(durMin)) && sess.inicio && sess.fim) {
                    const dtInc = new Date(sess.inicio);
                    const dtFim = new Date(sess.fim);
                    if (!isNaN(dtInc.getTime()) && !isNaN(dtFim.getTime())) {
                        durMin = Math.max(1, Math.round((dtFim.getTime() - dtInc.getTime()) / 60000));
                    }
                }

                if (durMin && durMin > 0) {
                    const horasSessao = durMin / 60;
                    const numEletricistas = parseInt(sess.qtd_eletricistas, 10) || 1;
                    const totalHorasCalculadas = horasSessao * numEletricistas;

                    totalHorasOS += totalHorasCalculadas;

                    const resEletricista = this.resolveMarcaEMaterial('ELETRICISTA COM ENCARGOS COMPLEMENTARES (H)', 'H');
                    const vUnit = Number(resEletricista.valorUnitario) || 0;
                    const vUnitBdi = Number(resEletricista.valorUnitarioBdi) || 0;

                    matsDaOS.push({
                        marca: 'MÃO DE OBRA',
                        descricao: 'ELETRICISTA COM ENCARGOS COMPLEMENTARES (H)',
                        unidade: 'H',
                        quantidade: totalHorasCalculadas,
                        valorUnitario: vUnit,
                        valorUnitarioBdi: vUnitBdi,
                        subtotalComBdi: totalHorasCalculadas * vUnitBdi,
                        categoria: 'Sessão de Praça (Mão de Obra)',
                        isMaoDeObra: true
                    });
                }

                const sessoesMateriaisJaProcessados = (rawMats && rawMats.length > 0);
                if (!sessoesMateriaisJaProcessados && sess.materiais && Array.isArray(sess.materiais)) {
                    sess.materiais.forEach(sMat => {
                        let mStr = typeof sMat === 'string' ? sMat : (sMat.nome || sMat.descricao || sMat.material || '');
                        let mQtd = typeof sMat === 'object' ? (sMat.qtd || sMat.quantidade || 1) : 1;
                        if (typeof sMat === 'string') {
                            const matchX = mStr.match(/\((?:x\s*(\d+)|\s*(\d+)\s*x?)\)$/i);
                            if (matchX) {
                                mQtd = parseInt(matchX[1] || matchX[2], 10) || 1;
                                mStr = mStr.replace(/\((?:x\s*\d+|\s*\d+\s*x?)\)$/i, '').trim();
                            } else {
                                const matchStartNum = mStr.match(/^(\d+)\s*x?\s+(.*)/i);
                                if (matchStartNum) {
                                    mQtd = parseInt(matchStartNum[1], 10) || 1;
                                    mStr = matchStartNum[2].trim();
                                }
                            }
                        }
                        const { marca, desc, unidade, valorUnitario, valorUnitarioBdi } = this.resolveMarcaEMaterial(mStr, 'UN');
                        const vUnit = Number(valorUnitario) || 0;
                        const vUnitBdi = Number(valorUnitarioBdi) || 0;
                        matsDaOS.push({
                            marca: marca,
                            descricao: desc,
                            unidade: unidade || 'UN',
                            quantidade: mQtd,
                            valorUnitario: vUnit,
                            valorUnitarioBdi: vUnitBdi,
                            subtotalComBdi: mQtd * vUnitBdi,
                            categoria: 'Material em Sessão Praça',
                            isMaoDeObra: false
                        });
                        totalQtdOS += mQtd;
                    });
                }
            });

            if (matsDaOS.length > 0) {
                const formatShortDate = (d) => {
                    if (!d) return '--/--/--';
                    const day = String(d.getDate()).padStart(2, '0');
                    const month = String(d.getMonth() + 1).padStart(2, '0');
                    const year = String(d.getFullYear()).slice(-2);
                    return `${day}/${month}/${year}`;
                };

                let addressPoints = [];
                if (item.addressPointsIniciais && Array.isArray(item.addressPointsIniciais) && item.addressPointsIniciais.length > 0) {
                    addressPoints = item.addressPointsIniciais;
                } else if (item.pontosDetalhados && Array.isArray(item.pontosDetalhados) && item.pontosDetalhados.length > 0) {
                    addressPoints = item.pontosDetalhados.map(p => p.enderecoInicial || p.enderecoFinal || item.endereco).filter(Boolean);
                }
                if (addressPoints.length === 0) {
                    addressPoints = [item.endereco || item.pracaNome || 'Endereço não informado'];
                }

                protocolosResult.push({
                    protocolo: prot,
                    chamado: item,
                    isPraca: item.isPraca,
                    pracaNome: item.pracaNome || '',
                    tipoLabel: item.isPraca ? 'Praça Pública' : 'Viária',
                    status: item.statusBadgeLabel || item.status,
                    normalizedStatus: item.normalizedStatus,
                    dataAbertura: item.dataAbertura,
                    dataConclusao: item.dataConclusao,
                    dataRefStr: formatShortDate(item.dataConclusao || item.dataAbertura),
                    endereco: addressPoints[0] || item.endereco || item.pracaNome || 'Endereço não informado',
                    points: addressPoints,
                    problema: item.problemaEncontrado || item.problemaInicial || '',
                    materiais: matsDaOS,
                    totalQtdMateriais: totalQtdOS,
                    totalHorasEletricista: totalHorasOS,
                    tecnico: item.displayOperadorFinalizacao || item.displayOperadorAbertura || item.operador || 'Técnico Responsável'
                });
            }
        });

        // Ordena pela data mais recente de conclusão/abertura
        protocolosResult.sort((a, b) => {
            const dtA = a.dataConclusao ? a.dataConclusao.getTime() : (a.dataAbertura ? a.dataAbertura.getTime() : 0);
            const dtB = b.dataConclusao ? b.dataConclusao.getTime() : (b.dataAbertura ? b.dataAbertura.getTime() : 0);
            return dtB - dtA;
        });

        return {
            protocolos: protocolosResult,
            periodLabelBR: periodLabelBR
        };
    }

    closeAllMedicaoFilterDropdowns() {
        [
            'medicao-protocol-filter-dropdown',
            'medicao-status-filter-dropdown',
            'medicao-mat-filter-dropdown',
            'medicao-mat-desc-filter-dropdown',
            'medicao-mat-prot-filter-dropdown'
        ].forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                el.classList.add('hidden');
                el.classList.remove('mobile-dropdown-sheet');
                el.style.display = 'none';
            }
        });
        window.MobileTableCards?.closeDropdownBackdrop?.();
    }

    openFloatingDropdown(triggerBtn, dropdownEl, alignRight = false) {
        if (!triggerBtn || !dropdownEl) return;

        if (dropdownEl.parentElement !== document.body) {
            document.body.appendChild(dropdownEl);
        }

        const isCurrentlyHidden = dropdownEl.classList.contains('hidden') || dropdownEl.style.display === 'none';
        this.closeAllMedicaoFilterDropdowns();

        if (isCurrentlyHidden) {
            if (window.MobileTableCards && typeof window.MobileTableCards.openDropdownMobileAware === 'function') {
                window.MobileTableCards.openDropdownMobileAware(triggerBtn, dropdownEl, {
                    alignRight,
                    onClose: () => this.closeAllMedicaoFilterDropdowns()
                });
                return;
            }

            if (window.innerWidth < 768) {
                dropdownEl.classList.add('mobile-dropdown-sheet');
                dropdownEl.style.top = '';
                dropdownEl.style.left = '';
                dropdownEl.style.right = '';
                dropdownEl.style.zIndex = '99999';
                dropdownEl.style.display = 'block';
                dropdownEl.classList.remove('hidden');
                return;
            }

            dropdownEl.classList.remove('mobile-dropdown-sheet');
            dropdownEl.style.position = 'fixed';
            dropdownEl.style.zIndex = '99999';
            dropdownEl.style.display = 'block';
            dropdownEl.classList.remove('hidden');

            const rect = triggerBtn.getBoundingClientRect();
            const dropdownHeight = dropdownEl.offsetHeight || 240;
            const spaceBelow = window.innerHeight - rect.bottom;
            const spaceAbove = rect.top;

            if (spaceBelow < dropdownHeight && spaceAbove > spaceBelow) {
                dropdownEl.style.top = `${Math.max(12, rect.top - dropdownHeight - 6)}px`;
            } else {
                dropdownEl.style.top = `${rect.bottom + 6}px`;
            }

            if (alignRight) {
                dropdownEl.style.left = 'auto';
                dropdownEl.style.right = `${Math.max(12, window.innerWidth - rect.right)}px`;
            } else {
                dropdownEl.style.left = `${Math.max(12, Math.min(rect.left, window.innerWidth - 300))}px`;
                dropdownEl.style.right = 'auto';
            }
        }
    }

    toggleMedicaoProtocoloFilterDropdown(event) {
        if (event) {
            event.stopPropagation();
            event.preventDefault();
        }
        const trigger = document.getElementById('medicao-protocolo-col-filter-trigger');
        const dropdown = document.getElementById('medicao-protocol-filter-dropdown');
        this.openFloatingDropdown(trigger, dropdown);
        const input = document.getElementById('medicao-protocol-search-col-input');
        if (input && dropdown && !dropdown.classList.contains('hidden')) {
            setTimeout(() => input.focus(), 50);
        }
    }

    toggleMedicaoStatusFilterDropdown(event) {
        if (event) {
            event.stopPropagation();
            event.preventDefault();
        }
        const trigger = document.getElementById('medicao-status-col-filter-trigger');
        const dropdown = document.getElementById('medicao-status-filter-dropdown');
        this.openFloatingDropdown(trigger, dropdown);
    }

    toggleMaterialFilterDropdown(event) {
        if (event) {
            event.stopPropagation();
            event.preventDefault();
        }
        const triggerBtn = document.getElementById('medicao-mat-filter-trigger');
        const dropdownEl = document.getElementById('medicao-mat-filter-dropdown');
        this.openFloatingDropdown(triggerBtn, dropdownEl);
        const input = document.getElementById('medicao-mat-search-input');
        if (input && dropdownEl && !dropdownEl.classList.contains('hidden')) {
            setTimeout(() => input.focus(), 50);
        }
    }

    toggleMedicaoProtocolPrefix(prefix) {
        if (this.medicaoProtocolPrefix === prefix) {
            this.medicaoProtocolPrefix = '';
        } else {
            this.medicaoProtocolPrefix = prefix;
        }
        this.updateProtocolPrefixUI();
        this.renderMedicaoPorProtocolo();
    }

    updateProtocolPrefixUI() {
        const btnPraca = document.getElementById('medicao-protocol-btn-praca');
        const btnViaria = document.getElementById('medicao-protocol-btn-viaria');
        const activeClass = 'protocol-type-btn flex-1 px-2.5 py-1.5 rounded-md text-xs font-semibold border transition-all text-center flex items-center justify-center gap-1 cursor-pointer bg-secondary text-white border-secondary shadow-xs';
        const inactiveClass = 'protocol-type-btn flex-1 px-2.5 py-1.5 rounded-md text-xs font-semibold border transition-all text-center flex items-center justify-center gap-1 cursor-pointer bg-surface-container-high border-outline-variant/60 text-on-surface hover:bg-secondary/15 hover:text-secondary hover:border-secondary/40';

        if (btnPraca) {
            btnPraca.className = (this.medicaoProtocolPrefix === 'P') ? activeClass : inactiveClass;
        }
        if (btnViaria) {
            btnViaria.className = (this.medicaoProtocolPrefix === 'I') ? activeClass : inactiveClass;
        }
    }

    clearMedicaoProtocolFilter() {
        this.medicaoColProtocolSearch = '';
        this.medicaoProtocolPrefix = '';
        const input = document.getElementById('medicao-protocol-search-col-input');
        if (input) input.value = '';
        this.updateProtocolPrefixUI();
        this.closeAllMedicaoFilterDropdowns();
        this.renderMedicaoPorProtocolo();
    }

    clearMedicaoStatusFilter() {
        this.medicaoStatusFilterList = [];
        const allCb = document.getElementById('medicao-status-cb-all');
        if (allCb) allCb.checked = true;
        document.querySelectorAll('.medicao-status-cb').forEach(cb => cb.checked = true);
        this.closeAllMedicaoFilterDropdowns();
        this.renderMedicaoPorProtocolo();
    }

    onMedicaoStatusCheckboxChange() {
        const cbs = Array.from(document.querySelectorAll('.medicao-status-cb'));
        const allCb = document.getElementById('medicao-status-cb-all');
        const checkedValues = cbs.filter(cb => cb.checked).map(cb => cb.value);

        if (checkedValues.length === cbs.length) {
            if (allCb) allCb.checked = true;
            this.medicaoStatusFilterList = [];
        } else {
            if (allCb) allCb.checked = false;
            this.medicaoStatusFilterList = checkedValues.length > 0 ? checkedValues : ['__none__'];
        }
        this.renderMedicaoPorProtocolo();
    }

    onMedicaoStatusAllChange(e) {
        const checked = e.target.checked;
        document.querySelectorAll('.medicao-status-cb').forEach(cb => cb.checked = checked);
        this.medicaoStatusFilterList = checked ? [] : ['__none__'];
        this.renderMedicaoPorProtocolo();
    }

    clearMaterialFilter() {
        this.medicaoMaterialFilter = '';
        const input = document.getElementById('medicao-mat-search-input');
        if (input) input.value = '';
        const ind = document.getElementById('medicao-mat-filter-indicator');
        if (ind) ind.classList.add('hidden');
        this.closeAllMedicaoFilterDropdowns();
        this.renderMedicaoPorProtocolo();
    }

    toggleMedicaoMatDescFilterDropdown(event) {
        if (event) {
            event.stopPropagation();
            event.preventDefault();
        }
        const trigger = document.getElementById('medicao-mat-desc-filter-trigger');
        const dropdown = document.getElementById('medicao-mat-desc-filter-dropdown');
        this.openFloatingDropdown(trigger, dropdown);
        const input = document.getElementById('medicao-mat-desc-search-input');
        if (input && dropdown && !dropdown.classList.contains('hidden')) {
            setTimeout(() => input.focus(), 50);
        }
    }

    clearMedicaoMatDescFilter() {
        this.medicaoConsolidadoDescFilter = '';
        const input = document.getElementById('medicao-mat-desc-search-input');
        if (input) input.value = '';
        const ind = document.getElementById('medicao-mat-desc-filter-indicator');
        if (ind) ind.classList.add('hidden');
        this.closeAllMedicaoFilterDropdowns();
        this.renderMedicaoMensal();
    }

    toggleMedicaoMatProtFilterDropdown(event) {
        if (event) {
            event.stopPropagation();
            event.preventDefault();
        }
        const trigger = document.getElementById('medicao-mat-prot-filter-trigger');
        const dropdown = document.getElementById('medicao-mat-prot-filter-dropdown');
        this.openFloatingDropdown(trigger, dropdown);
        const input = document.getElementById('medicao-mat-prot-search-input');
        if (input && dropdown && !dropdown.classList.contains('hidden')) {
            setTimeout(() => input.focus(), 50);
        }
    }

    toggleMedicaoMatProtPrefix(prefix) {
        if (this.medicaoConsolidadoProtPrefix === prefix) {
            this.medicaoConsolidadoProtPrefix = '';
        } else {
            this.medicaoConsolidadoProtPrefix = prefix;
        }
        this.updateMedicaoMatProtPrefixUI();
        this.renderMedicaoMensal();
    }

    updateMedicaoMatProtPrefixUI() {
        const btnPraca = document.getElementById('medicao-mat-prot-btn-praca');
        const btnViaria = document.getElementById('medicao-mat-prot-btn-viaria');
        const activeClass = 'protocol-type-btn flex-1 px-2.5 py-1.5 rounded-md text-xs font-semibold border transition-all text-center flex items-center justify-center gap-1 cursor-pointer bg-secondary text-white border-secondary shadow-xs';
        const inactiveClass = 'protocol-type-btn flex-1 px-2.5 py-1.5 rounded-md text-xs font-semibold border transition-all text-center flex items-center justify-center gap-1 cursor-pointer bg-surface-container-high border-outline-variant/60 text-on-surface hover:bg-secondary/15 hover:text-secondary hover:border-secondary/40';

        if (btnPraca) {
            btnPraca.className = (this.medicaoConsolidadoProtPrefix === 'P') ? activeClass : inactiveClass;
        }
        if (btnViaria) {
            btnViaria.className = (this.medicaoConsolidadoProtPrefix === 'I') ? activeClass : inactiveClass;
        }
    }

    clearMedicaoMatProtFilter() {
        this.medicaoConsolidadoProtSearch = '';
        this.medicaoConsolidadoProtPrefix = '';
        const input = document.getElementById('medicao-mat-prot-search-input');
        if (input) input.value = '';
        this.updateMedicaoMatProtPrefixUI();
        const ind = document.getElementById('medicao-mat-prot-filter-indicator');
        if (ind) ind.classList.add('hidden');
        this.closeAllMedicaoFilterDropdowns();
        this.renderMedicaoMensal();
    }

    renderMedicaoPorProtocolo() {
        const tbody = document.getElementById('medicao-protocolos-tbody');
        const emptyState = document.getElementById('medicao-protocolos-empty-state');
        const badgeCount = document.getElementById('badge-count-protocolos-medicao');
        if (!tbody) return;

        const data = this.calcularMedicaoPorProtocolo();
        this.medicaoProtocolosData = data.protocolos;

        const searchTerm = this.normalizarTexto(this.medicaoProtocoloSearch);
        const tipoFilter = this.medicaoProtocoloTipo || 'all';
        const matFilter = this.normalizarTexto(this.medicaoMaterialFilter);
        const colProtSearch = this.normalizarTexto(this.medicaoColProtocolSearch);
        const protPrefix = (this.medicaoProtocolPrefix || '').toUpperCase();
        const hasStatusFilter = this.medicaoStatusFilterList && this.medicaoStatusFilterList.length > 0;

        // Indicador visual na coluna do filtro de materiais
        const indMat = document.getElementById('medicao-mat-filter-indicator');
        if (indMat) {
            if (matFilter) indMat.classList.remove('hidden');
            else indMat.classList.add('hidden');
        }

        // Indicador visual na coluna do filtro de protocolo
        const indProt = document.getElementById('medicao-protocolo-filter-indicator');
        if (indProt) {
            if (colProtSearch || protPrefix) indProt.classList.remove('hidden');
            else indProt.classList.add('hidden');
        }

        // Indicador visual na coluna do filtro de status
        const indStatus = document.getElementById('medicao-status-filter-indicator');
        if (indStatus) {
            if (hasStatusFilter) indStatus.classList.remove('hidden');
            else indStatus.classList.add('hidden');
        }

        const filtered = data.protocolos.filter(os => {
            // 1. Filtro de Tipo Geral (da toolbar superior: all, praca, viaria)
            if (tipoFilter === 'praca' && !os.isPraca) return false;
            if (tipoFilter === 'viaria' && os.isPraca) return false;

            // 2. Filtro de Prefixo de Protocolo na Coluna (Praça 'P' / Viária 'I')
            if (protPrefix) {
                const pUpper = String(os.protocolo || '').toUpperCase().trim();
                const startsWithPrefix = pUpper.startsWith(protPrefix);
                if (protPrefix === 'P' && !startsWithPrefix && !os.isPraca) return false;
                if (protPrefix === 'I' && !startsWithPrefix && os.isPraca) return false;
            }

            // 3. Filtro de Busca Específica na Coluna de Protocolo
            if (colProtSearch) {
                if (!this.normalizarTexto(os.protocolo).includes(colProtSearch)) {
                    return false;
                }
            }

            // 4. Filtro de Status na Coluna
            if (hasStatusFilter) {
                if (this.medicaoStatusFilterList.includes('__none__')) return false;
                if (!this.medicaoStatusFilterList.includes(os.normalizedStatus)) {
                    return false;
                }
            }

            // 5. Filtro de Material na Coluna (sem distinção de acentos ou maiúsculas/minúsculas)
            if (matFilter) {
                const matchMatFilter = os.materiais.some(m => 
                    this.normalizarTexto(m.descricao).includes(matFilter) ||
                    this.normalizarTexto(m.marca).includes(matFilter)
                );
                if (!matchMatFilter) return false;
            }

            // 6. Filtro Geral de Busca da Barra Superior (sem distinção de acentos)
            if (searchTerm) {
                const matchProt = this.normalizarTexto(os.protocolo).includes(searchTerm);
                const matchEnd = this.normalizarTexto(os.endereco).includes(searchTerm);
                const matchPraca = this.normalizarTexto(os.pracaNome).includes(searchTerm);
                const matchProb = this.normalizarTexto(os.problema).includes(searchTerm);
                const matchMat = os.materiais.some(m => 
                    this.normalizarTexto(m.descricao).includes(searchTerm) ||
                    this.normalizarTexto(m.marca).includes(searchTerm)
                );

                if (!matchProt && !matchEnd && !matchPraca && !matchProb && !matchMat) {
                    return false;
                }
            }

            return true;
        });

        if (badgeCount) {
            if (searchTerm || matFilter || tipoFilter !== 'all') {
                badgeCount.textContent = `${filtered.length} de ${data.protocolos.length} OS(s)`;
            } else {
                badgeCount.textContent = `${filtered.length} OS(s) com materiais`;
            }
        }

        tbody.innerHTML = '';

        if (filtered.length === 0) {
            if (emptyState) emptyState.classList.remove('hidden');
            return;
        }

        if (emptyState) emptyState.classList.add('hidden');

        filtered.forEach(os => {
            const tr = document.createElement('tr');
            tr.className = 'border-b border-outline-variant/60 hover:bg-purple-50/60 transition-colors align-top group cursor-pointer';
            tr.onclick = (e) => {
                if (e.target.closest('.btn-mapa-endereco')) {
                    return;
                }
                window.abrirDetalhesOSModal(os.protocolo);
            };

            const stNorm = os.normalizedStatus;
            let badgeSt = 'bg-secondary-fixed text-on-secondary-fixed-variant border-secondary/30';
            if (stNorm === 'concluida') badgeSt = 'bg-emerald-100 text-emerald-800 border-emerald-200';
            else if (stNorm === 'cancelada' || stNorm === 'rejeitada') badgeSt = 'bg-error-container text-on-error-container border-error/25';
            else if (stNorm === 'pendente') badgeSt = 'bg-amber-100 text-amber-800 border-amber-200';

            // Isolamento da quantidade de insumos por item em destaque
            const materiaisChips = os.materiais.map(m => {
                if (m.isMaoDeObra) {
                    return `
                        <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs bg-amber-50 text-amber-950 border border-amber-300/80 shadow-2xs">
                            <span class="px-1.5 py-0.5 rounded bg-amber-600 text-white font-mono font-bold text-[11px] shadow-xs shrink-0">${m.quantidade.toFixed(2)} H</span>
                            <span class="font-semibold text-xs leading-tight">${m.descricao}</span>
                        </div>
                    `;
                } else {
                    return `
                        <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs bg-surface-container-lowest text-on-surface border border-outline-variant/70 shadow-2xs group-hover:border-purple-300 transition-colors">
                            <span class="px-1.5 py-0.5 rounded bg-purple-700 text-white font-mono font-bold text-[11px] shadow-xs shrink-0">${m.quantidade}x</span>
                            <span class="font-semibold text-xs leading-tight text-on-surface">${m.descricao}</span>
                            ${m.marca && m.marca !== 'PRÓPRIO' ? `<span class="text-[10px] font-mono font-bold px-1.5 py-0.5 bg-purple-100 text-purple-800 border border-purple-200 rounded shrink-0">${m.marca}</span>` : ''}
                        </div>
                    `;
                }
            }).join('');

            let enderecoHtml = '';
            if (os.points && os.points.length > 1) {
                const firstPoint = os.points[0];
                const extraPoints = os.points.slice(1);
                enderecoHtml = `
                    <div class="flex flex-col gap-1 w-full">
                        <div class="flex items-start gap-1.5 w-full">
                            <button type="button" onclick="window.abrirMapaPonto('${os.protocolo}', 0, event)" class="btn-mapa-endereco inline-flex items-start gap-1.5 text-on-surface hover:text-secondary group/loc text-left cursor-pointer transition-colors flex-1 min-w-0" title="Clique para abrir Ponto #1 no mapa Mapbox: ${firstPoint}">
                                <span class="material-symbols-outlined text-[17px] text-secondary group-hover/loc:scale-110 transition-transform shrink-0 mt-0.5">location_on</span>
                                <span class="font-medium group-hover/loc:underline text-xs leading-snug break-words text-left flex-1 min-w-0">${firstPoint}</span>
                            </button>
                            <button type="button" class="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-secondary/10 text-secondary hover:bg-secondary/20 transition-all cursor-pointer active:scale-95 shrink-0 border border-secondary/20" onclick="window.toggleInlinePoints(this, ${extraPoints.length}, event)" title="Expandir/Recolher pontos da OS">
                                <span class="btn-text">+${extraPoints.length}</span>
                                <span class="material-symbols-outlined text-[14px] btn-icon">expand_more</span>
                            </button>
                        </div>
                        <div class="extra-points hidden flex-col gap-1.5 font-medium text-on-surface mt-1.5 w-full pl-2 border-l-2 border-secondary/30">
                            ${extraPoints.map((p, idx) => `
                                <button type="button" onclick="window.abrirMapaPonto('${os.protocolo}', ${idx + 1}, event)" class="btn-mapa-endereco inline-flex items-start gap-1.5 text-on-surface hover:text-secondary group/loc text-left cursor-pointer transition-colors w-full min-w-0" title="Clique para abrir Ponto #${idx + 2} no mapa Mapbox: ${p}">
                                    <span class="material-symbols-outlined text-[15px] text-secondary/80 group-hover/loc:scale-110 transition-transform shrink-0 mt-0.5">location_on</span>
                                    <span class="font-medium group-hover/loc:underline text-xs leading-snug break-words text-left flex-1 min-w-0">${p}</span>
                                </button>
                            `).join('')}
                        </div>
                    </div>
                `;
            } else {
                const pText = (os.points && os.points[0]) || os.endereco || 'Endereço não informado';
                enderecoHtml = `
                    <button type="button" onclick="window.abrirMapaPonto('${os.protocolo}', 0, event)" class="btn-mapa-endereco inline-flex items-start gap-1.5 text-on-surface hover:text-secondary group/loc text-left cursor-pointer transition-colors w-full min-w-0" title="Clique para abrir no mapa Mapbox: ${pText}">
                        <span class="material-symbols-outlined text-[17px] text-secondary group-hover/loc:scale-110 transition-transform shrink-0 mt-0.5">location_on</span>
                        <span class="font-medium group-hover/loc:underline text-xs leading-snug break-words text-left flex-1 min-w-0">${pText}</span>
                    </button>
                `;
            }
            if (os.problema) {
                enderecoHtml += `<div class="text-[10px] text-on-surface-variant break-words leading-tight pl-6 mt-1" title="${os.problema}">${os.problema}</div>`;
            }

            tr.innerHTML = `
                <td class="py-3 px-3 font-mono font-bold text-xs whitespace-nowrap align-top">
                    <span class="text-secondary group-hover:underline font-bold" title="OS #${os.protocolo}">
                        ${os.protocolo}
                    </span>
                </td>
                <td class="py-3 px-3 whitespace-nowrap align-top">
                    <span class="px-2.5 py-1 rounded-full text-[11px] font-bold border ${badgeSt}">
                        ${os.status}
                    </span>
                </td>
                <td class="py-3 px-2 font-mono font-bold text-xs text-on-surface whitespace-nowrap text-center align-top">
                    ${os.dataRefStr}
                </td>
                <td class="py-3 px-3 text-xs text-on-surface align-top overflow-hidden">
                    ${enderecoHtml}
                </td>
                <td class="py-3 px-4 align-top">
                    <div class="flex flex-wrap gap-1.5 py-0.5 w-full">
                        ${materiaisChips}
                    </div>
                </td>
            `;

            tbody.appendChild(tr);
        });
    }

    exportarMedicaoPorProtocoloCSV() {
        const data = this.calcularMedicaoPorProtocolo();
        if (!data.protocolos || data.protocolos.length === 0) {
            window.showAlertModal('Nenhuma ordem de serviço com materiais disponível para o mês selecionado.');
            return;
        }

        const headers = [
            'Protocolo',
            'Tipo OS',
            'Status',
            'Data Conclusão / Referência',
            'Endereço / Praça',
            'Problema',
            'Marca Material / Serviço',
            'Descrição Material / Serviço',
            'Unidade',
            'Quantidade Utilizada',
            'Valor Unitário (s/ BDI)',
            'Valor Unitário (c/ BDI)',
            'Subtotal (c/ BDI)',
            'Categoria / Origem',
            'Técnico Responsável'
        ];

        let csvLines = [headers.join(';')];

        data.protocolos.forEach(os => {
            os.materiais.forEach(m => {
                const qtdFmt = m.isMaoDeObra ? m.quantidade.toFixed(2) : m.quantidade;
                const unitSemBdiFmt = (m.valorUnitario || 0).toFixed(2).replace('.', ',');
                const unitComBdiFmt = (m.valorUnitarioBdi || 0).toFixed(2).replace('.', ',');
                const subtotalComBdiFmt = (m.subtotalComBdi || 0).toFixed(2).replace('.', ',');

                const row = [
                    this.escapeCSVCell(os.protocolo),
                    this.escapeCSVCell(os.tipoLabel),
                    this.escapeCSVCell(os.status),
                    this.escapeCSVCell(os.dataRefStr),
                    this.escapeCSVCell(os.endereco),
                    this.escapeCSVCell(os.problema),
                    this.escapeCSVCell(m.marca),
                    this.escapeCSVCell(m.descricao),
                    this.escapeCSVCell(m.unidade),
                    this.escapeCSVCell(qtdFmt),
                    this.escapeCSVCell(`R$ ${unitSemBdiFmt}`),
                    this.escapeCSVCell(`R$ ${unitComBdiFmt}`),
                    this.escapeCSVCell(`R$ ${subtotalComBdiFmt}`),
                    this.escapeCSVCell(m.categoria),
                    this.escapeCSVCell(os.tecnico)
                ];
                csvLines.push(row.join(';'));
            });
        });

        const periodLabel = this.medicaoFilters.selectedMonth || 'Mes_Atual';
        const dateStr = new Date().toISOString().split('T')[0];
        this.downloadCSV(`Medicao_Mensal_Por_Protocolo_${periodLabel}_${dateStr}.csv`, csvLines.join('\n'));
    }

    exportarMedicaoAtivaCSV() {
        if (this.medicaoSubView === 'protocolo') {
            this.exportarMedicaoPorProtocoloCSV();
        } else {
            this.exportarMedicaoMensalCSV();
        }
    }

    setupEventListeners() {
        // 1. Busca na Barra Superior do Cabeçalho (#relatorio-search-input)
        const searchInput = document.getElementById('relatorio-search-input');
        if (searchInput) {
            searchInput.addEventListener('input', (e) => {
                this.activeFilters.search = e.target.value;
                this.applyFilters();
            });
        }

        // 2. Sincronização dos Controles Globais do Dashboard (dash-filter-*)
        const dashType = document.getElementById('dash-filter-type');
        const dashStatus = document.getElementById('dash-filter-status');
        const dashPeriod = document.getElementById('dash-filter-period');
        const dashDateField = document.getElementById('dash-filter-date-field');
        const dashStart = document.getElementById('dash-filter-start');
        const dashEnd = document.getElementById('dash-filter-end');
        const btnDashStart = document.getElementById('btn-picker-dash-start');
        const btnDashEnd = document.getElementById('btn-picker-dash-end');
        const boxDashStart = document.getElementById('box-dash-filter-start');
        const boxDashEnd = document.getElementById('box-dash-filter-end');
        const btnResetDash = document.getElementById('btn-reset-dash-filters');

        // Sincronizadores com os seletores inferiores da exportação CSV
        const relatorioTypeSelect = document.getElementById('relatorio-type-select');
        const relatorioStatusSelect = document.getElementById('relatorio-status-select');
        const relatorioDateSelect = document.getElementById('relatorio-date-select');
        const relatorioStart = document.getElementById('relatorio-range-start');
        const relatorioEnd = document.getElementById('relatorio-range-end');
        const btnRelatorioStart = document.getElementById('btn-picker-relatorio-start');
        const btnRelatorioEnd = document.getElementById('btn-picker-relatorio-end');
        const relatorioDateFieldSelect = document.getElementById('relatorio-date-field-select');
        const relatorioProblemSelect = document.getElementById('relatorio-problem-select');

        // Aplicar máscara dd/mm/aaaa em todos os campos de texto de data
        this.applyDateMask(dashStart);
        this.applyDateMask(dashEnd);
        this.applyDateMask(relatorioStart);
        this.applyDateMask(relatorioEnd);

        // Configurar o widget de calendário interativo para cada campo
        this.setupDatePickerWidget('dash-filter-start', 'picker-dash-filter-start', 'btn-picker-dash-start');
        this.setupDatePickerWidget('dash-filter-end', 'picker-dash-filter-end', 'btn-picker-dash-end');
        this.setupDatePickerWidget('relatorio-range-start', 'picker-relatorio-range-start', 'btn-picker-relatorio-start');
        this.setupDatePickerWidget('relatorio-range-end', 'picker-relatorio-range-end', 'btn-picker-relatorio-end');

        const updateCustomDatesVisibility = (periodVal) => {
            const isCustom = periodVal === 'custom';
            
            [boxDashStart, boxDashEnd].forEach(box => {
                if (box) {
                    if (isCustom) {
                        box.classList.remove('opacity-40', 'pointer-events-none');
                        box.classList.add('opacity-100', 'pointer-events-auto');
                    } else {
                        box.classList.remove('opacity-100', 'pointer-events-auto');
                        box.classList.add('opacity-40', 'pointer-events-none');
                    }
                }
            });

            [dashStart, dashEnd, btnDashStart, btnDashEnd].forEach(inp => {
                if (inp) {
                    inp.disabled = !isCustom;
                }
            });

            if (!isCustom) {
                if (dashStart) dashStart.value = '';
                if (dashEnd) dashEnd.value = '';
                if (relatorioStart) relatorioStart.value = '';
                if (relatorioEnd) relatorioEnd.value = '';
                this.activeFilters.rangeStart = '';
                this.activeFilters.rangeEnd = '';
            }
        };

        const syncAndApply = () => {
            if (dashType) this.activeFilters.type = dashType.value;
            if (dashStatus) this.activeFilters.status = dashStatus.value;
            if (dashPeriod) {
                this.activeFilters.dateType = dashPeriod.value;
                updateCustomDatesVisibility(dashPeriod.value);
            }
            if (dashDateField) this.activeFilters.dateField = dashDateField.value;
            if (dashStart) this.activeFilters.rangeStart = dashStart.value;
            if (dashEnd) this.activeFilters.rangeEnd = dashEnd.value;

            // Refletir nos campos da exportação CSV
            if (relatorioTypeSelect && dashType) relatorioTypeSelect.value = dashType.value;
            if (relatorioStatusSelect && dashStatus) relatorioStatusSelect.value = dashStatus.value;
            if (relatorioDateSelect && dashPeriod) relatorioDateSelect.value = dashPeriod.value;
            if (relatorioStart && dashStart) relatorioStart.value = dashStart.value;
            if (relatorioEnd && dashEnd) relatorioEnd.value = dashEnd.value;

            this.applyFilters();
        };

        if (dashType) dashType.addEventListener('change', syncAndApply);
        if (dashStatus) dashStatus.addEventListener('change', syncAndApply);
        if (dashPeriod) dashPeriod.addEventListener('change', syncAndApply);
        if (dashDateField) dashDateField.addEventListener('change', syncAndApply);
        if (dashStart) dashStart.addEventListener('input', syncAndApply);
        if (dashEnd) dashEnd.addEventListener('input', syncAndApply);

        // Ouvintes nos seletores inferiores para manter o painel superior sincronizado
        if (relatorioTypeSelect) {
            relatorioTypeSelect.addEventListener('change', (e) => {
                if (dashType) dashType.value = e.target.value;
                this.activeFilters.type = e.target.value;
                this.applyFilters();
            });
        }
        if (relatorioStatusSelect) {
            relatorioStatusSelect.addEventListener('change', (e) => {
                if (dashStatus) dashStatus.value = e.target.value;
                this.activeFilters.status = e.target.value;
                this.applyFilters();
            });
        }
        if (relatorioDateSelect) {
            relatorioDateSelect.addEventListener('change', (e) => {
                if (dashPeriod) dashPeriod.value = e.target.value;
                this.activeFilters.dateType = e.target.value;
                updateCustomDatesVisibility(e.target.value);
                this.applyFilters();
            });
        }
        if (relatorioDateFieldSelect) {
            relatorioDateFieldSelect.addEventListener('change', (e) => {
                if (dashDateField) dashDateField.value = e.target.value;
                this.activeFilters.dateField = e.target.value;
                this.applyFilters();
            });
        }
        if (relatorioStart) {
            relatorioStart.addEventListener('input', (e) => {
                if (dashStart) dashStart.value = e.target.value;
                this.activeFilters.rangeStart = e.target.value;
                this.applyFilters();
            });
        }
        if (relatorioEnd) {
            relatorioEnd.addEventListener('input', (e) => {
                if (dashEnd) dashEnd.value = e.target.value;
                this.activeFilters.rangeEnd = e.target.value;
                this.applyFilters();
            });
        }
        if (relatorioProblemSelect) {
            relatorioProblemSelect.addEventListener('change', (e) => {
                this.activeFilters.problem = e.target.value;
                this.applyFilters();
            });
        }

        // Reset All Filters Button
        if (btnResetDash) {
            btnResetDash.addEventListener('click', () => {
                this.activeFilters = {
                    search: '',
                    dateType: 'all',
                    dateField: 'abertura',
                    rangeStart: '',
                    rangeEnd: '',
                    status: 'all',
                    problem: 'all',
                    type: 'all',
                    polygon: null
                };

                if (searchInput) searchInput.value = '';
                if (dashType) dashType.value = 'all';
                if (dashStatus) dashStatus.value = 'all';
                if (dashPeriod) dashPeriod.value = 'all';
                if (dashDateField) dashDateField.value = 'abertura';
                if (dashStart) dashStart.value = '';
                if (dashEnd) dashEnd.value = '';

                if (relatorioTypeSelect) relatorioTypeSelect.value = 'all';
                if (relatorioStatusSelect) relatorioStatusSelect.value = 'all';
                if (relatorioDateSelect) relatorioDateSelect.value = 'all';
                if (relatorioDateFieldSelect) relatorioDateFieldSelect.value = 'abertura';
                if (relatorioStart) relatorioStart.value = '';
                if (relatorioEnd) relatorioEnd.value = '';
                if (relatorioProblemSelect) relatorioProblemSelect.value = 'all';

                updateCustomDatesVisibility('all');
                this.limparDesenhoArea();
                this.applyFilters();
                this.updateSpatialFilterUI();
            });
        }

        // Inicializar a visibilidade inicial dos campos de data
        if (dashPeriod) updateCustomDatesVisibility(dashPeriod.value);

        // =========================================================================
        // CONTROLE UNIFICADO DO MÊS DA MEDIÇÃO MENSAL (SELECT DROPDOWN + STEP BUTTONS)
        // =========================================================================
        const monthSelect = document.getElementById('medicao-month-select');
        if (monthSelect) {
            monthSelect.addEventListener('change', (e) => {
                this.medicaoFilters.selectedMonth = e.target.value;
                this.renderMedicaoMensal();
            });
        }

        const medicaoStatusSelect = document.getElementById('medicao-status-select');
        if (medicaoStatusSelect) {
            medicaoStatusSelect.addEventListener('change', (e) => {
                this.medicaoFilters.status = e.target.value;
                this.renderMedicaoMensal();
            });
        }

        // =========================================================================
        // CONTROLE DE BUSCA E FILTROS DA VISÃO POR PROTOCOLO (OS)
        // =========================================================================
        const inputProtSearch = document.getElementById('medicao-protocolo-search');
        if (inputProtSearch) {
            inputProtSearch.addEventListener('input', (e) => {
                this.medicaoProtocoloSearch = e.target.value.toLowerCase().trim();
                const btnClear = document.getElementById('btn-clear-protocolo-search');
                if (btnClear) {
                    if (this.medicaoProtocoloSearch) btnClear.classList.remove('hidden');
                    else btnClear.classList.add('hidden');
                }
                this.renderMedicaoPorProtocolo();
            });
        }

        const selectProtTipo = document.getElementById('medicao-protocolo-tipo-filter');
        if (selectProtTipo) {
            selectProtTipo.addEventListener('change', (e) => {
                this.medicaoProtocoloTipo = e.target.value;
                this.renderMedicaoPorProtocolo();
            });
        }

        const inputMatColSearch = document.getElementById('medicao-mat-search-input');
        if (inputMatColSearch) {
            inputMatColSearch.addEventListener('input', (e) => {
                this.medicaoMaterialFilter = e.target.value.toLowerCase().trim();
                this.renderMedicaoPorProtocolo();
            });
        }

        const inputProtColSearch = document.getElementById('medicao-protocol-search-col-input');
        if (inputProtColSearch) {
            inputProtColSearch.addEventListener('input', (e) => {
                this.medicaoColProtocolSearch = e.target.value.trim();
                this.renderMedicaoPorProtocolo();
            });
        }

        const statusAllCb = document.getElementById('medicao-status-cb-all');
        if (statusAllCb) {
            statusAllCb.addEventListener('change', (e) => this.onMedicaoStatusAllChange(e));
        }

        document.querySelectorAll('.medicao-status-cb').forEach(cb => {
            cb.addEventListener('change', () => this.onMedicaoStatusCheckboxChange());
        });

        const inputMatDescSearch = document.getElementById('medicao-mat-desc-search-input');
        if (inputMatDescSearch) {
            inputMatDescSearch.addEventListener('input', (e) => {
                this.medicaoConsolidadoDescFilter = e.target.value.trim();
                this.renderMedicaoMensal();
            });
        }

        const inputMatProtSearch = document.getElementById('medicao-mat-prot-search-input');
        if (inputMatProtSearch) {
            inputMatProtSearch.addEventListener('input', (e) => {
                this.medicaoConsolidadoProtSearch = e.target.value.trim();
                this.renderMedicaoMensal();
            });
        }

        // Fecha todos os dropdowns de filtro da medição ao clicar fora
        document.addEventListener('click', (e) => {
            const dropdownIds = [
                { dropId: 'medicao-mat-filter-dropdown', trigId: 'medicao-mat-filter-trigger' },
                { dropId: 'medicao-protocol-filter-dropdown', trigId: 'medicao-protocolo-col-filter-trigger' },
                { dropId: 'medicao-status-filter-dropdown', trigId: 'medicao-status-col-filter-trigger' },
                { dropId: 'medicao-mat-desc-filter-dropdown', trigId: 'medicao-mat-desc-filter-trigger' },
                { dropId: 'medicao-mat-prot-filter-dropdown', trigId: 'medicao-mat-prot-filter-trigger' }
            ];

            dropdownIds.forEach(({ dropId, trigId }) => {
                const drop = document.getElementById(dropId);
                const trig = document.getElementById(trigId);
                if (drop && trig && !drop.contains(e.target) && !trig.contains(e.target)) {
                    drop.style.display = 'none';
                    drop.classList.add('hidden');
                }
            });
        });

        // Select All / Deselect All columns handler
        const selectAllCols = document.getElementById('btn-select-all-cols');
        const deselectAllCols = document.getElementById('btn-deselect-all-cols');
        if (selectAllCols) {
            selectAllCols.addEventListener('click', () => {
                document.querySelectorAll('.col-checkbox').forEach(cb => cb.checked = true);
            });
        }
        if (deselectAllCols) {
            deselectAllCols.addEventListener('click', () => {
                document.querySelectorAll('.col-checkbox').forEach(cb => cb.checked = false);
            });
        }

        // Listener global para fechar o dropdown de materiais do lote ao clicar fora
        document.addEventListener('click', (e) => {
            const input = document.getElementById('input-novo-material-lote');
            const dropdown = document.getElementById('dropdown-materiais-lote');
            if (dropdown && input && !dropdown.contains(e.target) && !input.contains(e.target)) {
                dropdown.style.display = 'none';
            }
        });
    }

    // =========================================================================
    // MODAL E FILTRO DE ÁREA GEOGRÁFICA (POINT-IN-POLYGON)
    // =========================================================================

    abrirModalFiltroArea() {
        const modal = document.getElementById('modal-filtro-area');
        if (!modal) return;
        modal.classList.add('modal-mobile-fullscreen');
        modal.classList.remove('hidden');

        this.setupBairroAutocomplete();

        setTimeout(() => {
            this.initAreaMap();
        }, 100);
        setTimeout(() => {
            try { window.dispatchEvent(new Event('resize')); } catch (e) {}
        }, 180);
    }

    fecharModalFiltroArea() {
        const modal = document.getElementById('modal-filtro-area');
        if (modal) modal.classList.add('hidden');
        this.desativarModoDesenhoArea();
    }

    initAreaMap() {
        const container = document.getElementById('map-filtro-area-canvas');
        if (!container) return;

        if (this.areaMapInstance) {
            this.areaMapInstance.resize();
            return;
        }

        if (typeof mapboxgl === 'undefined') {
            console.warn('⚠️ [RelatorioController] Mapbox GL JS não carregado.');
            return;
        }

        const token = 'pk.eyJ1IjoiaW9jb3N0YSIsImEiOiJjbXJ5dnE0cGgwZXM4MnpwbWEzOHY0NGMxIn0.2zn9iSNiZe4Vd8yuwYYp-A';
        mapboxgl.accessToken = token;

        this.areaMapInstance = new mapboxgl.Map({
            container: 'map-filtro-area-canvas',
            style: 'mapbox://styles/mapbox/streets-v12',
            center: [-48.176, -21.789],
            zoom: 12.5
        });

        this.areaMapInstance.addControl(new mapboxgl.NavigationControl({ showCompass: false }), 'top-right');

        this.areaMapInstance.on('load', () => {
            this.renderOSPointsOnAreaMap();

            if (this.activeFilters.polygon && this.activeFilters.polygon.length >= 3) {
                this.areaPolygonPoints = [...this.activeFilters.polygon];
                this.renderExistingPolygonOnAreaMap();
            }
        });
    }

    renderOSPointsOnAreaMap() {
        if (!this.areaMapInstance) return;

        const features = [];
        this.chamadosList.forEach(item => {
            const parsed = window.ChamadoModel ? window.ChamadoModel.parseLatLng(item.coordenadaReparo || item.coordenadaInicial) : null;
            if (parsed && !isNaN(parsed.lat) && !isNaN(parsed.lng)) {
                features.push({
                    type: 'Feature',
                    geometry: { type: 'Point', coordinates: [parsed.lng, parsed.lat] },
                    properties: {
                        protocolo: item.protocolo,
                        status: item.normalizedStatus
                    }
                });
            }
        });

        if (features.length === 0) return;

        const geojson = { type: 'FeatureCollection', features };

        if (this.areaMapInstance.getSource('os-points-source')) {
            this.areaMapInstance.getSource('os-points-source').setData(geojson);
        } else {
            this.areaMapInstance.addSource('os-points-source', { type: 'geojson', data: geojson });
            this.areaMapInstance.addLayer({
                id: 'os-points-circle',
                type: 'circle',
                source: 'os-points-source',
                paint: {
                    'circle-radius': 4.5,
                    'circle-color': [
                        'match',
                        ['get', 'status'],
                        'concluida', '#10b981',
                        'aberto', '#ef4444',
                        'em_andamento', '#f59e0b',
                        '#3b82f6'
                    ],
                    'circle-stroke-width': 1,
                    'circle-stroke-color': '#ffffff',
                    'circle-opacity': 0.8
                }
            });
        }
    }

    toggleModoDesenhoArea() {
        if (this.isDrawingArea) {
            this.desativarModoDesenhoArea();
        } else {
            this.ativarModoDesenhoArea();
        }
    }

    ativarModoDesenhoArea() {
        this.isDrawingArea = true;
        this.areaPolygonPoints = [];
        this.limparMarkersDesenhoArea();

        const txtBtn = document.getElementById('txt-btn-area-desenhar');
        if (txtBtn) txtBtn.textContent = 'Clique no Mapa (Duplo Clique p/ Fechar)';

        if (this.areaMapInstance) {
            this.areaMapInstance.getCanvas().style.cursor = 'crosshair';
            this._onClickAreaMap = (e) => this.handleCliqueDesenhoArea(e);
            this._onDblClickAreaMap = (e) => this.handleDblClickFinalizarArea(e);

            this.areaMapInstance.on('click', this._onClickAreaMap);
            this.areaMapInstance.on('dblclick', this._onDblClickAreaMap);
        }
    }

    desativarModoDesenhoArea() {
        this.isDrawingArea = false;
        const txtBtn = document.getElementById('txt-btn-area-desenhar');
        if (txtBtn) txtBtn.textContent = 'Redesenhar Área no Mapa';

        if (this.areaMapInstance) {
            this.areaMapInstance.getCanvas().style.cursor = '';
            if (this._onClickAreaMap) this.areaMapInstance.off('click', this._onClickAreaMap);
            if (this._onDblClickAreaMap) this.areaMapInstance.off('dblclick', this._onDblClickAreaMap);
        }
    }

    handleCliqueDesenhoArea(e) {
        if (!this.isDrawingArea) return;
        const pt = [e.lngLat.lng, e.lngLat.lat];
        this.areaPolygonPoints.push(pt);

        const elV = document.createElement('div');
        elV.className = "w-3.5 h-3.5 bg-amber-500 border-2 border-white rounded-full shadow-md";
        const m = new mapboxgl.Marker({ element: elV }).setLngLat(pt).addTo(this.areaMapInstance);
        if (!this.areaMapMarkers) this.areaMapMarkers = [];
        this.areaMapMarkers.push(m);

        this.atualizarCamadaPoligonoArea();
    }

    handleDblClickFinalizarArea(e) {
        if (!this.isDrawingArea) return;
        if (e) e.preventDefault();

        if (this.areaPolygonPoints.length >= 3) {
            const first = this.areaPolygonPoints[0];
            const last = this.areaPolygonPoints[this.areaPolygonPoints.length - 1];
            if (first[0] !== last[0] || first[1] !== last[1]) {
                this.areaPolygonPoints.push([...first]);
            }
            this.atualizarCamadaPoligonoArea();

            const infoContainer = document.getElementById('info-status-poligono-container');
            const infoStatus = document.getElementById('info-status-poligono');
            const txtStatus = document.getElementById('txt-status-poligono');
            if (infoContainer) infoContainer.classList.remove('hidden');
            if (infoStatus && txtStatus) {
                infoStatus.classList.remove('hidden');
                txtStatus.textContent = `✓ Polígono manual demarcado (${this.areaPolygonPoints.length - 1} vértices)`;
            }
        }
        this.desativarModoDesenhoArea();
    }

    atualizarCamadaPoligonoArea() {
        if (!this.areaMapInstance) return;
        const pts = this.areaPolygonPoints;
        if (pts.length === 0) return;

        const coords = pts.length > 2 ? [pts] : [[...pts, pts[0]]];
        const geojson = {
            type: 'Feature',
            geometry: { type: 'Polygon', coordinates: coords }
        };

        if (this.areaMapInstance.getSource('area-filtro-source')) {
            this.areaMapInstance.getSource('area-filtro-source').setData(geojson);
        } else {
            this.areaMapInstance.addSource('area-filtro-source', { type: 'geojson', data: geojson });
            this.areaMapInstance.addLayer({
                id: 'area-filtro-fill',
                type: 'fill',
                source: 'area-filtro-source',
                paint: { 'fill-color': '#f59e0b', 'fill-opacity': 0.22 }
            });
            this.areaMapInstance.addLayer({
                id: 'area-filtro-outline',
                type: 'line',
                source: 'area-filtro-source',
                paint: { 'line-color': '#d97706', 'line-width': 2.8, 'line-dasharray': [2, 1] }
            });
        }
    }

    renderExistingPolygonOnAreaMap() {
        if (!this.areaMapInstance || !this.areaPolygonPoints || this.areaPolygonPoints.length < 3) return;

        this.limparMarkersDesenhoArea();
        if (!this.areaMapMarkers) this.areaMapMarkers = [];

        this.areaPolygonPoints.forEach(pt => {
            const elV = document.createElement('div');
            elV.className = "w-3.5 h-3.5 bg-amber-500 border-2 border-white rounded-full shadow-md";
            const m = new mapboxgl.Marker({ element: elV }).setLngLat(pt).addTo(this.areaMapInstance);
            this.areaMapMarkers.push(m);
        });

        this.atualizarCamadaPoligonoArea();

        const infoContainer = document.getElementById('info-status-poligono-container');
        const infoStatus = document.getElementById('info-status-poligono');
        const txtStatus = document.getElementById('txt-status-poligono');
        if (infoContainer) infoContainer.classList.remove('hidden');
        if (infoStatus && txtStatus) {
            infoStatus.classList.remove('hidden');
            txtStatus.textContent = `✓ Polígono ativo (${this.areaPolygonPoints.length - 1} vértices)`;
        }
    }

    async buscarBairroEContorno() {
        const input = document.getElementById('input-busca-bairro');
        const btn = document.getElementById('btn-buscar-bairro');
        if (!input || !input.value.trim()) {
            window.showAlertModal('Por favor, digite o nome do bairro a ser localizado.');
            return;
        }

        const bairro = input.value.trim();
        const origBtnHtml = btn ? btn.innerHTML : '';
        if (btn) {
            btn.disabled = true;
            btn.innerHTML = `<span class="material-symbols-outlined animate-spin text-[16px]">sync</span><span>Buscando...</span>`;
        }

        try {
            // 1. Tentar busca via OpenStreetMap Nominatim API com formato GeoJSON de polígono (Passo 1: Bairro + Araraquara - SP, Brasil)
            let queryUrl = `https://nominatim.openstreetmap.org/search?format=json&polygon_geojson=1&q=${encodeURIComponent(bairro + ', Araraquara - SP, Brasil')}`;
            let response = await fetch(queryUrl, { headers: { 'Accept-Language': 'pt-BR,pt;q=0.9' } });
            let results = await response.json();

            // Passo 2: Se sem resultados, tentar "Bairro, Araraquara" mais flexível
            if (!Array.isArray(results) || results.length === 0) {
                queryUrl = `https://nominatim.openstreetmap.org/search?format=json&polygon_geojson=1&q=${encodeURIComponent(bairro + ', Araraquara')}`;
                response = await fetch(queryUrl, { headers: { 'Accept-Language': 'pt-BR,pt;q=0.9' } });
                results = await response.json();
            }

            let polyPoints = null;
            let placeNameFound = '';

            if (Array.isArray(results) && results.length > 0) {
                const matchPoly = results.find(r => r.geojson && (r.geojson.type === 'Polygon' || r.geojson.type === 'MultiPolygon'));

                if (matchPoly) {
                    placeNameFound = matchPoly.name || matchPoly.display_name.split(',')[0];
                    if (matchPoly.geojson.type === 'Polygon') {
                        polyPoints = matchPoly.geojson.coordinates[0];
                    } else if (matchPoly.geojson.type === 'MultiPolygon') {
                        const polyList = matchPoly.geojson.coordinates;
                        let largest = polyList[0][0];
                        polyList.forEach(p => {
                            if (p[0].length > largest.length) largest = p[0];
                        });
                        polyPoints = largest;
                    }
                } else {
                    const firstMatch = results[0];
                    placeNameFound = firstMatch.name || firstMatch.display_name.split(',')[0];
                    if (firstMatch.boundingbox && firstMatch.boundingbox.length === 4) {
                        const [latMin, latMax, lonMin, lonMax] = firstMatch.boundingbox.map(Number);
                        polyPoints = [
                            [lonMin, latMin],
                            [lonMax, latMin],
                            [lonMax, latMax],
                            [lonMin, latMax],
                            [lonMin, latMin]
                        ];
                    }
                }
            }

            // 2. Se Nominatim não retornou polígono, tentar fallback via Mapbox Geocoding API
            if (!polyPoints && typeof mapboxgl !== 'undefined' && mapboxgl.accessToken) {
                const mapboxGeocodingUrl = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(bairro + ', Araraquara SP')}.json?proximity=-48.176,-21.789&types=neighborhood,locality,place,district,sublocality&access_token=${mapboxgl.accessToken}`;
                const mbResp = await fetch(mapboxGeocodingUrl);
                const mbData = await mbResp.json();

                if (mbData && mbData.features && mbData.features.length > 0) {
                    const feat = mbData.features[0];
                    placeNameFound = feat.text || bairro;
                    if (feat.bbox && feat.bbox.length === 4) {
                        const [minLng, minLat, maxLng, maxLat] = feat.bbox;
                        polyPoints = [
                            [minLng, minLat],
                            [maxLng, minLat],
                            [maxLng, maxLat],
                            [minLng, maxLat],
                            [minLng, minLat]
                        ];
                    } else if (feat.center && feat.center.length === 2) {
                        const cLng = feat.center[0];
                        const cLat = feat.center[1];
                        const delta = 0.008;
                        polyPoints = [
                            [cLng - delta, cLat - delta],
                            [cLng + delta, cLat - delta],
                            [cLng + delta, cLat + delta],
                            [cLng - delta, cLat + delta],
                            [cLng - delta, cLat - delta]
                        ];
                    }
                }
            }

            if (!polyPoints || polyPoints.length < 3) {
                window.showAlertModal(`Não foi possível localizar o contorno exato do bairro "${bairro}". Verifique o nome ou desenhe a área manualmente no mapa.`);
                return;
            }

            // Normalização segura de pares de coordenadas [lng, lat]
            this.areaPolygonPoints = polyPoints.map(pt => {
                if (Array.isArray(pt)) {
                    return [parseFloat(pt[0]), parseFloat(pt[1])];
                } else if (typeof pt === 'string') {
                    const parts = pt.trim().split(/\s+/);
                    return [parseFloat(parts[0]), parseFloat(parts[1])];
                }
                return null;
            }).filter(pt => pt && !isNaN(pt[0]) && !isNaN(pt[1]));

            if (this.areaPolygonPoints.length < 3) {
                window.showAlertModal(`Formato de coordenadas inválido para o bairro "${bairro}". Desenhe a área manualmente no mapa.`);
                return;
            }

            this.renderExistingPolygonOnAreaMap();

            if (this.areaMapInstance) {
                const bounds = new mapboxgl.LngLatBounds();
                this.areaPolygonPoints.forEach(pt => bounds.extend(pt));
                this.areaMapInstance.fitBounds(bounds, { padding: 40, maxZoom: 16 });
            }

            const infoContainer = document.getElementById('info-status-poligono-container');
            const infoStatus = document.getElementById('info-status-poligono');
            const txtStatus = document.getElementById('txt-status-poligono');
            const txtBairro = document.getElementById('txt-bairro-nome-identificado');

            if (infoContainer) infoContainer.classList.remove('hidden');
            if (infoStatus) infoStatus.classList.remove('hidden');
            if (txtStatus) txtStatus.textContent = `✓ Contorno do bairro demarcado (${this.areaPolygonPoints.length - 1} vértices)`;
            if (txtBairro) txtBairro.textContent = `Bairro: ${placeNameFound || bairro}`;

        } catch (err) {
            console.error('❌ [RelatorioController] Erro ao buscar contorno do bairro:', err);
            window.showAlertModal('Ocorreu um erro ao conectar com o serviço de mapas para localizar o bairro.');
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = origBtnHtml;
            }
        }
    }

    setupBairroAutocomplete() {
        const input = document.getElementById('input-busca-bairro');
        const list = document.getElementById('suggestions-bairro-list');
        if (!input || !list || this._hasBairroAutocompleteSetup) return;

        this._hasBairroAutocompleteSetup = true;

        // Lista mestre expandida de bairros de Araraquara
        const baseAraraquaraBairros = [
            "Centro", "Vila Santana", "Vila Xavier", "Selmi Dei", "Carmo", "Jardim Fonte Luminosa",
            "Yolanda Ópice", "Jardim Universal", "Jardim Martinez", "Vale do Sol", "Santa Angelina",
            "Vila Suconasa", "São Geraldo", "Jardim Dom Pedro I", "Jardim Maria Luiza", "Jardim Paulistano",
            "Quitandinha", "Jardim Alvorada", "Santana", "Vila Ferroviária", "Jardim Marivan",
            "Jardim das Estações", "Jardim Paraíso", "Jardim Santa Lucrécia", "Distrito Industrial",
            "Jardim Imperador", "Jardim Brasil", "Jardim América", "Parque Pinheiros", "Jardim Adalberto Roxo",
            "Jardim Melhado", "Jardim Roseiras", "Jardim Tamoio", "Jardim Serra Azul", "Jardim das Hortênsias",
            "Jardim Indaiá", "Parque São Paulo", "Jardim Acapulco", "Vila Harmonia", "Jardim Botânico",
            "Chácara Flora", "Parque Gramado", "Jardim Residencial D'Domenico", "Bueno de Andrada",
            "Jardim Del Rey", "Jardim Água Branca", "Jardim Igaçaba", "Residencial dos Oitis", "Valle Verde", "Parque Residencial Damha"
        ];

        let debounceTimer = null;
        let selectedIndex = -1;

        const getMatchingSuggestions = async (query) => {
            const cleanQ = query.toLowerCase().trim();
            if (!cleanQ) return [];

            const matchesLocal = new Set();

            // 1. Filtrar lista estática mestre
            baseAraraquaraBairros.forEach(b => {
                if (b.toLowerCase().includes(cleanQ)) matchesLocal.add(b);
            });

            // 2. Extrair bairros dos chamados da tela
            if (this.chamadosList && this.chamadosList.length > 0) {
                this.chamadosList.forEach(item => {
                    const addr = String(item.endereco || item.pracaNome || '');
                    if (addr && addr.toLowerCase().includes(cleanQ)) {
                        const parts = addr.split('-').map(p => p.trim());
                        parts.forEach(p => {
                            if (p.toLowerCase().includes(cleanQ) && p.length < 35 && !p.toLowerCase().includes('rua') && !p.toLowerCase().includes('av')) {
                                matchesLocal.add(p);
                            }
                        });
                    }
                });
            }

            const results = Array.from(matchesLocal).slice(0, 6).map(name => ({
                title: name,
                subtitle: 'Bairro / Região - Araraquara - SP',
                source: 'local'
            }));

            // 3. Consultar OpenStreetMap Nominatim em tempo real para 100% de cobertura (ex: Vila Santana)
            if (cleanQ.length >= 2) {
                try {
                    const nomUrl = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(cleanQ + ', Araraquara')}&addressdetails=1&limit=5`;
                    const resNom = await fetch(nomUrl, { headers: { 'Accept-Language': 'pt-BR,pt;q=0.9' } });
                    const dataNom = await resNom.json();

                    if (Array.isArray(dataNom)) {
                        dataNom.forEach(item => {
                            const name = item.name || (item.display_name ? item.display_name.split(',')[0] : null);
                            if (name && !results.some(r => r.title.toLowerCase() === name.toLowerCase())) {
                                results.push({
                                    title: name,
                                    subtitle: item.display_name || 'Bairro / Região - Araraquara',
                                    source: 'nominatim'
                                });
                            }
                        });
                    }
                } catch (e) {
                    console.warn('⚠️ [RelatorioController] Falha ao consultar sugestões no Nominatim:', e);
                }
            }

            // 4. Complementar via Mapbox Geocoding Autocomplete API
            if (typeof mapboxgl !== 'undefined' && mapboxgl.accessToken && cleanQ.length >= 2 && results.length < 6) {
                try {
                    const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(cleanQ)}.json?country=br&proximity=-48.176,-21.789&types=neighborhood,locality,district,sublocality,place&limit=4&access_token=${mapboxgl.accessToken}`;
                    const res = await fetch(url);
                    const data = await res.json();

                    if (data && data.features) {
                        data.features.forEach(feat => {
                            const name = feat.text;
                            if (name && !results.some(r => r.title.toLowerCase() === name.toLowerCase())) {
                                results.push({
                                    title: name,
                                    subtitle: feat.place_name || 'Região Geográfica',
                                    source: 'mapbox'
                                });
                            }
                        });
                    }
                } catch (e) {
                    console.warn('⚠️ [RelatorioController] Falha na busca remota Mapbox:', e);
                }
            }

            return results.slice(0, 8);
        };

        const renderList = (items) => {
            list.innerHTML = '';
            selectedIndex = -1;

            if (items.length === 0) {
                list.classList.add('hidden');
                return;
            }

            items.forEach((item, idx) => {
                const el = document.createElement('div');
                el.className = `px-3.5 py-2 hover:bg-secondary/10 cursor-pointer flex items-center justify-between transition-colors suggestion-item text-xs`;
                el.dataset.index = idx;
                el.dataset.title = item.title;

                el.innerHTML = `
                    <div class="flex items-center gap-2 overflow-hidden">
                        <span class="material-symbols-outlined text-[16px] text-secondary">location_on</span>
                        <div class="truncate">
                            <span class="font-bold text-on-surface text-xs">${item.title}</span>
                            <span class="text-[10px] text-on-surface-variant block truncate">${item.subtitle}</span>
                        </div>
                    </div>
                    <span class="text-[10px] font-semibold text-secondary/80 bg-secondary/10 px-1.5 py-0.5 rounded">Bairro</span>
                `;

                el.addEventListener('click', () => {
                    input.value = item.title;
                    list.classList.add('hidden');
                    this.buscarBairroEContorno();
                });

                list.appendChild(el);
            });

            list.classList.remove('hidden');
        };

        const updateActiveItem = (items) => {
            items.forEach((it, i) => {
                if (i === selectedIndex) {
                    it.classList.add('bg-secondary/20');
                    input.value = it.dataset.title;
                } else {
                    it.classList.remove('bg-secondary/20');
                }
            });
        };

        input.addEventListener('input', (e) => {
            const q = e.target.value;
            clearTimeout(debounceTimer);
            if (!q.trim()) {
                list.classList.add('hidden');
                return;
            }

            debounceTimer = setTimeout(async () => {
                const suggestions = await getMatchingSuggestions(q);
                renderList(suggestions);
            }, 120);
        });

        input.addEventListener('keydown', (e) => {
            const items = list.querySelectorAll('.suggestion-item');

            if (e.key === 'Enter') {
                if (!list.classList.contains('hidden') && selectedIndex >= 0 && items[selectedIndex]) {
                    e.preventDefault();
                    items[selectedIndex].click();
                } else {
                    list.classList.add('hidden');
                    this.buscarBairroEContorno();
                }
                return;
            }

            if (list.classList.contains('hidden') || items.length === 0) return;

            if (e.key === 'ArrowDown') {
                e.preventDefault();
                selectedIndex = (selectedIndex + 1) % items.length;
                updateActiveItem(items);
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                selectedIndex = (selectedIndex - 1 + items.length) % items.length;
                updateActiveItem(items);
            } else if (e.key === 'Escape') {
                list.classList.add('hidden');
            }
        });

        document.addEventListener('click', (e) => {
            if (!input.contains(e.target) && !list.contains(e.target)) {
                list.classList.add('hidden');
            }
        });
    }

    limparBuscaBairro() {
        const input = document.getElementById('input-busca-bairro');
        if (input) input.value = '';
        const list = document.getElementById('suggestions-bairro-list');
        if (list) list.classList.add('hidden');
        const txtBairro = document.getElementById('txt-bairro-nome-identificado');
        if (txtBairro) txtBairro.textContent = '';
    }

    limparDesenhoArea() {
        this.areaPolygonPoints = [];
        this.limparBuscaBairro();
        this.limparMarkersDesenhoArea();
        this.desativarModoDesenhoArea();
    }

    limparMarkersDesenhoArea() {
        if (this.areaMapMarkers) {
            this.areaMapMarkers.forEach(m => m.remove());
        }
        this.areaMapMarkers = [];
        if (this.areaMapInstance) {
            if (this.areaMapInstance.getLayer('area-filtro-fill')) this.areaMapInstance.removeLayer('area-filtro-fill');
            if (this.areaMapInstance.getLayer('area-filtro-outline')) this.areaMapInstance.removeLayer('area-filtro-outline');
            if (this.areaMapInstance.getSource('area-filtro-source')) this.areaMapInstance.removeSource('area-filtro-source');
        }
        const infoContainer = document.getElementById('info-status-poligono-container');
        const infoStatus = document.getElementById('info-status-poligono');
        if (infoContainer) infoContainer.classList.add('hidden');
        if (infoStatus) infoStatus.classList.add('hidden');
    }

    confirmarFiltroArea() {
        if (!this.areaPolygonPoints || this.areaPolygonPoints.length < 3) {
            window.showAlertModal('Por favor, desenhe uma área no mapa com pelo menos 3 pontos antes de aplicar o filtro.');
            return;
        }

        this.activeFilters.polygon = [...this.areaPolygonPoints];
        this.fecharModalFiltroArea();
        this.applyFilters();
        this.updateSpatialFilterUI();
    }

    removerFiltroArea() {
        this.activeFilters.polygon = null;
        this.areaPolygonPoints = [];
        this.limparMarkersDesenhoArea();
        this.applyFilters();
        this.updateSpatialFilterUI();
    }

    updateSpatialFilterUI() {
        const badge = document.getElementById('spatial-filter-badge');
        const badgeText = document.getElementById('spatial-filter-badge-text');
        const btnOpen = document.getElementById('btn-open-spatial-filter');

        const hasPolygon = Array.isArray(this.activeFilters.polygon) && this.activeFilters.polygon.length >= 3;

        if (badge) {
            if (hasPolygon) {
                badge.classList.remove('hidden');
                badge.classList.add('flex');
                if (badgeText) badgeText.textContent = `Área Delimitada (${this.filteredList.length} OSs)`;
            } else {
                badge.classList.remove('flex');
                badge.classList.add('hidden');
            }
        }

        if (btnOpen) {
            if (hasPolygon) {
                btnOpen.classList.remove('bg-secondary/10', 'text-secondary', 'border-secondary/40');
                btnOpen.classList.add('bg-amber-500', 'text-white', 'border-amber-600');
                const spanTxt = btnOpen.querySelector('span:last-child');
                if (spanTxt) spanTxt.textContent = 'Editar Área no Mapa';
            } else {
                btnOpen.classList.remove('bg-amber-500', 'text-white', 'border-amber-600');
                btnOpen.classList.add('bg-secondary/10', 'text-secondary', 'border-secondary/40');
                const spanTxt = btnOpen.querySelector('span:last-child');
                if (spanTxt) spanTxt.textContent = 'Filtrar por Área';
            }
        }
    }

    // =========================================================================
    // EXPORTAÇÃO CSV DE ALTA QUALIDADE (COM UTF-8 BOM PARA EXCEL)
    // =========================================================================

    downloadCSV(filename, csvContent) {
        const BOM = '\uFEFF';
        const blob = new Blob([BOM + csvContent], { type: 'text/csv;charset=utf-8;' });
        
        const link = document.createElement('a');
        if (link.download !== undefined) {
            const url = URL.createObjectURL(blob);
            link.setAttribute('href', url);
            link.setAttribute('download', filename);
            link.style.visibility = 'hidden';
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
        }
    }

    escapeCSVCell(cellValue) {
        if (cellValue === null || cellValue === undefined) return '""';
        let str = String(cellValue).replace(/"/g, '""');
        return `"${str}"`;
    }

    exportarTodosCSV() {
        const dataset = this.chamadosList;
        if (!dataset || dataset.length === 0) {
            window.showAlertModal('Nenhum registro encontrado para exportar.');
            return;
        }

        const headers = [
            'Tipo OS', 'Protocolo', 'Nome da Praça', 'Data Abertura', 'Data Conclusão', 'Status', 'Prioridade',
            'Problema Inicial', 'Problema Encontrado', 'Plaqueta Inicial', 'Plaqueta Final',
            'Endereço / Local', 'Operador Abertura', 'Operador Finalização', 'Munícipe',
            'Coordenada Inicial', 'Coordenada Reparo', 'Qtd. Eletricistas (Praça)', 'Tempo Total Min (Praça)', 'Histórico de Sessões (Praça)',
            'Pontos Iniciais (Detalhados)', 'Pontos Finais (Detalhados)', 'Materiais Utilizados'
        ];

        let csvLines = [headers.join(';')];

        dataset.forEach(item => {
            const row = [
                this.escapeCSVCell(item.isPraca ? 'Praça Pública' : 'Viária'),
                this.escapeCSVCell(item.protocolo),
                this.escapeCSVCell(item.pracaNome || ''),
                this.escapeCSVCell(item.formattedDateShort || (item.dataAbertura ? item.dataAbertura.toLocaleDateString('pt-BR') : '')),
                this.escapeCSVCell(item.dataConclusao ? item.dataConclusao.toLocaleDateString('pt-BR') : ''),
                this.escapeCSVCell(item.statusBadgeLabel || item.status),
                this.escapeCSVCell(item.prioridade || 'Normal'),
                this.escapeCSVCell(item.formattedProblemaInicial || item.problemaInicial || ''),
                this.escapeCSVCell(item.formattedProblemaEncontrado || item.problemaEncontrado || ''),
                this.escapeCSVCell(item.formattedPlaquetaInicial || item.plaquetaInicial || ''),
                this.escapeCSVCell(item.formattedPlaquetaFinal || item.plaquetaFinal || ''),
                this.escapeCSVCell(item.isPraca && item.pracaNome ? `Praça: ${item.pracaNome} - ${item.endereco}` : (item.endereco || (item.addressPoints ? item.addressPoints.join(' | ') : ''))),
                this.escapeCSVCell(item.displayOperadorAbertura || item.operador || ''),
                this.escapeCSVCell(item.displayOperadorFinalizacao || ''),
                this.escapeCSVCell(item.municipeNome || ''),
                this.escapeCSVCell(item.formattedCoordenadaInicial || item.coordenadaInicial || ''),
                this.escapeCSVCell(item.formattedCoordenadaReparo || item.coordenadaReparo || ''),
                this.escapeCSVCell(item.isPraca ? item.qtdEletricistas : ''),
                this.escapeCSVCell(item.isPraca && item.tempoTotalMinutos !== null ? item.tempoTotalMinutos : ''),
                this.escapeCSVCell(item.isPraca ? (item.sessoesFormatted || '') : ''),
                this.escapeCSVCell(item.pontosIniciaisFormatted || ''),
                this.escapeCSVCell(item.pontosFinaisFormatted || ''),
                this.escapeCSVCell(item.materiais || '')
            ];
            csvLines.push(row.join(';'));
        });

        const dateStr = new Date().toISOString().split('T')[0];
        this.downloadCSV(`Relatorio_OS_Completo_${dateStr}.csv`, csvLines.join('\n'));
    }

    exportarAbertasPendentesCSV() {
        const dataset = this.chamadosList.filter(item => item.normalizedStatus === 'aberto' || item.normalizedStatus === 'em_andamento' || item.normalizedStatus === 'pendente');
        if (dataset.length === 0) {
            window.showAlertModal('Nenhum chamado em aberto ou pendente para exportar.');
            return;
        }

        const headers = ['Tipo OS', 'Protocolo', 'Nome da Praça', 'Data Abertura', 'Status', 'Prioridade', 'Problema Inicial', 'Plaqueta Inicial', 'Endereço / Local', 'Operador', 'Munícipe', 'Coordenada Inicial', 'Pontos Iniciais (Detalhados)'];
        let csvLines = [headers.join(';')];

        dataset.forEach(item => {
            const row = [
                this.escapeCSVCell(item.isPraca ? 'Praça Pública' : 'Viária'),
                this.escapeCSVCell(item.protocolo),
                this.escapeCSVCell(item.pracaNome || ''),
                this.escapeCSVCell(item.formattedDateShort || ''),
                this.escapeCSVCell(item.statusBadgeLabel || item.status),
                this.escapeCSVCell(item.prioridade || 'Normal'),
                this.escapeCSVCell(item.formattedProblemaInicial || item.problemaInicial || ''),
                this.escapeCSVCell(item.formattedPlaquetaInicial || item.plaquetaInicial || ''),
                this.escapeCSVCell(item.isPraca && item.pracaNome ? `Praça: ${item.pracaNome} - ${item.endereco}` : (item.endereco || '')),
                this.escapeCSVCell(item.displayOperadorAbertura || item.operador || ''),
                this.escapeCSVCell(item.municipeNome || ''),
                this.escapeCSVCell(item.formattedCoordenadaInicial || item.coordenadaInicial || ''),
                this.escapeCSVCell(item.pontosIniciaisFormatted || '')
            ];
            csvLines.push(row.join(';'));
        });

        const dateStr = new Date().toISOString().split('T')[0];
        this.downloadCSV(`Relatorio_OS_Pendentes_E_Abertas_${dateStr}.csv`, csvLines.join('\n'));
    }

    exportarConcluidasCSV() {
        const dataset = this.chamadosList.filter(item => item.normalizedStatus === 'concluida');
        if (dataset.length === 0) {
            window.showAlertModal('Nenhuma OS concluída para exportar.');
            return;
        }

        const headers = [
            'Tipo OS', 'Protocolo', 'Nome da Praça', 'Data Abertura', 'Data Conclusão',
            'Problema Inicial', 'Problema Encontrado', 'Plaqueta Inicial', 'Plaqueta Final', 'Endereço / Local',
            'Operador Abertura', 'Técnico Conclusão', 'Coordenada Reparo', 'Qtd. Eletricistas (Praça)',
            'Tempo Total Min (Praça)', 'Histórico de Sessões (Praça)', 'Pontos Finais (Detalhados)', 'Materiais Utilizados'
        ];
        let csvLines = [headers.join(';')];

        dataset.forEach(item => {
            const row = [
                this.escapeCSVCell(item.isPraca ? 'Praça Pública' : 'Viária'),
                this.escapeCSVCell(item.protocolo),
                this.escapeCSVCell(item.pracaNome || ''),
                this.escapeCSVCell(item.formattedDateShort || ''),
                this.escapeCSVCell(item.dataConclusao ? item.dataConclusao.toLocaleDateString('pt-BR') : ''),
                this.escapeCSVCell(item.formattedProblemaInicial || item.problemaInicial || ''),
                this.escapeCSVCell(item.formattedProblemaEncontrado || item.problemaEncontrado || ''),
                this.escapeCSVCell(item.formattedPlaquetaInicial || item.plaquetaInicial || ''),
                this.escapeCSVCell(item.formattedPlaquetaFinal || item.plaquetaFinal || ''),
                this.escapeCSVCell(item.isPraca && item.pracaNome ? `Praça: ${item.pracaNome} - ${item.endereco}` : (item.endereco || '')),
                this.escapeCSVCell(item.displayOperadorAbertura || item.operador || ''),
                this.escapeCSVCell(item.displayOperadorFinalizacao || 'Não informado'),
                this.escapeCSVCell(item.formattedCoordenadaReparo || item.coordenadaReparo || ''),
                this.escapeCSVCell(item.isPraca ? item.qtdEletricistas : ''),
                this.escapeCSVCell(item.isPraca && item.tempoTotalMinutos !== null ? item.tempoTotalMinutos : ''),
                this.escapeCSVCell(item.isPraca ? (item.sessoesFormatted || '') : ''),
                this.escapeCSVCell(item.pontosFinaisFormatted || ''),
                this.escapeCSVCell(item.materiais || '')
            ];
            csvLines.push(row.join(';'));
        });

        const dateStr = new Date().toISOString().split('T')[0];
        this.downloadCSV(`Relatorio_OS_Concluidas_${dateStr}.csv`, csvLines.join('\n'));
    }

    exportarResumoExecucaoCSV() {
        const metrics = this.service.calculateMetrics(this.filteredList);
        
        let csvLines = [
            'Métrica;Valor',
            `Total de Ordens de Serviço;${metrics.totalOS}`,
            `Em Aberto / Em Andamento;${metrics.emAberto}`,
            `Concluídas;${metrics.concluidas}`,
            `Taxa de Conclusão;${metrics.completionRate}`,
            `Tempo Médio de Resolução (Dias);${metrics.avgResolutionDays}`,
            '',
            'Distribuição por Status;Quantidade',
        ];

        const statusCounts = {};
        this.filteredList.forEach(item => {
            const label = item.statusBadgeLabel || item.status || 'Outro';
            statusCounts[label] = (statusCounts[label] || 0) + 1;
        });

        Object.entries(statusCounts).forEach(([st, count]) => {
            csvLines.push(`${this.escapeCSVCell(st)};${count}`);
        });

        csvLines.push('');
        csvLines.push('Distribuição por Tipo de Problema;Quantidade');

        const problemCounts = {};
        this.filteredList.forEach(item => {
            const prob = item.formattedProblemaInicial || item.problemaInicial || 'Outro';
            problemCounts[prob] = (problemCounts[prob] || 0) + 1;
        });

        Object.entries(problemCounts).forEach(([pr, count]) => {
            csvLines.push(`${this.escapeCSVCell(pr)};${count}`);
        });

        const dateStr = new Date().toISOString().split('T')[0];
        this.downloadCSV(`Resumo_Execucao_OS_${dateStr}.csv`, csvLines.join('\n'));
    }

    exportarFiltradoPersonalizadoCSV() {
        if (!this.filteredList || this.filteredList.length === 0) {
            window.showAlertModal('Nenhum registro corresponde aos filtros selecionados para exportação.');
            return;
        }

        const colDefinitions = [
            { id: 'col-tipo-os', label: 'Tipo OS', getKey: i => i.isPraca ? 'Praça Pública' : 'Viária' },
            { id: 'col-protocolo', label: 'Protocolo', getKey: i => i.protocolo },
            { id: 'col-praca-nome', label: 'Nome da Praça', getKey: i => i.pracaNome || '' },
            { id: 'col-data-abertura', label: 'Data Abertura', getKey: i => i.formattedDateShort || (i.dataAbertura ? i.dataAbertura.toLocaleDateString('pt-BR') : '') },
            { id: 'col-data-conclusao', label: 'Data Conclusão', getKey: i => i.dataConclusao ? i.dataConclusao.toLocaleDateString('pt-BR') : '' },
            { id: 'col-status', label: 'Status', getKey: i => i.statusBadgeLabel || i.status },
            { id: 'col-prioridade', label: 'Prioridade', getKey: i => i.prioridade || 'Normal' },
            { id: 'col-problema-inicial', label: 'Problema Inicial', getKey: i => i.formattedProblemaInicial || i.problemaInicial || '' },
            { id: 'col-problema-encontrado', label: 'Problema Encontrado', getKey: i => i.formattedProblemaEncontrado || i.problemaEncontrado || '' },
            { id: 'col-plaqueta', label: 'Plaqueta Inicial', getKey: i => i.formattedPlaquetaInicial || i.plaquetaInicial || '' },
            { id: 'col-plaqueta-final', label: 'Plaqueta Final', getKey: i => i.formattedPlaquetaFinal || i.plaquetaFinal || '' },
            { id: 'col-endereco', label: 'Endereço / Local', getKey: i => i.isPraca && i.pracaNome ? `Praça: ${i.pracaNome} - ${i.endereco}` : (i.endereco || (i.addressPoints ? i.addressPoints.join(' | ') : '')) },
            { id: 'col-operador', label: 'Operador Abertura', getKey: i => i.displayOperadorAbertura || i.operador || '' },
            { id: 'col-operador-finalizacao', label: 'Operador Finalização', getKey: i => i.displayOperadorFinalizacao || '' },
            { id: 'col-municipe', label: 'Munícipe', getKey: i => i.municipeNome || '' },
            { id: 'col-coordenadas', label: 'Coordenada Inicial', getKey: i => i.formattedCoordenadaInicial || i.coordenadaInicial || '' },
            { id: 'col-coordenada-reparo', label: 'Coordenada Reparo', getKey: i => i.formattedCoordenadaReparo || i.coordenadaReparo || '' },
            { id: 'col-eletricistas', label: 'Qtd. Eletricistas (Praça)', getKey: i => i.isPraca ? i.qtdEletricistas : '' },
            { id: 'col-tempo-total', label: 'Tempo Total Minutos (Praça)', getKey: i => i.isPraca && i.tempoTotalMinutos !== null ? i.tempoTotalMinutos : '' },
            { id: 'col-sessoes', label: 'Histórico de Sessões (Praça)', getKey: i => i.isPraca ? (i.sessoesFormatted || '') : '' },
            { id: 'col-pontos-iniciais', label: 'Pontos Iniciais (JSON)', getKey: i => i.pontosIniciaisFormatted || '' },
            { id: 'col-pontos-finais', label: 'Pontos Finais (JSON)', getKey: i => i.pontosFinaisFormatted || '' },
            { id: 'col-materiais', label: 'Materiais Utilizados', getKey: i => i.materiais || '' }
        ];

        const selectedCols = colDefinitions.filter(col => {
            const el = document.getElementById(col.id);
            return el ? el.checked : true;
        });

        if (selectedCols.length === 0) {
            window.showAlertModal('Por favor, selecione pelo menos uma coluna para exportar.');
            return;
        }

        const headers = selectedCols.map(c => c.label);
        let csvLines = [headers.join(';')];

        this.filteredList.forEach(item => {
            const row = selectedCols.map(c => this.escapeCSVCell(c.getKey(item)));
            csvLines.push(row.join(';'));
        });

        const dateStr = new Date().toISOString().split('T')[0];
        this.downloadCSV(`Relatorio_OS_Filtrado_Personalizado_${dateStr}.csv`, csvLines.join('\n'));
    }

    /**
     * Exibe o dropdown com todas as opções de materiais do contrato para substituição em lote
     */
    mostrarTodosMateriaisLote() {
        const input = document.getElementById('input-novo-material-lote');
        const filterVal = input ? input.value.trim().toLowerCase() : '';
        this.renderDropdownMateriaisLote(filterVal);
    }

    /**
     * Filtra o dropdown de materiais do contrato conforme digitação
     */
    filtrarMateriaisLote() {
        const input = document.getElementById('input-novo-material-lote');
        const filterVal = input ? input.value.trim().toLowerCase() : '';
        this.renderDropdownMateriaisLote(filterVal);
    }

    /**
     * Renderiza o menu suspenso de sugestões (estilo dropdown-lista do Finalizar.html)
     */
    renderDropdownMateriaisLote(filterText = '') {
        const dropdown = document.getElementById('dropdown-materiais-lote');
        if (!dropdown) return;

        dropdown.innerHTML = '';

        if (!this.materiaisContratoCache || this.materiaisContratoCache.length === 0) {
            dropdown.style.display = 'none';
            return;
        }

        const filtered = this.materiaisContratoCache.filter(row => {
            const dbDesc = (row['Material/Serviço'] || row.Material || row.Serviço || row.descricao || row.nome || row.material || row.item || row['material_servico'] || row['material/servico'] || '').trim();
            const dbMarca = (row.Marca || row.marca || row.Fabricante || row.fabricante || '').trim();
            const fullText = `${dbMarca} ${dbDesc}`.toLowerCase();
            return !filterText || fullText.includes(filterText);
        });

        if (filtered.length === 0) {
            dropdown.style.display = 'none';
            return;
        }

        filtered.slice(0, 40).forEach(row => {
            const dbDesc = (row['Material/Serviço'] || row.Material || row.Serviço || row.descricao || row.nome || row.material || row.item || row['material_servico'] || row['material/servico'] || '').trim();
            const dbMarca = (row.Marca || row.marca || row.Fabricante || row.fabricante || '').trim();
            const dbUnid = (row['Unidade de Medida'] || row.Unidade || row.unidade || row.und || '').trim();
            const labelStr = dbMarca ? `${dbMarca} - ${dbDesc} (${dbUnid || 'UN'})` : `${dbDesc} (${dbUnid || 'UN'})`;

            const itemDiv = document.createElement('div');
            itemDiv.className = 'dropdown-item flex items-center justify-between gap-2';
            itemDiv.innerHTML = `
                <div class="flex items-center gap-2 min-w-0">
                    <span class="material-symbols-outlined text-[16px] text-purple-600 shrink-0">inventory_2</span>
                    <span class="truncate font-semibold text-on-surface text-xs">${labelStr}</span>
                </div>
                ${dbMarca ? `<span class="text-[10px] font-mono font-bold uppercase bg-purple-100 text-purple-800 px-1.5 py-0.5 rounded border border-purple-200 shrink-0">${dbMarca}</span>` : ''}
            `;

            itemDiv.onmousedown = (e) => {
                e.preventDefault();
                const input = document.getElementById('input-novo-material-lote');
                if (input) input.value = labelStr;
                dropdown.style.display = 'none';
            };

            dropdown.appendChild(itemDiv);
        });

        dropdown.style.display = 'block';
    }

    /**
     * Sincroniza o estado do checkbox "Selecionar Todos para Lote" com os itens individuais
     */
    atualizarCheckboxSelecionarTodos() {
        const checkboxes = Array.from(document.querySelectorAll('#tbody-protocolos-item .chk-protocolo-lote'));
        const checkedBoxes = Array.from(document.querySelectorAll('#tbody-protocolos-item .chk-protocolo-lote:checked'));
        const chkMaster = document.getElementById('chk-selecionar-todos-protocolos');
        if (chkMaster) {
            chkMaster.checked = (checkboxes.length > 0 && checkedBoxes.length === checkboxes.length);
            chkMaster.indeterminate = (checkedBoxes.length > 0 && checkedBoxes.length < checkboxes.length);
        }
    }

    /**
     * Abre o modal de Detalhamento e Substituição em Lote para um item do relatório de medição
     * @param {Object} item - Objeto do item agregador
     */
    abrirModalDetalhesMedicao(item) {
        if (!item) return;
        this.selectedMedicaoItem = item;

        const modal = document.getElementById('modal-detalhes-medicao');
        const elMarca = document.getElementById('info-modal-marca');
        const elDesc = document.getElementById('info-modal-descricao');
        const elQtdTotal = document.getElementById('info-modal-qtd-total');
        const elCountOSs = document.getElementById('info-modal-count-oss');
        const elCategoria = document.getElementById('badge-item-categoria');
        const elUnitSemBdi = document.getElementById('info-modal-unit-sem-bdi');
        const elUnitComBdi = document.getElementById('info-modal-unit-com-bdi');
        const elTotalMedido = document.getElementById('info-modal-total-medido');
        const inputNovoMat = document.getElementById('input-novo-material-lote');
        const inputQtdDe = document.getElementById('input-qtd-de-lote');
        const inputQtdPara = document.getElementById('input-qtd-para-lote');
        const tbodyProt = document.getElementById('tbody-protocolos-item');

        const formatCurrency = (val) => {
            return (Number(val) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
        };

        if (elMarca) elMarca.textContent = item.marca || 'PRÓPRIO';
        if (elDesc) elDesc.textContent = item.descricao || 'Item sem descrição';
        if (elQtdTotal) elQtdTotal.textContent = (item.unidade === 'H' ? item.quantidadeTotal.toFixed(2) : item.quantidadeTotal.toLocaleString('pt-BR')) + ' ' + item.unidade;
        if (elCountOSs) elCountOSs.textContent = `${item.protocolosSet.size} OS(s)`;
        if (elCategoria) elCategoria.textContent = item.categoria || 'Material';
        if (elUnitSemBdi) elUnitSemBdi.textContent = formatCurrency(item.valorUnitario);
        if (elUnitComBdi) elUnitComBdi.textContent = formatCurrency(item.valorUnitarioBdi);
        if (elTotalMedido) elTotalMedido.textContent = formatCurrency(item.valorTotalComBdi);
        if (inputNovoMat) inputNovoMat.value = '';
        if (inputQtdDe) inputQtdDe.value = '1';
        if (inputQtdPara) inputQtdPara.value = '1';

        // Esconde dropdown prévio
        const dropdownLote = document.getElementById('dropdown-materiais-lote');
        if (dropdownLote) dropdownLote.style.display = 'none';

        // Preenche a tabela de protocolos afetados
        if (tbodyProt) {
            tbodyProt.innerHTML = '';
            const protArray = Array.from(item.protocolosSet);

            // Filtra os chamados correspondentes na lista principal
            const chamadosEnvolvidos = this.chamadosList.filter(ch => protArray.includes(ch.protocolo) || protArray.includes(ch.id));

            if (chamadosEnvolvidos.length === 0) {
                tbodyProt.innerHTML = `
                    <tr>
                        <td colspan="6" class="py-6 text-center text-on-surface-variant italic">Nenhum protocolo encontrado na memória local.</td>
                    </tr>
                `;
            } else {
                chamadosEnvolvidos.forEach(chamado => {
                    const tr = document.createElement('tr');
                    tr.className = 'border-b border-outline-variant/40 hover:bg-purple-50/60 transition-colors align-middle cursor-pointer group';
                    
                    // Permite abrir os detalhes da OS ao clicar em qualquer lugar da linha (exceto checkbox e botões)
                    tr.onclick = (e) => {
                        if (e.target.tagName === 'INPUT' || e.target.closest('input') || e.target.closest('button')) return;
                        window.abrirDetalhesOSModal(chamado.protocolo);
                    };

                    const isPraca = chamado.isPraca;
                    const stNorm = chamado.normalizedStatus;

                    let badgeSt = 'bg-secondary-fixed text-on-secondary-fixed-variant border-secondary/30';
                    if (stNorm === 'concluida') badgeSt = 'bg-emerald-100 text-emerald-800 border-emerald-200';
                    else if (stNorm === 'cancelada' || stNorm === 'rejeitada') badgeSt = 'bg-error-container text-on-error-container border-error/25';
                    else if (stNorm === 'pendente') badgeSt = 'bg-amber-100 text-amber-800 border-amber-200';

                    // Problema Encontrado com formatação e badge idêntico ao OSController
                    const rawProblemText = chamado.problemaEncontrado || chamado.problemaInicial || 'Outros problemas';
                    const problemText = (window.ChamadoModel && window.ChamadoModel.formatLocationText)
                        ? window.ChamadoModel.formatLocationText(rawProblemText)
                        : String(rawProblemText).trim();
                    const probLower = problemText.toLowerCase();

                    let problemBgColor = 'bg-surface-container-low text-on-surface-variant border border-outline-variant';
                    if (probLower.includes('queimada') || probLower.includes('apagada') || probLower.includes('intermitente') || probLower.includes('sem luz')) {
                        problemBgColor = 'bg-warning-container text-on-warning-container border border-warning/30';
                    } else if (probLower.includes('acesa')) {
                        problemBgColor = 'bg-secondary-fixed text-on-secondary-fixed-variant border border-secondary/30';
                    } else if (probLower.includes('quebrada') || probLower.includes('braço') || probLower.includes('braco') || probLower.includes('danificada')) {
                        problemBgColor = 'bg-orange-100 text-orange-800 border border-orange-200';
                    } else if (probLower.includes('nenhum')) {
                        problemBgColor = 'bg-success-container text-on-success-container border border-success/30';
                    }

                    // Calcula a quantidade deste item específico nesta OS
                    let qtdItemNestaOS = 0;
                    const rawMats = (chamado.materiaisConsolidados && chamado.materiaisConsolidados.length > 0)
                        ? chamado.materiaisConsolidados
                        : (chamado.materialsList || []);
                    
                    rawMats.forEach(m => {
                        let mStr = typeof m === 'string' ? m : (m.nome || m.descricao || m.material || '');
                        let mQtd = typeof m === 'object' ? (m.qtd || m.quantidade || 1) : 1;
                        if (typeof m === 'string') {
                            const matchX = mStr.match(/\(x(\d+)\)/i);
                            if (matchX) mQtd = parseInt(matchX[1], 10) || 1;
                        }
                        const resolved = this.resolveMarcaEMaterial(mStr);
                        if (resolved.desc.toUpperCase() === item.descricao.toUpperCase() || mStr.toUpperCase().includes(item.descricao.toUpperCase())) {
                            qtdItemNestaOS += Number(mQtd);
                        }
                    });

                    if (qtdItemNestaOS === 0) qtdItemNestaOS = 1;

                    tr.innerHTML = `
                        <td class="py-2.5 px-3.5 text-center" onclick="event.stopPropagation()">
                            <input type="checkbox" class="chk-protocolo-lote rounded text-purple-700 focus:ring-purple-600 cursor-pointer" data-protocolo="${chamado.protocolo}" checked onchange="window.relatorioController.atualizarCheckboxSelecionarTodos()" />
                        </td>
                        <td class="py-2.5 px-3.5 font-mono font-bold text-on-surface group-hover:text-purple-700 transition-colors">
                            <span class="underline underline-offset-2 decoration-purple-300">${chamado.protocolo}</span>
                        </td>
                        <td class="py-2.5 px-3.5 whitespace-nowrap">
                            <div class="flex items-center gap-1.5">
                                <span class="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${isPraca ? 'bg-purple-100 text-purple-800' : 'bg-surface-container-low text-on-surface-variant'}">${isPraca ? 'Praça' : 'Viária'}</span>
                                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeSt}">${chamado.statusBadgeLabel || chamado.status}</span>
                            </div>
                        </td>
                        <td class="py-2.5 px-3.5 whitespace-nowrap">
                            <span class="px-2.5 py-1 rounded-full text-[11px] font-bold inline-block text-center shadow-2xs ${problemBgColor}">
                                ${problemText}
                            </span>
                        </td>
                        <td class="py-2.5 px-3.5 max-w-[220px] truncate text-on-surface-variant font-medium" title="${chamado.endereco}">
                            ${chamado.endereco || 'Sem endereço'}
                        </td>
                        <td class="py-2.5 px-3.5 text-center font-mono font-bold text-purple-700">
                            ${qtdItemNestaOS} ${item.unidade}
                        </td>
                    `;

                    tbodyProt.appendChild(tr);
                });
            }
        }

        this.atualizarCheckboxSelecionarTodos();
        if (modal) {
            modal.classList.add('modal-mobile-fullscreen');
            modal.classList.remove('hidden');
        }
    }

    fecharModalDetalhesMedicao() {
        const modal = document.getElementById('modal-detalhes-medicao');
        if (modal) modal.classList.add('hidden');
        this.selectedMedicaoItem = null;
    }

    toggleSelecionarTodosProtocolos(checked) {
        const checkboxes = document.querySelectorAll('#tbody-protocolos-item .chk-protocolo-lote');
        checkboxes.forEach(cb => cb.checked = checked);
    }

    /**
     * Executa a substituição do item em lote nos protocolos selecionados
     */
    async executarSubstituicaoLote() {
        if (!this.selectedMedicaoItem) {
            window.showAlertModal('Nenhum item selecionado para substituição.');
            return;
        }

        const inputNovoMat = document.getElementById('input-novo-material-lote');
        const inputQtdDe = document.getElementById('input-qtd-de-lote');
        const inputQtdPara = document.getElementById('input-qtd-para-lote');
        const btnExecutar = document.getElementById('btn-executar-substituicao-lote');

        const novoMatValue = inputNovoMat ? inputNovoMat.value.trim() : '';
        const qtdDe = inputQtdDe ? (parseInt(inputQtdDe.value, 10) || 1) : 1;
        const qtdPara = inputQtdPara ? (parseInt(inputQtdPara.value, 10) || 1) : 1;

        if (!novoMatValue) {
            window.showAlertModal('Por favor, digite ou selecione o novo material para realizar a substituição em lote.');
            if (inputNovoMat) inputNovoMat.focus();
            return;
        }

        const checkboxes = Array.from(document.querySelectorAll('#tbody-protocolos-item .chk-protocolo-lote:checked'));
        if (checkboxes.length === 0) {
            window.showAlertModal('Selecione pelo menos um protocolo na lista para aplicar a substituição.');
            return;
        }

        const itemAntigoDesc = this.selectedMedicaoItem.descricao;
        const numProtocolos = checkboxes.length;

        const confirmMsg = `Tem certeza que deseja substituir o item:\n\n` +
            `❌ ITEM ORIGINAL: "${itemAntigoDesc}"\n` +
            `✅ NOVO ITEM: "${novoMatValue}"\n\n` +
            `📊 QUANTIDADE: De ${qtdDe} para ${qtdPara}\n\n` +
            `em ${numProtocolos} protocolo(s) selecionado(s)?\n\n` +
            `Esta alteração atualizará os registros do banco de dados e gravará o histórico de auditamento com seu usuário.`;

        if (!await window.showConfirmModal(confirmMsg)) return;

        if (btnExecutar) {
            btnExecutar.disabled = true;
            btnExecutar.innerHTML = `<span class="material-symbols-outlined text-[18px] animate-spin">sync</span> Substituindo...`;
        }

        try {
            let sucessos = 0;

            for (const cb of checkboxes) {
                const protStr = cb.getAttribute('data-protocolo');
                const chamado = this.chamadosList.find(c => c.protocolo === protStr || c.id === protStr);

                if (!chamado) continue;

                // 1. Atualiza fechamentos_os (se houver)
                let alterouFech = false;
                let ultimosNovosMatsFech = null;
                if (chamado.fechamentosList && chamado.fechamentosList.length > 0) {
                    for (const fech of chamado.fechamentosList) {
                        let matArr = Array.isArray(fech.materiais) ? [...fech.materiais] : [];
                        let alterouEsteFech = false;

                        let novosMats = matArr.map(mItem => {
                            let mNome = typeof mItem === 'string' ? mItem : (mItem.nome || mItem.descricao || mItem.material || '');
                            let mQtd = typeof mItem === 'object' ? (mItem.qtd || mItem.quantidade || 1) : 1;

                            if (typeof mItem === 'string') {
                                const matchX = mNome.match(/\(x(\d+)\)/i);
                                if (matchX) mQtd = parseInt(matchX[1], 10) || 1;
                            }

                            const resolved = this.resolveMarcaEMaterial(mNome);
                            if (resolved.desc.toUpperCase() === itemAntigoDesc.toUpperCase() || mNome.toUpperCase().includes(itemAntigoDesc.toUpperCase())) {
                                alterouEsteFech = true;
                                alterouFech = true;
                                return {
                                    nome: novoMatValue,
                                    qtd: qtdPara
                                };
                            }
                            return mItem;
                        });

                        if (alterouEsteFech) {
                            fech.materiais = novosMats;
                            ultimosNovosMatsFech = novosMats;
                        }
                    }
                }

                // 2. Atualiza historico_sessoes / sessoesList (para Praças Públicas)
                let sessoesArr = Array.isArray(chamado.sessoesList) ? chamado.sessoesList : (chamado.historico_sessoes || chamado.historicoSessoes || (chamado.rawRow && chamado.rawRow.historico_sessoes) || []);
                if (typeof sessoesArr === 'string') {
                    try { sessoesArr = JSON.parse(sessoesArr); } catch (e) {}
                }
                let alterouSessoes = false;
                if (Array.isArray(sessoesArr) && sessoesArr.length > 0) {
                    sessoesArr.forEach(sess => {
                        if (sess.materiais && Array.isArray(sess.materiais)) {
                            sess.materiais = sess.materiais.map(mItem => {
                                let mNome = typeof mItem === 'string' ? mItem : (mItem.nome || mItem.descricao || mItem.material || '');
                                let mQtd = typeof mItem === 'object' ? (mItem.qtd || mItem.quantidade || 1) : 1;
                                if (typeof mItem === 'string') {
                                    const matchX = mNome.match(/\(x(\d+)\)/i);
                                    if (matchX) mQtd = parseInt(matchX[1], 10) || 1;
                                }
                                const resolved = this.resolveMarcaEMaterial(mNome);
                                if (resolved.desc.toUpperCase() === itemAntigoDesc.toUpperCase() || mNome.toUpperCase().includes(itemAntigoDesc.toUpperCase())) {
                                    alterouSessoes = true;
                                    return {
                                        nome: novoMatValue,
                                        qtd: qtdPara
                                    };
                                }
                                return mItem;
                            });
                        }
                    });
                    if (alterouSessoes) {
                        chamado.historico_sessoes = sessoesArr;
                        chamado.historicoSessoes = sessoesArr;
                        if (chamado.rawRow) chamado.rawRow.historico_sessoes = sessoesArr;
                    }
                }

                // 3. Atualiza materiais da OS principal
                let matArr = Array.isArray(chamado.materiais) ? [...chamado.materiais] : (Array.isArray(chamado.materialsList) ? [...chamado.materialsList] : (chamado.materialUtilizado ? [chamado.materialUtilizado] : []));
                let alterouOS = false;
                let novosMatsOS = matArr.map(mItem => {
                    let mNome = typeof mItem === 'string' ? mItem : (mItem.nome || mItem.descricao || mItem.material || '');
                    let mQtd = typeof mItem === 'object' ? (mItem.qtd || mItem.quantidade || 1) : 1;

                    if (typeof mItem === 'string') {
                        const matchX = mNome.match(/\(x(\d+)\)/i);
                        if (matchX) mQtd = parseInt(matchX[1], 10) || 1;
                    }

                    const resolved = this.resolveMarcaEMaterial(mNome);
                    if (resolved.desc.toUpperCase() === itemAntigoDesc.toUpperCase() || mNome.toUpperCase().includes(itemAntigoDesc.toUpperCase())) {
                        alterouOS = true;
                        return {
                            nome: novoMatValue,
                            qtd: qtdPara
                        };
                    }
                    return mItem;
                });

                if (alterouOS || alterouFech || alterouSessoes) {
                    const payloadFinal = ultimosNovosMatsFech || novosMatsOS;
                    chamado.materiais = payloadFinal;
                    chamado.materialUtilizado = payloadFinal.map(m => (m.qtd && m.qtd > 1 ? `${m.nome} (x${m.qtd})` : (m.nome || m))).join(' | ');
                    if (chamado.rawRow) {
                        chamado.rawRow.materiais = payloadFinal;
                        chamado.rawRow.material_utilizado = chamado.materialUtilizado;
                    }

                    if (this.service) {
                        const sessPayload = alterouSessoes ? sessoesArr : null;
                        if (chamado.fechamentosList && chamado.fechamentosList.length > 0) {
                            for (const fech of chamado.fechamentosList) {
                                await this.service.updateMaterial(chamado.protocolo, fech.materiais || payloadFinal, fech.id, fech.numero, sessPayload);
                            }
                        } else {
                            await this.service.updateMaterial(chamado.protocolo, payloadFinal, null, null, sessPayload);
                        }
                    }
                }

                // Registra o Log de Auditoria em Lote
                if (window.LogsRepository) {
                    await window.LogsRepository.registrarLog({
                        protocolo: chamado.protocolo,
                        tabelaOrigem: chamado.isPraca ? 'ordens_servico_pracas' : 'ordens_servico',
                        tipoAcao: 'ALTERACAO_MATERIAL_EM_LOTE',
                        descricao: `Substituição em lote no Relatório de Medição: "${itemAntigoDesc}" alterado para "${novoMatValue}" (De ${qtdDe} para ${qtdPara})`,
                        dadosAnteriores: { material_anterior: itemAntigoDesc, quantidade_de: qtdDe },
                        dadosNovos: { material_novo: novoMatValue, quantidade_para: qtdPara },
                        origemTela: 'Relatorio - Medicao'
                    });
                }

                sucessos++;
            }

            window.showAlertModal(`✅ Substituição em lote realizada com sucesso em ${sucessos} protocolo(s)!`);
            this.fecharModalDetalhesMedicao();

            await this.loadData();
        } catch (err) {
            console.error('❌ [RelatorioController] Erro ao executar substituição em lote:', err);
            window.showAlertModal('⚠️ Ocorreu uma falha ao processar algumas alterações. Verifique o console para detalhes.');
        } finally {
            if (btnExecutar) {
                btnExecutar.disabled = false;
                btnExecutar.innerHTML = `<span class="material-symbols-outlined text-[18px]">transform</span><span>Mudar em Lote</span>`;
            }
        }
    }

}

window.RelatorioController = RelatorioController;

// Global helper for OS detail modal router across controllers
window.abrirDetalhesOSModal = function(id) {
    if (window.osController && typeof window.osController.abrirDetalhesOSModal === 'function') {
        if (!window.osController.chamadosList || window.osController.chamadosList.length === 0) {
            if (window.relatorioController && window.relatorioController.chamadosList) {
                window.osController.chamadosList = window.relatorioController.chamadosList;
            }
        }
        return window.osController.abrirDetalhesOSModal(id);
    }
    if (typeof window.abrirModalDetalhesPrincipal === 'function') {
        window.abrirModalDetalhesPrincipal(id);
    } else {
        console.warn('Controller não encontrado para abrir detalhes da OS:', id);
    }
};

if (typeof window.toggleInlinePoints !== 'function') {
    window.toggleInlinePoints = function(btn, extraCount, event) {
        if (event) {
            event.stopPropagation();
            event.preventDefault();
        }
        const container = btn.closest('td');
        if (!container) return;
        const extraPoints = container.querySelector('.extra-points');
        const btnText = btn.querySelector('.btn-text');
        const btnIcon = btn.querySelector('.btn-icon');

        if (extraPoints) {
            const isHidden = extraPoints.classList.contains('hidden');
            if (isHidden) {
                extraPoints.classList.remove('hidden');
                extraPoints.classList.add('flex');
                if (btnText) btnText.textContent = 'Recolher';
                if (btnIcon) btnIcon.textContent = 'expand_less';
            } else {
                extraPoints.classList.add('hidden');
                extraPoints.classList.remove('flex');
                if (btnText) btnText.textContent = `+${extraCount}`;
                if (btnIcon) btnIcon.textContent = 'expand_more';
            }
        }
    };
}

function initController() {
    if (!window.relatorioController) {
        window.relatorioController = new RelatorioController();
        window.relatorioController.init();
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initController);
} else {
    initController();
}

})();

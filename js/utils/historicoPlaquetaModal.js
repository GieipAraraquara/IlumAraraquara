(function () {
    function ensureModalInjected() {
        if (document.getElementById('modal-historico-plaqueta')) return;
        const wrapper = document.createElement('div');
        wrapper.innerHTML = `<!-- MODAL 4: HISTÓRICO DE POSIÇÕES DA PLAQUETA COM MAPA DE EVOLUÇÃO -->
<div id="modal-historico-plaqueta" onclick="if (event.target === this) window.fecharModalHistoricoPlaqueta()" class="modal-mobile-fullscreen fixed inset-0 z-[70000] hidden flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-md transition-opacity duration-300">
    <div id="modal-historico-plaqueta-box" class="bg-surface-container-lowest border border-outline-variant rounded-2xl shadow-2xl max-w-6xl w-full h-[90vh] max-h-[760px] overflow-hidden flex flex-col text-on-surface transform transition-all duration-300 scale-95 opacity-0">
        <!-- Header -->
        <div class="flex items-center justify-between gap-2 px-3 sm:px-5 py-3 border-b border-outline-variant bg-surface-container-low flex-shrink-0">
            <div class="flex items-center gap-3 min-w-0">
                <div class="w-10 h-10 rounded-xl bg-special-container text-on-special-container flex items-center justify-center flex-shrink-0">
                    <span class="material-symbols-outlined text-[24px]">route</span>
                </div>
                <div class="min-w-0">
                    <div class="flex items-center gap-2 flex-wrap">
                        <h3 class="text-base sm:text-lg font-bold text-on-surface" id="historico-modal-titulo">Evolução & Trajetória: Plaqueta #---</h3>
                        <span id="historico-modal-badge-total" class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-special-container text-on-special-container border border-special/25">0 posições registradas</span>
                    </div>
                    <p class="text-xs text-on-surface-variant font-medium">Linha do tempo visual: acompanhe a evolução geográfica, de onde ela partiu e para onde foi.</p>
                </div>
            </div>
            <div class="flex items-center gap-2 shrink-0">
                <button type="button" onclick="window.fecharModalHistoricoPlaqueta()" class="min-w-[40px] min-h-[40px] shrink-0 text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high p-1.5 rounded-full transition-colors cursor-pointer flex items-center justify-center">
                    <span class="material-symbols-outlined text-[22px]">close</span>
                </button>
            </div>
        </div>

        <!-- Abas Mobile (< 768px) -->
        <div class="md:hidden grid grid-cols-2 gap-2 px-3 py-2 bg-surface-container-low border-b border-outline-variant flex-shrink-0">
            <button type="button" id="hist-mobile-tab-lista" onclick="window.alternarAbaHistoricoPlaquetaMobile('lista')" class="min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold border bg-special-container text-on-special-container border-special/30 flex items-center justify-center gap-1.5 transition-colors cursor-pointer">
                <span class="material-symbols-outlined text-[16px]">history</span>
                <span>Trajetória</span>
            </button>
            <button type="button" id="hist-mobile-tab-mapa" onclick="window.alternarAbaHistoricoPlaquetaMobile('mapa')" class="min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-bold border border-transparent text-on-surface-variant hover:bg-surface-container-high flex items-center justify-center gap-1.5 transition-colors cursor-pointer">
                <span class="material-symbols-outlined text-[16px]">map</span>
                <span>Mapa</span>
            </button>
        </div>

        <!-- Body Dividido em 2 Colunas: Lista Cronológica à Esquerda e Mapa Interativo de Trajetória à Direita -->
        <div class="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
            <!-- Coluna 1: Linha do Tempo e Tabela de Registros -->
            <div id="hist-panel-lista" class="w-full md:w-1/2 flex-1 md:flex-none min-h-0 flex flex-col border-b md:border-b-0 md:border-r border-outline-variant bg-background">
                <div class="p-3 bg-surface-container-lowest border-b border-outline-variant flex items-center justify-between text-xs">
                    <span class="font-bold text-on-surface uppercase tracking-wider flex items-center gap-1.5">
                        <span class="material-symbols-outlined text-[16px] text-special">history</span>
                        <span>Passo a Passo da Trajetória</span>
                    </span>
                    <span class="text-[11px] text-on-surface-variant font-medium">Clique em um ponto para focar no mapa</span>
                </div>

                <div class="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3">
                    <div id="historico-loading" class="text-center py-10 text-on-surface-variant font-medium hidden">
                        <span class="material-symbols-outlined text-[32px] animate-spin text-special mb-2">sync</span>
                        <p>Carregando histórico do Supabase...</p>
                    </div>

                    <div id="historico-empty" class="text-center py-12 text-on-surface-variant hidden">
                        <span class="material-symbols-outlined text-[40px] text-on-surface-variant/40 mb-2">location_off</span>
                        <p class="font-bold text-on-surface">Nenhum histórico registrado</p>
                        <p class="text-xs text-on-surface-variant/75 mt-1">As alterações de posição desta plaqueta serão gravadas automaticamente aqui.</p>
                    </div>

                    <!-- Container da Linha do Tempo de Movimentações -->
                    <div id="historico-timeline-list" class="space-y-2.5">
                        <!-- Itens gerados dinamicamente via JS -->
                    </div>
                </div>
            </div>

            <!-- Coluna 2: Mapa Mapbox da Trajetória com Linhas Conectadas -->
            <div id="hist-panel-mapa" class="hidden md:flex w-full md:w-1/2 flex-1 md:flex-none min-h-0 flex-col bg-surface-container-low relative">
                <!-- Overlay Informativo do Mapa -->
                <div class="absolute top-3 left-3 right-3 z-10 flex items-center justify-between gap-2 pointer-events-none">
                    <div class="bg-surface-container-lowest/90 backdrop-blur-md border border-outline-variant px-3 py-1.5 rounded-xl shadow-xs text-xs pointer-events-auto flex items-center gap-2">
                        <span class="inline-flex items-center gap-1 font-bold text-on-surface">
                            <span class="w-2.5 h-2.5 rounded-full bg-secondary"></span> Origem Inicial
                        </span>
                        <span class="text-outline-variant">&bull;</span>
                        <span class="inline-flex items-center gap-1 font-bold text-on-surface">
                            <span class="w-2.5 h-2.5 rounded-full bg-success"></span> Posição Atual
                        </span>
                    </div>
                    <button type="button" onclick="window.reajustarZoomTrajetoriaPlaqueta()" 
                            class="bg-surface-container-lowest/90 hover:bg-surface-container-lowest backdrop-blur-md border border-outline-variant text-on-surface p-2 rounded-xl shadow-xs text-xs font-bold pointer-events-auto flex items-center gap-1 hover:text-special transition-all cursor-pointer" 
                            title="Enquadrar toda a trajetória">
                        <span class="material-symbols-outlined text-[17px]">zoom_out_map</span>
                        <span class="hidden sm:inline">Enquadrar Todos</span>
                    </button>
                </div>

                <!-- Canvas Mapbox -->
                <div id="mapa-trajetoria-plaqueta-canvas" class="w-full h-full flex-1 min-h-[300px]"></div>

                <!-- Rodapé informativo do mapa -->
                <div class="p-2.5 bg-surface-container-lowest border-t border-outline-variant text-[11px] text-on-surface-variant flex items-center justify-between">
                    <span id="hist-mapa-dist-total">Deslocamento total acumulado: calculando...</span>
                    <span class="font-medium text-special">Setas indicam o sentido do deslocamento</span>
                </div>
            </div>
        </div>
    </div>
</div>`;
        while (wrapper.firstElementChild) {
            document.body.appendChild(wrapper.firstElementChild);
        }
    }

        let trajetoriaMapboxInstance = null;
        let trajetoriaMarkers = [];
        let trajetoriaCoordsList = [];

        window.alternarAbaHistoricoPlaquetaMobile = function(aba, options = {}) {
            const isMapa = (aba === 'mapa');
            const tabLista = document.getElementById('hist-mobile-tab-lista');
            const tabMapa = document.getElementById('hist-mobile-tab-mapa');
            const panelLista = document.getElementById('hist-panel-lista');
            const panelMapa = document.getElementById('hist-panel-mapa');

            const activeClasses = ['bg-special-container', 'text-on-special-container', 'border-special/30'];
            const inactiveClasses = ['border-transparent', 'text-on-surface-variant', 'hover:bg-surface-container-high'];

            if (tabLista && tabMapa) {
                if (isMapa) {
                    tabLista.classList.remove(...activeClasses);
                    tabLista.classList.add(...inactiveClasses);
                    tabMapa.classList.remove(...inactiveClasses);
                    tabMapa.classList.add(...activeClasses);
                } else {
                    tabMapa.classList.remove(...activeClasses);
                    tabMapa.classList.add(...inactiveClasses);
                    tabLista.classList.remove(...inactiveClasses);
                    tabLista.classList.add(...activeClasses);
                }
            }

            if (panelLista && panelMapa && window.innerWidth < 768) {
                if (isMapa) {
                    panelLista.classList.add('hidden', 'md:flex');
                    panelMapa.classList.remove('hidden');
                    panelMapa.classList.add('flex');
                } else {
                    panelMapa.classList.add('hidden', 'md:flex');
                    panelLista.classList.remove('hidden');
                    panelLista.classList.add('flex');
                }
            } else if (panelLista && panelMapa) {
                panelLista.classList.remove('hidden');
                panelLista.classList.add('flex');
                panelMapa.classList.add('hidden', 'md:flex');
            }

            if (isMapa) {
                setTimeout(() => {
                    if (trajetoriaMapboxInstance && typeof trajetoriaMapboxInstance.resize === 'function') {
                        trajetoriaMapboxInstance.resize();
                    }
                    if (!options.skipFitBounds && Array.isArray(trajetoriaCoordsList) && trajetoriaCoordsList.length > 0 && typeof window.reajustarZoomTrajetoriaPlaqueta === 'function') {
                        window.reajustarZoomTrajetoriaPlaqueta();
                    }
                }, 80);
            }
        };

        window.abrirModalHistoricoPlaqueta = async function(identificacao) {
            const modal = document.getElementById('modal-historico-plaqueta');
            const modalBox = document.getElementById('modal-historico-plaqueta-box');
            const titulo = document.getElementById('historico-modal-titulo');
            const badgeTotal = document.getElementById('historico-modal-badge-total');
            const loading = document.getElementById('historico-loading');
            const empty = document.getElementById('historico-empty');
            const listContainer = document.getElementById('historico-timeline-list');
            const distTotalEl = document.getElementById('hist-mapa-dist-total');

            if (!modal || !modalBox) return;

            modal.classList.add('modal-mobile-fullscreen');
            window.alternarAbaHistoricoPlaquetaMobile('lista');

            const plqFormatada = String(identificacao || '').replace(/^#/, '').trim().toUpperCase();
            if (titulo) titulo.innerText = `Evolução & Trajetória: Plaqueta #${plqFormatada}`;
            if (badgeTotal) badgeTotal.innerText = `Buscando...`;
            if (distTotalEl) distTotalEl.innerText = `Calculando deslocamento...`;

            modal.classList.remove('hidden');
            setTimeout(() => {
                modalBox.classList.remove('scale-95', 'opacity-0');
                modalBox.classList.add('scale-100', 'opacity-100');
            }, 30);

            if (loading) loading.classList.remove('hidden');
            if (empty) empty.classList.add('hidden');
            if (listContainer) listContainer.innerHTML = '';

            // Limpar marcadores anteriores do mapa de trajetória
            trajetoriaMarkers.forEach(m => m.remove());
            trajetoriaMarkers = [];
            trajetoriaCoordsList = [];

            const client = (typeof obterSupabaseClient === 'function') ? obterSupabaseClient() : window.supabaseClient;
            if (!client) {
                if (loading) loading.classList.add('hidden');
                if (empty) {
                    empty.classList.remove('hidden');
                    empty.querySelector('p').innerText = "Erro: Cliente Supabase não disponível.";
                }
                return;
            }

            try {
                // Buscar todo o histórico ordenado cronologicamente (do mais antigo para o mais novo para traçar o caminho)
                const idsParaBuscar = [plqFormatada, `#${plqFormatada}`];
                const { data, error } = await client
                    .from('historico_localizacao_plaquetas')
                    .select('*')
                    .in('identificacao', idsParaBuscar)
                    .order('created_at', { ascending: true });

                if (loading) loading.classList.add('hidden');

                if (error) {
                    console.error('❌ Erro ao buscar histórico da plaqueta:', error);
                    if (empty) {
                        empty.classList.remove('hidden');
                        empty.querySelector('.font-bold').innerText = "Falha ao consultar histórico";
                        empty.querySelector('.text-xs').innerText = error.message;
                    }
                    return;
                }

                if (!data || data.length === 0) {
                    if (empty) empty.classList.remove('hidden');
                    if (badgeTotal) badgeTotal.innerText = '0 posições registradas';
                    if (distTotalEl) distTotalEl.innerText = 'Nenhuma movimentação registrada.';
                    return;
                }

                if (badgeTotal) badgeTotal.innerText = `${data.length} ${data.length === 1 ? 'posição registrada' : 'posições registradas'}`;

                // Filtrar apenas registros com coordenadas válidas para a rota
                const pontosValidos = [];
                let distanciaAcumuladaMetros = 0;

                data.forEach((item, idx) => {
                    const lat = parseFloat(item.latitude);
                    const lng = parseFloat(item.longitude);
                    const hasCoords = !isNaN(lat) && !isNaN(lng) && lat !== 0 && lng !== 0;
                    if (hasCoords) {
                        pontosValidos.push({
                            index: pontosValidos.length + 1,
                            totalPontos: 0, // atualizado abaixo
                            id: item.id,
                            lat: lat,
                            lng: lng,
                            data: item.created_at,
                            usuario: item.usuario || 'Sistema',
                            origem: item.origem || 'HISTORICO',
                            numero_os: item.numero_os,
                            observacao: item.observacao || ''
                        });
                    }
                });

                pontosValidos.forEach(p => p.totalPontos = pontosValidos.length);

                // Calcular distâncias passo a passo
                for (let k = 1; k < pontosValidos.length; k++) {
                    const pAnt = pontosValidos[k - 1];
                    const pAtual = pontosValidos[k];
                    if (typeof calcularDistanciaHaversine === 'function') {
                        const d = calcularDistanciaHaversine({ lat: pAnt.lat, lng: pAnt.lng }, { lat: pAtual.lat, lng: pAtual.lng });
                        pAtual.distanciaDoAnterior = d;
                        distanciaAcumuladaMetros += d;
                    }
                }

                if (distTotalEl) {
                    if (distanciaAcumuladaMetros < 1000) {
                        distTotalEl.innerHTML = `Deslocamento acumulado: <strong class="text-special">${distanciaAcumuladaMetros.toFixed(1)}m</strong> (${pontosValidos.length} pontos geográficos)`;
                    } else {
                        distTotalEl.innerHTML = `Deslocamento acumulado: <strong class="text-special">${(distanciaAcumuladaMetros / 1000).toFixed(2)}km</strong> (${pontosValidos.length} pontos geográficos)`;
                    }
                }

                // Renderizar Itens da Linha do Tempo (ordem cronológica invertida para exibir o mais recente no topo)
                const registrosDecrescente = [...data].reverse();
                if (listContainer) {
                    listContainer.innerHTML = '';
                    registrosDecrescente.forEach((item, revIdx) => {
                        const cronoIndex = data.length - revIdx; // 1 = primeira/inicial, data.length = atual
                        const lat = parseFloat(item.latitude);
                        const lng = parseFloat(item.longitude);
                        const hasCoords = !isNaN(lat) && !isNaN(lng) && lat !== 0 && lng !== 0;

                        const dtStr = item.created_at ? new Date(item.created_at).toLocaleString('pt-BR') : '---';
                        const isPrimeiro = (cronoIndex === 1);
                        const isUltimo = (cronoIndex === data.length);

                        // Encontrar distância deste ponto se houver
                        const pontoCorrespondente = pontosValidos.find(p => p.id === item.id);
                        let distBadge = '';
                        if (pontoCorrespondente && pontoCorrespondente.distanciaDoAnterior !== undefined) {
                            const dVal = pontoCorrespondente.distanciaDoAnterior;
                            const dStr = dVal < 1000 ? `${dVal.toFixed(1)}m` : `${(dVal / 1000).toFixed(2)}km`;
                            distBadge = `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${dVal > 15 ? 'bg-warning-container text-on-warning-container border border-warning/30' : 'bg-success-container text-on-success-container border border-success/30'}">
                                <span class="material-symbols-outlined text-[11px]">straighten</span> Desvio: ${dStr}
                            </span>`;
                        }

                        let dotCor = 'bg-special ring-special-container';
                        let labelPosicao = `Movimentação #${cronoIndex}`;
                        if (isPrimeiro) {
                            dotCor = 'bg-secondary ring-secondary-fixed';
                            labelPosicao = `Origem Inicial (Cadastro)`;
                        } else if (isUltimo) {
                            dotCor = 'bg-success ring-success-container';
                            labelPosicao = `Posição Atual (Mais recente)`;
                        }

                        const cardEl = document.createElement('div');
                        cardEl.id = `hist-card-ponto-${cronoIndex}`;
                        cardEl.className = `p-3 rounded-xl border transition-all cursor-pointer shadow-2xs group ${isUltimo ? 'bg-success-container/40 border-success/35 hover:bg-success-container/60' : isPrimeiro ? 'bg-secondary-fixed/50 border-secondary/30 hover:bg-secondary-fixed/75' : 'bg-surface-container-lowest border-outline-variant hover:border-special/40 hover:bg-special-container/30'}`;
                        cardEl.onclick = () => {
                            if (hasCoords) {
                                if (window.innerWidth < 768 && typeof window.alternarAbaHistoricoPlaquetaMobile === 'function') {
                                    window.alternarAbaHistoricoPlaquetaMobile('mapa', { skipFitBounds: true });
                                    setTimeout(() => {
                                        window.focarPontoTrajetoriaNoMapa(lng, lat, cronoIndex);
                                    }, 90);
                                } else {
                                    window.focarPontoTrajetoriaNoMapa(lng, lat, cronoIndex);
                                }
                            }
                        };

                        // Extrair número da OS caso não venha explícito em item.numero_os mas esteja na observação
                        const osFromObsMatch = item.observacao ? item.observacao.match(/OS\s*#?([A-Za-z0-9_-]+)/i) : null;
                        const osEfetiva = item.numero_os || (osFromObsMatch ? osFromObsMatch[1] : null);

                        // Formatação rica da observação (com links clicáveis para OS e destaque para Postes)
                        let observacaoFormatada = '';
                        if (item.observacao) {
                            let obsTextoSeguro = String(item.observacao)
                                .replace(/&/g, '&amp;')
                                .replace(/</g, '&lt;')
                                .replace(/>/g, '&gt;');

                            // Transformar menções a OS em tags com botão interativo
                            obsTextoSeguro = obsTextoSeguro.replace(/\(OS\s*#?([A-Za-z0-9_-]+)\)/gi, (match, osNum) => {
                                return `(<button type="button" onclick="event.stopPropagation(); window.abrirDetalhesOSModal('${osNum}');" class="inline-flex items-center gap-0.5 font-mono font-bold text-secondary hover:text-on-secondary-fixed-variant hover:underline cursor-pointer" title="Inspecionar OS #${osNum}"><span class="material-symbols-outlined text-[11px]">visibility</span>OS #${osNum}</button>)`;
                            });

                            // Destacar menções a Poste Aéreo
                            obsTextoSeguro = obsTextoSeguro.replace(/Poste Aéreo\s*#?(\d+)/gi, '<strong class="text-secondary font-semibold">Poste Aéreo #$1</strong>');

                            observacaoFormatada = obsTextoSeguro;
                        }

                        cardEl.innerHTML = `
                            <div class="flex items-start gap-2.5">
                                <div class="w-6 h-6 rounded-full ${dotCor} ring-4 text-on-primary text-[10px] font-bold flex items-center justify-center flex-shrink-0 mt-0.5 shadow-xs">
                                    ${cronoIndex}
                                </div>
                                <div class="flex-1 min-w-0">
                                    <div class="flex items-center justify-between gap-1 flex-wrap">
                                        <span class="font-bold text-on-surface text-xs">${labelPosicao}</span>
                                        <span class="text-[11px] text-on-surface-variant font-medium">${dtStr}</span>
                                    </div>
                                    <div class="flex items-center gap-1.5 mt-1 flex-wrap">
                                        ${osEfetiva ? `
                                            <button type="button" onclick="event.stopPropagation(); window.abrirDetalhesOSModal('${osEfetiva}')" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-secondary-fixed/60 hover:bg-secondary-fixed text-on-secondary-fixed-variant font-mono text-[11px] font-bold border border-secondary/25 hover:border-secondary/40 transition-all cursor-pointer shadow-2xs group/os" title="Clique para abrir detalhes completos e fotos da OS #${osEfetiva}">
                                                <span class="material-symbols-outlined text-[13px] group-hover/os:scale-110 transition-transform">receipt_long</span>
                                                <span>#${osEfetiva}</span>
                                                <span class="material-symbols-outlined text-[12px] opacity-70 group-hover/os:opacity-100">open_in_new</span>
                                            </button>
                                        ` : ''}
                                        <span class="inline-flex items-center gap-1 text-[11px] text-on-surface-variant font-medium">
                                            <span class="material-symbols-outlined text-[13px] text-on-surface-variant/70">person</span> ${item.usuario || 'Sistema'}
                                        </span>
                                        ${distBadge}
                                    </div>
                                    <div class="mt-1 text-[11px] font-mono text-on-surface-variant flex items-center justify-between">
                                        <span>${hasCoords ? `${lat.toFixed(5)}, ${lng.toFixed(5)}` : 'Sem coordenadas'}</span>
                                        ${hasCoords ? `<span class="material-symbols-outlined text-[15px] text-special opacity-60 group-hover:opacity-100 transition-opacity" title="Visualizar este ponto no mapa">center_focus_strong</span>` : ''}
                                    </div>
                                    ${observacaoFormatada ? `
                                        <div class="text-[11px] text-on-surface mt-1.5 break-words bg-surface-container-lowest/85 p-2 rounded-lg border border-outline-variant/80 shadow-2xs leading-relaxed">
                                            ${observacaoFormatada}
                                        </div>
                                    ` : ''}
                                </div>
                            </div>
                        `;
                        listContainer.appendChild(cardEl);
                    });
                }

                // Inicializar e Renderizar o Mapa Mapbox de Trajetória
                setTimeout(() => {
                    window.renderizarMapaTrajetoriaPlaqueta(pontosValidos);
                }, 100);

            } catch (err) {
                console.error('❌ Exceção histórico com mapa:', err);
                if (loading) loading.classList.add('hidden');
                if (empty) empty.classList.remove('hidden');
            }
        };

        window.renderizarMapaTrajetoriaPlaqueta = function(pontosValidos) {
            const canvasEl = document.getElementById('mapa-trajetoria-plaqueta-canvas');
            if (!canvasEl) return;

            trajetoriaCoordsList = pontosValidos || [];

            if (trajetoriaCoordsList.length === 0) {
                return;
            }

            // Ponto central padrão
            const pCentro = [trajetoriaCoordsList[trajetoriaCoordsList.length - 1].lng, trajetoriaCoordsList[trajetoriaCoordsList.length - 1].lat];

            if (!trajetoriaMapboxInstance) {
                mapboxgl.accessToken = (typeof MAPBOX_TOKEN !== "undefined" ? MAPBOX_TOKEN : (window.MAPBOX_TOKEN || mapboxgl.accessToken || "pk.eyJ1IjoiaW9jb3N0YSIsImEiOiJjbXJ5dnE0cGgwZXM4MnpwbWEzOHY0NGMxIn0.2zn9iSNiZe4Vd8yuwYYp-A"));
                trajetoriaMapboxInstance = new mapboxgl.Map({
                    container: 'mapa-trajetoria-plaqueta-canvas',
                    style: 'mapbox://styles/mapbox/streets-v12',
                    center: pCentro,
                    zoom: 16
                });
                trajetoriaMapboxInstance.addControl(new mapboxgl.NavigationControl({ showCompass: true }), 'top-right');
            } else {
                trajetoriaMapboxInstance.jumpTo({ center: pCentro, zoom: 16 });
                trajetoriaMapboxInstance.resize();
            }

            trajetoriaMapboxInstance.on('load', () => {
                desenharLinhasTrajetoria();
            });

            if (trajetoriaMapboxInstance.isStyleLoaded()) {
                desenharLinhasTrajetoria();
            }

            function desenharLinhasTrajetoria() {
                // Limpar marcadores anteriores
                trajetoriaMarkers.forEach(m => m.remove());
                trajetoriaMarkers = [];

                const bounds = new mapboxgl.LngLatBounds();
                const lineCoordinates = [];

                trajetoriaCoordsList.forEach((pt, idx) => {
                    const isPrimeiro = (idx === 0);
                    const isUltimo = (idx === trajetoriaCoordsList.length - 1);
                    const coords = [pt.lng, pt.lat];
                    lineCoordinates.push(coords);
                    bounds.extend(coords);

                    // Criar elemento HTML personalizado para o marcador com o número da etapa
                    const elMarker = document.createElement('div');
                    elMarker.className = 'cursor-pointer group transition-transform duration-200 hover:scale-125';

                    let corPin = '#9333ea'; // Roxo padrão
                    let borderPin = '#ffffff';
                    if (isPrimeiro) {
                        corPin = '#2563eb'; // Azul (origem)
                    } else if (isUltimo) {
                        corPin = '#059669'; // Verde (atual)
                    }

                    elMarker.innerHTML = `
                        <div style="background-color: ${corPin}; border: 2.5px solid ${borderPin}; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.3);" 
                             class="w-7 h-7 rounded-full flex items-center justify-center text-on-primary text-xs font-bold ring-2 ring-primary/10">
                            ${pt.index}
                        </div>
                    `;

                    // Extrair OS caso presente
                    const mapOsMatch = pt.observacao ? pt.observacao.match(/OS\s*#?([A-Za-z0-9_-]+)/i) : null;
                    const mapOsEfetiva = pt.numero_os || (mapOsMatch ? mapOsMatch[1] : null);

                    // Popup com detalhes
                    const popupHtml = `
                        <div class="p-2 text-xs font-sans text-on-surface space-y-1.5">
                            <div class="font-bold text-on-surface border-b border-outline-variant pb-1 flex items-center justify-between gap-2">
                                <span>Ponto #${pt.index} ${isPrimeiro ? '(Origem)' : isUltimo ? '(Atual)' : ''}</span>
                                <span class="text-[10px] text-on-surface-variant">${pt.data ? new Date(pt.data).toLocaleDateString('pt-BR') : ''}</span>
                            </div>
                            ${mapOsEfetiva ? `
                                <div class="pt-0.5">
                                    <button type="button" onclick="window.abrirDetalhesOSModal('${mapOsEfetiva}')" class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-secondary-fixed/60 hover:bg-secondary-fixed text-on-secondary-fixed-variant font-mono font-bold text-[11px] border border-secondary/25 cursor-pointer shadow-2xs" title="Abrir Detalhes e Fotos da OS">
                                        <span class="material-symbols-outlined text-[13px]">receipt_long</span>
                                        <span>OS #${mapOsEfetiva}</span>
                                        <span class="material-symbols-outlined text-[11px]">open_in_new</span>
                                    </button>
                                </div>
                            ` : ''}
                            <div class="text-[11px] text-on-surface-variant">Por: <strong>${pt.usuario}</strong></div>
                            ${pt.distanciaDoAnterior !== undefined ? `<div class="text-special font-bold text-[10.5px]">Deslocamento: ${pt.distanciaDoAnterior.toFixed(1)}m</div>` : ''}
                            ${pt.observacao ? `<div class="text-[10.5px] text-on-surface-variant bg-surface-container-low p-1 rounded border border-outline-variant mt-1">${pt.observacao}</div>` : ''}
                        </div>
                    `;

                    const popup = new mapboxgl.Popup({ offset: 15 }).setHTML(popupHtml);

                    const marker = new mapboxgl.Marker({ element: elMarker })
                        .setLngLat(coords)
                        .setPopup(popup)
                        .addTo(trajetoriaMapboxInstance);

                    trajetoriaMarkers.push(marker);
                });

                // Desenhar a linha conectando os pontos no mapa com GeoJSON
                const geojsonLine = {
                    type: 'Feature',
                    properties: {},
                    geometry: {
                        type: 'LineString',
                        coordinates: lineCoordinates
                    }
                };

                const sourceId = 'trajetoria-line-source';
                const layerId = 'trajetoria-line-layer';
                const arrowLayerId = 'trajetoria-arrow-layer';

                if (trajetoriaMapboxInstance.getSource(sourceId)) {
                    trajetoriaMapboxInstance.getSource(sourceId).setData(geojsonLine);
                } else {
                    trajetoriaMapboxInstance.addSource(sourceId, {
                        type: 'geojson',
                        data: geojsonLine
                    });

                    // Linha contínua com gradiente
                    trajetoriaMapboxInstance.addLayer({
                        id: layerId,
                        type: 'line',
                        source: sourceId,
                        layout: {
                            'line-join': 'round',
                            'line-cap': 'round'
                        },
                        paint: {
                            'line-color': '#7c3aed',
                            'line-width': 3.5,
                            'line-dasharray': [2, 1]
                        }
                    });
                }

                // Ajustar zoom aos limites dos pontos
                if (trajetoriaCoordsList.length > 1) {
                    trajetoriaMapboxInstance.fitBounds(bounds, { padding: 60, maxZoom: 17 });
                }
            }
        };

        window.focarPontoTrajetoriaNoMapa = function(lng, lat, pontoIndex) {
            if (!trajetoriaMapboxInstance) return;
            trajetoriaMapboxInstance.flyTo({ center: [lng, lat], zoom: 17.5, essential: true });

            // Abrir popup correspondente
            if (trajetoriaMarkers && trajetoriaMarkers[pontoIndex - 1]) {
                trajetoriaMarkers[pontoIndex - 1].togglePopup();
            }

            // Destacar o card selecionado na lista
            document.querySelectorAll('#historico-timeline-list > div').forEach(card => card.classList.remove('ring-2', 'ring-special'));
            const cardAlvo = document.getElementById(`hist-card-ponto-${pontoIndex}`);
            if (cardAlvo) {
                cardAlvo.classList.add('ring-2', 'ring-special');
            }
        };

        window.reajustarZoomTrajetoriaPlaqueta = function() {
            if (!trajetoriaMapboxInstance || !trajetoriaCoordsList || trajetoriaCoordsList.length === 0) return;
            const bounds = new mapboxgl.LngLatBounds();
            trajetoriaCoordsList.forEach(pt => bounds.extend([pt.lng, pt.lat]));
            trajetoriaMapboxInstance.fitBounds(bounds, { padding: 60, maxZoom: 17 });
        };

        window.fecharModalHistoricoPlaqueta = function() {
            const modal = document.getElementById('modal-historico-plaqueta');
            const modalBox = document.getElementById('modal-historico-plaqueta-box');
            if (!modal || !modalBox) return;

            modalBox.classList.remove('scale-100', 'opacity-100');
            modalBox.classList.add('scale-95', 'opacity-0');
            setTimeout(() => {
                modal.classList.add('hidden');
            }, 200);
        };

    const _implAbrir = window.abrirModalHistoricoPlaqueta;
    window.abrirModalHistoricoPlaqueta = async function (identificacao) {
        ensureModalInjected();
        return _implAbrir.call(this, identificacao);
    };
})();

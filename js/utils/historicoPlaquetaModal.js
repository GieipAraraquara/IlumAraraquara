(function () {
    function ensureModalInjected() {
        if (document.getElementById('modal-historico-plaqueta')) return;
        const wrapper = document.createElement('div');
        wrapper.innerHTML = "\u003c!-- MODAL 4: HISTÓRICO DE POSIÇÕES DA PLAQUETA COM MAPA DE EVOLUÇÃO --\u003e\n\u003cdiv id=\"modal-historico-plaqueta\" onclick=\"if (event.target === this) window.fecharModalHistoricoPlaqueta()\" class=\"fixed inset-0 z-[75000] hidden flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-md transition-opacity duration-300\"\u003e\n    \u003cdiv id=\"modal-historico-plaqueta-box\" class=\"bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-6xl w-full h-[90vh] max-h-[760px] overflow-hidden flex flex-col text-slate-900 transform transition-all duration-300 scale-95 opacity-0\"\u003e\n        \u003c!-- Header --\u003e\n        \u003cdiv class=\"flex items-center justify-between px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex-shrink-0\"\u003e\n            \u003cdiv class=\"flex items-center gap-3\"\u003e\n                \u003cdiv class=\"w-10 h-10 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center flex-shrink-0\"\u003e\n                    \u003cspan class=\"material-symbols-outlined text-[24px]\"\u003eroute\u003c/span\u003e\n                \u003c/div\u003e\n                \u003cdiv\u003e\n                    \u003cdiv class=\"flex items-center gap-2\"\u003e\n                        \u003ch3 class=\"text-base sm:text-lg font-bold text-slate-900\" id=\"historico-modal-titulo\"\u003eEvolução \u0026 Trajetória: Plaqueta #---\u003c/h3\u003e\n                        \u003cspan id=\"historico-modal-badge-total\" class=\"px-2 py-0.5 rounded-full text-[11px] font-bold bg-purple-100 text-purple-800 border border-purple-200\"\u003e0 posições registradas\u003c/span\u003e\n                    \u003c/div\u003e\n                    \u003cp class=\"text-xs text-slate-500 font-medium\"\u003eLinha do tempo visual: acompanhe a evolução geográfica, de onde ela partiu e para onde foi.\u003c/p\u003e\n                \u003c/div\u003e\n            \u003c/div\u003e\n            \u003cdiv class=\"flex items-center gap-2\"\u003e\n                \u003cbutton type=\"button\" onclick=\"window.fecharModalHistoricoPlaqueta()\" class=\"text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 p-1.5 rounded-full transition-colors cursor-pointer flex items-center justify-center\"\u003e\n                    \u003cspan class=\"material-symbols-outlined text-[22px]\"\u003eclose\u003c/span\u003e\n                \u003c/button\u003e\n            \u003c/div\u003e\n        \u003c/div\u003e\n\n        \u003c!-- Body Dividido em 2 Colunas: Lista Cronológica à Esquerda e Mapa Interativo de Trajetória à Direita --\u003e\n        \u003cdiv class=\"flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden\"\u003e\n            \u003c!-- Coluna 1: Linha do Tempo e Tabela de Registros --\u003e\n            \u003cdiv class=\"w-full md:w-1/2 flex flex-col border-b md:border-b-0 md:border-r border-slate-200 bg-slate-50/50\"\u003e\n                \u003cdiv class=\"p-3 bg-white border-b border-slate-200 flex items-center justify-between text-xs\"\u003e\n                    \u003cspan class=\"font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5\"\u003e\n                        \u003cspan class=\"material-symbols-outlined text-[16px] text-purple-600\"\u003ehistory\u003c/span\u003e\n                        \u003cspan\u003ePasso a Passo da Trajetória\u003c/span\u003e\n                    \u003c/span\u003e\n                    \u003cspan class=\"text-[11px] text-slate-500 font-medium\"\u003eClique em um ponto para focar no mapa\u003c/span\u003e\n                \u003c/div\u003e\n\n                \u003cdiv class=\"flex-1 overflow-y-auto p-3 sm:p-4 space-y-3\"\u003e\n                    \u003cdiv id=\"historico-loading\" class=\"text-center py-10 text-slate-500 font-medium hidden\"\u003e\n                        \u003cspan class=\"material-symbols-outlined text-[32px] animate-spin text-purple-600 mb-2\"\u003esync\u003c/span\u003e\n                        \u003cp\u003eCarregando histórico do Supabase...\u003c/p\u003e\n                    \u003c/div\u003e\n\n                    \u003cdiv id=\"historico-empty\" class=\"text-center py-12 text-slate-500 hidden\"\u003e\n                        \u003cspan class=\"material-symbols-outlined text-[40px] text-slate-300 mb-2\"\u003elocation_off\u003c/span\u003e\n                        \u003cp class=\"font-bold text-slate-700\"\u003eNenhum histórico registrado\u003c/p\u003e\n                        \u003cp class=\"text-xs text-slate-400 mt-1\"\u003eAs alterações de posição desta plaqueta serão gravadas automaticamente aqui.\u003c/p\u003e\n                    \u003c/div\u003e\n\n                    \u003c!-- Container da Linha do Tempo de Movimentações --\u003e\n                    \u003cdiv id=\"historico-timeline-list\" class=\"space-y-2.5\"\u003e\n                        \u003c!-- Itens gerados dinamicamente via JS --\u003e\n                    \u003c/div\u003e\n                \u003c/div\u003e\n            \u003c/div\u003e\n\n            \u003c!-- Coluna 2: Mapa Mapbox da Trajetória com Linhas Conectadas --\u003e\n            \u003cdiv class=\"w-full md:w-1/2 flex flex-col bg-slate-100 relative\"\u003e\n                \u003c!-- Overlay Informativo do Mapa --\u003e\n                \u003cdiv class=\"absolute top-3 left-3 right-3 z-10 flex items-center justify-between gap-2 pointer-events-none\"\u003e\n                    \u003cdiv class=\"bg-white/90 backdrop-blur-md border border-slate-200 px-3 py-1.5 rounded-xl shadow-xs text-xs pointer-events-auto flex items-center gap-2\"\u003e\n                        \u003cspan class=\"inline-flex items-center gap-1 font-bold text-slate-800\"\u003e\n                            \u003cspan class=\"w-2.5 h-2.5 rounded-full bg-blue-600\"\u003e\u003c/span\u003e Origem Inicial\n                        \u003c/span\u003e\n                        \u003cspan class=\"text-slate-300\"\u003e\u0026bull;\u003c/span\u003e\n                        \u003cspan class=\"inline-flex items-center gap-1 font-bold text-slate-800\"\u003e\n                            \u003cspan class=\"w-2.5 h-2.5 rounded-full bg-emerald-600\"\u003e\u003c/span\u003e Posição Atual\n                        \u003c/span\u003e\n                    \u003c/div\u003e\n                    \u003cbutton type=\"button\" onclick=\"window.reajustarZoomTrajetoriaPlaqueta()\" \n                            class=\"bg-white/90 hover:bg-white backdrop-blur-md border border-slate-200 text-slate-700 p-2 rounded-xl shadow-xs text-xs font-bold pointer-events-auto flex items-center gap-1 hover:text-purple-700 transition-all cursor-pointer\" \n                            title=\"Enquadrar toda a trajetória\"\u003e\n                        \u003cspan class=\"material-symbols-outlined text-[17px]\"\u003ezoom_out_map\u003c/span\u003e\n                        \u003cspan class=\"hidden sm:inline\"\u003eEnquadrar Todos\u003c/span\u003e\n                    \u003c/button\u003e\n                \u003c/div\u003e\n\n                \u003c!-- Canvas Mapbox --\u003e\n                \u003cdiv id=\"mapa-trajetoria-plaqueta-canvas\" class=\"w-full h-full min-h-[300px]\"\u003e\u003c/div\u003e\n\n                \u003c!-- Rodapé informativo do mapa --\u003e\n                \u003cdiv class=\"p-2.5 bg-white border-t border-slate-200 text-[11px] text-slate-500 flex items-center justify-between\"\u003e\n                    \u003cspan id=\"hist-mapa-dist-total\"\u003eDeslocamento total acumulado: calculando...\u003c/span\u003e\n                    \u003cspan class=\"font-medium text-purple-700\"\u003eSetas indicam o sentido do deslocamento\u003c/span\u003e\n                \u003c/div\u003e\n            \u003c/div\u003e\n        \u003c/div\u003e\n    \u003c/div\u003e\n\u003c/div\u003e";
        while (wrapper.firstElementChild) {
            document.body.appendChild(wrapper.firstElementChild);
        }
    }

        let trajetoriaMapboxInstance = null;
        let trajetoriaMarkers = [];
        let trajetoriaCoordsList = [];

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
                        distTotalEl.innerHTML = `Deslocamento acumulado: <strong class="text-purple-700">${distanciaAcumuladaMetros.toFixed(1)}m</strong> (${pontosValidos.length} pontos geográficos)`;
                    } else {
                        distTotalEl.innerHTML = `Deslocamento acumulado: <strong class="text-purple-700">${(distanciaAcumuladaMetros / 1000).toFixed(2)}km</strong> (${pontosValidos.length} pontos geográficos)`;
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
                            distBadge = `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${dVal > 15 ? 'bg-amber-100 text-amber-900 border border-amber-300' : 'bg-emerald-100 text-emerald-900 border border-emerald-300'}">
                                <span class="material-symbols-outlined text-[11px]">straighten</span> Desvio: ${dStr}
                            </span>`;
                        }

                        let dotCor = 'bg-purple-600 ring-purple-100';
                        let labelPosicao = `Movimentação #${cronoIndex}`;
                        if (isPrimeiro) {
                            dotCor = 'bg-blue-600 ring-blue-100';
                            labelPosicao = `Origem Inicial (Cadastro)`;
                        } else if (isUltimo) {
                            dotCor = 'bg-emerald-600 ring-emerald-100';
                            labelPosicao = `Posição Atual (Mais recente)`;
                        }

                        const cardEl = document.createElement('div');
                        cardEl.id = `hist-card-ponto-${cronoIndex}`;
                        cardEl.className = `p-3 rounded-xl border transition-all cursor-pointer shadow-2xs group ${isUltimo ? 'bg-emerald-50/70 border-emerald-300 hover:bg-emerald-100/70' : isPrimeiro ? 'bg-blue-50/60 border-blue-200 hover:bg-blue-100/60' : 'bg-white border-slate-200 hover:border-purple-300 hover:bg-purple-50/40'}`;
                        cardEl.onclick = () => {
                            if (hasCoords) {
                                window.focarPontoTrajetoriaNoMapa(lng, lat, cronoIndex);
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
                                return `(<button type="button" onclick="event.stopPropagation(); window.abrirDetalhesOSModal('${osNum}');" class="inline-flex items-center gap-0.5 font-mono font-bold text-blue-700 hover:text-blue-900 hover:underline cursor-pointer" title="Inspecionar OS #${osNum}"><span class="material-symbols-outlined text-[11px]">visibility</span>OS #${osNum}</button>)`;
                            });

                            // Destacar menções a Poste Aéreo
                            obsTextoSeguro = obsTextoSeguro.replace(/Poste Aéreo\s*#?(\d+)/gi, '<strong class="text-indigo-700 font-semibold">Poste Aéreo #$1</strong>');

                            observacaoFormatada = obsTextoSeguro;
                        }

                        cardEl.innerHTML = `
                            <div class="flex items-start gap-2.5">
                                <div class="w-6 h-6 rounded-full ${dotCor} ring-4 text-white text-[10px] font-bold flex items-center justify-center flex-shrink-0 mt-0.5 shadow-xs">
                                    ${cronoIndex}
                                </div>
                                <div class="flex-1 min-w-0">
                                    <div class="flex items-center justify-between gap-1 flex-wrap">
                                        <span class="font-bold text-slate-900 text-xs">${labelPosicao}</span>
                                        <span class="text-[11px] text-slate-500 font-medium">${dtStr}</span>
                                    </div>
                                    <div class="flex items-center gap-1.5 mt-1 flex-wrap">
                                        ${osEfetiva ? `
                                            <button type="button" onclick="event.stopPropagation(); window.abrirDetalhesOSModal('${osEfetiva}')" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-mono text-[11px] font-bold border border-blue-200 hover:border-blue-300 transition-all cursor-pointer shadow-2xs group/os" title="Clique para abrir detalhes completos e fotos da OS #${osEfetiva}">
                                                <span class="material-symbols-outlined text-[13px] group-hover/os:scale-110 transition-transform">receipt_long</span>
                                                <span>#${osEfetiva}</span>
                                                <span class="material-symbols-outlined text-[12px] opacity-70 group-hover/os:opacity-100">open_in_new</span>
                                            </button>
                                        ` : ''}
                                        <span class="inline-flex items-center gap-1 text-[11px] text-slate-600 font-medium">
                                            <span class="material-symbols-outlined text-[13px] text-slate-400">person</span> ${item.usuario || 'Sistema'}
                                        </span>
                                        ${distBadge}
                                    </div>
                                    <div class="mt-1 text-[11px] font-mono text-slate-500 flex items-center justify-between">
                                        <span>${hasCoords ? `${lat.toFixed(5)}, ${lng.toFixed(5)}` : 'Sem coordenadas'}</span>
                                        ${hasCoords ? `<span class="material-symbols-outlined text-[15px] text-purple-600 opacity-60 group-hover:opacity-100 transition-opacity" title="Visualizar este ponto no mapa">center_focus_strong</span>` : ''}
                                    </div>
                                    ${observacaoFormatada ? `
                                        <div class="text-[11px] text-slate-700 mt-1.5 break-words bg-white/85 p-2 rounded-lg border border-slate-200/80 shadow-2xs leading-relaxed">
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
                             class="w-7 h-7 rounded-full flex items-center justify-center text-white text-xs font-bold ring-2 ring-black/10">
                            ${pt.index}
                        </div>
                    `;

                    // Extrair OS caso presente
                    const mapOsMatch = pt.observacao ? pt.observacao.match(/OS\s*#?([A-Za-z0-9_-]+)/i) : null;
                    const mapOsEfetiva = pt.numero_os || (mapOsMatch ? mapOsMatch[1] : null);

                    // Popup com detalhes
                    const popupHtml = `
                        <div class="p-2 text-xs font-sans text-slate-800 space-y-1.5">
                            <div class="font-bold text-slate-900 border-b pb-1 flex items-center justify-between gap-2">
                                <span>Ponto #${pt.index} ${isPrimeiro ? '(Origem)' : isUltimo ? '(Atual)' : ''}</span>
                                <span class="text-[10px] text-slate-500">${pt.data ? new Date(pt.data).toLocaleDateString('pt-BR') : ''}</span>
                            </div>
                            ${mapOsEfetiva ? `
                                <div class="pt-0.5">
                                    <button type="button" onclick="window.abrirDetalhesOSModal('${mapOsEfetiva}')" class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 font-mono font-bold text-[11px] border border-blue-200 cursor-pointer shadow-2xs" title="Abrir Detalhes e Fotos da OS">
                                        <span class="material-symbols-outlined text-[13px]">receipt_long</span>
                                        <span>OS #${mapOsEfetiva}</span>
                                        <span class="material-symbols-outlined text-[11px]">open_in_new</span>
                                    </button>
                                </div>
                            ` : ''}
                            <div class="text-[11px] text-slate-600">Por: <strong>${pt.usuario}</strong></div>
                            ${pt.distanciaDoAnterior !== undefined ? `<div class="text-purple-700 font-bold text-[10.5px]">Deslocamento: ${pt.distanciaDoAnterior.toFixed(1)}m</div>` : ''}
                            ${pt.observacao ? `<div class="text-[10.5px] text-slate-600 bg-slate-50 p-1 rounded border border-slate-200 mt-1">${pt.observacao}</div>` : ''}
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
            document.querySelectorAll('#historico-timeline-list > div').forEach(card => card.classList.remove('ring-2', 'ring-purple-600'));
            const cardAlvo = document.getElementById(`hist-card-ponto-${pontoIndex}`);
            if (cardAlvo) {
                cardAlvo.classList.add('ring-2', 'ring-purple-600');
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

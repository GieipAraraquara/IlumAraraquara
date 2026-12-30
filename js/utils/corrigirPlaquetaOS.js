/**
 * Modal e fluxo de correção de Plaqueta / Coordenada / Seleção de Poste de OS concluída (admin e manutentor).
 * Subdivide por Fechamento (fechamentos_os) e seus respectivos Pontos.
 * Atualiza `fechamentos_os`, grava log em `logs_protocolos`, limpa caches, remove a deliberação
 * anterior em `historico_localizacao_plaquetas` dos pontos alterados via `fn_reabrir_aprovacao_plaqueta_os`
 * (inclusive se já aprovados ou descartados) e notifica o `Controle-Plaquetas.html`.
 *
 * Regras:
 * - A seleção de poste NÃO sobrescreve a coordenada GPS do reparo (`coordenada` / `lat_gps_operador`).
 * - NÃO altera diretamente `postes_base_aerea.id_plaqueta_vinculada`; o vínculo oficial continua
 *   passando pela fila de conferência do `Controle-Plaquetas.html`.
 */
(function () {
    if (window.abrirModalCorrigirPlaquetaOS && window.__CORRIGIR_PLAQUETA_OS_V3__) return;
    window.__CORRIGIR_PLAQUETA_OS_V3__ = true;

    const MAPBOX_TOKEN_FALLBACK = 'pk.eyJ1IjoiaW9jb3N0YSIsImEiOiJjbXJ5dnE0cGgwZXM4MnpwbWEzOHY0NGMxIn0.2zn9iSNiZe4Vd8yuwYYp-A';
    const MAP_STYLE_STREETS = 'mapbox://styles/mapbox/streets-v12';
    const MAP_STYLE_SATELLITE = 'mapbox://styles/mapbox/satellite-streets-v12';

    // Instância única do mapa seletor (evita múltiplos contextos WebGL simultâneos)
    let activePicker = null;

    function getSupabaseClient() {
        if (typeof window.obterSupabaseClient === 'function') return window.obterSupabaseClient();
        if (window.supabaseClient) return window.supabaseClient;
        if (window.supabase && typeof window.supabase.from === 'function') return window.supabase;
        return null;
    }

    function parsePontos(val) {
        if (Array.isArray(val)) return JSON.parse(JSON.stringify(val));
        if (typeof val === 'string' && val.trim()) {
            try {
                const parsed = JSON.parse(val);
                if (Array.isArray(parsed)) return parsed;
            } catch (e) {}
        }
        return null;
    }

    function escapeHtml(val) {
        return String(val ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function escapeAttr(val) {
        return escapeHtml(val);
    }

    function parseCoordString(coordStr) {
        if (!coordStr) return null;
        const clean = String(coordStr).trim();
        if (!clean) return null;
        const match = clean.match(/(-?\d+(?:[.,]\d+)?)\s*[,;\s]\s*(-?\d+(?:[.,]\d+)?)/);
        if (!match) return null;
        const lat = parseFloat(match[1].replace(',', '.'));
        const lng = parseFloat(match[2].replace(',', '.'));
        if (isNaN(lat) || isNaN(lng) || lat === 0 || lng === 0) return null;
        if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
        return { lat, lng };
    }

    function calcularDistanciaMetros(lat1, lon1, lat2, lon2) {
        if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) return null;
        const a1 = Number(lat1), o1 = Number(lon1), a2 = Number(lat2), o2 = Number(lon2);
        if ([a1, o1, a2, o2].some(v => isNaN(v) || v === 0)) return null;
        const R = 6371e3;
        const rad = Math.PI / 180;
        const phi1 = a1 * rad;
        const phi2 = a2 * rad;
        const dPhi = (a2 - a1) * rad;
        const dLambda = (o2 - o1) * rad;
        const a = Math.sin(dPhi / 2) * Math.sin(dPhi / 2) +
            Math.cos(phi1) * Math.cos(phi2) *
            Math.sin(dLambda / 2) * Math.sin(dLambda / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        return Math.round(R * c);
    }

    function parsePlaquetasPoste(raw) {
        if (!raw) return [];
        return String(raw)
            .split(',')
            .map(s => s.trim().toUpperCase())
            .filter(Boolean);
    }

    function avaliarConflitoPlaqueta(plaquetaPonto, postePlaquetaVinculada) {
        const plaq = String(plaquetaPonto || '').trim().toUpperCase();
        const vinc = parsePlaquetasPoste(postePlaquetaVinculada);
        if (!plaq || vinc.length === 0) return false;
        return !vinc.includes(plaq);
    }

    function extractPosteState(pt) {
        const rawId = pt.poste_id_selecionado ?? pt.poste_id ?? pt.posteAereoId ?? pt.poste_aereo_id ?? null;
        const posteId = (rawId !== null && rawId !== undefined && String(rawId).trim() !== '') ? rawId : null;
        const rawLat = pt.poste_lat !== undefined ? pt.poste_lat : (pt.posteLat !== undefined ? pt.posteLat : null);
        const rawLng = pt.poste_lng !== undefined ? pt.poste_lng : (pt.posteLng !== undefined ? pt.posteLng : null);
        const posteLat = (rawLat !== null && rawLat !== undefined && !isNaN(parseFloat(rawLat))) ? parseFloat(rawLat) : null;
        const posteLng = (rawLng !== null && rawLng !== undefined && !isNaN(parseFloat(rawLng))) ? parseFloat(rawLng) : null;
        const rawPlaqVinc = pt.poste_plaqueta_vinculada ?? pt.postePlaquetaVinculada ?? null;
        const postePlaquetaVinculada = rawPlaqVinc ? String(rawPlaqVinc).trim().toUpperCase() : null;
        const posteNaoEncontrado = Boolean(pt.poste_nao_encontrado || pt.posteNaoEncontrado) && !posteId;

        return {
            posteId,
            posteLat,
            posteLng,
            postePlaquetaVinculada,
            posteNaoEncontrado
        };
    }

    function formatarPosteLog(st) {
        if (!st) return 'Nenhum';
        if (st.posteId) {
            const vincTxt = st.postePlaquetaVinculada ? ` | Plaq. vinc.: ${st.postePlaquetaVinculada}` : '';
            const coordTxt = (st.posteLat != null && st.posteLng != null)
                ? ` (${Number(st.posteLat).toFixed(6)}, ${Number(st.posteLng).toFixed(6)})`
                : '';
            return `Poste #${st.posteId}${coordTxt}${vincTxt}`;
        }
        if (st.posteNaoEncontrado) return 'Poste não encontrado no mapa';
        return 'Nenhum';
    }

    function destroyActiveMap() {
        if (!activePicker) return;
        try {
            if (Array.isArray(activePicker.markers)) {
                activePicker.markers.forEach(item => {
                    try { item.marker.remove(); } catch (e) {}
                });
            }
            if (activePicker.gpsMarker) {
                try { activePicker.gpsMarker.remove(); } catch (e) {}
            }
            if (activePicker.map) {
                try { activePicker.map.remove(); } catch (e) {}
            }
        } catch (e) {}
        if (activePicker.wrapperEl) {
            activePicker.wrapperEl.classList.add('hidden');
            activePicker.wrapperEl.innerHTML = '';
        }
        activePicker = null;
    }

    function ensureModalElement() {
        let modal = document.getElementById('modal-corrigir-plaqueta-os');
        if (modal) {
            modal.classList.add('modal-mobile-fullscreen');
            // Garante que largura, título e remoção do checkbox antigo reflitam a versão atual
            const box = modal.firstElementChild;
            if (box) {
                box.classList.remove('max-w-2xl');
                box.classList.add('max-w-3xl', 'flex', 'flex-col');
            }
            const titleEl = modal.querySelector('h3');
            if (titleEl) titleEl.textContent = 'Corrigir Plaquetas e Postes';
            const oldCheck = modal.querySelector('#corr-reabrir-descarte');
            if (oldCheck) {
                const oldLabel = oldCheck.closest('label');
                if (oldLabel) oldLabel.remove();
            }
            return modal;
        }

        modal = document.createElement('div');
        modal.id = 'modal-corrigir-plaqueta-os';
        modal.className = 'modal-mobile-fullscreen fixed inset-0 z-[70000] hidden items-center justify-center bg-slate-900/60 backdrop-blur-md p-4';
        modal.innerHTML = `
            <div class="bg-surface-container-lowest rounded-2xl shadow-2xl border border-outline-variant w-full max-w-3xl overflow-hidden flex flex-col text-on-surface animate-in fade-in zoom-in-95 duration-150">
                <div class="px-3.5 sm:px-5 py-3 bg-warning-container/60 border-b border-warning/25 flex items-center justify-between flex-shrink-0">
                    <div class="flex items-center gap-2.5 min-w-0">
                        <span class="material-symbols-outlined text-warning text-[22px] shrink-0">edit_location_alt</span>
                        <div class="min-w-0">
                            <h3 class="text-sm font-bold text-on-surface">Corrigir Plaquetas e Postes</h3>
                            <p id="corr-plaq-subtitulo" class="text-xs text-on-surface-variant font-medium truncate">OS #---</p>
                        </div>
                    </div>
                    <button type="button" id="corr-plaq-btn-fechar" class="min-w-[40px] min-h-[40px] flex items-center justify-center shrink-0 p-1 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors cursor-pointer">
                        <span class="material-symbols-outlined text-[20px]">close</span>
                    </button>
                </div>

                <form id="corr-plaq-form" class="p-3.5 sm:p-5 space-y-4 flex-1 min-h-0 sm:max-h-[82vh] overflow-y-auto">
                    <div id="corr-plaq-loading" class="py-8 text-center text-on-surface-variant text-xs font-medium hidden">
                        <span class="material-symbols-outlined animate-spin text-warning text-[24px] mb-1">sync</span>
                        <p>Carregando fechamentos e pontos da OS...</p>
                    </div>

                    <div id="corr-plaq-fields" class="space-y-4">
                        <div id="corr-fechamentos-list" class="space-y-3"></div>
                    </div>

                    <div id="corr-plaq-erro" class="hidden p-3 rounded-xl bg-error-container border border-error/25 text-xs text-on-error-container font-medium"></div>

                    <div class="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-2 border-t border-outline-variant/60">
                        <button type="button" id="corr-plaq-btn-cancelar" class="w-full sm:w-auto min-h-[44px] sm:min-h-0 flex items-center justify-center px-4 py-2 rounded-xl text-xs font-semibold text-on-surface-variant hover:bg-surface-container-high transition-colors cursor-pointer">Cancelar</button>
                        <button type="submit" id="corr-plaq-btn-salvar" class="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-4 py-2 rounded-xl text-xs font-bold bg-warning hover:opacity-90 text-on-warning shadow-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer">
                            <span class="material-symbols-outlined text-[16px]">save</span>
                            <span>Salvar Correção</span>
                        </button>
                    </div>
                </form>
            </div>
        `;
        document.body.appendChild(modal);

        const fechar = () => {
            destroyActiveMap();
            modal.classList.add('hidden');
            modal.classList.remove('flex');
        };
        modal.querySelector('#corr-plaq-btn-fechar').addEventListener('click', fechar);
        modal.querySelector('#corr-plaq-btn-cancelar').addEventListener('click', fechar);
        modal.addEventListener('click', (e) => {
            if (e.target === modal) fechar();
        });

        return modal;
    }

    function notificarControlePlaquetas(protocolo) {
        try {
            if (typeof BroadcastChannel !== 'undefined') {
                const bc = new BroadcastChannel('sistema_os_plaquetas');
                bc.postMessage({ action: 'PLAQUETAS_FILA_REFRESH', protocolo });
                bc.close();
            }
        } catch (e) {}

        try {
            localStorage.setItem('plaquetas_fila_refresh_ts', String(Date.now()));
        } catch (e) {}

        try {
            if (window.parent && window.parent !== window) {
                window.parent.postMessage({ action: 'PLAQUETAS_FILA_REFRESH', protocolo }, '*');
            }
        } catch (e) {}
    }

    window.abrirModalCorrigirPlaquetaOS = async function (protocoloOrItem, onSuccessCallback) {
        const client = getSupabaseClient();
        if (!client) {
            window.showAlertModal('Cliente Supabase não inicializado.');
            return;
        }

        const rawId = (typeof protocoloOrItem === 'object' && protocoloOrItem !== null)
            ? (protocoloOrItem.protocolo || protocoloOrItem.id)
            : protocoloOrItem;
        const protClean = String(rawId || '').replace(/^#/, '').trim();
        if (!protClean) return;

        destroyActiveMap();

        const modal = ensureModalElement();
        modal.classList.add('modal-mobile-fullscreen');
        const subtitulo = modal.querySelector('#corr-plaq-subtitulo');
        const loadingEl = modal.querySelector('#corr-plaq-loading');
        const fieldsEl = modal.querySelector('#corr-plaq-fields');
        const erroEl = modal.querySelector('#corr-plaq-erro');
        const fechListEl = modal.querySelector('#corr-fechamentos-list');
        const btnSalvar = modal.querySelector('#corr-plaq-btn-salvar');
        const form = modal.querySelector('#corr-plaq-form');

        subtitulo.textContent = `OS #${protClean}`;
        erroEl.classList.add('hidden');
        erroEl.textContent = '';
        loadingEl.classList.remove('hidden');
        fieldsEl.classList.add('hidden');
        modal.classList.remove('hidden');
        modal.classList.add('flex');

        let osData = null;
        let fechamentos = [];
        try {
            const [resView, resFech] = await Promise.all([
                client
                    .from('vw_todas_ordens_servico')
                    .select('id, protocolo, plaqueta_final, coordenada_reparo, pontos_final, travada_pagamento, medicao_periodo_travado')
                    .eq('protocolo', protClean)
                    .maybeSingle(),
                client
                    .from('fechamentos_os')
                    .select('*')
                    .eq('protocolo', protClean)
                    .order('numero_fechamento', { ascending: true })
            ]);

            if (resView.error) throw resView.error;
            osData = resView.data;
            if (osData && osData.travada_pagamento === true) {
                loadingEl.classList.add('hidden');
                erroEl.textContent = `A OS #${protClean} está travada permanentemente após pagamento da medição${osData.medicao_periodo_travado ? ` (${osData.medicao_periodo_travado})` : ''} e não permite correção.`;
                erroEl.classList.remove('hidden');
                return;
            }
            if (!resFech.error && Array.isArray(resFech.data)) {
                fechamentos = resFech.data;
            }
        } catch (err) {
            loadingEl.classList.add('hidden');
            erroEl.textContent = 'Erro ao buscar dados da OS: ' + (err.message || err);
            erroEl.classList.remove('hidden');
            return;
        }

        if (!osData && fechamentos.length === 0) {
            loadingEl.classList.add('hidden');
            erroEl.textContent = `OS #${protClean} não encontrada.`;
            erroEl.classList.remove('hidden');
            return;
        }

        loadingEl.classList.add('hidden');
        fieldsEl.classList.remove('hidden');
        fechListEl.innerHTML = '';

        // Monta estrutura editável: cada fechamento com seus pontos (ou fallback da view)
        const osPontos = parsePontos(osData?.pontos_final);
        const editModels = [];
        if (fechamentos.length > 0) {
            fechamentos.forEach((fech, fIdx) => {
                let pts = parsePontos(fech.fotos || fech.pontos_final || fech.pontos);
                if ((!pts || pts.length === 0) && osPontos && osPontos.length > 0) {
                    const numF = fech.numero_fechamento ?? (fIdx + 1);
                    const filtrados = osPontos.filter(p => p.fechamento == null || String(p.fechamento) === String(numF));
                    if (filtrados.length > 0) pts = filtrados;
                }
                const pontosEdit = (pts && pts.length > 0)
                    ? pts
                    : [{
                        plaqueta: fech.plaqueta_final || fech.plaqueta || osData?.plaqueta_final || '',
                        coordenada: fech.coordenada_reparo || fech.coordenada || osData?.coordenada_reparo || ''
                    }];
                const posteStates = pontosEdit.map(extractPosteState);
                editModels.push({
                    type: 'fechamento',
                    fechData: fech,
                    label: `Fechamento #${fech.numero_fechamento || (fIdx + 1)}`,
                    operador: fech.operador_finalizacao || fech.operador || '',
                    pontos: pontosEdit,
                    posteStates,
                    initialSnapshots: pontosEdit.map((pt, idx) => ({
                        plaqueta: String(pt.plaqueta || pt.plaqueta_final || pt.identificacao || pt.id_plaqueta || '').trim().toUpperCase(),
                        posteId: posteStates[idx].posteId != null ? String(posteStates[idx].posteId) : '',
                        posteNaoEncontrado: Boolean(posteStates[idx].posteNaoEncontrado)
                    })),
                    hasPontosArray: Boolean(pts && pts.length > 0)
                });
            });
        } else {
            const pts = osPontos;
            const pontosEdit = (pts && pts.length > 0)
                ? pts
                : [{
                    plaqueta: osData.plaqueta_final || '',
                    coordenada: osData.coordenada_reparo || ''
                }];
            const posteStates = pontosEdit.map(extractPosteState);
            editModels.push({
                type: 'os',
                osData,
                label: 'Registro da OS',
                operador: '',
                pontos: pontosEdit,
                posteStates,
                initialSnapshots: pontosEdit.map((pt, idx) => ({
                    plaqueta: String(pt.plaqueta || pt.plaqueta_final || pt.identificacao || pt.id_plaqueta || '').trim().toUpperCase(),
                    posteId: posteStates[idx].posteId != null ? String(posteStates[idx].posteId) : '',
                    posteNaoEncontrado: Boolean(posteStates[idx].posteNaoEncontrado)
                })),
                hasPontosArray: Boolean(pts && pts.length > 0)
            });
        }

        function getPontoInputValue(mIdx, pIdx, field) {
            const inp = fechListEl.querySelector(`input[data-m-idx="${mIdx}"][data-p-idx="${pIdx}"][data-field="${field}"]`);
            return inp ? inp.value.trim() : '';
        }

        function getPontoGpsCoord(mIdx, pIdx) {
            const coordInputVal = getPontoInputValue(mIdx, pIdx, 'coordenada');
            const parsedInput = parseCoordString(coordInputVal);
            if (parsedInput) return parsedInput;

            const pt = editModels[mIdx]?.pontos?.[pIdx];
            if (!pt) return null;
            if (pt.lat_gps_operador != null && pt.lng_gps_operador != null) {
                const lat = parseFloat(String(pt.lat_gps_operador).replace(',', '.'));
                const lng = parseFloat(String(pt.lng_gps_operador).replace(',', '.'));
                if (!isNaN(lat) && !isNaN(lng) && lat !== 0 && lng !== 0) return { lat, lng };
            }
            if (pt.coordenada_gps) {
                const parsedGps = parseCoordString(pt.coordenada_gps);
                if (parsedGps) return parsedGps;
            }
            return null;
        }

        function renderPosteSummary(mIdx, pIdx) {
            const summaryEl = fechListEl.querySelector(`#corr-poste-summary-${mIdx}-${pIdx}`);
            const btnMapEl = fechListEl.querySelector(`#corr-poste-btn-map-${mIdx}-${pIdx}`);
            const btnNaoEncEl = fechListEl.querySelector(`#corr-poste-btn-nao-enc-${mIdx}-${pIdx}`);
            const btnLimparEl = fechListEl.querySelector(`#corr-poste-btn-limpar-${mIdx}-${pIdx}`);
            if (!summaryEl) return;

            const st = editModels[mIdx]?.posteStates?.[pIdx];
            const plaqAtual = getPontoInputValue(mIdx, pIdx, 'plaqueta').toUpperCase();
            const gpsCoord = getPontoGpsCoord(mIdx, pIdx);
            const isPickerOpen = Boolean(activePicker && activePicker.mIdx === mIdx && activePicker.pIdx === pIdx);

            if (st && st.posteId) {
                const dist = (gpsCoord && st.posteLat != null && st.posteLng != null)
                    ? calcularDistanciaMetros(gpsCoord.lat, gpsCoord.lng, st.posteLat, st.posteLng)
                    : null;
                const conflito = avaliarConflitoPlaqueta(plaqAtual, st.postePlaquetaVinculada);
                const coordFmt = (st.posteLat != null && st.posteLng != null)
                    ? `${Number(st.posteLat).toFixed(6)}, ${Number(st.posteLng).toFixed(6)}`
                    : 'Sem coord.';

                const vincHtml = st.postePlaquetaVinculada
                    ? `<span class="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold ${conflito ? 'bg-error-container text-on-error-container border border-error/25' : 'bg-secondary-fixed text-on-secondary-fixed-variant border border-secondary/25'}">Plaq. vinc.: ${escapeHtml(st.postePlaquetaVinculada)}${conflito ? ' (Conflito)' : ''}</span>`
                    : `<span class="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-surface-container text-on-surface-variant">Poste livre</span>`;

                const distHtml = dist !== null
                    ? `<span class="text-[11px] text-on-surface-variant font-medium">• ${dist}m do GPS</span>`
                    : '';

                summaryEl.innerHTML = `
                    <div class="flex flex-wrap items-center gap-1.5">
                        <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-success-container text-on-success-container border border-success/25">
                            <span class="material-symbols-outlined text-[13px]">electric_bolt</span>
                            Poste #${escapeHtml(st.posteId)}
                        </span>
                        <span class="text-[11px] font-mono text-on-surface-variant">${escapeHtml(coordFmt)}</span>
                        ${distHtml}
                        ${vincHtml}
                    </div>
                `;
            } else if (st && st.posteNaoEncontrado) {
                summaryEl.innerHTML = `
                    <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-warning-container text-on-warning-container border border-warning/25">
                        <span class="material-symbols-outlined text-[13px]">location_off</span>
                        Poste não encontrado no mapa
                    </span>
                `;
            } else {
                summaryEl.innerHTML = `
                    <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-surface-container text-on-surface-variant border border-outline-variant">
                        <span class="material-symbols-outlined text-[13px]">help_outline</span>
                        Nenhum poste selecionado
                    </span>
                `;
            }

            if (btnMapEl) {
                btnMapEl.innerHTML = isPickerOpen
                    ? '<span class="material-symbols-outlined text-[14px]">expand_less</span><span>Fechar mapa</span>'
                    : `<span class="material-symbols-outlined text-[14px]">map</span><span>${st && st.posteId ? 'Trocar poste' : 'Selecionar no mapa'}</span>`;
            }

            if (btnNaoEncEl) {
                if (st && st.posteNaoEncontrado) {
                    btnNaoEncEl.className = 'inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold bg-warning-container text-on-warning-container border border-warning/40 transition-colors cursor-pointer';
                } else {
                    btnNaoEncEl.className = 'inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-surface-container-lowest text-on-surface-variant border border-outline-variant hover:bg-warning-container/60 hover:text-on-warning-container transition-colors cursor-pointer';
                }
            }

            if (btnLimparEl) {
                const hasAny = Boolean(st && (st.posteId || st.posteNaoEncontrado));
                btnLimparEl.classList.toggle('hidden', !hasAny);
            }
        }

        function updateActivePickerMarkerStyles() {
            if (!activePicker || !Array.isArray(activePicker.markers)) return;
            const st = editModels[activePicker.mIdx]?.posteStates?.[activePicker.pIdx];
            const selectedId = st && st.posteId != null ? String(st.posteId) : null;

            activePicker.markers.forEach(item => {
                const isSel = selectedId && String(item.poste.id) === selectedId;
                const hasVinc = Boolean(item.poste.id_plaqueta_vinculada && String(item.poste.id_plaqueta_vinculada).trim());
                if (isSel) {
                    item.iconEl.style.width = '28px';
                    item.iconEl.style.height = '28px';
                    item.iconEl.style.backgroundColor = '#059669';
                    item.iconEl.style.boxShadow = '0 0 0 4px rgba(16,185,129,0.4), 0 4px 10px rgba(0,0,0,0.25)';
                    item.iconEl.innerHTML = '<span class="material-symbols-outlined" style="font-size:16px;">check</span>';
                    item.wrapperEl.style.zIndex = '30';
                } else if (hasVinc) {
                    item.iconEl.style.width = '24px';
                    item.iconEl.style.height = '24px';
                    item.iconEl.style.backgroundColor = '#4f46e5';
                    item.iconEl.style.boxShadow = '0 0 0 2px rgba(129,140,248,0.45), 0 2px 6px rgba(0,0,0,0.2)';
                    item.iconEl.innerHTML = '<span class="material-symbols-outlined" style="font-size:13px;">electric_bolt</span>';
                    item.wrapperEl.style.zIndex = '15';
                } else {
                    item.iconEl.style.width = '24px';
                    item.iconEl.style.height = '24px';
                    item.iconEl.style.backgroundColor = '#7c3aed';
                    item.iconEl.style.boxShadow = '0 0 0 2px rgba(196,181,253,0.45), 0 2px 6px rgba(0,0,0,0.2)';
                    item.iconEl.innerHTML = '<span class="material-symbols-outlined" style="font-size:13px;">electric_bolt</span>';
                    item.wrapperEl.style.zIndex = '10';
                }
            });
        }

        function selectPosteForPoint(mIdx, pIdx, poste) {
            const st = editModels[mIdx]?.posteStates?.[pIdx];
            if (!st || !poste) return;
            st.posteId = poste.id;
            st.posteLat = poste.latitude != null ? parseFloat(poste.latitude) : null;
            st.posteLng = poste.longitude != null ? parseFloat(poste.longitude) : null;
            st.postePlaquetaVinculada = poste.id_plaqueta_vinculada
                ? String(poste.id_plaqueta_vinculada).trim().toUpperCase()
                : null;
            st.posteNaoEncontrado = false;

            renderPosteSummary(mIdx, pIdx);
            if (activePicker && activePicker.mIdx === mIdx && activePicker.pIdx === pIdx) {
                updateActivePickerMarkerStyles();
                updatePickerStreetViewHref();
            }
        }

        function updatePickerStreetViewHref() {
            if (!activePicker || !activePicker.streetViewLink) return;
            const st = editModels[activePicker.mIdx]?.posteStates?.[activePicker.pIdx];
            const gps = getPontoGpsCoord(activePicker.mIdx, activePicker.pIdx);
            const targetLat = (st && st.posteLat != null) ? st.posteLat : (gps ? gps.lat : null);
            const targetLng = (st && st.posteLng != null) ? st.posteLng : (gps ? gps.lng : null);
            if (targetLat != null && targetLng != null) {
                activePicker.streetViewLink.href = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${targetLat},${targetLng}`;
                activePicker.streetViewLink.classList.remove('pointer-events-none', 'opacity-40');
            } else {
                activePicker.streetViewLink.href = '#';
                activePicker.streetViewLink.classList.add('pointer-events-none', 'opacity-40');
            }
        }

        async function loadPostesOnActiveMap(centerLat, centerLng, extraPosteId = null) {
            if (!activePicker || !activePicker.map) return;
            const pickerRef = activePicker;
            const statusEl = pickerRef.statusEl;
            if (statusEl) statusEl.textContent = 'Buscando postes na base aérea...';

            const delta = 0.0014; // ~150m
            try {
                const { data, error } = await client
                    .from('postes_base_aerea')
                    .select('id, latitude, longitude, id_plaqueta_vinculada')
                    .gte('latitude', centerLat - delta)
                    .lte('latitude', centerLat + delta)
                    .gte('longitude', centerLng - delta)
                    .lte('longitude', centerLng + delta)
                    .limit(100);

                if (error) throw error;
                if (activePicker !== pickerRef) return; // Picker foi fechado ou trocado

                const postesMap = new Map();
                (data || []).forEach(p => {
                    if (p && p.id != null) postesMap.set(String(p.id), p);
                });

                // Garante inclusão do poste atualmente selecionado mesmo que esteja fora da bounding box
                const st = editModels[pickerRef.mIdx]?.posteStates?.[pickerRef.pIdx];
                const idToEnsure = extraPosteId || (st && st.posteId ? st.posteId : null);
                if (idToEnsure != null && !postesMap.has(String(idToEnsure))) {
                    try {
                        const { data: pSingle } = await client
                            .from('postes_base_aerea')
                            .select('id, latitude, longitude, id_plaqueta_vinculada')
                            .eq('id', idToEnsure)
                            .maybeSingle();
                        if (pSingle && pSingle.id != null) {
                            postesMap.set(String(pSingle.id), pSingle);
                        }
                    } catch (eSingle) {}
                }

                if (activePicker !== pickerRef) return;

                // Remove marcadores anteriores de postes
                pickerRef.markers.forEach(item => {
                    try { item.marker.remove(); } catch (e) {}
                });
                pickerRef.markers = [];

                const postes = Array.from(postesMap.values());
                const gps = getPontoGpsCoord(pickerRef.mIdx, pickerRef.pIdx);

                postes.forEach(poste => {
                    const pLat = parseFloat(poste.latitude);
                    const pLng = parseFloat(poste.longitude);
                    if (isNaN(pLat) || isNaN(pLng)) return;

                    const wrapperEl = document.createElement('div');
                    wrapperEl.style.cursor = 'pointer';
                    wrapperEl.style.padding = '4px';

                    const iconEl = document.createElement('div');
                    iconEl.style.borderRadius = '9999px';
                    iconEl.style.border = '2px solid #ffffff';
                    iconEl.style.display = 'flex';
                    iconEl.style.alignItems = 'center';
                    iconEl.style.justifyContent = 'center';
                    iconEl.style.color = '#ffffff';

                    const plaqVinc = poste.id_plaqueta_vinculada ? String(poste.id_plaqueta_vinculada).trim().toUpperCase() : '';
                    const distTxt = gps ? ` • ${calcularDistanciaMetros(gps.lat, gps.lng, pLat, pLng)}m do GPS` : '';
                    wrapperEl.title = `Poste #${poste.id} • ${plaqVinc ? `Plaqueta vinculada: ${plaqVinc}` : 'Poste livre'}${distTxt}`;

                    wrapperEl.appendChild(iconEl);
                    wrapperEl.addEventListener('click', (ev) => {
                        ev.stopPropagation();
                        ev.preventDefault();
                        selectPosteForPoint(pickerRef.mIdx, pickerRef.pIdx, poste);
                    });

                    const marker = new window.mapboxgl.Marker({ element: wrapperEl, anchor: 'center' })
                        .setLngLat([pLng, pLat])
                        .addTo(pickerRef.map);

                    pickerRef.markers.push({ poste, marker, wrapperEl, iconEl });
                });

                updateActivePickerMarkerStyles();

                if (statusEl) {
                    statusEl.textContent = postes.length > 0
                        ? `${postes.length} poste(s) exibido(s) — clique no marcador para selecionar`
                        : 'Nenhum poste encontrado nesta área (navegue e clique em "Buscar nesta área")';
                }
            } catch (err) {
                console.warn('⚠️ [corrigirPlaquetaOS] Erro ao buscar postes_base_aerea:', err);
                if (statusEl) statusEl.textContent = 'Erro ao carregar postes: ' + (err.message || err);
            }
        }

        function openPostePicker(mIdx, pIdx) {
            const wasSame = Boolean(activePicker && activePicker.mIdx === mIdx && activePicker.pIdx === pIdx);
            const prevM = activePicker ? activePicker.mIdx : null;
            const prevP = activePicker ? activePicker.pIdx : null;

            destroyActiveMap();
            if (prevM !== null && prevP !== null) {
                renderPosteSummary(prevM, prevP);
            }
            if (wasSame) {
                renderPosteSummary(mIdx, pIdx);
                return;
            }

            const wrapperEl = fechListEl.querySelector(`#corr-poste-picker-${mIdx}-${pIdx}`);
            if (!wrapperEl) return;

            const st = editModels[mIdx]?.posteStates?.[pIdx];
            const gps = getPontoGpsCoord(mIdx, pIdx);
            const hasCenter = Boolean((st && st.posteLat != null && st.posteLng != null) || gps);
            const initLat = (st && st.posteLat != null) ? st.posteLat : (gps ? gps.lat : -23.5505);
            const initLng = (st && st.posteLng != null) ? st.posteLng : (gps ? gps.lng : -46.6333);

            const mapContainerId = `corr-poste-map-${mIdx}-${pIdx}`;
            wrapperEl.classList.remove('hidden');
            wrapperEl.innerHTML = `
                <div class="mt-2 rounded-xl border border-outline-variant bg-background overflow-hidden">
                    <div class="px-3 py-2 bg-surface-container-low border-b border-outline-variant flex flex-wrap items-center justify-between gap-2">
                        <div class="flex flex-wrap items-center gap-1.5">
                            <button type="button" data-action="toggle-style" class="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-surface-container-lowest text-on-surface-variant border border-outline-variant hover:bg-surface-container-low cursor-pointer" title="Alternar entre mapa de ruas e satélite">
                                <span class="material-symbols-outlined text-[14px]">satellite_alt</span>
                                <span>Satélite</span>
                            </button>
                            <button type="button" data-action="search-area" class="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-surface-container-lowest text-on-surface-variant border border-outline-variant hover:bg-surface-container-low cursor-pointer" title="Buscar postes da base aérea no centro atual do mapa">
                                <span class="material-symbols-outlined text-[14px]">refresh</span>
                                <span>Buscar nesta área</span>
                            </button>
                            <a data-action="streetview" href="#" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-warning hover:opacity-90 text-on-warning cursor-pointer" title="Abrir Street View no local">
                                <span class="material-symbols-outlined text-[14px]">streetview</span>
                                <span>Street View</span>
                            </a>
                        </div>
                    </div>
                    <div id="${mapContainerId}" style="width: 100%; height: 280px; position: relative; background: #e2e8f0;"></div>
                    <div class="px-3 py-1.5 bg-surface-container-lowest border-t border-outline-variant flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-on-surface-variant">
                        <span data-role="picker-status" class="font-medium">${hasCenter ? 'Inicializando mapa...' : 'Coordenada não informada — navegue no mapa e clique em "Buscar nesta área".'}</span>
                        <div class="flex flex-wrap items-center gap-2.5">
                            <span class="inline-flex items-center gap-1"><span style="width:9px;height:9px;border-radius:9999px;background:#2563eb;display:inline-block;"></span>GPS</span>
                            <span class="inline-flex items-center gap-1"><span style="width:9px;height:9px;border-radius:9999px;background:#059669;display:inline-block;"></span>Selecionado</span>
                            <span class="inline-flex items-center gap-1"><span style="width:9px;height:9px;border-radius:9999px;background:#4f46e5;display:inline-block;"></span>Com plaqueta</span>
                            <span class="inline-flex items-center gap-1"><span style="width:9px;height:9px;border-radius:9999px;background:#7c3aed;display:inline-block;"></span>Livre</span>
                        </div>
                    </div>
                </div>
            `;

            const statusEl = wrapperEl.querySelector('[data-role="picker-status"]');
            const btnStyle = wrapperEl.querySelector('[data-action="toggle-style"]');
            const btnSearchArea = wrapperEl.querySelector('[data-action="search-area"]');
            const streetViewLink = wrapperEl.querySelector('[data-action="streetview"]');

            activePicker = {
                mIdx,
                pIdx,
                wrapperEl,
                statusEl,
                streetViewLink,
                map: null,
                markers: [],
                gpsMarker: null,
                styleMode: 'streets'
            };

            updatePickerStreetViewHref();
            renderPosteSummary(mIdx, pIdx);

            if (!window.mapboxgl) {
                const mapBoxEl = wrapperEl.querySelector(`#${mapContainerId}`);
                if (mapBoxEl) {
                    mapBoxEl.innerHTML = '<div class="h-full flex items-center justify-center p-4 text-center text-xs text-on-surface-variant">Mapbox GL não está disponível nesta tela.</div>';
                }
                if (statusEl) statusEl.textContent = 'Mapa indisponível nesta tela.';
                return;
            }

            window.mapboxgl.accessToken = window.mapboxgl.accessToken || MAPBOX_TOKEN_FALLBACK;
            if (window.mapboxgl.config) window.mapboxgl.config.SEND_EVENTS = false;

            const map = new window.mapboxgl.Map({
                container: mapContainerId,
                style: MAP_STYLE_STREETS,
                center: [initLng, initLat],
                zoom: hasCenter ? 18.5 : 13,
                attributionControl: false
            });
            map.addControl(new window.mapboxgl.NavigationControl({ showCompass: false }), 'top-right');
            activePicker.map = map;

            if (gps) {
                const elGps = document.createElement('div');
                elGps.style.width = '18px';
                elGps.style.height = '18px';
                elGps.style.borderRadius = '9999px';
                elGps.style.backgroundColor = '#2563eb';
                elGps.style.border = '2px solid #ffffff';
                elGps.style.boxShadow = '0 0 0 5px rgba(37,99,235,0.35), 0 2px 6px rgba(0,0,0,0.3)';
                elGps.title = `Coordenada GPS do reparo (${gps.lat.toFixed(6)}, ${gps.lng.toFixed(6)})`;

                activePicker.gpsMarker = new window.mapboxgl.Marker({ element: elGps, anchor: 'center' })
                    .setLngLat([gps.lng, gps.lat])
                    .addTo(map);
            }

            map.on('load', () => {
                map.resize();
                if (hasCenter) {
                    loadPostesOnActiveMap(initLat, initLng);
                }
            });

            if (btnStyle) {
                btnStyle.addEventListener('click', () => {
                    if (!activePicker || !activePicker.map) return;
                    const toSat = activePicker.styleMode === 'streets';
                    activePicker.styleMode = toSat ? 'satellite' : 'streets';
                    activePicker.map.setStyle(toSat ? MAP_STYLE_SATELLITE : MAP_STYLE_STREETS);
                    btnStyle.innerHTML = toSat
                        ? '<span class="material-symbols-outlined text-[14px]">map</span><span>Ruas</span>'
                        : '<span class="material-symbols-outlined text-[14px]">satellite_alt</span><span>Satélite</span>';
                });
            }

            if (btnSearchArea) {
                btnSearchArea.addEventListener('click', () => {
                    if (!activePicker || !activePicker.map) return;
                    const c = activePicker.map.getCenter();
                    loadPostesOnActiveMap(c.lat, c.lng);
                });
            }

            setTimeout(() => { try { map.resize(); } catch (e) {} }, 150);
            setTimeout(() => { try { map.resize(); } catch (e) {} }, 400);
        }

        // Renderiza os cards de fechamentos e pontos
        editModels.forEach((model, mIdx) => {
            const dadosAnt = {};
            model.pontos.forEach((pt, pIdx) => {
                const plaqVal = pt.plaqueta || pt.plaqueta_final || pt.identificacao || pt.id_plaqueta || '';
                const coordVal = pt.coordenada || pt.coordenada_reparo || pt.coord ||
                    (pt.lat != null && pt.lng != null ? `${pt.lat}, ${pt.lng}` :
                    (pt.latitude != null && pt.longitude != null ? `${pt.latitude}, ${pt.longitude}` : ''));
                dadosAnt[`Ponto ${pIdx + 1} - Plaqueta`] = plaqVal || '-';
                dadosAnt[`Ponto ${pIdx + 1} - Coordenada`] = coordVal || '-';
                dadosAnt[`Ponto ${pIdx + 1} - Poste`] = formatarPosteLog(model.posteStates[pIdx]);
            });
            model.dadosAnteriores = dadosAnt;

            const card = document.createElement('div');
            card.className = 'rounded-xl border border-outline-variant bg-surface-container-low/70 overflow-hidden';

            const opBadge = model.operador
                ? `<span class="text-[11px] text-on-surface-variant font-medium">Técnico: ${escapeHtml(model.operador)}</span>`
                : '';

            let pontosHtml = '';
            model.pontos.forEach((pt, pIdx) => {
                const plaqVal = pt.plaqueta || pt.plaqueta_final || pt.identificacao || pt.id_plaqueta || '';
                const coordVal = pt.coordenada || pt.coordenada_reparo || pt.coord ||
                    (pt.lat != null && pt.lng != null ? `${pt.lat}, ${pt.lng}` :
                    (pt.latitude != null && pt.longitude != null ? `${pt.latitude}, ${pt.longitude}` : ''));
                pontosHtml += `
                    <div class="bg-surface-container-lowest p-3 rounded-lg border border-outline-variant/80 space-y-2.5">
                        <div class="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                            <div class="sm:col-span-2">
                                <span class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-warning-container text-on-warning-container">
                                    Ponto ${pIdx + 1}
                                </span>
                            </div>
                            <div class="sm:col-span-4">
                                <label class="block text-[10px] font-bold uppercase text-on-surface-variant mb-0.5">Plaqueta</label>
                                <input type="text" data-m-idx="${mIdx}" data-p-idx="${pIdx}" data-field="plaqueta" value="${escapeAttr(plaqVal)}" class="w-full px-2.5 py-1.5 text-xs font-semibold uppercase rounded-lg bg-surface-container-lowest text-on-surface border border-outline-variant focus:border-secondary focus:ring-2 focus:ring-secondary/20 outline-none" placeholder="Ex: 12345">
                            </div>
                            <div class="sm:col-span-6">
                                <label class="flex items-center gap-1 text-[10px] font-bold uppercase text-on-surface-variant mb-0.5">
                                    <span>Coordenada GPS (Lat, Lng)</span>
                                    <span class="material-symbols-outlined text-[12px] text-on-surface-variant/70" title="Campo somente leitura">lock</span>
                                </label>
                                <input type="text" data-m-idx="${mIdx}" data-p-idx="${pIdx}" data-field="coordenada" value="${escapeAttr(coordVal)}" readonly disabled class="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-outline-variant bg-surface-container-low text-on-surface-variant cursor-not-allowed outline-none" placeholder="Não informada" title="A coordenada GPS é somente leitura e não pode ser editada">
                            </div>
                        </div>

                        <div class="pt-2 border-t border-outline-variant/60">
                            <div class="flex flex-wrap items-center justify-between gap-2">
                                <div class="flex flex-wrap items-center gap-2 min-w-0">
                                    <span class="text-[10px] font-bold uppercase text-on-surface-variant">Poste Base Aérea:</span>
                                    <div id="corr-poste-summary-${mIdx}-${pIdx}" class="min-w-0"></div>
                                </div>
                                <div class="flex flex-wrap items-center gap-1.5 shrink-0">
                                    <button type="button" id="corr-poste-btn-map-${mIdx}-${pIdx}" data-poste-action="map" data-m-idx="${mIdx}" data-p-idx="${pIdx}" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-special hover:opacity-90 text-on-special transition-colors cursor-pointer">
                                        <span class="material-symbols-outlined text-[14px]">map</span>
                                        <span>Selecionar no mapa</span>
                                    </button>
                                    <button type="button" id="corr-poste-btn-nao-enc-${mIdx}-${pIdx}" data-poste-action="nao-encontrado" data-m-idx="${mIdx}" data-p-idx="${pIdx}" class="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-surface-container-lowest text-on-surface-variant border border-outline-variant hover:bg-warning-container/60 hover:text-on-warning-container transition-colors cursor-pointer" title="Marcar que o poste não consta na base aérea">
                                        <span class="material-symbols-outlined text-[14px]">location_off</span>
                                        <span>Não encontrado</span>
                                    </button>
                                    <button type="button" id="corr-poste-btn-limpar-${mIdx}-${pIdx}" data-poste-action="limpar" data-m-idx="${mIdx}" data-p-idx="${pIdx}" class="hidden inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-surface-container-lowest text-error border border-error/25 hover:bg-error-container/50 transition-colors cursor-pointer" title="Remover seleção de poste">
                                        <span class="material-symbols-outlined text-[14px]">close</span>
                                        <span>Limpar</span>
                                    </button>
                                </div>
                            </div>
                            <div id="corr-poste-picker-${mIdx}-${pIdx}" class="hidden"></div>
                        </div>
                    </div>
                `;
            });

            card.innerHTML = `
                <div class="px-3.5 py-2 bg-surface-container-low border-b border-outline-variant flex items-center justify-between">
                    <span class="text-xs font-bold text-on-surface">${escapeHtml(model.label)}</span>
                    ${opBadge}
                </div>
                <div class="p-3 space-y-2.5">${pontosHtml}</div>
            `;
            fechListEl.appendChild(card);

            model.pontos.forEach((_, pIdx) => {
                renderPosteSummary(mIdx, pIdx);
            });
        });

        // Listeners delegados para botões de poste e atualização dinâmica ao digitar Plaqueta / Coordenada
        fechListEl.onclick = (ev) => {
            const btn = ev.target.closest('button[data-poste-action]');
            if (!btn) return;
            const action = btn.getAttribute('data-poste-action');
            const mIdx = parseInt(btn.getAttribute('data-m-idx'), 10);
            const pIdx = parseInt(btn.getAttribute('data-p-idx'), 10);
            const st = editModels[mIdx]?.posteStates?.[pIdx];
            if (!st) return;

            if (action === 'map') {
                openPostePicker(mIdx, pIdx);
            } else if (action === 'nao-encontrado') {
                st.posteId = null;
                st.posteLat = null;
                st.posteLng = null;
                st.postePlaquetaVinculada = null;
                st.posteNaoEncontrado = !st.posteNaoEncontrado;
                renderPosteSummary(mIdx, pIdx);
                if (activePicker && activePicker.mIdx === mIdx && activePicker.pIdx === pIdx) {
                    updateActivePickerMarkerStyles();
                    updatePickerStreetViewHref();
                }
            } else if (action === 'limpar') {
                st.posteId = null;
                st.posteLat = null;
                st.posteLng = null;
                st.postePlaquetaVinculada = null;
                st.posteNaoEncontrado = false;
                renderPosteSummary(mIdx, pIdx);
                if (activePicker && activePicker.mIdx === mIdx && activePicker.pIdx === pIdx) {
                    updateActivePickerMarkerStyles();
                    updatePickerStreetViewHref();
                }
            }
        };

        fechListEl.oninput = (ev) => {
            const inp = ev.target.closest('input[data-m-idx][data-p-idx][data-field="plaqueta"]');
            if (!inp) return;
            const mIdx = parseInt(inp.getAttribute('data-m-idx'), 10);
            const pIdx = parseInt(inp.getAttribute('data-p-idx'), 10);
            renderPosteSummary(mIdx, pIdx);
        };

        form.onsubmit = async (e) => {
            e.preventDefault();
            erroEl.classList.add('hidden');
            btnSalvar.disabled = true;
            const origHtml = btnSalvar.innerHTML;
            btnSalvar.innerHTML = '<span class="material-symbols-outlined animate-spin text-[16px]">sync</span><span>Salvando...</span>';

            try {
                // Lê apenas os valores editáveis (Plaqueta) de volta para editModels; Coordenada GPS permanece travada
                const inputs = fechListEl.querySelectorAll('input[data-m-idx][data-field="plaqueta"]');
                inputs.forEach((inp) => {
                    const mIdx = parseInt(inp.getAttribute('data-m-idx'), 10);
                    const pIdx = parseInt(inp.getAttribute('data-p-idx'), 10);
                    const pt = editModels[mIdx]?.pontos?.[pIdx];
                    if (!pt) return;
                    const val = inp.value.trim().toUpperCase();
                    pt.plaqueta = val;
                    if ('plaqueta_final' in pt) pt.plaqueta_final = val;
                    if ('identificacao' in pt) pt.identificacao = val;
                });

                // Aplica o estado de seleção de poste em cada ponto (sem sobrescrever coordenada GPS)
                editModels.forEach((model, mIdx) => {
                    model.pontos.forEach((pt, pIdx) => {
                        const st = model.posteStates[pIdx] || extractPosteState(pt);
                        const plaqAtual = (pt.plaqueta || pt.plaqueta_final || '').trim().toUpperCase();
                        const gps = getPontoGpsCoord(mIdx, pIdx);
                        const distGpsPoste = (st.posteId && gps && st.posteLat != null && st.posteLng != null)
                            ? calcularDistanciaMetros(gps.lat, gps.lng, st.posteLat, st.posteLng)
                            : null;
                        const conflito = st.posteId
                            ? avaliarConflitoPlaqueta(plaqAtual, st.postePlaquetaVinculada)
                            : false;

                        pt.poste_id_selecionado = st.posteId ?? null;
                        pt.poste_lat = st.posteId && st.posteLat != null ? Number(st.posteLat) : null;
                        pt.poste_lng = st.posteId && st.posteLng != null ? Number(st.posteLng) : null;
                        pt.poste_plaqueta_vinculada = st.posteId ? (st.postePlaquetaVinculada || null) : null;
                        pt.poste_nao_encontrado = Boolean(!st.posteId && st.posteNaoEncontrado);
                        pt.conflito_plaqueta_poste = Boolean(conflito);
                        pt.distancia_gps_poste_metros = distGpsPoste;

                        // Mantém aliases camelCase sincronizados apenas se já existiam no objeto
                        if ('posteId' in pt) pt.posteId = pt.poste_id_selecionado;
                        if ('posteLat' in pt) pt.posteLat = pt.poste_lat;
                        if ('posteLng' in pt) pt.posteLng = pt.poste_lng;
                        if ('postePlaquetaVinculada' in pt) pt.postePlaquetaVinculada = pt.poste_plaqueta_vinculada;
                        if ('posteNaoEncontrado' in pt) pt.posteNaoEncontrado = pt.poste_nao_encontrado;
                        if ('conflitoPlaquetaPoste' in pt) pt.conflitoPlaquetaPoste = pt.conflito_plaqueta_poste;
                        if ('distanciaGpsPosteMetros' in pt) pt.distanciaGpsPosteMetros = pt.distancia_gps_poste_metros;
                    });
                });

                for (const model of editModels) {
                    const firstPt = model.pontos[0] || {};
                    const firstPlaq = (firstPt.plaqueta || '').trim().toUpperCase() || null;
                    const hasAnyPosteInfo = model.posteStates.some(st => Boolean(st && (st.posteId || st.posteNaoEncontrado)));
                    const shouldSavePontos = model.hasPontosArray || hasAnyPosteInfo;

                    if (model.type === 'fechamento') {
                        const fech = model.fechData;
                        const fechPayload = {};
                        if ('plaqueta_final' in fech) fechPayload.plaqueta_final = firstPlaq;
                        if ('plaqueta' in fech) fechPayload.plaqueta = firstPlaq;
                        if (shouldSavePontos) {
                            if ('fotos' in fech) fechPayload.fotos = model.pontos;
                            if ('pontos_final' in fech) fechPayload.pontos_final = model.pontos;
                            if ('pontos' in fech) fechPayload.pontos = model.pontos;
                        }
                        if ('ponto_referencia' in fech && firstPlaq) {
                            fechPayload.ponto_referencia = `Plaqueta ${firstPlaq}`;
                        }
                        if (Object.keys(fechPayload).length > 0) {
                            const { data: fechUpdated, error: fechErr } = await client
                                .from('fechamentos_os')
                                .update(fechPayload)
                                .eq('id', fech.id)
                                .select('id');
                            if (fechErr) throw fechErr;
                            if (!fechUpdated || fechUpdated.length === 0) {
                                throw new Error(`Nenhum registro atualizado em fechamentos_os (id=${fech.id}). Verifique permissões/RLS.`);
                            }
                        }
                    } else if (model.type === 'os' && model.osData?.id) {
                        // A tabela física ordens_servico não possui plaqueta_final nem pontos_final
                        // (model.osData vem de vw_todas_ordens_servico, onde esses campos vêm de fechamentos_os).
                        console.info(`ℹ️ [corrigirPlaquetaOS] Registro ${model.osData.protocolo || model.osData.id} sem fechamento físico em fechamentos_os; nenhuma escrita direta em ordens_servico executada.`);
                    }

                    // Registra log da alteração na tabela logs_protocolos
                    try {
                        const usuarioEmail = (window.currentUserEmail || window.userEmail || localStorage.getItem('userEmail') || 'Admin').trim();
                        const usuarioNome = (window.currentUserName || localStorage.getItem('userName') || usuarioEmail).trim();
                        const dadosLimpos = {};
                        model.pontos.forEach((p, i) => {
                            dadosLimpos[`Ponto ${i + 1} - Plaqueta`] = p.plaqueta || '-';
                            dadosLimpos[`Ponto ${i + 1} - Coordenada`] = p.coordenada || '-';
                            dadosLimpos[`Ponto ${i + 1} - Poste`] = formatarPosteLog(model.posteStates[i]);
                        });
                        const resumoPts = model.pontos.map((p, i) => {
                            const pst = model.posteStates[i];
                            const pstResumo = pst?.posteId ? `Poste #${pst.posteId}` : (pst?.posteNaoEncontrado ? 'Poste N/E' : 'Sem poste');
                            return `P${i + 1}: ${p.plaqueta || '-'} (${p.coordenada || '-'}) [${pstResumo}]`;
                        }).join(' | ');
                        await client.from('logs_protocolos').insert([{
                            protocolo: protClean,
                            tabela_origem: model.type === 'fechamento' ? 'fechamentos_os' : 'ordens_servico',
                            tipo_acao: 'CORRECAO_PLAQUETA_COORDENADA',
                            descricao: `Correção administrativa (${model.label}) na OS #${protClean}: ${resumoPts}`,
                            dados_anteriores: model.dadosAnteriores || null,
                            dados_novos: dadosLimpos,
                            usuario_email: usuarioEmail,
                            usuario_nome: usuarioNome,
                            origem_tela: 'corrigirPlaquetaOS'
                        }]);
                    } catch (eLog) {
                        console.warn('⚠️ [corrigirPlaquetaOS] Não foi possível gravar log em logs_protocolos:', eLog);
                    }
                }

                // Identifica pontos que tiveram alteração de plaqueta ou seleção de poste
                const plaquetasAlteradasSet = new Set();
                editModels.forEach((model) => {
                    model.pontos.forEach((pt, pIdx) => {
                        const snap = model.initialSnapshots?.[pIdx] || { plaqueta: '', posteId: '', posteNaoEncontrado: false };
                        const st = model.posteStates[pIdx] || extractPosteState(pt);
                        const plaqAtual = String(pt.plaqueta || pt.plaqueta_final || '').trim().toUpperCase();
                        const posteIdAtual = st.posteId != null ? String(st.posteId) : '';
                        const posteNaoEncAtual = Boolean(!st.posteId && st.posteNaoEncontrado);

                        const mudouPlaqueta = plaqAtual !== snap.plaqueta;
                        const mudouPoste = posteIdAtual !== snap.posteId || posteNaoEncAtual !== snap.posteNaoEncontrado;

                        if (mudouPlaqueta || mudouPoste) {
                            if (snap.plaqueta) plaquetasAlteradasSet.add(snap.plaqueta);
                            if (plaqAtual) plaquetasAlteradasSet.add(plaqAtual);
                        }
                    });
                });

                const plaquetasAlteradas = Array.from(plaquetasAlteradasSet);

                // Remove deliberações anteriores (descarte ou aprovação) dos pontos alterados para retornar à fila do Controle de Plaquetas
                if (plaquetasAlteradas.length > 0) {
                    const { error: errReabrir } = await client.rpc('fn_reabrir_aprovacao_plaqueta_os', {
                        p_protocolo: protClean,
                        p_plaquetas: plaquetasAlteradas
                    });
                    if (errReabrir) {
                        const msgErr = String(errReabrir.message || '');
                        const codeErr = String(errReabrir.code || '');
                        if (codeErr === 'PGRST202' || codeErr === '42883' || msgErr.includes('fn_reabrir_aprovacao_plaqueta_os')) {
                            console.warn('⚠️ [corrigirPlaquetaOS] RPC fn_reabrir_aprovacao_plaqueta_os ainda não disponível; usando fallback fn_limpar_descarte_plaqueta_os.');
                            const { error: errLimpDesc } = await client.rpc('fn_limpar_descarte_plaqueta_os', { p_protocolo: protClean });
                            if (errLimpDesc) {
                                console.warn('⚠️ [corrigirPlaquetaOS] Erro ao limpar descarte anterior via RPC fn_limpar_descarte_plaqueta_os:', errLimpDesc);
                            }
                        } else {
                            console.warn('⚠️ [corrigirPlaquetaOS] Erro ao reabrir aprovação via RPC fn_reabrir_aprovacao_plaqueta_os:', errReabrir);
                        }
                    }
                } else {
                    const { error: errLimpDesc } = await client.rpc('fn_limpar_descarte_plaqueta_os', { p_protocolo: protClean });
                    if (errLimpDesc) {
                        console.warn('⚠️ [corrigirPlaquetaOS] Erro ao limpar descarte anterior via RPC fn_limpar_descarte_plaqueta_os:', errLimpDesc);
                    }
                }

                try {
                    sessionStorage.removeItem('chamados_repo_cache_v1');
                    sessionStorage.removeItem('chamados_repo_cache_v2');
                    sessionStorage.removeItem('auditoria_repo_cache_v1');
                    localStorage.removeItem('os_cached_chamados');
                } catch (eCache) {}

                notificarControlePlaquetas(protClean);

                destroyActiveMap();
                modal.classList.add('hidden');
                modal.classList.remove('flex');

                if (typeof onSuccessCallback === 'function') {
                    onSuccessCallback(editModels);
                }
            } catch (err) {
                erroEl.textContent = 'Erro ao salvar correção: ' + (err.message || err);
                erroEl.classList.remove('hidden');
            } finally {
                btnSalvar.disabled = false;
                btnSalvar.innerHTML = origHtml;
            }
        };
    };
})();

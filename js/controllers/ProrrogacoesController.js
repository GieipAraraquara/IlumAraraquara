(function() {
    if (window.ProrrogacoesController) return;

    const DICAS_PROVA = {
        'Condições Climáticas (Chuva/Alagamento)': 'Anexe foto do local/clima no momento ou print de alerta meteorológico (ex: INMET / Climatempo) com data.',
        'Falta de Material / Peça Específica': 'Anexe foto do pedido de compra, orçamento ou solicitação ao almoxarifado.',
        'Local Fechado / Acesso Impedido': 'Anexe foto da fachada/portão fechado no horário da visita.',
        'Dependência de Terceiros (Concessionária)': 'Anexe print do chamado ou protocolo aberto junto à concessionária.',
        'Outros': 'Anexe uma imagem que comprove o impedimento ou necessidade de extensão do prazo.'
    };

    class ProrrogacoesController {
        constructor() {
            this.service = window.prorrogacoesService || (window.ProrrogacoesService ? new window.ProrrogacoesService() : null);
            this.escopoAtual = 'individual';
            this.protocolosSelecionados = new Set();
            this.arquivosSelecionados = [];
            this.pendentesCache = [];
            this.reavaliacoesPendentesCache = [];
            this.todasCache = [];
            this.abaAcompanhamento = 'pendentes';
            this.solicitacaoEmAnalise = null;
            this.reavaliacaoEmAnalise = null;
            this.reavaliacaoAtualConfig = null;
            this.arquivosReavaliacao = [];
            this._tabParamChecked = false;
        }

        _escapeHtml(str) {
            return String(str ?? '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;');
        }

        getChaveReavaliacao(protocolo, ref) {
            const prot = String(protocolo || '').replace(/^#/, '').trim().toUpperCase();
            if (!prot || !ref || !ref.alvo) return '';
            if (ref.alvo === 'fechamento') {
                return `${prot}|fechamento|${String(ref.fechamento_id || ref.numero_fechamento || '').trim()}`;
            }
            if (ref.alvo === 'sessao') {
                return `${prot}|sessao|${Number(ref.numero_sessao) || 1}`;
            }
            if (ref.alvo === 'glosa_automatica') {
                return `${prot}|glosa_automatica|${String(ref.regra_id || '').trim()}`;
            }
            if (ref.alvo === 'glosa_manual') {
                const ident = ref.data_aplicacao ? String(ref.data_aplicacao).trim() : String(ref.glosa_index ?? ref.nome ?? '');
                return `${prot}|glosa_manual|${ident}`;
            }
            return `${prot}|${ref.alvo}|${String(ref.nome || '')}`;
        }

        hasReavaliacaoPendente(protocolo, ref) {
            const key = this.getChaveReavaliacao(protocolo, ref);
            if (!key || !window.reavaliacoesPendentesMap) return false;
            return Boolean(window.reavaliacoesPendentesMap[key]);
        }

        renderBotaoReavaliacao(protocolo, referenciaAlvo, motivoOriginal = '') {
            const prot = String(protocolo || '').replace(/^#/, '').trim();
            if (!prot || !referenciaAlvo || !referenciaAlvo.alvo) return '';

            if (this.hasReavaliacaoPendente(prot, referenciaAlvo)) {
                return `
                    <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-purple-50 text-purple-700 border border-purple-200" title="Já existe uma solicitação de reavaliação aguardando análise">
                        <span class="material-symbols-outlined text-[12px]">hourglass_top</span>
                        <span>Reavaliação em análise</span>
                    </span>
                `;
            }

            const payload = this._escapeHtml(JSON.stringify({
                protocolo: prot,
                referenciaAlvo,
                motivoOriginal: motivoOriginal || ''
            }));

            return `
                <button type="button" data-reav-payload="${payload}" onclick="window.prorrogacoesController?.abrirModalSolicitarReavaliacaoFromBtn(this)" class="inline-flex items-center gap-1 px-2 py-0.5 min-h-[36px] sm:min-h-0 rounded-md text-[10px] font-bold bg-surface-container-lowest text-purple-700 hover:bg-purple-50 border border-purple-300 active:scale-95 transition-all shadow-2xs cursor-pointer" title="Solicitar reavaliação deste item pela fiscalização">
                    <span class="material-symbols-outlined text-[12px]">rate_review</span>
                    <span>Solicitar Reavaliação</span>
                </button>
            `;
        }

        abrirModalSolicitarReavaliacaoFromBtn(btnEl) {
            if (!btnEl) return;
            try {
                const raw = btnEl.getAttribute('data-reav-payload');
                if (!raw) return;
                const parsed = JSON.parse(raw);
                this.abrirModalSolicitarReavaliacao(parsed);
            } catch (e) {
                console.error('[ProrrogacoesController] Erro ao ler payload de reavaliação:', e);
            }
        }

        getService() {
            if (!this.service && window.ProrrogacoesService) {
                this.service = new window.ProrrogacoesService();
            }
            return this.service;
        }

        getChamadosAbertosElegiveis() {
            const lista = window.osController?.chamadosList || window.chamadosListCache || window.osController?.allChamados || [];
            return (Array.isArray(lista) ? lista : []).filter(os => {
                const st = String(os.normalizedStatus || os.status || '').toLowerCase();
                return st !== 'concluida' && st !== 'cancelada' && st !== 'rejeitada' && !os.travadaPagamento;
            });
        }

        abrirModalSolicitacaoIndividual(protocolo) {
            if (!protocolo) return;
            this.escopoAtual = 'individual';
            this.protocolosSelecionados = new Set([String(protocolo).trim()]);
            this.arquivosSelecionados = [];

            const lista = window.osController?.chamadosList || window.chamadosListCache || [];
            const os = lista.find(c => String(c.protocolo) === String(protocolo));
            const sla = os && typeof os.calcularSLA === 'function' ? os.calcularSLA() : null;
            const isAtrasada = sla && sla.statusSla === 'atrasado';

            this._prepararModalSolicitacao({
                titulo: `Solicitar Prorrogação — #${protocolo}`,
                subtitulo: isAtrasada
                    ? 'Esta OS já está vencida. O pedido será registrado como Justificativa de Atraso.'
                    : 'Solicite mais dias antes do vencimento anexando uma imagem de prova.',
                tipoPadrao: isAtrasada ? 'justificativa_atraso' : 'prorrogacao',
                mostrarSeletorLote: false
            });
        }

        abrirModalSolicitacaoGeral() {
            this.escopoAtual = 'lote';
            this.protocolosSelecionados = new Set();
            this.arquivosSelecionados = [];

            this._prepararModalSolicitacao({
                titulo: 'Prorrogação Geral (em Lote)',
                subtitulo: 'Aplique uma única prova (ex: chuva no dia) para várias Ordens de Serviço em aberto.',
                tipoPadrao: 'prorrogacao',
                mostrarSeletorLote: true
            });
        }

        _prepararModalSolicitacao({ titulo, subtitulo, tipoPadrao, mostrarSeletorLote }) {
            const modal = document.getElementById('modalSolicitarProrrogacao');
            if (!modal) return;

            const elTitulo = document.getElementById('prorrog-modal-titulo');
            const elSub = document.getElementById('prorrog-modal-subtitulo');
            const elTipo = document.getElementById('prorrog-tipo');
            const elMotivo = document.getElementById('prorrog-motivo');
            const elDias = document.getElementById('prorrog-dias');
            const elJust = document.getElementById('prorrog-justificativa');
            const elInputFoto = document.getElementById('prorrog-input-fotos');
            const elAreaLote = document.getElementById('prorrog-area-lote');

            if (elTitulo) elTitulo.textContent = titulo;
            if (elSub) elSub.textContent = subtitulo;
            if (elTipo) elTipo.value = tipoPadrao || 'prorrogacao';
            if (elMotivo) elMotivo.value = 'Condições Climáticas (Chuva/Alagamento)';
            if (elDias) elDias.value = '2';
            if (elJust) elJust.value = '';
            if (elInputFoto) elInputFoto.value = '';

            if (elAreaLote) {
                elAreaLote.classList.toggle('hidden', !mostrarSeletorLote);
                if (mostrarSeletorLote) {
                    this.renderizarListaLote();
                }
            }

            this.atualizarDicaProva();
            this.renderizarPreviewFotos();

            modal.classList.add('modal-mobile-fullscreen');
            modal.classList.remove('hidden');
        }

        fecharModalSolicitacao() {
            const modal = document.getElementById('modalSolicitarProrrogacao');
            if (modal) modal.classList.add('hidden');
        }

        atualizarDicaProva() {
            const elMotivo = document.getElementById('prorrog-motivo');
            const elDica = document.getElementById('prorrog-dica-prova');
            if (!elMotivo || !elDica) return;
            elDica.textContent = DICAS_PROVA[elMotivo.value] || DICAS_PROVA['Outros'];
        }

        selecionarPresetLote(preset) {
            const elegiveis = this.getChamadosAbertosElegiveis();
            this.protocolosSelecionados.clear();

            if (preset === 'todas') {
                elegiveis.forEach(os => this.protocolosSelecionados.add(String(os.protocolo).trim()));
            } else if (preset === '24h' || preset === '48h' || preset === '72h') {
                const horas = preset === '24h' ? 24 : (preset === '48h' ? 48 : 72);
                const limite = Date.now() - (horas * 3600 * 1000);
                elegiveis.forEach(os => {
                    const refDate = os.dataLiberacao || os.dataAbertura;
                    if (refDate && refDate.getTime() >= limite) {
                        this.protocolosSelecionados.add(String(os.protocolo).trim());
                    }
                });
            }
            this.renderizarListaLote();
        }

        toggleProtocoloLote(protocolo, checked) {
            const prot = String(protocolo).trim();
            if (checked) this.protocolosSelecionados.add(prot);
            else this.protocolosSelecionados.delete(prot);
            this._atualizarContadorLote();
        }

        _atualizarContadorLote() {
            const elCount = document.getElementById('prorrog-lote-contador');
            if (elCount) {
                elCount.textContent = `${this.protocolosSelecionados.size} OS selecionada(s)`;
            }
        }

        renderizarListaLote() {
            const container = document.getElementById('prorrog-lote-lista');
            const filtro = (document.getElementById('prorrog-lote-busca')?.value || '').trim().toLowerCase();
            if (!container) return;

            const elegiveis = this.getChamadosAbertosElegiveis().filter(os => {
                if (!filtro) return true;
                const txt = `${os.protocolo} ${os.endereco || ''} ${os.problema || ''}`.toLowerCase();
                return txt.includes(filtro);
            });

            if (elegiveis.length === 0) {
                container.innerHTML = '<div class="text-xs text-on-surface-variant py-4 text-center">Nenhuma OS em aberto encontrada.</div>';
                this._atualizarContadorLote();
                return;
            }

            container.innerHTML = elegiveis.map(os => {
                const prot = String(os.protocolo).trim();
                const checked = this.protocolosSelecionados.has(prot) ? 'checked' : '';
                return `
                    <div class="flex items-center gap-2.5 px-3 py-2 hover:bg-surface-container-low rounded-lg border-b border-outline-variant/30 last:border-b-0">
                        <input type="checkbox" ${checked} onchange="window.prorrogacoesController.toggleProtocoloLote('${prot}', this.checked)" class="w-4 h-4 rounded text-secondary focus:ring-secondary cursor-pointer" />
                        <button type="button" onclick="window.osController?.abrirDetalhesOSModal('${prot}')" class="text-xs font-bold text-secondary hover:underline cursor-pointer text-left">
                            #${prot}
                        </button>
                    </div>
                `;
            }).join('');

            this._atualizarContadorLote();
        }

        onSelecionarFotos(fileList) {
            const files = Array.from(fileList || []).filter(f => f && f.type && f.type.startsWith('image/'));
            if (files.length === 0) return;
            this.arquivosSelecionados = [...this.arquivosSelecionados, ...files].slice(0, 5);
            this.renderizarPreviewFotos();
        }

        removerFoto(index) {
            this.arquivosSelecionados.splice(index, 1);
            this.renderizarPreviewFotos();
        }

        renderizarPreviewFotos() {
            const container = document.getElementById('prorrog-preview-fotos');
            if (!container) return;

            if (this.arquivosSelecionados.length === 0) {
                container.innerHTML = '<span class="text-xs text-on-surface-variant">Nenhuma imagem anexada ainda (obrigatório ao menos 1 imagem).</span>';
                return;
            }

            container.innerHTML = this.arquivosSelecionados.map((file, idx) => {
                const url = URL.createObjectURL(file);
                return `
                    <div class="relative w-20 h-20 rounded-lg overflow-hidden border border-outline-variant group">
                        <img src="${url}" alt="Prova ${idx + 1}" class="w-full h-full object-cover" />
                        <button type="button" onclick="window.prorrogacoesController.removerFoto(${idx})" class="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/70 text-white flex items-center justify-center text-xs hover:bg-rose-600 cursor-pointer" title="Remover">
                            <span class="material-symbols-outlined text-[14px]">close</span>
                        </button>
                    </div>
                `;
            }).join('');
        }

        async enviarSolicitacao() {
            const btn = document.getElementById('btn-enviar-prorrogacao');
            const statusEl = document.getElementById('prorrog-status-envio');
            const service = this.getService();
            if (!service) return;

            const tipo = document.getElementById('prorrog-tipo')?.value || 'prorrogacao';
            const motivo = document.getElementById('prorrog-motivo')?.value || '';
            const diasSolicitados = document.getElementById('prorrog-dias')?.value || '1';
            const justificativa = document.getElementById('prorrog-justificativa')?.value || '';
            const protocolos = Array.from(this.protocolosSelecionados);

            try {
                if (btn) btn.disabled = true;
                if (statusEl) {
                    statusEl.classList.remove('hidden');
                    statusEl.textContent = 'Enviando imagens para o Cloudinary...';
                }

                await service.criarSolicitacao({
                    tipo,
                    escopo: this.escopoAtual,
                    protocolos,
                    motivo,
                    justificativa,
                    diasSolicitados,
                    arquivosImagens: this.arquivosSelecionados
                }, (atual, total) => {
                    if (statusEl) statusEl.textContent = `Enviando imagem ${atual} de ${total}...`;
                });

                this.fecharModalSolicitacao();
                await this.carregarStatusManutentor();
                if (typeof window.showAlertModal === 'function') {
                    window.showAlertModal(`Solicitação enviada com sucesso para ${protocolos.length} OS! Aguardando aprovação do gestor.`);
                } else {
                    alert('Solicitação enviada com sucesso!');
                }
            } catch (err) {
                console.error('[ProrrogacoesController] Erro ao enviar solicitação:', err);
                if (typeof window.showAlertModal === 'function') {
                    window.showAlertModal(err.message || 'Erro ao enviar solicitação de prorrogação.');
                } else {
                    alert(err.message || 'Erro ao enviar solicitação.');
                }
            } finally {
                if (btn) btn.disabled = false;
                if (statusEl) statusEl.classList.add('hidden');
            }
        }

        // ==================== FLUXO DO GESTOR (Painel.html) ====================

        async carregarTabelaGestor() {
            const container = document.getElementById('container-pedidos-prorrogacao');
            const tbody = document.getElementById('tbody-pedidos-prorrogacao');
            const badgeCount = document.getElementById('badge-count-prorrogacoes');
            if (!container || !tbody) return;

            const service = this.getService();
            if (!service) return;

            try {
                const pendentes = await service.listarPendentes({ tipos: ['prorrogacao', 'justificativa_atraso'] });
                this.pendentesCache = pendentes || [];

                if (this.pendentesCache.length === 0) {
                    container.classList.add('hidden');
                    tbody.innerHTML = '';
                    window.MobileTableCards?.enhanceAndSync?.('pedidos-prorrogacao-table');
                    return;
                }

                container.classList.remove('hidden');
                if (badgeCount) badgeCount.textContent = String(this.pendentesCache.length);

                tbody.innerHTML = this.pendentesCache.map(item => {
                    const isLote = item.escopo === 'lote' || (item.protocolos && item.protocolos.length > 1);
                    const qtd = (item.protocolos || []).length;
                    const protUnico = (item.protocolos || [])[0] || '-';
                    const escopoBadge = isLote
                        ? `<span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">Em Lote (${qtd} OS)</span>`
                        : `<button type="button" onclick="window.osController?.abrirDetalhesOSModal('${protUnico}')" class="font-bold text-secondary hover:underline cursor-pointer text-left">${protUnico}</button>`;

                    const dataFmt = item.criado_em ? new Date(item.criado_em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '--';
                    const fotos = Array.isArray(item.fotos) ? item.fotos : [];
                    const tipoLabel = item.tipo === 'justificativa_atraso' ? 'Justificativa de Atraso' : 'Prorrogação';

                    return `
                        <tr class="border-b border-outline-variant/50 hover:bg-surface-container-low/50 transition-colors">
                            <td class="py-3 px-5 align-middle">${escopoBadge}</td>
                            <td class="py-3 px-5 align-middle text-xs text-on-surface-variant">${dataFmt}<div class="text-[11px] text-on-surface/70">${item.solicitante_nome || 'Manutentor'}</div></td>
                            <td class="py-3 px-5 align-middle">
                                <div class="text-xs font-semibold text-on-surface">${item.motivo}</div>
                                <div class="text-[11px] text-on-surface-variant">${tipoLabel} • <strong class="text-secondary">+${item.dias_solicitados} dia(s)</strong></div>
                            </td>
                            <td class="py-3 px-5 align-middle text-center">
                                <button type="button" onclick="window.prorrogacoesController.verProvas('${item.id}')" class="inline-flex items-center gap-1 px-2.5 py-1 min-h-[36px] sm:min-h-0 rounded-lg text-xs font-semibold bg-surface-container-high hover:bg-secondary/10 hover:text-secondary transition-colors cursor-pointer">
                                    <span class="material-symbols-outlined text-[16px]">photo_library</span>
                                    <span>Ver (${fotos.length})</span>
                                </button>
                            </td>
                            <td class="py-3 px-5 align-middle text-center">
                                <button type="button" onclick="window.prorrogacoesController.abrirModalAnalise('${item.id}')" class="inline-flex items-center gap-1 px-3 py-1.5 min-h-[36px] sm:min-h-0 rounded-lg text-xs font-bold bg-secondary text-white hover:bg-secondary-container hover:text-on-secondary-container transition-colors cursor-pointer">
                                    <span class="material-symbols-outlined text-[16px]">fact_check</span>
                                    <span>Analisar</span>
                                </button>
                            </td>
                        </tr>
                    `;
                }).join('');
                window.MobileTableCards?.enhanceAndSync?.('pedidos-prorrogacao-table');
            } catch (err) {
                console.warn('[ProrrogacoesController] Erro ao carregar pedidos pendentes:', err);
            }
        }

        verProvas(id, indexInicial = 0) {
            const item = this.pendentesCache.find(p => p.id === id)
                || this.reavaliacoesPendentesCache.find(p => p.id === id)
                || this.todasCache.find(p => p.id === id);
            if (!item || !Array.isArray(item.fotos) || item.fotos.length === 0) return;

            const fotos = item.fotos;
            const idxAtual = Math.max(0, Math.min(fotos.length - 1, Number(indexInicial) || 0));
            const tituloEscopo = item.escopo === 'lote'
                ? `Prorrogação em Lote (${(item.protocolos || []).length} OS)`
                : `Prorrogação #${(item.protocolos || [])[0]}`;

            if (typeof window.abrirGaleriaFotosModal === 'function') {
                const listaFormatada = fotos.map((url, i) => ({
                    url,
                    titulo: `Prova ${i + 1} — ${item.motivo || 'Prorrogação'}`
                }));
                window.abrirGaleriaFotosModal(listaFormatada, idxAtual, tituloEscopo);
                return;
            }

            window.open(fotos[idxAtual] || fotos[0], '_blank');
        }

        abrirModalAnalise(id) {
            const item = this.pendentesCache.find(p => p.id === id);
            const modal = document.getElementById('modalAnalisarProrrogacao');
            if (!item || !modal) return;

            this.solicitacaoEmAnalise = item;
            const qtd = (item.protocolos || []).length;

            document.getElementById('analise-prorrog-titulo').textContent =
                item.escopo === 'lote' ? `Prorrogação em Lote (${qtd} OS)` : `Prorrogação Individual — #${(item.protocolos || [])[0]}`;
            document.getElementById('analise-prorrog-meta').textContent =
                `Solicitado por ${item.solicitante_nome || 'Manutentor'} • ${item.motivo} • +${item.dias_solicitados} dia(s)`;
            document.getElementById('analise-prorrog-justificativa').textContent = item.justificativa || '';
            document.getElementById('analise-prorrog-obs').value = '';
            const elDiasAprov = document.getElementById('analise-prorrog-dias-aprovados');
            if (elDiasAprov) {
                elDiasAprov.max = String(item.dias_solicitados || 1);
                elDiasAprov.value = String(item.dias_solicitados || 1);
            }

            const elProts = document.getElementById('analise-prorrog-protocolos');
            if (elProts) {
                elProts.innerHTML = (item.protocolos || []).map(p =>
                    `<button type="button" onclick="window.osController?.abrirDetalhesOSModal('${p}')" class="px-2 py-0.5 rounded bg-surface-container-high text-xs font-semibold text-secondary hover:underline cursor-pointer">${p}</button>`
                ).join('');
            }

            const elFotos = document.getElementById('analise-prorrog-fotos');
            if (elFotos) {
                const fotos = Array.isArray(item.fotos) ? item.fotos : [];
                elFotos.innerHTML = fotos.map((url, idx) => `
                    <img src="${url}" onclick="window.prorrogacoesController.verProvas('${item.id}', ${idx})" alt="Prova ${idx + 1}" class="w-24 h-24 object-cover rounded-lg border border-outline-variant cursor-pointer hover:opacity-90" />
                `).join('');
            }

            modal.classList.add('modal-mobile-fullscreen');
            modal.classList.remove('hidden');
        }

        fecharModalAnalise() {
            const modal = document.getElementById('modalAnalisarProrrogacao');
            if (modal) modal.classList.add('hidden');
            this.solicitacaoEmAnalise = null;
        }

        async decidirAnalise(aprovado) {
            if (!this.solicitacaoEmAnalise) return;
            const service = this.getService();
            const obs = document.getElementById('analise-prorrog-obs')?.value || '';

            try {
                if (aprovado) {
                    const diasAprovados = document.getElementById('analise-prorrog-dias-aprovados')?.value;
                    await service.aprovarSolicitacao(this.solicitacaoEmAnalise, obs, diasAprovados);
                } else {
                    await service.rejeitarSolicitacao(this.solicitacaoEmAnalise, obs);
                }

                this.fecharModalAnalise();
                await this.carregarTabelaGestor();

                if (window.osController && typeof window.osController.loadData === 'function') {
                    await window.osController.loadData(true);
                }

                if (typeof window.showAlertModal === 'function') {
                    window.showAlertModal(aprovado ? 'Prorrogação aprovada e prazo atualizado nas OS!' : 'Solicitação rejeitada.');
                }
            } catch (err) {
                console.error('[ProrrogacoesController] Erro ao decidir solicitação:', err);
                if (typeof window.showAlertModal === 'function') {
                    window.showAlertModal(err.message || 'Erro ao processar decisão.');
                } else {
                    alert(err.message || 'Erro ao processar decisão.');
                }
            }
        }

        // ==================== ACOMPANHAMENTO DO MANUTENTOR ====================

        async carregarStatusManutentor() {
            const service = this.getService();
            if (!service) return;

            try {
                const todas = await service.listarTodas({ limite: 100 });
                this.todasCache = Array.isArray(todas) ? todas : [];

                const mapa = {};
                const mapaReavPendentes = {};
                // Percorre do mais recente para o mais antigo para priorizar o estado atual
                for (const pr of this.todasCache) {
                    const prots = Array.isArray(pr.protocolos) ? pr.protocolos : [];
                    if (pr.tipo === 'reavaliacao') {
                        if (pr.status === 'pendente' && pr.referencia_alvo && prots[0]) {
                            const k = this.getChaveReavaliacao(prots[0], pr.referencia_alvo);
                            if (k) mapaReavPendentes[k] = pr;
                        }
                        continue;
                    }
                    for (const p of prots) {
                        const key = String(p || '').trim().toUpperCase();
                        if (!key || mapa[key]) continue;
                        mapa[key] = {
                            id: pr.id,
                            status: String(pr.status || 'pendente').toLowerCase(),
                            diasSolicitados: Number(pr.dias_solicitados || 0),
                            diasAprovados: pr.dias_aprovados !== null && pr.dias_aprovados !== undefined ? Number(pr.dias_aprovados) : null,
                            motivo: pr.motivo || '',
                            observacaoGestor: pr.observacao_gestor || ''
                        };
                    }
                }
                window.prorrogacoesPorProtocolo = mapa;
                window.reavaliacoesPendentesMap = mapaReavPendentes;

                const pendentesCount = this.todasCache.filter(x => x.status === 'pendente').length;
                const badgeEl = document.getElementById('badge-meus-pedidos-prorrogacao');
                if (badgeEl) {
                    if (pendentesCount > 0) {
                        badgeEl.textContent = String(pendentesCount);
                        badgeEl.classList.remove('hidden');
                    } else {
                        badgeEl.classList.add('hidden');
                    }
                }

                // Se chegou por clique de notificação (?prorrogacaoTab=...)
                if (!this._tabParamChecked && document.getElementById('modalAcompanharProrrogacoes')) {
                    this._tabParamChecked = true;
                    const params = new URLSearchParams(window.location.search);
                    const tab = params.get('prorrogacaoTab');
                    if (tab && ['pendentes', 'aprovadas', 'rejeitadas'].includes(tab)) {
                        this.abrirModalAcompanhamento(tab);
                    }
                }
            } catch (err) {
                console.warn('[ProrrogacoesController] Erro ao carregar status do manutentor:', err);
            }
        }

        async abrirModalAcompanhamento(abaInicial = 'pendentes') {
            const modal = document.getElementById('modalAcompanharProrrogacoes');
            if (!modal) return;
            this.abaAcompanhamento = ['pendentes', 'aprovadas', 'rejeitadas'].includes(abaInicial) ? abaInicial : 'pendentes';
            modal.classList.add('modal-mobile-fullscreen');
            modal.classList.remove('hidden');
            await this.carregarStatusManutentor();
            this.trocarAbaAcompanhamento(this.abaAcompanhamento);
        }

        fecharModalAcompanhamento() {
            const modal = document.getElementById('modalAcompanharProrrogacoes');
            if (modal) modal.classList.add('hidden');
        }

        trocarAbaAcompanhamento(aba) {
            this.abaAcompanhamento = aba;
            const estilosAtivos = {
                pendentes: 'px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-100 text-amber-800 border border-amber-200 cursor-pointer flex items-center gap-1.5',
                aprovadas: 'px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 cursor-pointer flex items-center gap-1.5',
                rejeitadas: 'px-3 py-1.5 rounded-lg text-xs font-bold bg-rose-100 text-rose-800 border border-rose-200 cursor-pointer flex items-center gap-1.5'
            };
            const estiloInativo = 'px-3 py-1.5 rounded-lg text-xs font-semibold text-on-surface-variant hover:bg-surface-container-high cursor-pointer flex items-center gap-1.5';

            ['pendentes', 'aprovadas', 'rejeitadas'].forEach(nome => {
                const btn = document.getElementById(`tab-acomp-${nome}`);
                if (btn) btn.className = nome === aba ? estilosAtivos[nome] : estiloInativo;
            });

            this.renderizarAcompanhamento();
        }

        renderizarAcompanhamento() {
            const container = document.getElementById('acomp-prorrog-lista');
            if (!container) return;

            const grupos = {
                pendentes: this.todasCache.filter(x => x.status === 'pendente'),
                aprovadas: this.todasCache.filter(x => x.status === 'aprovada'),
                rejeitadas: this.todasCache.filter(x => x.status === 'rejeitada')
            };

            ['pendentes', 'aprovadas', 'rejeitadas'].forEach(nome => {
                const cEl = document.getElementById(`count-acomp-${nome}`);
                if (cEl) cEl.textContent = String(grupos[nome].length);
            });

            const lista = grupos[this.abaAcompanhamento] || [];
            if (lista.length === 0) {
                container.innerHTML = `<div class="text-xs text-on-surface-variant text-center py-10 italic">Nenhuma solicitação nesta aba.</div>`;
                return;
            }

            container.innerHTML = lista.map(pr => {
                const prots = Array.isArray(pr.protocolos) ? pr.protocolos : [];
                const isLote = pr.escopo === 'lote' || prots.length > 1;
                const dataCriado = pr.criado_em ? new Date(pr.criado_em).toLocaleString('pt-BR') : '--';
                const dataDec = pr.decidido_em ? new Date(pr.decidido_em).toLocaleString('pt-BR') : '';
                const fotos = Array.isArray(pr.fotos) ? pr.fotos : [];

                const diasSol = Number(pr.dias_solicitados || 0);
                const diasApr = pr.dias_aprovados !== null && pr.dias_aprovados !== undefined ? Number(pr.dias_aprovados) : (pr.status === 'aprovada' ? diasSol : 0);
                const isParcial = pr.status === 'aprovada' && diasApr < diasSol;
                const isReavaliacao = pr.tipo === 'reavaliacao';

                let badgePrazo = `<span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-secondary/10 text-secondary">Solicitado: +${diasSol}d</span>`;
                if (isReavaliacao) {
                    if (pr.status === 'aprovada') {
                        badgePrazo = `<span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">Reavaliação Aprovada (Revertida)</span>`;
                    } else if (pr.status === 'rejeitada') {
                        badgePrazo = `<span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-200">Reavaliação Rejeitada</span>`;
                    } else {
                        badgePrazo = `<span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-purple-100 text-purple-800 border border-purple-200">Reavaliação Pendente</span>`;
                    }
                } else if (pr.status === 'aprovada') {
                    badgePrazo = isParcial
                        ? `<span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200">Pedido: ${diasSol}d → Aprovado: +${diasApr}d (parcial)</span>`
                        : `<span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">Aprovado: +${diasApr}d</span>`;
                } else if (pr.status === 'rejeitada') {
                    badgePrazo = `<span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-200">Rejeitado (${diasSol}d solicitados)</span>`;
                }

                const protsHtml = prots.slice(0, 12).map(p =>
                    `<button type="button" onclick="window.osController?.abrirDetalhesOSModal('${p}')" class="px-2 py-0.5 rounded bg-surface-container-high text-[11px] font-semibold text-secondary hover:underline cursor-pointer">${p}</button>`
                ).join('') + (prots.length > 12 ? `<span class="text-[11px] text-on-surface-variant">+${prots.length - 12} mais</span>` : '');

                const nomeAprov = (pr.aprovador_nome && pr.aprovador_nome !== 'Usuário') ? pr.aprovador_nome : (pr.aprovador_email || '');

                return `
                    <div class="p-4 rounded-xl bg-surface-container-lowest border border-outline-variant/60 space-y-2.5 shadow-sm">
                        <div class="flex items-center justify-between gap-2 flex-wrap min-w-0">
                            <div class="flex items-center gap-2 flex-wrap min-w-0">
                                ${isLote ? `<span class="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">Em Lote (${prots.length} OS)</span>` : ''}
                                ${badgePrazo}
                            </div>
                            <span class="text-[11px] font-mono text-on-surface-variant">${dataCriado}</span>
                        </div>
                        <div class="text-xs font-bold text-on-surface break-words">${pr.motivo || 'Motivo não informado'}</div>
                        ${pr.justificativa ? `<div class="text-xs text-on-surface-variant bg-surface-container-low/60 p-2.5 rounded-lg border border-outline-variant/30 break-words">${pr.justificativa}</div>` : ''}
                        <div class="flex items-center gap-1.5 flex-wrap min-w-0">${protsHtml}</div>
                        ${pr.observacao_gestor ? `
                            <div class="text-xs p-2.5 rounded-lg break-words ${pr.status === 'rejeitada' ? 'bg-rose-50 border border-rose-200 text-rose-900' : 'bg-emerald-50 border border-emerald-200 text-emerald-900'}">
                                <b>Retorno do Gestor${nomeAprov ? ` (${nomeAprov})` : ''}:</b> ${pr.observacao_gestor}
                                ${dataDec ? `<div class="text-[10px] opacity-80 mt-0.5">Respondido em ${dataDec}</div>` : ''}
                            </div>
                        ` : (pr.status !== 'pendente' && dataDec ? `<div class="text-[11px] text-on-surface-variant">Respondido${nomeAprov ? ` por <b>${nomeAprov}</b>` : ''} em ${dataDec}</div>` : '')}
                        <div class="flex items-center justify-between gap-2 pt-1 flex-wrap min-w-0">
                            <div>
                                ${fotos.length > 0 ? `
                                    <button type="button" onclick="window.prorrogacoesController.verProvasHistorico('${pr.id}')" class="inline-flex items-center gap-1 px-2.5 py-1 min-h-[36px] sm:min-h-0 rounded-lg text-xs font-semibold bg-surface-container-high hover:bg-secondary/10 hover:text-secondary cursor-pointer">
                                        <span class="material-symbols-outlined text-[15px]">photo_library</span>
                                        <span>Ver provas (${fotos.length})</span>
                                    </button>
                                ` : ''}
                            </div>
                            ${pr.status === 'rejeitada' ? `
                                <button type="button" onclick="window.prorrogacoesController.reenviarSolicitacaoRejeitada('${pr.id}')" class="inline-flex items-center gap-1 px-3 py-1.5 min-h-[36px] sm:min-h-0 rounded-lg text-xs font-bold bg-amber-600 text-white hover:bg-amber-700 cursor-pointer">
                                    <span class="material-symbols-outlined text-[15px]">refresh</span>
                                    <span>Solicitar novamente</span>
                                </button>
                            ` : ''}
                        </div>
                    </div>
                `;
            }).join('');
        }

        verProvasHistorico(id) {
            const item = this.todasCache.find(p => p.id === id) || this.pendentesCache.find(p => p.id === id);
            if (!item) return;
            const prev = this.pendentesCache;
            this.pendentesCache = [item, ...this.pendentesCache];
            this.verProvas(id);
            this.pendentesCache = prev;
        }

        reenviarSolicitacaoRejeitada(id) {
            const item = this.todasCache.find(p => p.id === id);
            if (!item) return;
            this.fecharModalAcompanhamento();
            const prots = Array.isArray(item.protocolos) ? item.protocolos : [];
            if (item.tipo === 'reavaliacao' && item.referencia_alvo && prots[0]) {
                this.abrirModalSolicitarReavaliacao({
                    protocolo: prots[0],
                    referenciaAlvo: item.referencia_alvo,
                    motivoOriginal: item.referencia_alvo.motivo_original || ''
                });
                return;
            }
            if (item.escopo === 'lote' || prots.length > 1) {
                this.escopoAtual = 'lote';
                this.protocolosSelecionados = new Set(prots.map(p => String(p).trim()));
                this.arquivosSelecionados = [];
                this._prepararModalSolicitacao({
                    titulo: 'Reenviar Prorrogação Geral (em Lote)',
                    subtitulo: 'Revise a justificativa e anexe novas imagens de prova.',
                    tipoPadrao: item.tipo || 'prorrogacao',
                    mostrarSeletorLote: true
                });
            } else {
                this.abrirModalSolicitacaoIndividual(prots[0]);
            }
            const elMotivo = document.getElementById('prorrog-motivo');
            if (elMotivo && item.motivo) {
                elMotivo.value = item.motivo;
                this.atualizarDicaProva();
            }
        }

        // ==================== FLUXO DE REAVALIAÇÃO (MANUTENTOR & AUDITORIA) ====================

        _garantirModalSolicitarReavaliacao() {
            let modal = document.getElementById('modalSolicitarReavaliacao');
            if (modal) return modal;

            modal = document.createElement('div');
            modal.id = 'modalSolicitarReavaliacao';
            modal.className = 'fixed inset-0 z-[70000] hidden flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-md';
            modal.onclick = (e) => {
                if (e.target === modal) this.fecharModalSolicitarReavaliacao();
            };

            modal.innerHTML = `
                <div class="bg-surface-container-lowest rounded-2xl shadow-2xl border border-outline-variant w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
                    <div class="flex items-center justify-between px-5 py-4 border-b border-outline-variant bg-purple-50/70">
                        <div class="flex items-center gap-2.5 min-w-0">
                            <span class="w-9 h-9 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center shrink-0">
                                <span class="material-symbols-outlined text-[20px]">rate_review</span>
                            </span>
                            <div class="min-w-0">
                                <h3 id="reav-modal-titulo" class="font-headline-sm text-sm font-bold text-on-surface truncate">Solicitar Reavaliação</h3>
                                <p id="reav-modal-subtitulo" class="text-[11px] text-on-surface-variant truncate"></p>
                            </div>
                        </div>
                        <button type="button" data-modal-close onclick="window.prorrogacoesController.fecharModalSolicitarReavaliacao()" class="text-on-surface-variant hover:text-on-surface p-1.5 rounded-full hover:bg-surface-container-high cursor-pointer">
                            <span class="material-symbols-outlined text-[20px]">close</span>
                        </button>
                    </div>

                    <div class="p-5 overflow-y-auto space-y-4">
                        <div id="reav-resumo-alvo" class="p-3 rounded-xl bg-purple-50/60 border border-purple-200 text-xs text-purple-950 space-y-1"></div>

                        <div>
                            <label for="reav-justificativa" class="block text-xs font-bold text-on-surface mb-1">
                                Justificativa da Reavaliação <span class="text-rose-600">*</span>
                            </label>
                            <textarea id="reav-justificativa" rows="4" placeholder="Explique detalhadamente por que este item deve ser reavaliado pela fiscalização..." class="w-full text-xs border border-outline-variant rounded-xl px-3 py-2.5 bg-surface-container-lowest outline-none focus:ring-2 focus:ring-purple-500/40 focus:border-purple-500"></textarea>
                            <p class="text-[10.5px] text-on-surface-variant mt-1">Esta justificativa ficará registrada no histórico (log) do protocolo e será enviada para análise na tela de Auditoria.</p>
                        </div>

                        <div>
                            <div class="flex items-center justify-between gap-2 flex-wrap min-w-0 mb-1.5">
                                <label class="text-xs font-bold text-on-surface">Fotos / Comprovantes <span class="font-normal text-on-surface-variant">(opcional, até 5 imagens)</span></label>
                                <label for="reav-input-fotos" class="inline-flex items-center gap-1 px-2.5 py-1 min-h-[36px] sm:min-h-0 rounded-lg text-[11px] font-semibold bg-surface-container-high hover:bg-purple-100 hover:text-purple-800 transition-colors cursor-pointer">
                                    <span class="material-symbols-outlined text-[15px]">add_photo_alternate</span>
                                    <span>Anexar imagens</span>
                                </label>
                                <input id="reav-input-fotos" type="file" accept="image/*" multiple class="hidden" onchange="window.prorrogacoesController.onSelecionarFotosReavaliacao(this.files)" />
                            </div>
                            <div id="reav-preview-fotos" class="flex items-center gap-2 flex-wrap p-2.5 rounded-xl border border-dashed border-outline-variant/80 bg-surface-container-low/40 min-h-[56px]"></div>
                        </div>

                        <div id="reav-status-envio" class="hidden text-xs font-semibold text-purple-700 bg-purple-50 border border-purple-200 rounded-lg px-3 py-2"></div>
                    </div>

                    <div class="px-5 py-3.5 border-t border-outline-variant bg-surface-container-low/50 flex items-center justify-end gap-2 flex-wrap min-w-0">
                        <button type="button" data-modal-close onclick="window.prorrogacoesController.fecharModalSolicitarReavaliacao()" class="px-4 py-2 min-h-[36px] sm:min-h-0 rounded-xl text-xs font-semibold text-on-surface bg-surface-container-high hover:bg-surface-container cursor-pointer">Cancelar</button>
                        <button type="button" id="btn-enviar-reavaliacao" onclick="window.prorrogacoesController.enviarSolicitacaoReavaliacao()" class="inline-flex items-center gap-1.5 px-4 py-2 min-h-[36px] sm:min-h-0 rounded-xl text-xs font-bold text-white bg-purple-600 hover:bg-purple-700 active:scale-95 transition-all cursor-pointer">
                            <span class="material-symbols-outlined text-[16px]">send</span>
                            <span>Enviar Solicitação</span>
                        </button>
                    </div>
                </div>
            `;

            document.body.appendChild(modal);
            if (window.ModalStackManager && typeof window.ModalStackManager.registerCloser === 'function') {
                window.ModalStackManager.registerCloser('modalSolicitarReavaliacao', () => this.fecharModalSolicitarReavaliacao());
            }
            return modal;
        }

        abrirModalSolicitarReavaliacao({ protocolo, referenciaAlvo, motivoOriginal = '', origemTela = null }) {
            if (!protocolo || !referenciaAlvo || !referenciaAlvo.alvo) return;
            const modal = this._garantirModalSolicitarReavaliacao();
            const service = this.getService();

            const prot = String(protocolo).replace(/^#/, '').trim();
            const refLimpa = {
                ...referenciaAlvo,
                motivo_original: motivoOriginal || referenciaAlvo.motivo_original || ''
            };
            const tela = origemTela || (window.medicaoController && document.getElementById('medicao-os-table') ? 'Medicao' : (window.osController && document.getElementById('completed-services-table') ? 'Auditoria' : 'Painel'));

            this.reavaliacaoAtualConfig = { protocolo: prot, referenciaAlvo: refLimpa, origemTela: tela };
            this.arquivosReavaliacao = [];

            const rotulo = service ? service.formatarRotuloAlvoReavaliacao(refLimpa) : (refLimpa.nome || refLimpa.alvo);
            const elTitulo = document.getElementById('reav-modal-titulo');
            const elSub = document.getElementById('reav-modal-subtitulo');
            const elResumo = document.getElementById('reav-resumo-alvo');
            const elJust = document.getElementById('reav-justificativa');
            const elInput = document.getElementById('reav-input-fotos');

            if (elTitulo) elTitulo.textContent = `Solicitar Reavaliação — OS #${prot}`;
            if (elSub) elSub.textContent = rotulo;
            if (elResumo) {
                elResumo.innerHTML = `
                    <div class="font-bold flex items-center gap-1.5">
                        <span class="material-symbols-outlined text-[15px] text-purple-700">gavel</span>
                        <span>Item contestado: ${this._escapeHtml(rotulo)}</span>
                    </div>
                    ${refLimpa.motivo_original ? `<div class="text-[11px] text-purple-900/80 italic">Motivo original registrado: "${this._escapeHtml(refLimpa.motivo_original)}"</div>` : ''}
                `;
            }
            if (elJust) elJust.value = '';
            if (elInput) elInput.value = '';

            this.renderizarPreviewFotosReavaliacao();
            modal.classList.add('modal-mobile-fullscreen');
            modal.classList.remove('hidden');
            setTimeout(() => elJust?.focus(), 60);
        }

        fecharModalSolicitarReavaliacao() {
            const modal = document.getElementById('modalSolicitarReavaliacao');
            if (modal) modal.classList.add('hidden');
            this.reavaliacaoAtualConfig = null;
            this.arquivosReavaliacao = [];
        }

        onSelecionarFotosReavaliacao(fileList) {
            const files = Array.from(fileList || []).filter(f => f && f.type && f.type.startsWith('image/'));
            if (files.length === 0) return;
            this.arquivosReavaliacao = [...this.arquivosReavaliacao, ...files].slice(0, 5);
            this.renderizarPreviewFotosReavaliacao();
        }

        removerFotoReavaliacao(index) {
            this.arquivosReavaliacao.splice(index, 1);
            this.renderizarPreviewFotosReavaliacao();
        }

        renderizarPreviewFotosReavaliacao() {
            const container = document.getElementById('reav-preview-fotos');
            if (!container) return;

            if (this.arquivosReavaliacao.length === 0) {
                container.innerHTML = '<span class="text-[11px] text-on-surface-variant italic">Nenhuma imagem anexada (opcional).</span>';
                return;
            }

            container.innerHTML = this.arquivosReavaliacao.map((file, idx) => {
                const url = URL.createObjectURL(file);
                return `
                    <div class="relative w-16 h-16 rounded-lg overflow-hidden border border-outline-variant group">
                        <img src="${url}" alt="Anexo ${idx + 1}" class="w-full h-full object-cover" />
                        <button type="button" onclick="window.prorrogacoesController.removerFotoReavaliacao(${idx})" class="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/70 text-white flex items-center justify-center text-xs hover:bg-rose-600 cursor-pointer" title="Remover">
                            <span class="material-symbols-outlined text-[13px]">close</span>
                        </button>
                    </div>
                `;
            }).join('');
        }

        async enviarSolicitacaoReavaliacao() {
            const cfg = this.reavaliacaoAtualConfig;
            const service = this.getService();
            if (!cfg || !service) return;

            const btn = document.getElementById('btn-enviar-reavaliacao');
            const statusEl = document.getElementById('reav-status-envio');
            const justificativa = document.getElementById('reav-justificativa')?.value || '';

            try {
                if (btn) btn.disabled = true;
                if (statusEl) {
                    statusEl.classList.remove('hidden');
                    statusEl.textContent = this.arquivosReavaliacao.length > 0
                        ? 'Enviando imagens anexadas...'
                        : 'Registrando solicitação de reavaliação...';
                }

                await service.criarSolicitacaoReavaliacao({
                    protocolo: cfg.protocolo,
                    referenciaAlvo: cfg.referenciaAlvo,
                    justificativa,
                    arquivosImagens: this.arquivosReavaliacao,
                    origemTela: cfg.origemTela
                }, (atual, total) => {
                    if (statusEl) statusEl.textContent = `Enviando imagem ${atual} de ${total}...`;
                });

                const protAtual = cfg.protocolo;
                this.fecharModalSolicitarReavaliacao();
                await this.carregarStatusManutentor();

                // Re-renderiza o modal de detalhes da OS aberto (Painel ou Auditoria)
                if (window.osController && typeof window.osController.abrirDetalhesOSModal === 'function' && document.getElementById('os-details-modal') && !document.getElementById('os-details-modal').classList.contains('hidden')) {
                    await window.osController.abrirDetalhesOSModal(protAtual);
                }

                if (typeof window.showAlertModal === 'function') {
                    window.showAlertModal(`Solicitação de reavaliação enviada para a OS #${protAtual}! Aguardando análise da fiscalização na tela de Auditoria.`);
                } else {
                    alert(`Solicitação de reavaliação enviada para a OS #${protAtual}!`);
                }
            } catch (err) {
                console.error('[ProrrogacoesController] Erro ao enviar solicitação de reavaliação:', err);
                if (typeof window.showAlertModal === 'function') {
                    window.showAlertModal(err.message || 'Erro ao enviar solicitação de reavaliação.');
                } else {
                    alert(err.message || 'Erro ao enviar solicitação de reavaliação.');
                }
            } finally {
                if (btn) btn.disabled = false;
                if (statusEl) statusEl.classList.add('hidden');
            }
        }

        // ==================== TABELA DE REAVALIAÇÕES DO GESTOR (Auditoria.html) ====================

        async carregarTabelaReavaliacoesGestor() {
            const container = document.getElementById('container-pedidos-reavaliacao');
            const tbody = document.getElementById('tbody-pedidos-reavaliacao');
            const badgeCount = document.getElementById('badge-count-reavaliacoes');
            if (!container || !tbody) return;

            // Manutentor não analisa fila do gestor
            if (window.osController && typeof window.osController.isManutentorUser === 'function' && window.osController.isManutentorUser()) {
                container.classList.add('hidden');
                tbody.innerHTML = '';
                window.MobileTableCards?.enhanceAndSync?.('pedidos-reavaliacao-table');
                return;
            }

            const service = this.getService();
            if (!service) return;

            try {
                const pendentes = await service.listarPendentes({ tipos: ['reavaliacao'] });
                this.reavaliacoesPendentesCache = pendentes || [];

                if (this.reavaliacoesPendentesCache.length === 0) {
                    container.classList.add('hidden');
                    tbody.innerHTML = '';
                    window.MobileTableCards?.enhanceAndSync?.('pedidos-reavaliacao-table');
                    return;
                }

                container.classList.remove('hidden');
                if (badgeCount) badgeCount.textContent = String(this.reavaliacoesPendentesCache.length);

                tbody.innerHTML = this.reavaliacoesPendentesCache.map(item => {
                    const protUnico = (item.protocolos || [])[0] || '-';
                    const dataFmt = item.criado_em
                        ? new Date(item.criado_em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
                        : '--';
                    const fotos = Array.isArray(item.fotos) ? item.fotos : [];
                    const ref = item.referencia_alvo || {};
                    const rotuloAlvo = service.formatarRotuloAlvoReavaliacao(ref);
                    const alvoBadgeMap = {
                        fechamento: 'bg-amber-50 text-amber-800 border-amber-200',
                        sessao: 'bg-sky-50 text-sky-800 border-sky-200',
                        glosa_manual: 'bg-rose-50 text-rose-800 border-rose-200',
                        glosa_automatica: 'bg-purple-50 text-purple-800 border-purple-200'
                    };
                    const badgeCls = alvoBadgeMap[ref.alvo] || 'bg-purple-50 text-purple-800 border-purple-200';
                    const justResumo = String(item.justificativa || '').length > 110
                        ? `${String(item.justificativa).slice(0, 110)}...`
                        : (item.justificativa || '');

                    return `
                        <tr class="border-b border-outline-variant/50 hover:bg-surface-container-low/50 transition-colors">
                            <td class="py-3 px-5 align-middle">
                                <button type="button" onclick="window.osController?.abrirDetalhesOSModal('${this._escapeHtml(protUnico)}')" class="font-bold text-secondary hover:underline cursor-pointer text-left">
                                    #${this._escapeHtml(protUnico)}
                                </button>
                            </td>
                            <td class="py-3 px-5 align-middle text-xs text-on-surface-variant">
                                ${dataFmt}
                                <div class="text-[11px] text-on-surface/70">${this._escapeHtml(item.solicitante_nome || 'Manutentor')}</div>
                            </td>
                            <td class="py-3 px-5 align-middle">
                                <div class="flex items-center gap-1.5 flex-wrap mb-1">
                                    <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-bold border ${badgeCls}">${this._escapeHtml(rotuloAlvo)}</span>
                                </div>
                                <div class="text-[11.5px] text-on-surface-variant leading-snug">${this._escapeHtml(justResumo)}</div>
                            </td>
                            <td class="py-3 px-5 align-middle text-center">
                                ${fotos.length > 0 ? `
                                    <button type="button" onclick="window.prorrogacoesController.verProvas('${item.id}')" class="inline-flex items-center gap-1 px-2.5 py-1 min-h-[36px] sm:min-h-0 rounded-lg text-xs font-semibold bg-surface-container-high hover:bg-purple-100 hover:text-purple-800 transition-colors cursor-pointer">
                                        <span class="material-symbols-outlined text-[16px]">photo_library</span>
                                        <span>Ver (${fotos.length})</span>
                                    </button>
                                ` : `<span class="text-[11px] text-on-surface-variant italic">Sem anexos</span>`}
                            </td>
                            <td class="py-3 px-5 align-middle text-center">
                                <button type="button" onclick="window.prorrogacoesController.abrirModalAnaliseReavaliacao('${item.id}')" class="inline-flex items-center gap-1 px-3 py-1.5 min-h-[36px] sm:min-h-0 rounded-lg text-xs font-bold bg-purple-600 text-white hover:bg-purple-700 transition-colors cursor-pointer">
                                    <span class="material-symbols-outlined text-[16px]">fact_check</span>
                                    <span>Analisar</span>
                                </button>
                            </td>
                        </tr>
                    `;
                }).join('');
                window.MobileTableCards?.enhanceAndSync?.('pedidos-reavaliacao-table');
            } catch (err) {
                console.warn('[ProrrogacoesController] Erro ao carregar pedidos de reavaliação:', err);
            }
        }

        _garantirModalAnaliseReavaliacao() {
            let modal = document.getElementById('modalAnalisarReavaliacao');
            if (modal) return modal;

            modal = document.createElement('div');
            modal.id = 'modalAnalisarReavaliacao';
            modal.className = 'fixed inset-0 z-[70000] hidden flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-md';
            modal.onclick = (e) => {
                if (e.target === modal) this.fecharModalAnaliseReavaliacao();
            };

            modal.innerHTML = `
                <div class="bg-surface-container-lowest rounded-2xl shadow-2xl border border-outline-variant w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
                    <div class="flex items-center justify-between px-5 py-4 border-b border-outline-variant bg-purple-50/70">
                        <div class="min-w-0">
                            <h3 id="analise-reav-titulo" class="font-headline-sm text-base font-bold text-on-surface truncate">Analisar Reavaliação</h3>
                            <p id="analise-reav-meta" class="text-xs text-on-surface-variant mt-0.5 truncate"></p>
                        </div>
                        <button type="button" data-modal-close onclick="window.prorrogacoesController.fecharModalAnaliseReavaliacao()" class="text-on-surface-variant hover:text-on-surface p-1.5 rounded-full hover:bg-surface-container-high cursor-pointer">
                            <span class="material-symbols-outlined text-[20px]">close</span>
                        </button>
                    </div>

                    <div class="p-5 overflow-y-auto space-y-4">
                        <div id="analise-reav-alvo-card" class="p-3 rounded-xl bg-purple-50/70 border border-purple-200 text-xs text-purple-950 space-y-1"></div>

                        <div>
                            <div class="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">Justificativa do Manutentor</div>
                            <p id="analise-reav-justificativa" class="text-xs text-on-surface bg-surface-container-low p-3 rounded-xl border border-outline-variant/50 whitespace-pre-line"></p>
                        </div>

                        <div id="analise-reav-fotos-wrapper" class="hidden">
                            <div class="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mb-1.5">Imagens Anexadas</div>
                            <div id="analise-reav-fotos" class="flex items-center gap-2 flex-wrap"></div>
                        </div>

                        <div>
                            <label for="analise-reav-obs" class="block text-xs font-bold text-on-surface mb-1">Observação do Gestor <span class="font-normal text-on-surface-variant">(obrigatória para rejeição)</span></label>
                            <textarea id="analise-reav-obs" rows="3" placeholder="Informe o parecer da fiscalização..." class="w-full text-xs border border-outline-variant rounded-xl px-3 py-2 bg-surface-container-lowest outline-none focus:ring-2 focus:ring-purple-500/40 focus:border-purple-500"></textarea>
                        </div>

                        <div class="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-[11px] text-emerald-900 flex items-start gap-1.5">
                            <span class="material-symbols-outlined text-[15px] text-emerald-600 shrink-0 mt-0.5">auto_fix_high</span>
                            <span>Ao clicar em <b>Aprovar e Reverter</b>, o sistema reconsiderará automaticamente o fechamento/sessão ou anistiará a glosa (mantendo o histórico riscado), retornará o status da auditoria da OS para <b>Pendente</b> e gravará a decisão no log da OS.</span>
                        </div>
                    </div>

                    <div class="px-5 py-3.5 border-t border-outline-variant bg-surface-container-low/50 flex items-center justify-end gap-2 flex-wrap min-w-0">
                        <button type="button" data-modal-close onclick="window.prorrogacoesController.fecharModalAnaliseReavaliacao()" class="px-4 py-2 min-h-[36px] sm:min-h-0 rounded-xl text-xs font-semibold text-on-surface bg-surface-container-high hover:bg-surface-container cursor-pointer">Cancelar</button>
                        <button type="button" id="btn-rejeitar-reav" onclick="window.prorrogacoesController.decidirAnaliseReavaliacao(false)" class="px-4 py-2 min-h-[36px] sm:min-h-0 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 cursor-pointer">Rejeitar</button>
                        <button type="button" id="btn-aprovar-reav" onclick="window.prorrogacoesController.decidirAnaliseReavaliacao(true)" class="px-5 py-2 min-h-[36px] sm:min-h-0 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 cursor-pointer">Aprovar e Reverter</button>
                    </div>
                </div>
            `;

            document.body.appendChild(modal);
            if (window.ModalStackManager && typeof window.ModalStackManager.registerCloser === 'function') {
                window.ModalStackManager.registerCloser('modalAnalisarReavaliacao', () => this.fecharModalAnaliseReavaliacao());
            }
            return modal;
        }

        abrirModalAnaliseReavaliacao(id) {
            const item = this.reavaliacoesPendentesCache.find(p => p.id === id);
            if (!item) return;

            const modal = this._garantirModalAnaliseReavaliacao();
            const service = this.getService();
            this.reavaliacaoEmAnalise = item;

            const prot = (item.protocolos || [])[0] || '-';
            const ref = item.referencia_alvo || {};
            const rotulo = service ? service.formatarRotuloAlvoReavaliacao(ref) : (item.motivo || 'Reavaliação');
            const dataFmt = item.criado_em ? new Date(item.criado_em).toLocaleString('pt-BR') : '';

            document.getElementById('analise-reav-titulo').textContent = `Reavaliação — OS #${prot}`;
            document.getElementById('analise-reav-meta').textContent = `Solicitado por ${item.solicitante_nome || 'Manutentor'}${dataFmt ? ` em ${dataFmt}` : ''}`;
            document.getElementById('analise-reav-justificativa').textContent = item.justificativa || '';
            document.getElementById('analise-reav-obs').value = '';

            const elAlvo = document.getElementById('analise-reav-alvo-card');
            if (elAlvo) {
                elAlvo.innerHTML = `
                    <div class="flex items-center justify-between gap-2 flex-wrap min-w-0">
                        <span class="font-bold text-purple-950 break-words">${this._escapeHtml(rotulo)}</span>
                        <button type="button" onclick="window.osController?.abrirDetalhesOSModal('${this._escapeHtml(prot)}')" class="px-2 py-0.5 min-h-[36px] sm:min-h-0 rounded-md bg-surface-container-lowest border border-purple-200 text-[11px] font-bold text-secondary hover:underline cursor-pointer">
                            Abrir OS #${this._escapeHtml(prot)}
                        </button>
                    </div>
                    ${ref.motivo_original ? `<div class="text-[11px] text-purple-900/80 italic break-words">Motivo original: "${this._escapeHtml(ref.motivo_original)}"</div>` : ''}
                `;
            }

            const fotos = Array.isArray(item.fotos) ? item.fotos : [];
            const wrapperFotos = document.getElementById('analise-reav-fotos-wrapper');
            const elFotos = document.getElementById('analise-reav-fotos');
            if (wrapperFotos && elFotos) {
                if (fotos.length > 0) {
                    wrapperFotos.classList.remove('hidden');
                    elFotos.innerHTML = fotos.map((url, idx) => `
                        <img src="${url}" onclick="window.prorrogacoesController.verProvas('${item.id}', ${idx})" alt="Anexo ${idx + 1}" class="w-20 h-20 object-cover rounded-lg border border-outline-variant cursor-pointer hover:opacity-90" />
                    `).join('');
                } else {
                    wrapperFotos.classList.add('hidden');
                    elFotos.innerHTML = '';
                }
            }

            modal.classList.add('modal-mobile-fullscreen');
            modal.classList.remove('hidden');
        }

        fecharModalAnaliseReavaliacao() {
            const modal = document.getElementById('modalAnalisarReavaliacao');
            if (modal) modal.classList.add('hidden');
            this.reavaliacaoEmAnalise = null;
        }

        async decidirAnaliseReavaliacao(aprovado) {
            if (!this.reavaliacaoEmAnalise) return;
            const service = this.getService();
            const obs = document.getElementById('analise-reav-obs')?.value || '';
            const btnAprov = document.getElementById('btn-aprovar-reav');
            const btnRej = document.getElementById('btn-rejeitar-reav');

            try {
                if (btnAprov) btnAprov.disabled = true;
                if (btnRej) btnRej.disabled = true;

                if (aprovado) {
                    await service.aprovarReavaliacao(this.reavaliacaoEmAnalise, obs);
                } else {
                    await service.rejeitarSolicitacao(this.reavaliacaoEmAnalise, obs);
                }

                this.fecharModalAnaliseReavaliacao();
                await this.carregarTabelaReavaliacoesGestor();

                if (window.osController && typeof window.osController.loadData === 'function') {
                    await window.osController.loadData(true);
                }

                if (typeof window.showAlertModal === 'function') {
                    window.showAlertModal(aprovado
                        ? 'Reavaliação aprovada, item revertido e status da auditoria resetado para Pendente!'
                        : 'Pedido de reavaliação rejeitado.');
                }
            } catch (err) {
                console.error('[ProrrogacoesController] Erro ao decidir reavaliação:', err);
                if (typeof window.showAlertModal === 'function') {
                    window.showAlertModal(err.message || 'Erro ao processar decisão de reavaliação.');
                } else {
                    alert(err.message || 'Erro ao processar decisão.');
                }
            } finally {
                if (btnAprov) btnAprov.disabled = false;
                if (btnRej) btnRej.disabled = false;
            }
        }
    }

    window.ProrrogacoesController = ProrrogacoesController;
    window.prorrogacoesController = new ProrrogacoesController();
})();

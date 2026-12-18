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
            this.solicitacaoEmAnalise = null;
        }

        getService() {
            if (!this.service && window.ProrrogacoesService) {
                this.service = new window.ProrrogacoesService();
            }
            return this.service;
        }

        getChamadosAbertosElegiveis() {
            const lista = window.painelController?.chamadosList || window.chamadosListCache || window.painelController?.allChamados || [];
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

            const lista = window.painelController?.chamadosList || window.chamadosListCache || [];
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
                    if (os.dataAbertura && os.dataAbertura.getTime() >= limite) {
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
                        <button type="button" onclick="window.painelController?.abrirDetalhesOSModal('${prot}')" class="text-xs font-bold text-secondary hover:underline cursor-pointer text-left">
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
                const pendentes = await service.listarPendentes();
                this.pendentesCache = pendentes || [];

                if (this.pendentesCache.length === 0) {
                    container.classList.add('hidden');
                    tbody.innerHTML = '';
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
                        : `<button type="button" onclick="window.painelController?.abrirDetalhesOSModal('${protUnico}')" class="font-bold text-secondary hover:underline cursor-pointer text-left">${protUnico}</button>`;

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
                                <button type="button" onclick="window.prorrogacoesController.verProvas('${item.id}')" class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-surface-container-high hover:bg-secondary/10 hover:text-secondary transition-colors cursor-pointer">
                                    <span class="material-symbols-outlined text-[16px]">photo_library</span>
                                    <span>Ver (${fotos.length})</span>
                                </button>
                            </td>
                            <td class="py-3 px-5 align-middle text-center">
                                <button type="button" onclick="window.prorrogacoesController.abrirModalAnalise('${item.id}')" class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-secondary text-white hover:bg-secondary-container hover:text-on-secondary-container transition-colors cursor-pointer">
                                    <span class="material-symbols-outlined text-[16px]">fact_check</span>
                                    <span>Analisar</span>
                                </button>
                            </td>
                        </tr>
                    `;
                }).join('');
            } catch (err) {
                console.warn('[ProrrogacoesController] Erro ao carregar pedidos pendentes:', err);
            }
        }

        verProvas(id) {
            const item = this.pendentesCache.find(p => p.id === id);
            if (!item || !Array.isArray(item.fotos) || item.fotos.length === 0) return;

            const modal = document.getElementById('modalGaleriaFotosCloudinary');
            const imgPrincipal = document.getElementById('galeriaModalImgPrincipal');
            const elProt = document.getElementById('galeriaModalProtocolo');
            const elTitulo = document.getElementById('galeriaModalTituloFoto');
            const elCounter = document.getElementById('galeriaModalCounter');
            const elStrip = document.getElementById('galeriaModalThumbnailsStrip');

            if (!modal || !imgPrincipal) {
                window.open(item.fotos[0], '_blank');
                return;
            }

            const fotos = item.fotos;
            let idxAtual = 0;
            const tituloEscopo = item.escopo === 'lote'
                ? `Prorrogação em Lote (${(item.protocolos || []).length} OS)`
                : `Prorrogação #${(item.protocolos || [])[0]}`;

            const atualizar = (idx) => {
                idxAtual = (idx + fotos.length) % fotos.length;
                imgPrincipal.src = fotos[idxAtual];
                if (elProt) elProt.textContent = tituloEscopo;
                if (elTitulo) elTitulo.textContent = `Prova ${idxAtual + 1} — ${item.motivo}`;
                if (elCounter) elCounter.textContent = `${idxAtual + 1} / ${fotos.length}`;
                if (elStrip) {
                    elStrip.innerHTML = fotos.map((url, i) => `
                        <button type="button" onclick="window._prorrogGaleriaNav(${i})" class="w-14 h-10 rounded-lg overflow-hidden border-2 ${i === idxAtual ? 'border-amber-400' : 'border-transparent opacity-60 hover:opacity-100'} cursor-pointer flex-shrink-0">
                            <img src="${url}" class="w-full h-full object-cover" />
                        </button>
                    `).join('');
                }
            };

            window._prorrogGaleriaNav = (i) => atualizar(i);
            const btnPrev = document.getElementById('btnGaleriaPrev');
            const btnNext = document.getElementById('btnGaleriaNext');
            if (btnPrev) btnPrev.onclick = () => atualizar(idxAtual - 1);
            if (btnNext) btnNext.onclick = () => atualizar(idxAtual + 1);

            atualizar(0);
            modal.classList.remove('hidden');
            modal.classList.add('flex');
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
                    `<button type="button" onclick="window.painelController?.abrirDetalhesOSModal('${p}')" class="px-2 py-0.5 rounded bg-surface-container-high text-xs font-semibold text-secondary hover:underline cursor-pointer">${p}</button>`
                ).join('');
            }

            const elFotos = document.getElementById('analise-prorrog-fotos');
            if (elFotos) {
                const fotos = Array.isArray(item.fotos) ? item.fotos : [];
                elFotos.innerHTML = fotos.map((url, idx) => `
                    <img src="${url}" onclick="window.prorrogacoesController.verProvas('${item.id}')" alt="Prova ${idx + 1}" class="w-24 h-24 object-cover rounded-lg border border-outline-variant cursor-pointer hover:opacity-90" />
                `).join('');
            }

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

                if (window.painelController && typeof window.painelController.loadData === 'function') {
                    await window.painelController.loadData(true);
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
    }

    window.ProrrogacoesController = ProrrogacoesController;
    window.prorrogacoesController = new ProrrogacoesController();
})();

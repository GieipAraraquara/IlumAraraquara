(function() {
    if (window.ChamadoModel) return;

class ChamadoModel {
    constructor(data = {}) {
        this.id = data.id || data.protocolo || '';
        this.protocolo = data.protocolo || data.id || 'N/A';
        this.dataAbertura = data.data_abertura ? new Date(data.data_abertura) : new Date();
        const rawStLower = String(data.status || 'Aberta').toLowerCase().trim();
        const isStatusRetido = rawStLower === 'pendente' || rawStLower.includes('pendente') || rawStLower === 'bloqueada' || rawStLower.includes('bloquead');
        this.dataLiberacao = data.data_liberacao
            ? new Date(data.data_liberacao)
            : (isStatusRetido ? null : this.dataAbertura);
        this.rawStatus = data.status || 'Aberta';
        this.prioridade = data.prioridade || 'Normal';
        this.diasProrrogados = Math.max(0, Number(data.dias_prorrogados || 0));
        this.rawRow = data;
        const cleanVal = (val) => {
            if (val === null || val === undefined) return '';
            const str = String(val).trim();
            if (str === '' || str.toLowerCase() === 'null' || str.toLowerCase() === 'undefined' || str.toLowerCase() === 'não informado' || str.toLowerCase() === 'nao informado') {
                return '';
            }
            return str;
        };

        this.fechamentosRaw = data.fechamentos_os || data.fechamentos || [];
        const rawFechArr = Array.isArray(this.fechamentosRaw)
            ? this.fechamentosRaw
            : (typeof this.fechamentosRaw === 'string' ? (() => { try { return JSON.parse(this.fechamentosRaw); } catch(e) { return []; } })() : []);
        const allFechList = (Array.isArray(rawFechArr) ? rawFechArr : [])
            .filter(f => Boolean(f))
            .sort((a, b) => (Number(a.numero_fechamento || 0) - Number(b.numero_fechamento || 0)) || (new Date(a.data_fechamento || 0) - new Date(b.data_fechamento || 0)));
        const activeFechList = allFechList.filter(f => !f.desconsiderado);
        const lastActiveFech = activeFechList.length > 0 ? activeFechList[activeFechList.length - 1] : null;
        const lastAnyFech = allFechList.length > 0 ? allFechList[allFechList.length - 1] : null;
        const fechForDisplay = lastActiveFech || lastAnyFech;
        const getFechPoints = (f) => {
            if (!f) return null;
            let pts = f.fotos || f.pontos;
            if (typeof pts === 'string') {
                try { pts = JSON.parse(pts); } catch(e) { pts = null; }
            }
            return (Array.isArray(pts) && pts.length > 0) ? pts : null;
        };
        const ptsFromFech = getFechPoints(lastActiveFech) || getFechPoints(lastAnyFech);

        this.userEmail = cleanVal(data.user_email);
        this.operadorAbertura = cleanVal(data.operador_abertura) || cleanVal(data.operador) || cleanVal(data.cadastrado_por) || cleanVal(data.usuario_cadastro) || cleanVal(data.user_email) || cleanVal(data.solicitante_operador) || cleanVal(data.criado_por) || cleanVal(data.usuario_abertura) || '';
        this.operadorFinalizacao = (fechForDisplay ? cleanVal(fechForDisplay.operador) : '')
            || cleanVal(data.operador_finalizacao) 
            || cleanVal(data.finalizado_por) 
            || cleanVal(data.usuario_finalizacao) 
            || cleanVal(data.operador_fechamento) 
            || cleanVal(data.tecnico) 
            || cleanVal(data.fechado_por) 
            || cleanVal(data.usuario_conclusao)
            || '';
        this.municipeNome = cleanVal(data.municipe_nome) || '';
        this.rawPontosInicial = data.pontos_inicial || null;
        this.rawPontosFinal = data.pontos_final || null;
        this.rawPontos = data.pontos_final || data.pontos_inicial || data.pontos || null;

        const parseArrayJson = (val) => {
            if (Array.isArray(val)) return val;
            if (typeof val === 'string') {
                try { return JSON.parse(val); } catch(e) {}
            }
            return null;
        };

        const ptsInicial = parseArrayJson(data.pontos_inicial) || parseArrayJson(data.pontos);
        const ptsFinal = ptsFromFech || parseArrayJson(data.pontos_final) || (String(data.status || '').toLowerCase().includes('conclu') ? parseArrayJson(data.pontos) : null);

        let endExtraido = data.endereco || data.praca_nome || '';
        let plaqExtraida = data.plaqueta_inicial || data.plaqueta || '';
        let coordExtraida = data.coordenada_inicial || data.coordenada || '';

        if (ptsInicial && ptsInicial.length > 0) {
            const p0Ini = ptsInicial[0] || {};
            const listaEnderecos = ptsInicial.map(p => p.endereco || p.local || '').filter(Boolean);
            if (!endExtraido && listaEnderecos.length > 0) endExtraido = listaEnderecos.join('\n');
            else if (!endExtraido && p0Ini.endereco) endExtraido = p0Ini.endereco;
            
            if (!plaqExtraida) plaqExtraida = p0Ini.plaqueta || p0Ini.plaqueta_inicial || '';
            if (!coordExtraida) coordExtraida = p0Ini.coordenada || p0Ini.coordenada_inicial || (p0Ini.lat && p0Ini.lng ? `${p0Ini.lat}, ${p0Ini.lng}` : '');
        }

        // Fallback: se não houver endereço inicial mas houver endereço nos pontos finais
        if (!endExtraido && ptsFinal && ptsFinal.length > 0) {
            const listaEnderecosFin = ptsFinal.map(p => p.endereco || p.local || '').filter(Boolean);
            if (listaEnderecosFin.length > 0) endExtraido = listaEnderecosFin.join('\n');
        }

        let plaqFinExtraida = data.plaqueta_final || '';
        let coordRepExtraida = data.coordenada_reparo || '';
        let probFinExtraido = data.problema_encontrado || '';

        if (ptsFinal && ptsFinal.length > 0) {
            const p0Fin = ptsFinal[0] || {};
            if (!plaqFinExtraida) plaqFinExtraida = p0Fin.plaqueta || '';
            if (!coordRepExtraida) coordRepExtraida = p0Fin.coordenada || (p0Fin.lat && p0Fin.lng ? `${p0Fin.lat}, ${p0Fin.lng}` : '');
            if (!probFinExtraido) probFinExtraido = p0Fin.problema || '';

            if (!this.operadorFinalizacao) {
                for (let p of ptsFinal) {
                    const ptOp = cleanVal(p.operador_finalizacao || p.finalizado_por || p.usuario_finalizacao || p.tecnico || p.operador || p.usuario);
                    if (ptOp) {
                        this.operadorFinalizacao = ptOp;
                        break;
                    }
                }
            }
        }

        const parseProblems = (val) => {
            if (!val) return '';
            let arr = val;
            if (typeof val === 'string') {
                const trimmed = val.trim();
                if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
                    try { arr = JSON.parse(trimmed); } catch(e) {}
                }
            }
            if (Array.isArray(arr)) {
                return arr.map(p => {
                    if (!p) return '';
                    if (typeof p === 'string') return p;
                    if (typeof p === 'object') {
                        const prob = p.problema || p.descricao || p.tipo || p.nome;
                        const qtd = p.quantidade || p.qtd;
                        if (prob) return (qtd && parseInt(qtd, 10) > 1) ? `${prob} (x${qtd})` : prob;
                    }
                    return JSON.stringify(p);
                }).filter(Boolean).join(' | ');
            }
            return String(val);
        };

        const probPracaExt = parseProblems(data.problemas);
        this.plaquetaInicial = plaqExtraida;
        this.plaquetaFinal = plaqFinExtraida || '';
        this.problemaInicial = data.problema_inicial || probPracaExt || (ptsInicial && ptsInicial[0]?.problema) || '';
        this.problemaEncontrado = probFinExtraido || data.problema_encontrado || (ptsFinal && ptsFinal[0]?.problema) || '';
        this.qtdInicial = parseInt(data.qtd_inicial, 10) || (ptsInicial ? ptsInicial.length : (data.quantidade ? parseInt(data.quantidade, 10) : 1));
        this.qtdFinal = parseInt(data.qtd_final, 10) || (ptsFinal ? ptsFinal.length : this.qtdInicial);
        this.endereco = ChamadoModel.isValidLocationText(endExtraido) ? endExtraido : '';
        this.coordenadaInicial = coordExtraida;
        this.coordenadaReparo = coordRepExtraida;
        this.descricao = data.descricao || data.observacao || data.observacoes || data.obs || '';
        this.observacaoInicial = data.observacao_inicial || data.observacao || data.observacoes || data.descricao || data.obs || '';
        this.dataConclusao = (data.data_conclusao || data.data_fechamento || (fechForDisplay && fechForDisplay.data_fechamento)) ? new Date(data.data_conclusao || data.data_fechamento || fechForDisplay.data_fechamento) : null;
        this.justificativaStatus = cleanVal(data.justificativa_status) || '';
        const parseFotosReabertura = (val) => {
            let arr = val;
            if (typeof arr === 'string') {
                const trimmed = arr.trim();
                if (!trimmed) return [];
                try {
                    arr = JSON.parse(trimmed);
                } catch (e) {
                    return [];
                }
            }
            if (!Array.isArray(arr)) return [];
            return arr
                .map((item) => {
                    if (typeof item === 'string') {
                        const url = item.trim();
                        return url ? { url, comentario: '' } : null;
                    }
                    if (item && typeof item === 'object') {
                        const url = typeof item.url === 'string' ? item.url.trim() : '';
                        const comentario = typeof item.comentario === 'string'
                            ? item.comentario.trim()
                            : String(item.comentario || '').trim();
                        return url ? { url, comentario } : null;
                    }
                    return null;
                })
                .filter(item => item && (item.url.startsWith('http://') || item.url.startsWith('https://')));
        };
        this.fotosReabertura = parseFotosReabertura(data.fotos_reabertura);
        this.observacaoFinal = (fechForDisplay ? (cleanVal(fechForDisplay.observacoes) || cleanVal(fechForDisplay.relatorio_tecnico)) : '')
            || data.observacao_final || data.observacao_conclusao || data.justificativa || '';
        this.anexoPlaquetaDivergente = activeFechList.length > 0
            ? activeFechList.some(f => f.anexo_plaqueta_divergente === true || f.anexo_plaqueta_divergente === 'true')
            : (data.anexo_plaqueta_divergente === true || data.anexo_plaqueta_divergente === 'true');
        this.anexoFaltante = data.anexo_faltante === true || data.anexo_faltante === 'true';
        this.materialUtilizado = data.material_utilizado || data.materiais || '';
        this.statusAuditoria = data.status_auditoria || (data.auditoria_concluida === true ? 'Concluída' : 'Pendente');
        this.dataConclusaoAuditoria = data.data_conclusao_auditoria ? new Date(data.data_conclusao_auditoria) : null;
        this.motivoAprovacao = cleanVal(data.motivo_aprovacao) || cleanVal(data.motivo_pendencia) || cleanVal(data.motivo) || '';
        this.audit = data.audit || null;
        this.cpfSolicitante = data.cpf_solicitante || data.user_cpf || '';
        this.evidencias = data.evidencias || null;
        this.tipoOs = data.tipo_os || (data.praca_nome ? 'Praça' : (data.protocolo && String(data.protocolo).toUpperCase().startsWith('P') ? 'Praça' : 'Viária'));
        this.pracaNome = data.praca_nome || '';

        // Glosas e Penalidades Contratuais (JSONB no Supabase)
        let glosasArr = data.glosas;
        if (typeof glosasArr === 'string') {
            try {
                glosasArr = JSON.parse(glosasArr);
            } catch (e) {
                glosasArr = [];
            }
        }
        this.glosas = Array.isArray(glosasArr) ? glosasArr : [];
        this.telefoneFixo = cleanVal(data.telefone_fixo);
        this.telefoneCelular = cleanVal(data.telefone_celular);
        this.problemasList = Array.isArray(data.problemas) ? data.problemas : (typeof data.problemas === 'string' && (data.problemas.trim().startsWith('[') || data.problemas.trim().startsWith('{')) ? (() => { try { return JSON.parse(data.problemas.trim()); } catch(e) { return null; } })() : null);
        this.fotoEntrada = data.foto_entrada || null;
        this.qtdEletricistas = parseInt(data.qtd_eletricistas, 10) || parseInt(data.qtd_eletricista, 10) || 1;
        this.historicoSessoes = data.historico_sessoes || data.historico_sessao || data.sessoes || data.historico || null;
        this.tempoTotalMinutos = data.tempo_total_minutos !== undefined && data.tempo_total_minutos !== null ? parseInt(data.tempo_total_minutos, 10) : null;
        this.textoAuditoriaOCR = (lastActiveFech ? cleanVal(lastActiveFech.texto_auditoria_ocr) : '') || data.texto_auditoria_ocr || (ptsFinal && ptsFinal[0]?.texto_auditoria_ocr) || '';
        this.travadaPagamento = Boolean(data.travada_pagamento === true || data.travada_pagamento === 'true');
        this.medicaoPeriodoTravado = cleanVal(data.medicao_periodo_travado);
        this.travadaEm = data.travada_em ? new Date(data.travada_em) : null;
        this.travadaPor = cleanVal(data.travada_por);
    }

    get isTravada() {
        return Boolean(this.travadaPagamento);
    }

    /**
     * Retorna a versão resumida do motivo para exibição em tabelas
     */
    get motivoResumido() {
        const full = String(this.motivoAprovacao || '').trim();
        if (!full) return '';
        if (full.toLowerCase().includes('duplicata')) return 'Duplicata';
        if (full.toLowerCase().includes('reparo recente') || full.toLowerCase().includes('reincidência') || full.toLowerCase().includes('reincidencia')) return 'Reparo recente';
        if (full.includes('#')) {
            const part = full.split('#')[0].trim();
            if (part) return part;
        }
        return full;
    }

    /**
     * Formata o texto do motivo de pendência/aprovação, transformando qualquer protocolo
     * mencionado (ex: #IP3IM2M050826) em botão interativo para abrir os detalhes daquela OS.
     * @param {string} motivo Texto do motivo
     * @param {object} options { isTable: boolean, stopPropagation: boolean }
     * @returns {string} HTML seguro com botões clicáveis
     */
    static formatarMotivoHtml(motivo, options = {}) {
        if (!motivo) return '';
        const stopProp = options.stopPropagation ? 'event.stopPropagation(); ' : '';
        const isTable = Boolean(options.isTable);
        const btnClass = isTable
            ? 'inline-flex items-center gap-1 font-mono font-bold text-[11px] text-secondary hover:text-on-secondary-fixed-variant bg-surface-container-lowest hover:bg-secondary-fixed/60 border border-secondary/30 hover:border-secondary/50 px-1.5 py-0.5 rounded shadow-2xs transition-all cursor-pointer select-none mx-0.5 active:scale-95'
            : 'inline-flex items-center gap-1 font-mono font-bold text-xs text-secondary hover:text-on-secondary-fixed-variant bg-surface-container-lowest hover:bg-secondary-fixed/60 border border-secondary/30 hover:border-secondary/50 px-2 py-0.5 rounded shadow-2xs transition-all cursor-pointer align-middle select-none mx-0.5 active:scale-95';

        const escapeHtml = (str) => String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');

        let safeText = escapeHtml(motivo);
        // Expandir abreviações para clareza (ex: "há 14d a 19m" -> "há 14 dias, a 19 metros")
        safeText = safeText.replace(/\(há\s+(\d+)d\s+a\s+(\d+)m\)/gi, (m, d, dist) => {
            const dTxt = d === '1' ? '1 dia' : `${d} dias`;
            const mTxt = dist === '1' ? '1 metro' : `${dist} metros`;
            return `(há ${dTxt}, a ${mTxt})`;
        }).replace(/\((hoje|ontem)\s+a\s+(\d+)m\)/gi, (m, quando, dist) => {
            const mTxt = dist === '1' ? '1 metro' : `${dist} metros`;
            return `(${quando}, a ${mTxt})`;
        });

        // Regex para capturar #PROTOCOLO ou protocolos no formato IP... / PC...
        const regex = /(?:#([A-Za-z0-9_-]+)|\b(IP[0-9A-Za-z]{6,14}|PC[0-9A-Za-z]{6,14})\b)/g;

        let formatted = safeText.replace(regex, (match, p1, p2) => {
            const rawProt = p1 || p2;
            const cleanProt = String(rawProt).replace(/^#/, '').trim();
            const displayProt = '#' + cleanProt;
            const iconSize = isTable ? '12px' : '13px';
            return `<button type="button" onclick="${stopProp}window.abrirDetalhesOSModal('${cleanProt}')" class="${btnClass}" title="Abrir Ordem de Serviço ${displayProt}"><span class="material-symbols-outlined text-[${iconSize}] text-secondary pointer-events-none">open_in_new</span><span>${displayProt}</span></button>`;
        });

        // Se options.currentProtocolo foi passado e não foi solicitado omitButton, anexa botão de comparar no mapa
        const currentProt = options.currentProtocolo || options.protocolo || (options.item && (options.item.protocolo || options.item.id));
        if (currentProt && !options.omitButton) {
            const lowerMotivo = safeText.toLowerCase();
            const isReparo = lowerMotivo.includes('reparo recente') || lowerMotivo.includes('reincid') || lowerMotivo.includes('reincidencia');
            if (isReparo || options.incluirBotaoComparar) {
                const matchProt = safeText.match(/(?:#([A-Za-z0-9_-]+)|\b(IP[0-9A-Za-z]{6,14}|PC[0-9A-Za-z]{6,14})\b)/i);
                if (matchProt) {
                    const protMotivo = (matchProt[1] || matchProt[2] || '').replace(/^#/, '').trim();
                    if (protMotivo) {
                        const btnClassComp = isTable
                            ? 'inline-flex items-center gap-1 font-sans font-bold text-[10.5px] bg-amber-600 hover:bg-amber-700 text-white px-1.5 py-0.5 rounded shadow-2xs transition-all cursor-pointer select-none active:scale-95 ml-1'
                            : 'inline-flex items-center gap-1.5 font-sans font-bold text-xs bg-amber-600 hover:bg-amber-700 text-white px-2.5 py-1 rounded-lg shadow-2xs transition-all cursor-pointer select-none active:scale-95 ml-1.5';
                        const iconSizeComp = isTable ? '12px' : '14px';
                        const btnLabelComp = 'Comparar';
                        formatted = `<span class="inline-flex items-center flex-wrap gap-1">${formatted}<button type="button" onclick="${stopProp}window.osController ? window.osController.compararReparoRecenteNoMapa('${currentProt}', '${protMotivo}', event) : (window.compararReparoRecenteNoMapa && window.compararReparoRecenteNoMapa('${currentProt}', '${protMotivo}', event))" class="${btnClassComp}" title="Comparar a OS #${currentProt} com o Reparo Recente #${protMotivo} no mapa Mapbox"><span class="material-symbols-outlined text-[${iconSizeComp}] pointer-events-none">map</span><span>${btnLabelComp}</span></button></span>`;
                    }
                }
            }
        }

        return formatted;
    }


    /**
     * Extrai informações estruturadas do motivo da pendência (protocolos, tipo de motivo, texto limpo)
     * @param {string} motivoTexto Texto bruto do motivo
     * @returns {object} { textoLimpo, protocolos, protocolo, isReparo }
     */
    static extrairInfoMotivo(motivoTexto) {
        if (!motivoTexto || typeof motivoTexto !== 'string') {
            return { textoLimpo: '', protocolos: [], protocolo: '', isReparo: false };
        }

        const lower = motivoTexto.toLowerCase();
        const isReparo = lower.includes('reparo recente') || lower.includes('reincid') || lower.includes('reincidencia') || /\(h[aá]\s+\d+d?\s+a\s+\d+m?\)/i.test(motivoTexto);

        const regexProtAll = /(?:#([A-Za-z0-9_-]+)|\b(IP[0-9A-Za-z]{6,14}|PC[0-9A-Za-z]{6,14})\b)/gi;
        const protocolos = [];
        let match;
        while ((match = regexProtAll.exec(motivoTexto)) !== null) {
            const raw = (match[1] || match[2] || '').trim().replace(/^#/, '');
            if (raw && !protocolos.includes(raw)) {
                protocolos.push(raw);
            }
        }

        let textoLimpo = motivoTexto
            .replace(/\(h[aá]\s+(\d+)d\s+a\s+(\d+)m\)/gi, (m, d, dist) => {
                const dTxt = d === '1' ? '1 dia' : `${d} dias`;
                const mTxt = dist === '1' ? '1 metro' : `${dist} metros`;
                return `(há ${dTxt}, a ${mTxt})`;
            })
            .replace(/\((hoje|ontem)\s+a\s+(\d+)m\)/gi, (m, quando, dist) => {
                const mTxt = dist === '1' ? '1 metro' : `${dist} metros`;
                return `(${quando}, a ${mTxt})`;
            })
            .replace(/\(h[aá]\s+(\d+)\s+dias?[,\s]+a\s+(\d+)\s+metros?\)/gi, (m, d, dist) => {
                const dTxt = d === '1' ? '1 dia' : `${d} dias`;
                const mTxt = dist === '1' ? '1 metro' : `${dist} metros`;
                return `(há ${dTxt}, a ${mTxt})`;
            });

        for (const prot of protocolos) {
            const escProt = prot.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            textoLimpo = textoLimpo.replace(new RegExp(`(?:#\\s*${escProt}\\b|\\b${escProt}\\b)`, 'gi'), '');
        }

        textoLimpo = textoLimpo
            .replace(/\s{2,}/g, ' ')
            .replace(/\s+([,;.])/g, '$1')
            .replace(/\(\s+/g, '(')
            .replace(/\s+\)/g, ')')
            .replace(/\s+(?:com|de|da|do|em|:|-)\s*$/i, '')
            .trim();

        return {
            textoLimpo,
            protocolos,
            protocolo: protocolos[0] || '',
            isReparo
        };
    }

    /**
     * Renderiza o bloco de Motivo de Pendência/Aprovação formatado para o modal de detalhes da OS.
     * Quando for Reparo Recente (ou tiver protocolo associado), exibe em 2 linhas limpas:
     * - Linha 1: Texto descritivo limpo (ex: "Reparo recente (há 12 dias, a 42 metros)")
     * - Linha 2: Os dois botões com mesma estrutura física: Protocolo e Comparar no Mapa
     */
    static renderMotivoDetalhesHtml(item, options = {}) {
        if (!item) return '';
        const motivo = String(item.motivoAprovacao || item.motivo || '').trim();
        if (!motivo) return '';

        const currentProt = String(item.protocolo || item.id || options.currentProtocolo || '').replace(/^#/, '').trim();
        const info = ChamadoModel.extrairInfoMotivo(motivo);
        const stopProp = options.stopPropagation ? 'event.stopPropagation(); ' : 'event.stopPropagation(); ';

        const escapeHtml = (str) => String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');

        if (info.protocolos && info.protocolos.length > 0) {
            const btnBaseClass = 'inline-flex items-center justify-center gap-1.5 px-3 h-[30px] box-border rounded-lg text-xs font-semibold leading-none shadow-2xs transition-all cursor-pointer select-none active:scale-95';
            const btnProtClass = `${btnBaseClass} bg-surface-container-lowest hover:bg-secondary-fixed/60 text-secondary hover:text-on-secondary-fixed-variant border border-secondary/30 hover:border-secondary/50`;
            const btnCompClass = `${btnBaseClass} bg-surface-container-lowest hover:bg-amber-100/80 text-amber-900 hover:text-amber-950 border border-amber-300 hover:border-amber-400`;

            const btnsProtocolos = info.protocolos.map(cleanProt => `
                <button type="button" 
                        onclick="${stopProp}window.abrirDetalhesOSModal('${cleanProt}')" 
                        class="${btnProtClass}" 
                        title="Abrir Ordem de Serviço #${cleanProt}">
                    <span class="material-symbols-outlined text-[15px] leading-none text-secondary pointer-events-none">open_in_new</span>
                    <span class="leading-none">#${cleanProt}</span>
                </button>
            `.trim()).join('');

            // Se for Reparo Recente: 2 linhas
            if (info.isReparo) {
                let btnComparar = '';
                if (currentProt && info.protocolo) {
                    btnComparar = `
                        <button type="button" 
                                onclick="${stopProp}window.osController ? window.osController.compararReparoRecenteNoMapa('${currentProt}', '${info.protocolo}', event) : (window.compararReparoRecenteNoMapa && window.compararReparoRecenteNoMapa('${currentProt}', '${info.protocolo}', event))" 
                                class="${btnCompClass}" 
                                title="Comparar a OS #${currentProt} com o Reparo Recente #${info.protocolo} no mapa Mapbox">
                            <span class="material-symbols-outlined text-[15px] leading-none text-amber-700 pointer-events-none">map</span>
                            <span class="leading-none">Comparar</span>
                        </button>
                    `.trim();
                }

                return `
                    <div class="bg-amber-50/80 border border-amber-200/90 rounded-xl p-2.5 space-y-2 shadow-2xs mt-1">
                        <div class="font-semibold text-amber-950 text-xs leading-snug flex items-center gap-1.5">
                            <span class="material-symbols-outlined text-[16px] text-amber-700 shrink-0">history</span>
                            <span>${escapeHtml(info.textoLimpo || motivo)}</span>
                        </div>
                        <div class="flex flex-wrap items-center gap-2 pt-0.5">
                            ${btnsProtocolos}
                            ${btnComparar}
                        </div>
                    </div>
                `.trim();
            }

            // Se for Duplicata: na mesma linha
            const labelDuplicata = info.textoLimpo || 'Duplicata';
            return `
                <div class="bg-amber-50/80 border border-amber-200/90 rounded-xl p-2 px-3 shadow-2xs mt-1">
                    <div class="flex items-center flex-wrap gap-2">
                        <span class="material-symbols-outlined text-[16px] text-amber-700 shrink-0">content_copy</span>
                        <span class="font-semibold text-amber-950 text-xs leading-none">${escapeHtml(labelDuplicata)}</span>
                        <div class="inline-flex items-center gap-1.5">
                            ${btnsProtocolos}
                        </div>
                    </div>
                </div>
            `.trim();
        }

        return `
            <div class="bg-amber-50/80 border border-amber-200/90 rounded-xl px-3 py-2 text-xs font-semibold text-amber-950 shadow-2xs mt-1 leading-relaxed">
                ${escapeHtml(motivo)}
            </div>
        `.trim();
    }

    get motivoDetalhesHtml() {
        return ChamadoModel.renderMotivoDetalhesHtml(this);
    }


    /**
     * Renderiza o badge de Motivo de Pendência/Aprovação para exibição em tabelas (ex: Pendentes de Aprovação).
     * Quando for Reparo Recente (ou tiver protocolo associado), exibe em 2 linhas compactas:
     * - Linha 1: Texto limpo descritivo (ex: "Reparo recente (há 12 dias, a 42 metros)")
     * - Linha 2: Os dois botões com mesma estrutura e altura exata: Protocolo e Comparar
     */
    static renderMotivoTabelaHtml(item, options = {}) {
        if (!item) return '';
        const motivo = String(item.motivoAprovacao || item.motivo || '').trim();
        if (!motivo) return '';

        const currentProt = String(item.protocolo || item.id || options.currentProtocolo || '').replace(/^#/, '').trim();
        const info = (typeof ChamadoModel.extrairInfoMotivo === 'function') 
            ? ChamadoModel.extrairInfoMotivo(motivo) 
            : { textoLimpo: motivo, protocolos: [], protocolo: '', isReparo: false };
        const stopProp = options.stopPropagation ? 'event.stopPropagation(); ' : 'event.stopPropagation(); ';

        const escapeHtml = (str) => String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');

        if (info.protocolos && info.protocolos.length > 0) {
            const btnBaseClass = 'inline-flex items-center justify-center gap-1 px-2 h-[22px] box-border rounded text-[10.5px] font-semibold leading-none shadow-2xs transition-all cursor-pointer select-none active:scale-95';
            const btnProtClass = `${btnBaseClass} bg-surface-container-lowest hover:bg-secondary-fixed/60 text-secondary hover:text-on-secondary-fixed-variant border border-secondary/30 hover:border-secondary/50`;
            const btnCompClass = `${btnBaseClass} bg-surface-container-lowest hover:bg-amber-100/80 text-amber-900 hover:text-amber-950 border border-amber-300 hover:border-amber-400`;

            const btnsProtocolos = info.protocolos.map(cleanProt => `
                <button type="button" 
                        onclick="${stopProp}window.abrirDetalhesOSModal('${cleanProt}')" 
                        class="${btnProtClass}" 
                        title="Abrir Ordem de Serviço #${cleanProt}">
                    <span class="material-symbols-outlined text-[12px] leading-none text-secondary pointer-events-none">open_in_new</span>
                    <span class="leading-none">#${cleanProt}</span>
                </button>
            `.trim()).join('');

            // Reparo Recente: 2 linhas (texto longo + Comparar)
            if (info.isReparo) {
                let btnComparar = '';
                if (currentProt && info.protocolo) {
                    btnComparar = `
                        <button type="button" 
                                onclick="${stopProp}window.osController ? window.osController.compararReparoRecenteNoMapa('${currentProt}', '${info.protocolo}', event) : (window.compararReparoRecenteNoMapa && window.compararReparoRecenteNoMapa('${currentProt}', '${info.protocolo}', event))" 
                                class="${btnCompClass}" 
                                title="Comparar a OS #${currentProt} com o Reparo Recente #${info.protocolo} no mapa Mapbox">
                            <span class="material-symbols-outlined text-[12px] leading-none text-amber-700 pointer-events-none">map</span>
                            <span class="leading-none">Comparar</span>
                        </button>
                    `.trim();
                }

                return `
                    <div class="inline-flex flex-col gap-1 p-1.5 rounded-lg bg-amber-50/80 text-amber-950 border border-amber-200/90 shadow-2xs max-w-full text-left" title="${escapeHtml(motivo)}">
                        <div class="flex items-center gap-1.5 text-[11px] font-semibold leading-tight truncate">
                            <span class="material-symbols-outlined text-[13px] text-amber-700 shrink-0">history</span>
                            <span class="truncate">${escapeHtml(info.textoLimpo || motivo)}</span>
                        </div>
                        <div class="flex items-center gap-1.5 pt-0.5 whitespace-nowrap">
                            ${btnsProtocolos}
                            ${btnComparar}
                        </div>
                    </div>
                `.trim();
            }

            // Duplicata / outros motivos com protocolo: na mesma linha
            const labelDuplicata = info.textoLimpo || 'Duplicata';
            return `
                <div class="inline-flex items-center gap-1.5 p-1 px-2 rounded-lg bg-amber-50/80 text-amber-950 border border-amber-200/90 shadow-2xs max-w-full text-left" title="${escapeHtml(motivo)}">
                    <span class="material-symbols-outlined text-[13px] text-amber-700 shrink-0">content_copy</span>
                    <span class="text-[11px] font-semibold leading-none truncate">${escapeHtml(labelDuplicata)}</span>
                    <div class="inline-flex items-center gap-1 shrink-0">
                        ${btnsProtocolos}
                    </div>
                </div>
            `.trim();
        }

        return `
            <div class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] leading-tight font-semibold bg-amber-50 text-amber-900 border border-amber-200/80 max-w-full shadow-2xs truncate text-left" title="${escapeHtml(motivo)}">
                <span class="truncate">${escapeHtml(motivo)}</span>
            </div>
        `.trim();
    }

    get motivoTabelaHtml() {
        return ChamadoModel.renderMotivoTabelaHtml(this);
    }

    get motivoFormatadoHtml() {
        return ChamadoModel.formatarMotivoHtml(this.motivoAprovacao, { isTable: false });
    }

    /**
     * Retorna se a OS é uma Demanda Emergencial / Atendimento Direto por técnico nominativo
     */
    get isDireto() {
        const NOMES_DIRETOS = ["IGOR", "FERNANDO", "CARLOS", "ANA", "ERNESTO", "VALTER"];
        const prot = String(this.protocolo || '').trim().toUpperCase();
        const mun = String(this.municipeNome || '').trim().toUpperCase();

        // 1. Verificação por flag explícita do banco de dados (is_direto)
        if (this.rawRow && (this.rawRow.is_direto === true || this.rawRow.is_direto === 'true' || this.rawRow.isDireto === true)) return true;

        // 2. Verificação por texto de munícipe ("ATENDIMENTO DIRETO" ou "EMERGENCIAL")
        if (mun.includes('ATENDIMENTO DIRETO') || mun.includes('EMERGENCIAL')) return true;

        // 3. Protocolo de atendimento emergencial nominativo (ex: IP8A1B200826-IGOR, IP2VGOA-IGOR..., IP2-FERNANDO...)
        if (prot.includes('-')) {
            const parts = prot.split('-');
            const suf = parts[parts.length - 1].trim();
            if (NOMES_DIRETOS.includes(suf)) return true;
        }

        if (prot.startsWith('IP2VGOA-') || prot.startsWith('IP2-')) return true;

        // 4. Protocolo idêntico ao nome do técnico de emergência (digitado no input do Finalizar.html)
        if (NOMES_DIRETOS.includes(prot)) return true;

        return false;
    }

    /**
     * Retorna se a OS é de Praça Pública (por protocolo 'P...', tipo_os 'Praça', nome de praça, foto de entrada ou sessões ativas)
     */
    get isPraca() {
        // 1. Verificação primária pelo protocolo ('P' = Praça, 'I' = Viário)
        const prot = (this.protocolo || '').trim().toUpperCase();
        if (prot.startsWith('P')) return true;
        if (prot.startsWith('I')) return false;

        // 2. Verificação pelo campo tipo_os (da view vw_todas_ordens_servico)
        if (this.tipoOs) {
            const t = String(this.tipoOs).trim().toLowerCase();
            if (t.includes('praça') || t.includes('praca')) return true;
            if (t.includes('viária') || t.includes('viaria')) return false;
        }

        // 3. Verificação por nome de praça
        if (this.pracaNome && String(this.pracaNome).trim().length > 0) return true;

        // 4. Verificação por foto de entrada da praça
        if (this.fotoEntrada && String(this.fotoEntrada).trim().length > 0) return true;

        // 5. Verificação por histórico de sessões (array não vazio ou JSON válido)
        if (this.historicoSessoes) {
            if (Array.isArray(this.historicoSessoes) && this.historicoSessoes.length > 0) return true;
            if (typeof this.historicoSessoes === 'string') {
                const trimmed = this.historicoSessoes.trim();
                if (trimmed !== '' && trimmed !== '[]' && trimmed !== '{}' && trimmed !== 'null') return true;
            }
        }

        return false;
    }

    /**
     * Retorna a lista detalhada de sessões de trabalho emparelhadas (com início, fim, duração e fotos)
     */
    get sessoesList() {
        let rawList = null;
        if (this.historicoSessoes) {
            rawList = this.historicoSessoes;
            if (typeof rawList === 'string') {
                try { rawList = JSON.parse(rawList); } catch(e) {}
            }
            if (typeof rawList === 'object' && rawList !== null && !Array.isArray(rawList)) {
                try { rawList = Object.values(rawList); } catch(e) {}
            }
        }

        if (Array.isArray(rawList) && rawList.length > 0) {
            return rawList.map((s, idx) => {
                const st = (s.status || '').toUpperCase();
                const inc = s.inicio ? new Date(s.inicio) : null;
                const fm = s.fim ? new Date(s.fim) : null;
                
                let dur = s.duracao_minutos;
                if ((dur === null || dur === undefined || isNaN(dur)) && inc && fm) {
                    dur = Math.max(1, Math.round((fm.getTime() - inc.getTime()) / 60000));
                }

                const inicioFormatted = inc && !isNaN(inc.getTime()) 
                    ? inc.toLocaleString('pt-BR') 
                    : (s.inicioStr || 'Sem início registrado');
                
                const fimFormatted = fm && !isNaN(fm.getTime()) 
                    ? fm.toLocaleString('pt-BR') 
                    : (s.fimStr || (st.includes('ANDAMENTO') ? 'Em andamento...' : 'Concluída'));

                return {
                    numero: s.numero || (idx + 1),
                    status: st || (s.fim ? 'ENCERRADA' : 'EM ANDAMENTO'),
                    desconsiderada: Boolean(s.desconsiderada),
                    motivo_desconsideracao: s.motivo_desconsideracao || null,
                    desconsiderada_em: s.desconsiderada_em || null,
                    desconsiderada_por: s.desconsiderada_por || null,
                    inicio: s.inicio || null,
                    inicioStr: inicioFormatted,
                    fim: s.fim || null,
                    fimStr: fimFormatted,
                    duracao_minutos: dur,
                    qtd_eletricistas: parseInt(s.qtd_eletricistas, 10) || this.qtdEletricistas || 1,
                    tecnico: s.tecnico || this.operadorFinalizacao || this.operador || '',
                    foto_entrada: s.foto_entrada || s.foto || (idx === 0 && s.inicio && this.fotoEntrada && this.fotoEntrada !== s.foto_saida ? this.fotoEntrada : null),
                    fotos_andamento: Array.isArray(s.fotos_andamento) ? s.fotos_andamento : (s.fotos_andamento ? [s.fotos_andamento] : []),
                    foto_saida: s.foto_saida || null,
                    coordenada_inicio: s.coordenada_inicio || s.coordenada || s.gps_inicio || null,
                    precisao_gps_inicio: (s.precisao_gps_inicio !== undefined && s.precisao_gps_inicio !== null) ? Number(s.precisao_gps_inicio) : ((s.precisao_inicio !== undefined && s.precisao_inicio !== null) ? Number(s.precisao_inicio) : null),
                    coordenada_fim: s.coordenada_fim || s.gps_fim || null,
                    precisao_gps_fim: (s.precisao_gps_fim !== undefined && s.precisao_gps_fim !== null) ? Number(s.precisao_gps_fim) : ((s.precisao_fim !== undefined && s.precisao_fim !== null) ? Number(s.precisao_fim) : null),
                    materiais: s.materiais || [],
                    descricao_servico: s.descricao_servico || s.descricao || s.relatorio_tecnico || s.observacao || null
                };
            });
        }

        // Fallback: Paireia as entradas e saídas registradas na observação/descrição em texto
        const obs = (this.observacaoFinal || '') + '\n' + (this.descricao || '');
        const lines = obs.split('\n');
        const pairedSessions = [];
        let currentSess = null;
        let sessCounter = 1;

        lines.forEach(line => {
            const match = line.match(/\[(.*?)\]\s*(ENTRADA|SAÍDA|SAIDA|CONCLUSÃO|CONCLUSAO)\s*-\s*(\d+)\s*Eletricista/i);
            if (match) {
                const dateStr = match[1].trim();
                const tag = match[2].toUpperCase();
                const qtd = parseInt(match[3], 10) || 1;

                if (tag === 'ENTRADA') {
                    if (currentSess) {
                        pairedSessions.push(currentSess);
                    }
                    currentSess = {
                        numero: sessCounter++,
                        status: 'EM ANDAMENTO',
                        inicioStr: dateStr,
                        fimStr: 'Em andamento...',
                        duracao_minutos: null,
                        qtd_eletricistas: qtd,
                        tecnico: this.operadorFinalizacao || this.operador || '',
                        foto_entrada: pairedSessions.length === 0 ? this.fotoEntrada : null
                    };
                } else if (tag.includes('SAÍDA') || tag.includes('SAIDA') || tag.includes('CONCLU')) {
                    if (!currentSess) {
                        currentSess = {
                            numero: sessCounter++,
                            status: tag.includes('CONCLU') ? 'CONCLUÍDA' : 'ENCERRADA',
                            inicioStr: 'Não registrado',
                            fimStr: dateStr,
                            duracao_minutos: null,
                            qtd_eletricistas: qtd,
                            tecnico: this.operadorFinalizacao || this.operador || '',
                            foto_entrada: null
                        };
                    } else {
                        currentSess.fimStr = dateStr;
                        currentSess.status = tag.includes('CONCLU') ? 'CONCLUÍDA' : 'ENCERRADA';
                        
                        try {
                            const parseBrDate = (str) => {
                                const parts = str.split(' ');
                                const dParts = parts[0].split('/');
                                const timeStr = parts[1] || '00:00:00';
                                return new Date(`${dParts[2]}-${dParts[1]}-${dParts[0]}T${timeStr}`);
                            };
                            const d1 = parseBrDate(currentSess.inicioStr);
                            const d2 = parseBrDate(dateStr);
                            if (!isNaN(d1.getTime()) && !isNaN(d2.getTime())) {
                                currentSess.duracao_minutos = Math.max(1, Math.round((d2.getTime() - d1.getTime()) / 60000));
                            }
                        } catch(e) {}
                    }
                    pairedSessions.push(currentSess);
                    currentSess = null;
                }
            }
        });

        if (currentSess) {
            pairedSessions.push(currentSess);
        }

        return pairedSessions;
    }

    /**
     * Retorna o tempo total trabalhado formatado (ex: 2h 30min ou 45 min)
     */
    get tempoTotalFormatado() {
        let totalMin = this.tempoTotalMinutos;
        const validSessoes = (this.sessoesList || []).filter(s => !s.desconsiderada);
        if ((totalMin === null || totalMin === undefined || isNaN(totalMin)) && validSessoes.length > 0) {
            totalMin = validSessoes.reduce((acc, s) => acc + (s.duracao_minutos || 0), 0);
        }
        if (totalMin === null || totalMin === undefined || isNaN(totalMin) || totalMin <= 0) {
            return null;
        }
        const hor = Math.floor(totalMin / 60);
        const min = totalMin % 60;
        if (hor > 0) {
            return `${hor}h ${min}min (${totalMin} min)`;
        }
        return `${min} min`;
    }

    /**
     * Otimiza dynamic delivery de URLs do Cloudinary adicionando f_auto, q_auto e largura opcional.
     * @param {string} url - URL original do Cloudinary
     * @param {Object} [options] - Opções ex: { width: 1200, quality: 'auto', format: 'auto' }
     * @returns {string} URL otimizada
     */
    static otimizarUrlCloudinary(url, options = {}) {
        if (!url || typeof url !== 'string' || !url.includes('cloudinary.com')) {
            return url;
        }

        const quality = options.quality || 'auto';
        const format = options.format || 'auto';
        const width = options.width ? `,w_${options.width},c_limit` : '';
        const transformStr = `f_${format},q_${quality}${width}`;

        if (url.includes('/image/upload/f_') || url.includes('/image/upload/q_') || url.includes('/image/upload/w_') || url.includes('/image/upload/c_')) {
            return url;
        }

        return url.replace('/image/upload/', `/image/upload/${transformStr}/`);
    }

    otimizarUrlCloudinary(url, options = {}) {
        return ChamadoModel.otimizarUrlCloudinary(url, options);
    }

    /**
     * Extrai e formata a lista completa de fotos/evidências do Cloudinary associadas à OS
     */
    get fotosEvidencias() {
        const list = [];
        
        const pushItem = (rawUrl, titulo, extra = {}) => {
            if (!rawUrl || typeof rawUrl !== 'string' || (!rawUrl.startsWith('http') && !rawUrl.startsWith('data:'))) return;
            if (list.some(item => item.urlOriginal === rawUrl || item.url === rawUrl)) return;

            const urlOtimizada = ChamadoModel.otimizarUrlCloudinary(rawUrl, { width: 1200, quality: 'auto' });
            const thumbUrl = ChamadoModel.otimizarUrlCloudinary(rawUrl, { width: 350, quality: 'auto' });

            list.push({
                url: urlOtimizada,
                thumbnailUrl: thumbUrl,
                urlOriginal: rawUrl,
                titulo: titulo,
                ...extra
            });
        };

        // 1. Foto de entrada (Praça Pública ou chamado direto)
        const fotoEntradaEhSaidaSessao = this.fotoEntrada && Array.isArray(this.sessoesList) && this.sessoesList.some(s => s && s.foto_saida === this.fotoEntrada && !s.foto_entrada);
        if (this.fotoEntrada && !fotoEntradaEhSaidaSessao) {
            pushItem(this.fotoEntrada, 'Foto de Entrada', { origem: 'Praça Pública' });
        }

        // 2. Evidências do objeto principal (dicionário de estágios -> URLs)
        if (this.evidencias) {
            let ev = this.evidencias;
            if (typeof ev === 'string') {
                try { ev = JSON.parse(ev); } catch (e) {}
            }
            if (typeof ev === 'object' && ev !== null) {
                for (const key in ev) {
                    pushItem(ev[key], key, { origem: 'Evidência OS' });
                }
            }
        }

        // 3. Evidências dos pontos (array JSONB 'pontos')
        let pts = [];
        if (Array.isArray(this.rawPontos)) pts = this.rawPontos;
        else if (typeof this.rawPontos === 'string') {
            try { pts = JSON.parse(this.rawPontos); } catch(e) {}
        }

        if (pts && pts.length > 0) {
            pts.forEach((p, idx) => {
                if (!p) return;
                let pEv = p.evidencias || p.fotosEstagios || null;
                if (typeof pEv === 'string') {
                    try { pEv = JSON.parse(pEv); } catch(e) {}
                }
                if (typeof pEv === 'object' && pEv !== null) {
                    for (const estagio in pEv) {
                        pushItem(pEv[estagio], `${estagio} (Ponto #${idx + 1})`, {
                            pontoIndex: idx + 1,
                            estagio: estagio
                        });
                    }
                }
                if (p.fotos_complementares && Array.isArray(p.fotos_complementares)) {
                    p.fotos_complementares.forEach((fComp, fcIdx) => {
                        if (fComp) {
                            pushItem(fComp, `Foto Complementar #${fcIdx + 1}`, { pontoIndex: idx + 1, origem: 'Fotos Complementares' });
                        }
                    });
                }
                const fotoUnica = p.foto || p.url_foto || p.foto_url;
                if (fotoUnica) {
                    pushItem(fotoUnica, `Foto Ponto #${idx + 1}`, { pontoIndex: idx + 1 });
                }
            });
        }

        // 4. Fotos registradas em cada sessão da praça (sessoesList)
        if (this.sessoesList && this.sessoesList.length > 0) {
            this.sessoesList.forEach((s, sIdx) => {
                const fotoEnt = s.foto_entrada || s.foto || s.url_foto;
                if (fotoEnt) {
                    pushItem(fotoEnt, `Foto de Entrada (Sessão #${s.numero || (sIdx + 1)})`, { origem: 'Sessão de Praça' });
                }
                if (s.fotos_andamento && Array.isArray(s.fotos_andamento)) {
                    s.fotos_andamento.forEach((fAnd, faIdx) => {
                        if (fAnd) {
                            pushItem(fAnd, `Foto do Andamento #${faIdx + 1} (Sessão #${s.numero || (sIdx + 1)})`, { origem: 'Sessão de Praça' });
                        }
                    });
                }
                const fotoSai = s.foto_saida;
                if (fotoSai) {
                    pushItem(fotoSai, `Foto de Encerramento (Sessão #${s.numero || (sIdx + 1)})`, { origem: 'Sessão de Praça' });
                }
            });
        }

        // 5. Array de fotos genérico ou campos legados (this.fotos, rawRow.fotos, etc.)
        const extraFotos = this.fotos || (this.rawRow && (this.rawRow.fotos || this.rawRow.fotos_evidencias || this.rawRow.foto));
        if (extraFotos) {
            let arr = extraFotos;
            if (typeof arr === 'string') {
                try { arr = JSON.parse(arr); } catch(e) { arr = [arr]; }
            }
            if (Array.isArray(arr)) {
                arr.forEach((f, idx) => {
                    const u = typeof f === 'string' ? f : (f ? (f.url || f.link || f.foto) : null);
                    const t = typeof f === 'object' && f ? (f.titulo || f.estagio || f.tipo || `Foto #${idx + 1}`) : `Foto #${idx + 1}`;
                    if (u) pushItem(u, t, { origem: 'Fotos Anexadas' });
                });
            }
        }

        // 5.1 Fotos complementares diretas da OS (rawRow.fotos_complementares)
        const fotosCompOS = this.rawRow && (this.rawRow.fotos_complementares || this.rawRow.fotos_complementares_viaria);
        if (fotosCompOS) {
            let arrComp = fotosCompOS;
            if (typeof arrComp === 'string') {
                try { arrComp = JSON.parse(arrComp); } catch(e) { arrComp = [arrComp]; }
            }
            if (Array.isArray(arrComp)) {
                arrComp.forEach((f, idx) => {
                    const u = typeof f === 'string' ? f : (f ? (f.url || f.link || f.foto) : null);
                    if (u) pushItem(u, `Foto Complementar #${idx + 1}`, { origem: 'Fotos Complementares' });
                });
            }
        }

        // 6. Fotos registradas na nova tabela fechamentos_os
        if (this.fechamentosList && this.fechamentosList.length > 0) {
            this.fechamentosList.forEach(f => {
                const closurePhotos = ChamadoModel.parseClosurePhotos(f);
                closurePhotos.forEach(cp => {
                    pushItem(cp.url, cp.titulo, { origem: `Fechamento #${f.numero || 1}` });
                });
            });
        }

        return list;
    }

    /**
     * Retorna a lista tratada e ordenada de fechamentos da OS (tabela fechamentos_os)
     */
    get fechamentosList() {
        let rawList = [...(Array.isArray(this.fechamentosRaw) ? this.fechamentosRaw : (typeof this.fechamentosRaw === 'string' ? (JSON.parse(this.fechamentosRaw || '[]')) : []))];

        // Garante que os fechamentos pertençam estritamente a este protocolo (evita contaminação cruzada por os_id)
        const myProt = String(this.protocolo || '').trim().toUpperCase();
        let list = rawList;
        if (myProt) {
            const filtered = rawList.filter(f => {
                if (!f) return false;
                const fProt = String(f.protocolo || '').trim().toUpperCase();
                return !fProt || fProt === myProt;
            });
            if (filtered.length > 0) {
                list = filtered;
            }
        }

        // Ordena cronologicamente por data_fechamento / id
        list.sort((a, b) => {
            const dtA = a.data_fechamento ? new Date(a.data_fechamento).getTime() : 0;
            const dtB = b.data_fechamento ? new Date(b.data_fechamento).getTime() : 0;
            if (dtA !== dtB) return dtA - dtB;
            return (a.id || 0) - (b.id || 0);
        });

        // Se não houver registros na tabela fechamentos_os (ex: OSs de fechamento único ou legadas),
        // mas a OS tiver materiais, observação de fechamento, data de conclusão, status concluído ou dados em rawPontosFinal,
        // sintetiza 1 registro de fechamento para manter consistência nos modais de detalhes e relatórios.
        const hasFinalPointsData = Boolean(
            this.rawPontosFinal ||
            (this.rawPontos && String(this.rawStatus || this.status || '').toLowerCase().includes('conclu')) ||
            this.plaquetaFinal ||
            this.coordenadaReparo
        );

        if (list.length === 0 && (this.materialUtilizado || this.observacaoFinal || this.dataConclusao || this.normalizedStatus === 'concluida' || hasFinalPointsData)) {
            const matsParsed = ChamadoModel.parseMaterialsList(this.materialUtilizado);
            let fotosParsed = this.evidencias ? (Array.isArray(this.evidencias) ? this.evidencias : [this.evidencias]) : [];
            let pontosParsed = [];
            if (this.rawPontosFinal) {
                if (Array.isArray(this.rawPontosFinal)) pontosParsed = this.rawPontosFinal;
                else if (typeof this.rawPontosFinal === 'string') {
                    try { pontosParsed = JSON.parse(this.rawPontosFinal); } catch(e) {}
                }
            } else if (this.rawPontos && String(this.rawStatus || this.status || '').toLowerCase().includes('conclu')) {
                if (Array.isArray(this.rawPontos)) pontosParsed = this.rawPontos;
                else if (typeof this.rawPontos === 'string') {
                    try { pontosParsed = JSON.parse(this.rawPontos); } catch(e) {}
                }
            }
            if (fotosParsed.length === 0 && pontosParsed && pontosParsed.length > 0) {
                fotosParsed = pontosParsed;
            }
            return [{
                id: null,
                numero: 1,
                pontoReferencia: 'Fechamento #1',
                operador: this.operadorFinalizacao || this.operador || 'Técnico Responsável',
                data_fechamento: this.dataConclusao || null,
                dataFechamento: this.dataConclusao || null,
                dataFechamentoStr: this.dataConclusao ? this.dataConclusao.toLocaleString('pt-BR') : '',
                relatorioTecnico: this.observacaoFinal || '',
                textoAuditoriaOCR: this.textoAuditoriaOCR || '',
                materiais: matsParsed,
                fotos: fotosParsed,
                pontos: pontosParsed
            }];
        }

        const tryParseJson = (val) => {
            if (!val) return [];
            if (Array.isArray(val)) return val;
            if (typeof val === 'string') {
                try {
                    const p = JSON.parse(val);
                    return Array.isArray(p) ? p : [p];
                } catch(e) {}
            }
            return [];
        };
        
        const seenNumbers = new Set();

        return list.map((f, idx) => {
            let numFech = parseInt(f.numero_fechamento || f.numero, 10);
            if (!numFech || seenNumbers.has(numFech)) {
                numFech = idx + 1;
            }
            seenNumbers.add(numFech);

            const matParsed = tryParseJson(f.materiais);
            const fotosParsed = tryParseJson(f.fotos);
            const pontosParsed = tryParseJson(f.pontos || f.fotos);

            return {
                id: f.id || null,
                numero: numFech,
                pontoReferencia: f.ponto_referencia || `Fechamento #${numFech}`,
                operador: f.operador || f.tecnico || 'Técnico Responsável',
                dataFechamento: f.data_fechamento ? new Date(f.data_fechamento) : null,
                dataFechamentoStr: f.data_fechamento ? new Date(f.data_fechamento).toLocaleString('pt-BR') : '',
                relatorioTecnico: f.relatorio_tecnico || f.observacoes || '',
                textoAuditoriaOCR: f.texto_auditoria_ocr || '',
                materiais: matParsed,
                fotos: fotosParsed,
                pontos: pontosParsed,
                desconsiderado: Boolean(f.desconsiderado),
                desconsiderado_em: f.desconsiderado_em || null,
                desconsiderado_por: f.desconsiderado_por || null,
                motivo_desconsideracao: f.motivo_desconsideracao || null
            };
        });
    }

    /**
     * Retorna o acumulado consolidado de materiais de TODOS os fechamentos
     */
    get materiaisConsolidados() {
        const map = new Map();

        const addMat = (item) => {
            if (!item) return;
            let nome = '';
            let qtd = 1;

            if (typeof item === 'string') {
                let s = item.trim();
                if (!s || s === '[object Object]') return;

                // Tenta extrair quantidade do sufixo (x12) ou (12x) ou (12)
                const matchX = s.match(/\((?:x\s*(\d+)|\s*(\d+)\s*x?)\)$/i);
                if (matchX) {
                    qtd = parseInt(matchX[1] || matchX[2], 10) || 1;
                    nome = s.replace(/\((?:x\s*\d+|\s*\d+\s*x?)\)$/i, '').trim();
                } else {
                    // Tenta extrair quantidade do prefixo como '12x Material' ou '12 x Material' ou '12 Material'
                    const matchStartNum = s.match(/^(\d+)\s*x?\s+(.*)/i);
                    if (matchStartNum) {
                        qtd = parseInt(matchStartNum[1], 10) || 1;
                        nome = matchStartNum[2].trim();
                    } else {
                        nome = s;
                    }
                }
            } else if (typeof item === 'object') {
                nome = (item.nome || item.descricao || item.material || item.item || item.nome_material || item.material_nome || '').trim();
                qtd = parseInt(item.qtd || item.quantidade || item.qtd_final || item.qtd_inicial || 1, 10) || 1;

                if (nome) {
                    const matchX = nome.match(/\((?:x\s*(\d+)|\s*(\d+)\s*x?)\)$/i);
                    if (matchX) {
                        const subQtd = parseInt(matchX[1] || matchX[2], 10) || 1;
                        qtd = qtd > 1 ? qtd : subQtd;
                        nome = nome.replace(/\((?:x\s*\d+|\s*\d+\s*x?)\)$/i, '').trim();
                    } else {
                        const matchStartNum = nome.match(/^(\d+)\s*x?\s+(.*)/i);
                        if (matchStartNum) {
                            const subQtd = parseInt(matchStartNum[1], 10) || 1;
                            qtd = qtd > 1 ? qtd : subQtd;
                            nome = matchStartNum[2].trim();
                        }
                    }
                }
            }

            if (!nome || nome === '[object Object]') return;
            const key = nome.toUpperCase();
            if (map.has(key)) {
                const existing = map.get(key);
                existing.qtd += qtd;
            } else {
                map.set(key, { nome: nome, qtd: qtd });
            }
        };

        // 1. Para Praça Pública: prioriza os materiais das sessões de trabalho ativas
        if (this.isPraca) {
            if (this.sessoesList && this.sessoesList.length > 0) {
                this.sessoesList.forEach(s => {
                    if (s.desconsiderada) return;
                    if (s.materiais && Array.isArray(s.materiais)) {
                        s.materiais.forEach(addMat);
                    }
                });
                // Se a praça possui sessões de trabalho, a lista de sessões é a autoridade máxima
                return Array.from(map.values());
            }

            // Fallback para fechamentos complementares apenas se não houver sessões de trabalho
            if (map.size === 0 && this.fechamentosList && this.fechamentosList.length > 0) {
                this.fechamentosList.forEach(f => {
                    if (f.desconsiderado) return;
                    if (f.materiais && Array.isArray(f.materiais)) {
                        f.materiais.forEach(addMat);
                    }
                });
            }

            // Fallback para materiais gravados diretamente na OS
            if (map.size === 0 && this.materialUtilizado) {
                const legacyList = ChamadoModel.parseMaterialsList(this.materialUtilizado);
                legacyList.forEach(addMat);
            }

            return Array.from(map.values());
        }

        // 2. Para OSs Viárias / Gerais:
        // Prioriza materiais dos fechamentos complementares (não desconsiderados)
        if (this.fechamentosList && this.fechamentosList.length > 0) {
            this.fechamentosList.forEach(f => {
                if (f.desconsiderado) return;
                if (f.materiais && Array.isArray(f.materiais)) {
                    f.materiais.forEach(addMat);
                }
            });
        }

        // Fallback para materiais gravados em sessões de trabalho (sessoesList)
        if (map.size === 0 && this.sessoesList && this.sessoesList.length > 0) {
            this.sessoesList.forEach(s => {
                if (s.desconsiderada) return;
                if (s.materiais && Array.isArray(s.materiais)) {
                    s.materiais.forEach(addMat);
                }
            });
        }

        // Fallback para materiais gravados diretamente na tabela ordens_servico
        if (map.size === 0 && this.materialUtilizado) {
            const legacyList = ChamadoModel.parseMaterialsList(this.materialUtilizado);
            legacyList.forEach(addMat);
        }

        return Array.from(map.values());
    }

    /**
     * Retorna o CPF mascarado para proteção de dados (LGPD) ou completo se autorizado
     */
    get maskedCpfSolicitante() {
        if (!this.cpfSolicitante) return 'Não informado';
        const clean = String(this.cpfSolicitante).replace(/\D/g, '');
        if (clean.length === 11) {
            return `***.${clean.substring(3, 6)}.${clean.substring(6, 9)}-**`;
        }
        return this.cpfSolicitante;
    }

    /**
     * Retorna o nome/email do operador que cadastrou/abriu a OS
     */
    get displayOperadorAbertura() {
        const cleanVal = (val) => {
            if (val === null || val === undefined) return '';
            const str = String(val).trim();
            if (str === '' || str.toLowerCase() === 'null' || str.toLowerCase() === 'undefined' || str.toLowerCase() === 'não informado' || str.toLowerCase() === 'nao informado') {
                return '';
            }
            return str;
        };

        const val = cleanVal(this.operadorAbertura) ||
                    cleanVal(this.operador) ||
                    cleanVal(this.userEmail) ||
                    cleanVal(this.rawRow?.user_email) ||
                    cleanVal(this.rawRow?.operador) ||
                    cleanVal(this.rawRow?.operador_abertura) ||
                    cleanVal(this.rawRow?.cadastrado_por) ||
                    cleanVal(this.rawRow?.usuario_cadastro) ||
                    cleanVal(this.municipeNome);

        return val || 'Não informado';
    }

    /**
     * Retorna o nome/email do operador/técnico que finalizou a OS
     */
    get displayOperadorFinalizacao() {
        const cleanVal = (v) => {
            const s = String(v || '').trim();
            if (!s || s === 'null' || s === 'undefined' || s.toLowerCase() === 'técnico responsável' || s.toLowerCase() === 'tecnico responsavel' || s.toLowerCase() === 'técnico' || s.toLowerCase() === 'tecnico' || s.toLowerCase() === 'não informado' || s.toLowerCase() === 'nao informado' || s.toLowerCase() === 'pendente finalização' || s.toLowerCase() === 'sistema') return '';
            return s;
        };

        // 1. Tenta obter o operador que finalizou a OS (operador_finalizacao / usuario_finalizacao)
        const val = cleanVal(this.operadorFinalizacao);
        if (val) return val;

        if (this.audit && this.audit.usuario_finalizacao) {
            const auditUser = cleanVal(this.audit.usuario_finalizacao);
            if (auditUser) return auditUser;
        }

        if (this.sessoesList && this.sessoesList.length > 0) {
            const lastSession = this.sessoesList[this.sessoesList.length - 1];
            const sessTec = cleanVal(lastSession?.tecnico);
            if (sessTec) return sessTec;
        }

        if (this.rawRow) {
            const rawOpFin = cleanVal(this.rawRow.operador_finalizacao || this.rawRow.finalizado_por || this.rawRow.usuario_finalizacao || this.rawRow.operador_fechamento || this.rawRow.fechado_por || this.rawRow.usuario_conclusao);
            if (rawOpFin) return rawOpFin;
        }

        const stNorm = this.normalizedStatus;
        if (stNorm === 'concluida' || Boolean(this.dataConclusao)) {
            return 'Não informado';
        }
        return 'Pendente finalização';
    }

    /**
     * Retorna a lista completa e pareada dos pontos de Abertura (Inicial) e Conclusão (Final)
     */
    get pontosDetalhados() {
        const parseArrayJson = (val) => {
            if (!val) return [];
            if (Array.isArray(val)) return val;
            if (typeof val === 'string') {
                try {
                    const parsed = JSON.parse(val);
                    if (Array.isArray(parsed)) return parsed;
                    if (parsed && typeof parsed === 'object') return [parsed];
                } catch(e) {}
            }
            return [];
        };

        const ptsIni = parseArrayJson(this.rawPontosInicial);
        let ptsFin = parseArrayJson(this.rawPontosFinal);
        const ptsLegacy = parseArrayJson(this.rawPontos);

        // Agrega pontos de reparo registrados em fechamentos_os se ptsFin estiver vazio ou parcial
        if (this.fechamentosList && this.fechamentosList.length > 0) {
            this.fechamentosList.forEach(f => {
                const ptsFech = f.pontos || f.fotos;
                if (Array.isArray(ptsFech)) {
                    ptsFech.forEach(pt => {
                        if (pt && typeof pt === 'object') {
                            const jaExiste = ptsFin.some(exist => exist.ponto === pt.ponto && exist.plaqueta === pt.plaqueta);
                            if (!jaExiste) ptsFin.push(pt);
                        }
                    });
                }
            });
        }

        const isPontoReal = (pt) => {
            if (!pt || typeof pt !== 'object') return false;
            const plq = String(pt.plaqueta || pt.plaqueta_inicial || pt.plaqueta_final || '').trim().toUpperCase();
            if (plq === 'FOTOS_COMPLEMENTARES' || plq === '[FOTOS_COMPLEMENTARES]' || plq === 'FOTOS COMPLEMENTARES') return false;
            if (pt.is_foto_complementar || pt.isFotoComplementar) return false;
            const prob = String(pt.problema || pt.problema_inicial || pt.problema_encontrado || '').trim().toLowerCase();
            if (prob === 'complementar' && !pt.lat && !pt.lng && !pt.coordenada && !pt.coordenada_reparo) return false;
            return true;
        };

        const iniList = (ptsIni.length > 0 ? ptsIni : (ptsLegacy.length > 0 && !this.rawPontosFinal ? ptsLegacy : [])).filter(isPontoReal);
        const finList = (ptsFin.length > 0 ? ptsFin : (ptsLegacy.length > 0 && String(this.rawStatus || '').toLowerCase().includes('conclu') ? ptsLegacy : [])).filter(isPontoReal);

        if (iniList.length === 0 && finList.length === 0) {
            const isConcluida = this.normalizedStatus === 'concluida' || Boolean(this.dataConclusao);
            const endFin = this.coordenadaReparo || this.plaquetaFinal || this.dataConclusao ? (this.endereco || '') : '';
            const plqFin = this.plaquetaFinal || '';
            const coordFin = this.coordenadaReparo || '';
            const probFin = this.problemaEncontrado || '';
            const hasFinalData = Boolean((plqFin && plqFin !== 'Não informada') || (coordFin && coordFin !== 'Não informada') || (probFin && probFin !== 'Não informado')) || isConcluida;

            return [{
                numero: 1,
                enderecoInicial: ChamadoModel.isRealAddress(this.endereco) ? ChamadoModel.formatLocationText(this.endereco) : '',
                plaquetaInicial: ChamadoModel.formatLocationText(this.plaquetaInicial),
                coordenadaInicial: ChamadoModel.formatLocationText(this.coordenadaInicial),
                problemaInicial: ChamadoModel.formatLocationText(this.problemaInicial),
                enderecoFinal: ChamadoModel.isRealAddress(endFin) ? ChamadoModel.formatLocationText(endFin) : '',
                plaquetaFinal: ChamadoModel.formatLocationText(plqFin),
                coordenadaFinal: ChamadoModel.formatLocationText(coordFin),
                problemaEncontrado: ChamadoModel.formatLocationText(probFin),
                hasFinalData: hasFinalData
            }];
        }

        const aligned = ChamadoModel.alignPoints(iniList, finList);
        const result = [];

        aligned.forEach((pair, i) => {
            const pIni = pair.ini;
            const pFin = pair.fin;

            let endIni = pIni ? (pIni.endereco || pIni.local || '') : '';
            let plqIni = pIni ? (pIni.plaqueta || pIni.plaqueta_inicial || '') : '';
            let coordIni = pIni ? (pIni.coordenada || pIni.coordenada_inicial || (pIni.lat && pIni.lng ? `${pIni.lat}, ${pIni.lng}` : '')) : '';
            let probIni = pIni ? (pIni.problema || pIni.problema_inicial || '') : '';

            let endFin = pFin ? (pFin.endereco || pFin.local || '') : '';
            let plqFin = pFin ? (pFin.plaqueta || pFin.plaqueta_final || '') : '';
            let coordFin = pFin ? (pFin.coordenada_reparo || pFin.coordenada || (pFin.lat && pFin.lng ? `${pFin.lat}, ${pFin.lng}` : '')) : '';
            let probFin = pFin ? (pFin.problema_encontrado || pFin.problema || '') : '';

            if (i === 0 && !plqIni && this.plaquetaInicial) plqIni = this.plaquetaInicial;
            if (i === 0 && !coordIni && this.coordenadaInicial) coordIni = this.coordenadaInicial;
            if (i === 0 && !probIni && this.problemaInicial) probIni = this.problemaInicial;
            // Fallback de endereço da OS para todos os pontos caso o ponto específico não tenha endereço
            if (!endIni && this.endereco) endIni = this.endereco;

            if (i === 0 && !plqFin && this.plaquetaFinal) plqFin = this.plaquetaFinal;
            if (i === 0 && !coordFin && this.coordenadaReparo) coordFin = this.coordenadaReparo;
            if (i === 0 && !probFin && this.problemaEncontrado) probFin = this.problemaEncontrado;

            const isConcluida = this.normalizedStatus === 'concluida' || Boolean(this.dataConclusao);
            const hasInicialData = !!pIni || (i === 0 && Boolean(plqIni || coordIni || probIni || this.plaquetaInicial || this.coordenadaInicial || this.problemaInicial));
            const hasFinalData = !!pFin || Boolean((plqFin && plqFin !== 'Não informada') || (coordFin && coordFin !== 'Não informada') || (probFin && probFin !== 'Não informado')) || (i === 0 && isConcluida);

            let numFech = pFin ? (pFin.fechamento || pFin.numero_fechamento || pFin.numero || null) : null;
            if (!numFech && hasFinalData) numFech = 1;

            const modoIni = (pIni && (pIni.modo || pIni.tipoLocal || pIni.tipo_local)) || '';
            const isAddressMode = modoIni === 'endereco' || (!modoIni && ChamadoModel.isRealAddress(endIni));

            // Extração de dados do Poste Aéreo selecionado no ponto
            const posteId = pFin ? (pFin.poste_id_selecionado || pFin.poste_id || pFin.posteAereoId || pFin.poste_aereo_id || null) : null;
            const posteLat = pFin ? (pFin.poste_lat !== undefined ? pFin.poste_lat : (pFin.posteLat !== undefined ? pFin.posteLat : null)) : null;
            const posteLng = pFin ? (pFin.poste_lng !== undefined ? pFin.poste_lng : (pFin.posteLng !== undefined ? pFin.posteLng : null)) : null;
            const posteDist = pFin ? (pFin.distancia_gps_poste_metros !== undefined ? pFin.distancia_gps_poste_metros : (pFin.distanciaGpsPosteMetros !== undefined ? pFin.distanciaGpsPosteMetros : null)) : null;
            const postePlaq = pFin ? (pFin.poste_plaqueta_vinculada || pFin.postePlaquetaVinculada || null) : null;
            const posteNaoEnc = pFin ? Boolean(pFin.poste_nao_encontrado || pFin.posteNaoEncontrado) : false;
            const conflitoPoste = pFin ? Boolean(pFin.conflito_plaqueta_poste || pFin.conflitoPlaquetaPoste) : false;
            // Extração de precisão do GPS capturado pelo operador
            const precisaoGps = pFin ? (pFin.precisao_gps_metros !== undefined && pFin.precisao_gps_metros !== null ? Number(pFin.precisao_gps_metros) : (pFin.precisaoGps !== undefined && pFin.precisaoGps !== null ? Number(pFin.precisaoGps) : null)) : null;

            const isAberturaComp = Boolean(pIni && (pIni.usarMesmoEndereco || pIni.usar_mesmo_endereco));

            result.push({
                numero: i + 1,
                isAberturaCompartilhada: isAberturaComp,
                fechamento: numFech,
                numeroFechamento: numFech,
                hasInicialData: hasInicialData,
                isAddressMode: isAddressMode,
                modoInicial: modoIni,
                tipoLocalInicial: (pIni && (pIni.tipoLocal || pIni.tipo_local)) || '',
                enderecoInicial: ChamadoModel.isRealAddress(endIni) ? ChamadoModel.formatLocationText(endIni) : '',
                plaquetaInicial: ChamadoModel.formatLocationText(plqIni),
                coordenadaInicial: ChamadoModel.formatLocationText(coordIni),
                problemaInicial: ChamadoModel.formatLocationText(probIni),
                enderecoFinal: ChamadoModel.isRealAddress(endFin) ? ChamadoModel.formatLocationText(endFin) : '',
                plaquetaFinal: ChamadoModel.formatLocationText(plqFin),
                coordenadaFinal: ChamadoModel.formatLocationText(coordFin),
                problemaEncontrado: ChamadoModel.formatLocationText(probFin),
                hasFinalData: hasFinalData,
                precisaoGpsMetros: precisaoGps,
                // Dados do Poste da Base Aérea
                posteId: posteId,
                posteLat: posteLat,
                posteLng: posteLng,
                posteDistanciaMetros: posteDist,
                postePlaquetaVinculada: postePlaq,
                posteNaoEncontrado: posteNaoEnc,
                conflitoPlaquetaPoste: conflitoPoste,
                hasPoste: Boolean(posteId)
            });
        });

        return result;
    }

    /**
     * Retorna a lista de plaquetas registradas em todos os pontos da OS
     */
    get plaquetasFinalList() {
        const list = [];
        const pts = this.pontosDetalhados;
        pts.forEach(p => {
            const plq = p.plaquetaFinal;
            if (plq && plq !== 'Não informada' && plq !== '---' && plq !== 'null') {
                if (!list.includes(plq)) list.push(plq);
            }
        });

        if (list.length === 0 && (this.normalizedStatus === 'concluida' || Boolean(this.dataConclusao))) {
            const fallback = ChamadoModel.formatLocationText(this.plaquetaFinal);
            if (fallback && fallback !== 'Não informada' && fallback !== '---' && fallback !== 'null') {
                list.push(fallback);
            }
        }

        return list;
    }

    /**
     * Retorna a lista de coordenadas de abertura (inicial) para todos os pontos da OS
     */
    get coordenadasInicialList() {
        const list = [];
        const pts = this.pontosDetalhados;
        pts.forEach((p, idx) => {
            const coord = p.coordenadaInicial;
            if (coord) {
                const parsed = ChamadoModel.parseLatLng(coord);
                if (parsed) {
                    list.push({
                        index: idx,
                        lat: parsed.lat.toFixed(5),
                        lng: parsed.lng.toFixed(5),
                        raw: coord
                    });
                }
            }
        });
        return list;
    }

    /**
     * Retorna a lista de coordenadas de reparo/finalização para todos os pontos da OS
     */
    get coordenadasReparoList() {
        const list = [];
        const pts = this.pontosDetalhados;
        pts.forEach((p, idx) => {
            if (p.hasFinalData && p.coordenadaFinal && p.coordenadaFinal !== 'Não informada') {
                const parsed = ChamadoModel.parseLatLng(p.coordenadaFinal);
                if (parsed) {
                    list.push({
                        index: idx,
                        lat: parsed.lat.toFixed(5),
                        lng: parsed.lng.toFixed(5),
                        raw: p.coordenadaFinal
                    });
                }
            }
        });

        if (list.length === 0 && this.coordenadaReparo) {
            const parsed = ChamadoModel.parseLatLng(this.coordenadaReparo);
            if (parsed) {
                list.push({
                    index: 0,
                    lat: parsed.lat.toFixed(5),
                    lng: parsed.lng.toFixed(5),
                    raw: this.coordenadaReparo
                });
            }
        }

        return list;
    }

    /**
     * Retorna se a auditoria desta OS já foi dada como Concluída
     */
    get isAuditoriaConcluida() {
        const s = ChamadoModel.formatLocationText(this.statusAuditoria).toLowerCase().trim();
        return s === 'concluída' || s === 'concluida';
    }

    /**
     * Audit Divergence Indicators mapped from vw_auditoria_chamados or dynamic fallback logic
     */
    get isProblemaDivergente() {
        if (this.isDireto || this.isPraca) return false;

        const isDivergentePair = (ini, fin) => {
            const catIni = ChamadoModel.obterCategoriaProblema(ini);
            const catFin = ChamadoModel.obterCategoriaProblema(fin);

            if (catIni === 'OUTROS' || catFin === 'OUTROS') return true;
            if (!catIni || !catFin) return false;

            // Se forem da mesma categoria, não é divergente
            if (catIni === catFin) return false;

            // Regra de Negócio: 'Acesa Dia' e 'Lâmpada Apagada/Queimada' não são considerados divergentes entre si
            if ((catIni === 'ACESA_DIA' && catFin === 'LAMPADA_APAGADA') || (catIni === 'LAMPADA_APAGADA' && catFin === 'ACESA_DIA')) {
                return false;
            }

            return true;
        };

        const pts = this.pontosDetalhados;
        if (pts && pts.length > 0) {
            let hasCheckedAny = false;
            for (const p of pts) {
                if (p.problemaInicial && p.problemaEncontrado && p.hasFinalData) {
                    hasCheckedAny = true;
                    if (isDivergentePair(p.problemaInicial, p.problemaEncontrado)) return true;
                }
            }
            if (hasCheckedAny) return false;
        }

        if (this.problemaInicial && this.problemaEncontrado) {
            return isDivergentePair(this.problemaInicial, this.problemaEncontrado);
        }
        if (this.audit && this.audit.problema_divergente !== undefined && this.audit.problema_divergente !== null) {
            return Boolean(this.audit.problema_divergente);
        }
        return false;
    }

    get isPlaquetaDivergente() {
        if (this.isDireto || this.isPraca) return false;

        const pts = this.pontosDetalhados;
        if (pts && pts.length > 0) {
            let checkedAnyValidIni = false;
            for (const p of pts) {
                const pIni = ChamadoModel.formatLocationText(p.plaquetaInicial).trim().toUpperCase();
                const pFin = ChamadoModel.formatLocationText(p.plaquetaFinal).trim().toUpperCase();
                const isValidIni = pIni && pIni !== 'NÃO INFORMADA' && pIni !== 'NAO INFORMADA' && pIni !== '---' && pIni !== 'NULL';
                const isValidFin = pFin && pFin !== 'NÃO INFORMADA' && pFin !== 'NAO INFORMADA' && pFin !== '---' && pFin !== 'NULL';

                if (isValidIni && isValidFin) {
                    checkedAnyValidIni = true;
                    if (pIni !== pFin) return true;
                } else if (isValidIni && !isValidFin && p.hasFinalData) {
                    checkedAnyValidIni = true;
                    return true;
                }
            }
            if (checkedAnyValidIni) return false;
        }

        const pIni = ChamadoModel.formatLocationText(this.plaquetaInicial).trim().toUpperCase();
        const pFin = ChamadoModel.formatLocationText(this.plaquetaFinal).trim().toUpperCase();
        const isValidIni = pIni && pIni !== 'NÃO INFORMADA' && pIni !== 'NAO INFORMADA' && pIni !== '---' && pIni !== 'NULL';
        const isValidFin = pFin && pFin !== 'NÃO INFORMADA' && pFin !== 'NAO INFORMADA' && pFin !== '---' && pFin !== 'NULL';

        if (isValidIni && isValidFin) {
            if (pIni !== pFin) return true;
        } else if (isValidIni && !isValidFin && (this.normalizedStatus === 'concluida' || Boolean(this.dataConclusao))) {
            return true;
        }

        if (!isValidIni) return false;

        if (this.audit && this.audit.plaqueta_divergente !== undefined && this.audit.plaqueta_divergente !== null) {
            return Boolean(this.audit.plaqueta_divergente);
        }
        return false;
    }

    get isQuantidadeDivergente() {
        if (this.isDireto || this.isPraca) return false;

        const parseArrayJson = (val) => {
            if (!val) return [];
            if (Array.isArray(val)) return val;
            if (typeof val === 'string') {
                try {
                    const parsed = JSON.parse(val);
                    if (Array.isArray(parsed)) return parsed;
                } catch(e) {}
            }
            return [];
        };

        const ptsIni = parseArrayJson(this.rawPontosInicial);
        const ptsFin = parseArrayJson(this.rawPontosFinal);

        if (ptsIni.length > 0 && ptsFin.length > 0 && ptsIni.length !== ptsFin.length) {
            return true;
        }

        if (this.qtdInicial && this.qtdFinal && this.qtdInicial !== this.qtdFinal) {
            return true;
        }
        if (this.audit && this.audit.quantidade_divergente !== undefined && this.audit.quantidade_divergente !== null) {
            return Boolean(this.audit.quantidade_divergente);
        }
        return false;
    }

    get distanciaCalculadaMetros() {
        if (this.isDireto) return null;

        const pts = this.pontosDetalhados;
        if (pts && pts.length > 0) {
            let maxDist = null;
            for (const p of pts) {
                if (p.coordenadaInicial && p.coordenadaFinal && p.coordenadaFinal !== 'Sem coordenadas' && p.coordenadaFinal !== 'Não informada') {
                    const dist = ChamadoModel.calcularDistanciaMetros(p.coordenadaInicial, p.coordenadaFinal);
                    if (dist !== null && !isNaN(dist)) {
                        if (maxDist === null || dist > maxDist) maxDist = dist;
                    }
                }
            }
            if (maxDist !== null) return maxDist;
        }

        if (this.coordenadaInicial && this.coordenadaReparo) {
            return ChamadoModel.calcularDistanciaMetros(this.coordenadaInicial, this.coordenadaReparo);
        }
        if (this.audit && this.audit.distancia !== undefined && this.audit.distancia !== null) {
            return Number(this.audit.distancia);
        }
        return null;
    }

    get formattedDistancia() {
        if (this.isDireto) return 'N/A (Atendimento Direto)';
        const d = this.distanciaCalculadaMetros;
        if (d === null || isNaN(d)) return 'N/A';
        if (d < 1000) {
            return `${Math.round(d)} m`;
        }
        return `${(d / 1000).toFixed(2)} km`;
    }

    get isDistanciaAcima100m() {
        if (this.isDireto) return false;

        const d = this.distanciaCalculadaMetros;
        if (d !== null && !isNaN(d)) {
            return d > 100;
        }

        if (this.audit && this.audit.distancia_acima_100m !== undefined && this.audit.distancia_acima_100m !== null) {
            return Boolean(this.audit.distancia_acima_100m);
        }
        return false;
    }

    get isOutraPlaquetaProxima() {
        if (this.isDireto || this.isPraca) return false;
        if (this.audit && this.audit.outra_plaqueta_proxima !== undefined && this.audit.outra_plaqueta_proxima !== null) {
            return Boolean(this.audit.outra_plaqueta_proxima);
        }
        return false;
    }

    get isPlaquetaProblematica() {
        if (this.isDireto || this.isPraca) return false;
        if (this.audit && this.audit.outro_reparo_no_mes !== undefined && this.audit.outro_reparo_no_mes !== null) {
            return Boolean(this.audit.outro_reparo_no_mes);
        }
        return false;
    }

    get isPrecisaAnexarFoto() {
        if (this.isDireto || this.isPraca) return false;
        if (this.isPlaquetaDivergente || this.anexoPlaquetaDivergente) return true;
        if (this.audit && this.audit.precisa_anexar_foto !== undefined && this.audit.precisa_anexar_foto !== null) {
            return Boolean(this.audit.precisa_anexar_foto);
        }
        return false;
    }

    get isAnexoFaltante() {
        if (this.isDireto) return false;
        return Boolean(this.anexoFaltante);
    }

    /**
     * Retorna a análise detalhada de divergência de materiais (para modal e auditoria)
     * @returns {{ hasDivergence: boolean, reasons: Array<string>, details: Array<any> }}
     */
    get analiseMaterialDivergente() {
        const resultado = {
            hasDivergence: false,
            reasons: [],
            itensEstranhos: [],
            itensExcedentes: []
        };

        if (this.isDireto) return resultado;
        if (this.audit && this.audit.material_divergente === true) {
            resultado.hasDivergence = true;
            resultado.reasons.push('Material divergente apontado na auditoria do banco de dados.');
            return resultado;
        }

        // 1. Regra para Praça Pública
        if (this.isPraca) {
            const checarServicoProibidoPraca = (nome) => {
                if (!nome) return false;
                const s = String(nome).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
                return (
                    (s.includes('servico de manutencao em iluminacao publica viaria') || (s.includes('manutencao em iluminacao publica viaria') && s.includes('poste cpfl'))) ||
                    (s.includes('servico de troca de rele sem analise de defeito em iluminacao publica viaria') || (s.includes('troca de rele sem analise') && s.includes('viaria'))) ||
                    (s.includes('servico de instalacao de plaqueta de identificacao em braco metalico de iluminacao publica viaria') || (s.includes('instalacao de plaqueta') && s.includes('viaria'))) ||
                    (s.includes('servico de poda de arvore') || (s.includes('poda de arvore') && s.includes('munk')))
                );
            };

            const matsPraca = this.materiaisConsolidados || [];
            for (const m of matsPraca) {
                const sNome = typeof m === 'string' ? m : (m.nome || m.descricao || m.material || '');
                if (checarServicoProibidoPraca(sNome)) {
                    resultado.hasDivergence = true;
                    resultado.reasons.push(`Serviço de iluminação pública viária lançado indevidamente em OS de Praça: "${sNome}"`);
                }
            }

            if (this.sessoesList && Array.isArray(this.sessoesList)) {
                for (const sess of this.sessoesList) {
                    if (sess.desconsiderada) continue;
                    if (sess.materiais && Array.isArray(sess.materiais)) {
                        for (const sMat of sess.materiais) {
                            const sNome = typeof sMat === 'string' ? sMat : (sMat.nome || sMat.descricao || sMat.material || '');
                            if (checarServicoProibidoPraca(sNome)) {
                                resultado.hasDivergence = true;
                                resultado.reasons.push(`Serviço viário em sessão de trabalho de Praça: "${sNome}"`);
                            }
                        }
                    }
                }
            }
            return resultado;
        }

        // 2. Validação para OS Viária
        let itens = [];
        if (this.materiaisConsolidados && Array.isArray(this.materiaisConsolidados) && this.materiaisConsolidados.length > 0) {
            itens = this.materiaisConsolidados;
        } else if (this.materialUtilizado) {
            const raw = this.materialUtilizado;
            if (Array.isArray(raw)) {
                itens = raw;
            } else if (typeof raw === 'string') {
                const trimmed = raw.trim();
                if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
                    try {
                        const parsed = JSON.parse(trimmed);
                        itens = Array.isArray(parsed) ? parsed : [parsed];
                    } catch(e) {
                        itens = trimmed.split(/[\n,;]+/).map(s => s.trim()).filter(Boolean);
                    }
                } else {
                    itens = trimmed.split(/[\n,;]+/).map(s => s.trim()).filter(Boolean);
                }
            }
        }

        if (!itens || itens.length === 0) return resultado;

        // Determina a quantidade de pontos da OS Viária
        let numPontos = 1;
        const ptsCount = (this.pontosDetalhados && Array.isArray(this.pontosDetalhados)) ? this.pontosDetalhados.length : 0;
        const qFinal = Number(this.qtdFinal) || 0;
        const qInicial = Number(this.qtdInicial) || 0;
        numPontos = Math.max(1, ptsCount, qFinal, qInicial);

        // Obter whitelist de materiais viários (do cache de configurações ou padrão)
        const cfg = (window.ConfiguracoesService && window.ConfiguracoesService.cache)
            ? window.ConfiguracoesService.cache
            : (window.ConfiguracoesService ? window.ConfiguracoesService.defaultValues : null);

        const whitelist = (cfg && Array.isArray(cfg.whitelist_materiais_viaria) && cfg.whitelist_materiais_viaria.length > 0)
            ? cfg.whitelist_materiais_viaria
            : [
                { termo: 'rele fotoeletrico', descricao: 'Relé Fotoelétrico', max_por_ponto: 1 },
                { termo: 'fita em aco inoxidavel', descricao: 'Fita em Aço Inox (Fechometal)', max_por_ponto: 2 },
                { termo: 'conector perfurante', descricao: 'Conector Perfurante (CDP)', max_por_ponto: 2 },
                { termo: 'luminaria publica led', descricao: 'Luminária Pública LED Retangular', max_por_ponto: 1 },
                { termo: 'placa de identificacao', descricao: 'Placa de Identificação / Plaqueta', max_por_ponto: 1 },
                { termo: 'plaqueta', descricao: 'Plaqueta de Identificação', max_por_ponto: 1 },
                { termo: 'servico de manutencao em iluminacao publica viaria', descricao: 'Serviço de Manutenção Viária (Poste CPFL)', max_por_ponto: 1 },
                { termo: 'servico de troca de rele', descricao: 'Serviço de Troca de Relé Viária', max_por_ponto: 1 },
                { termo: 'servico de instalacao de plaqueta', descricao: 'Serviço de Instalação de Plaqueta Viária', max_por_ponto: 1 },
                { termo: 'servico de poda de arvore', descricao: 'Serviço de Poda de Árvore (Munk)', max_por_ponto: 1 },
                { termo: 'braco para iluminacao publica', descricao: 'Braço Metálico Galvanizado', max_por_ponto: 1 },
                { termo: 'cabo de cobre', descricao: 'Cabo de Cobre de Ligação', max_por_ponto: 0 }
            ];

        // Totais acumulados por regra da whitelist
        const contagemPorRegra = new Map();
        whitelist.forEach(w => contagemPorRegra.set(w.termo, 0));

        // Itens que são estritamente proibidos em OS Viária
        const blacklistViaria = ['refletor', 'concreto', 'solda exodermica', 'exosolda', 'eletroduto'];

        for (const item of itens) {
            if (!item) continue;
            let nome = '';
            let qtd = 1;

            if (typeof item === 'string') {
                nome = item;
                const matchQtd = item.match(/\((\d+)\s*x?\)/i) || item.match(/(\d+)\s*x\b/i) || item.match(/[-:]\s*(\d+)\s*(?:un|pç|pc|und)?$/i);
                if (matchQtd) {
                    qtd = parseInt(matchQtd[1], 10) || 1;
                }
            } else if (typeof item === 'object') {
                nome = item.nome || item.descricao || item.material || item.item || '';
                qtd = parseInt(item.qtd || item.quantidade || item.qtd_utilizada || 1, 10) || 1;
            }

            const nomeLower = nome.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

            // Checagem 1: Blacklist explícita (Refletor, Concreto, etc.)
            let disparouBlacklist = false;
            for (const b of blacklistViaria) {
                if (nomeLower.includes(b)) {
                    resultado.hasDivergence = true;
                    resultado.reasons.push(`Material proíbido para OS Viária: "${nome}" (${b.toUpperCase()})`);
                    resultado.itensEstranhos.push(nome);
                    disparouBlacklist = true;
                    break;
                }
            }
            if (disparouBlacklist) continue;

            // Checagem 2: Whitelist
            let encontrouNaWhitelist = false;
            for (const w of whitelist) {
                if (nomeLower.includes(w.termo)) {
                    encontrouNaWhitelist = true;
                    const prev = contagemPorRegra.get(w.termo) || 0;
                    contagemPorRegra.set(w.termo, prev + qtd);
                    break;
                }
            }

            if (!encontrouNaWhitelist) {
                resultado.hasDivergence = true;
                resultado.reasons.push(`Material estranho / não homologado para OS Viária: "${nome}"`);
                resultado.itensEstranhos.push(nome);
            }
        }

        // Checagem 3: Quantidade máxima por ponto configurada na Whitelist
        for (const w of whitelist) {
            const maxUnitario = Number(w.max_por_ponto) || 0;
            if (maxUnitario > 0) {
                const totalLancado = contagemPorRegra.get(w.termo) || 0;
                const maxPermitido = maxUnitario * numPontos;
                if (totalLancado > maxPermitido) {
                    resultado.hasDivergence = true;
                    resultado.reasons.push(`Quantidade de "${w.descricao || w.termo}" excedeu o limite: ${totalLancado} lançados para ${numPontos} ${numPontos > 1 ? 'pontos' : 'ponto'} (Máx: ${maxPermitido})`);
                    resultado.itensExcedentes.push({
                        termo: w.termo,
                        descricao: w.descricao,
                        lancado: totalLancado,
                        maxPermitido
                    });
                }
            }
        }

        return resultado;
    }

    get isMaterialDivergente() {
        if (this.isDireto) return false;
        if (this.audit && this.audit.material_divergente === true) {
            return true;
        }

        return Boolean(this.analiseMaterialDivergente.hasDivergence);
    }

    get isProblemaExterno() {
        if (this.isDireto) return false;
        if (this.audit && this.audit.problema_externo !== undefined && this.audit.problema_externo !== null) {
            return Boolean(this.audit.problema_externo);
        }

        // Validação dinâmica caso não venha calculado pela view do banco
        const checarTextoProblemaExterno = (txt) => {
            if (!txt) return false;
            const str = String(txt).toLowerCase();
            return str.includes('cpfl') || str.includes('concessionaria') || str.includes('concessionária');
        };

        if (checarTextoProblemaExterno(this.problemaEncontrado)) return true;

        const pts = this.pontosDetalhados;
        if (pts && pts.length > 0) {
            for (const p of pts) {
                if (checarTextoProblemaExterno(p.problemaEncontrado) || checarTextoProblemaExterno(p.problema)) {
                    return true;
                }
            }
        }

        return false;
    }

    get isReincidencia30d() {
        if (this.isDireto || this.isPraca) return false;
        if (this._isReincidencia30d !== undefined) return Boolean(this._isReincidencia30d);
        return false;
    }

    get reincidencia30dInfo() {
        return this._reincidencia30dInfo || null;
    }

    get isReincidenciaGarantia() {
        return this.isReincidencia30d;
    }

    get reincidenciaGarantiaInfo() {
        return this.reincidencia30dInfo;
    }

    get isRejeitada() {
        return this.normalizedStatus === 'rejeitada';
    }

    /**
     * Verifica se alguma sessão de trabalho da praça excedeu 6 horas (360 minutos).
     * Aplica-se exclusivamente a OS de Praça com sessões registradas.
     */
    get isSessaoAcima6h() {
        if (!this.isPraca) return false;
        const sessoes = this.sessoesList || [];
        return sessoes.some(s => !s.desconsiderada && typeof s.duracao_minutos === 'number' && s.duracao_minutos > 360);
    }

    /**
     * Retorna detalhes das sessões que excederam 6 horas para tooltip explicativo
     */
    get sessoesAcima6hInfo() {
        if (!this.isPraca) return [];
        const sessoes = this.sessoesList || [];
        return sessoes.filter(s => !s.desconsiderada && typeof s.duracao_minutos === 'number' && s.duracao_minutos > 360);
    }

    get hasDivergence() {
        if (this.isDireto) return false;
        return this.isProblemaDivergente ||
               this.isPlaquetaDivergente ||
               this.isQuantidadeDivergente ||
               this.isDistanciaAcima100m ||
               this.isOutraPlaquetaProxima ||
               this.isPlaquetaProblematica ||
               this.isPrecisaAnexarFoto ||
               this.isAnexoFaltante ||
               this.isMaterialDivergente ||
               this.isProblemaExterno ||
               this.isReincidencia30d ||
               this.isPostePlaquetaDivergente ||
               this.isRejeitada ||
               this.isSessaoAcima6h;
    }

    /**
     * Maps database status string to UI status code ('aberto', 'em_andamento', 'concluida', 'cancelada', 'pendente')
     */
    get normalizedStatus() {
        const statusStr = ChamadoModel.formatLocationText(this.rawStatus);
        const statusLower = statusStr.toLowerCase().trim();
        if (statusLower.includes('bloq')) return 'bloqueada';
        if (statusLower.includes('abert') || statusLower === 'aberta') return 'aberto';
        if (statusLower.includes('andamento') || statusLower.includes('iniciad') || statusLower.includes('execu')) return 'em_andamento';
        if (statusLower.includes('conclu') || statusLower.includes('resolv')) return 'concluida';
        if (statusLower.includes('canc')) return 'cancelada';
        if (statusLower.includes('rejeit') || statusLower.includes('recus')) return 'rejeitada';
        if (statusLower.includes('pend')) return 'pendente';
        return 'aberto';
    }

    /**
     * Human readable status label for badges
     */
    get statusBadgeLabel() {
        const rawLower = ChamadoModel.formatLocationText(this.rawStatus).toLowerCase().trim();
        if (rawLower.includes('iniciad')) {
            return 'Iniciado';
        }
        switch (this.normalizedStatus) {
            case 'bloqueada': return 'Bloqueada';
            case 'aberto': return 'Em aberto';
            case 'em_andamento': return 'Em andamento';
            case 'concluida': return 'Concluída';
            case 'cancelada': return 'Cancelada';
            case 'rejeitada': return rawLower.includes('recus') ? 'Recusada' : 'Rejeitada';
            case 'pendente': return 'Pendente aprovação';
            default: return 'Em aberto';
        }
    }

    /**
     * Returns formatted date string DD/MM for table display
     */
    get formattedDateShort() {
        if (!this.dataAbertura || isNaN(this.dataAbertura.getTime())) return '--/--';
        const day = String(this.dataAbertura.getDate()).padStart(2, '0');
        const month = String(this.dataAbertura.getMonth() + 1).padStart(2, '0');
        return `${day}/${month}`;
    }

    /**
     * Returns formatted completion date string DD/MM for finalization table display
     */
    get formattedDateConclusaoShort() {
        if (!this.dataConclusao || isNaN(this.dataConclusao.getTime())) return this.formattedDateShort;
        const day = String(this.dataConclusao.getDate()).padStart(2, '0');
        const month = String(this.dataConclusao.getMonth() + 1).padStart(2, '0');
        return `${day}/${month}`;
    }

    /**
     * Returns the date that governs SLA calculation (dataLiberacao when available, or null when retained)
     */
    get dataInicioSla() {
        if (this.dataLiberacao && !isNaN(this.dataLiberacao.getTime())) return this.dataLiberacao;
        const stNorm = this.normalizedStatus;
        if (stNorm === 'pendente' || stNorm === 'bloqueada') return null;
        return (this.dataAbertura && !isNaN(this.dataAbertura.getTime())) ? this.dataAbertura : null;
    }

    /**
     * Returns formatted liberation/notification date string DD/MM for table display
     */
    get formattedDateLiberacaoShort() {
        const d = this.dataLiberacao;
        if (!d || isNaN(d.getTime())) return '--/--';
        const day = String(d.getDate()).padStart(2, '0');
        const month = String(d.getMonth() + 1).padStart(2, '0');
        return `${day}/${month}`;
    }

    /**
     * True when dataAbertura and dataLiberacao exist and fall on different calendar days
     */
    get hasDatasAberturaLiberacaoDistintas() {
        if (!this.dataAbertura || !this.dataLiberacao) return false;
        const dAb = this.dataAbertura instanceof Date ? this.dataAbertura : new Date(this.dataAbertura);
        const dLib = this.dataLiberacao instanceof Date ? this.dataLiberacao : new Date(this.dataLiberacao);
        if (isNaN(dAb.getTime()) || isNaN(dLib.getTime())) return false;
        return dAb.getFullYear() !== dLib.getFullYear()
            || dAb.getMonth() !== dLib.getMonth()
            || dAb.getDate() !== dLib.getDate();
    }

    /**
     * True when dataAbertura and dataLiberacao differ by more than 5 minutes
     */
    get hasHorarioAberturaLiberacaoDistinto() {
        if (!this.dataAbertura || !this.dataLiberacao) return false;
        const dAb = this.dataAbertura instanceof Date ? this.dataAbertura : new Date(this.dataAbertura);
        const dLib = this.dataLiberacao instanceof Date ? this.dataLiberacao : new Date(this.dataLiberacao);
        if (isNaN(dAb.getTime()) || isNaN(dLib.getTime())) return false;
        return Math.abs(dLib.getTime() - dAb.getTime()) > (5 * 60 * 1000);
    }

    /**
     * Converte a lista de feriados configurados em Sets para checagem O(1)
     */
    static obterFeriadosSet(cfg) {
        const exact = new Set();
        const recurring = new Set();
        let rawList = cfg && cfg.feriados_sla;
        if (typeof rawList === 'string') {
            try { rawList = JSON.parse(rawList); } catch (e) { rawList = []; }
        }
        if (!Array.isArray(rawList) || rawList.length === 0) {
            if (typeof window !== 'undefined' && window.ConfiguracoesService && Array.isArray(window.ConfiguracoesService.defaultValues?.feriados_sla)) {
                rawList = window.ConfiguracoesService.defaultValues.feriados_sla;
            } else {
                rawList = [];
            }
        }
        rawList.forEach(item => {
            if (!item) return;
            const rawDate = typeof item === 'string' ? item.trim() : String(item.data || '').trim();
            const isRec = typeof item === 'object' ? Boolean(item.recorrente) : (rawDate.length === 5);
            if (!rawDate) return;
            if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
                if (isRec) recurring.add(rawDate.slice(5));
                else exact.add(rawDate);
            } else if (/^\d{2}-\d{2}$/.test(rawDate)) {
                recurring.add(rawDate);
            }
        });
        return { exact, recurring };
    }

    /**
     * Verifica se uma data é dia útil (segunda a sexta e não consta na lista de feriados)
     */
    static isDiaUtil(dateObj, feriadosSets) {
        if (!dateObj || isNaN(dateObj.getTime())) return true;
        const diaSemana = dateObj.getDay();
        if (diaSemana === 0 || diaSemana === 6) return false; // 0=Domingo, 6=Sábado
        if (feriadosSets) {
            const yyyy = dateObj.getFullYear();
            const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
            const dd = String(dateObj.getDate()).padStart(2, '0');
            if (feriadosSets.exact && feriadosSets.exact.has(`${yyyy}-${mm}-${dd}`)) return false;
            if (feriadosSets.recurring && feriadosSets.recurring.has(`${mm}-${dd}`)) return false;
        }
        return true;
    }

    /**
     * Calcula a data limite do SLA com vencimento no fim do dia útil (23:59:59.999)
     */
    static calcularDataLimiteSLA(dataBase, numDias, tipoContagem = 'uteis', feriadosSets = null) {
        const d = new Date(dataBase.getTime());
        const dias = Math.max(0, parseInt(numDias, 10) || 0);
        if (tipoContagem === 'uteis') {
            let restantes = dias;
            while (restantes > 0) {
                d.setDate(d.getDate() + 1);
                if (ChamadoModel.isDiaUtil(d, feriadosSets)) {
                    restantes--;
                }
            }
        } else {
            d.setDate(d.getDate() + dias);
        }
        // Regra contratual: vencimento no fim do último dia (23:59:59.999)
        d.setHours(23, 59, 59, 999);
        return d;
    }

    /**
     * Calcula o SLA contratual desta OS baseado nas configurações gerais do sistema (Itens 7.1.1, 7.1.2, 7.1.3).
     * Retorna { dataLimite, horasRestantes, diasAtrasoCorridos, categoriaSla, prazoDiasBase, diasProrrogados, prazoTotalDias, statusSla, label, badgeClass }
     */
    calcularSLA(customConfig) {
        const defaultCfg = (window.ConfiguracoesService && window.ConfiguracoesService.defaultValues) ? window.ConfiguracoesService.defaultValues : {
            prazo_corretivo_dias: 2,
            prazo_rotina_dias: 7,
            prazo_emergencia_dias: 2,
            emergencia_usar_prazo_corretivo: true,
            tipo_contagem_prazo: 'uteis',
            alerta_vencimento_horas: 24,
            alerta_critico_horas: 6,
            feriados_sla: []
        };
        const cfg = customConfig || window.AppSettings || defaultCfg;

        const stNormSla = this.normalizedStatus;
        if (stNormSla === 'pendente' || stNormSla === 'bloqueada') {
            return {
                dataLimite: null,
                horasRestantes: null,
                diasAtrasoCorridos: 0,
                categoriaSla: 'pausado',
                prazoDiasBase: 0,
                diasProrrogados: 0,
                prazoTotalDias: 0,
                statusSla: 'pausado',
                label: stNormSla === 'bloqueada' ? 'SLA pausado' : 'Aguard. liberação',
                badgeClass: 'bg-surface-container text-on-surface-variant border border-outline-variant font-medium'
            };
        }

        const dataBaseSla = (this.dataLiberacao && !isNaN(this.dataLiberacao.getTime()))
            ? this.dataLiberacao
            : this.dataAbertura;

        if (!dataBaseSla || isNaN(dataBaseSla.getTime())) {
            return { statusSla: 'ok', diasAtrasoCorridos: 0, label: 'SLA --', badgeClass: 'hidden' };
        }

        const prazoCorretivo = parseInt(cfg.prazo_corretivo_dias ?? cfg.prazo_normal_dias, 10) || 2;
        const prazoRotina = parseInt(cfg.prazo_rotina_dias ?? cfg.prazo_baixa_prioridade_dias, 10) || 7;
        const prazoEmergencia = parseInt(cfg.prazo_emergencia_dias, 10) || prazoCorretivo;

        // Classificação contratual (7.1.1 Rotina, 7.1.2 Corretivos [Viário e Praça], 7.1.3 Emergência [Urgente / Emergência])
        const catRaw = String(this.rawRow?.categoria_sla || this.rawRow?.tipo_servico || '').trim().toLowerCase();
        const prioNorm = String(this.prioridade || 'Normal').trim().toLowerCase();

        let categoriaSla = 'corretivo';
        let prazoDiasBase = prazoCorretivo;
        let tipoContagem = cfg.tipo_contagem_corretivo || cfg.tipo_contagem_prazo || 'uteis';

        if (catRaw.includes('rotina') || prioNorm.includes('rotina') || prioNorm.includes('baixa')) {
            categoriaSla = 'rotina';
            prazoDiasBase = prazoRotina;
            tipoContagem = cfg.tipo_contagem_rotina || cfg.tipo_contagem_prazo || 'uteis';
        } else if (catRaw.includes('emerg') || prioNorm.includes('emerg') || prioNorm.includes('risco') || prioNorm.includes('urg') || prioNorm.includes('crit')) {
            categoriaSla = 'emergencia';
            prazoDiasBase = prazoEmergencia;
            tipoContagem = cfg.tipo_contagem_emergencia || cfg.tipo_contagem_prazo || 'uteis';
        }

        const feriadosSets = tipoContagem === 'uteis' ? ChamadoModel.obterFeriadosSet(cfg) : null;
        const diasProrrogados = Math.max(0, Number(this.diasProrrogados || 0));
        const prazoTotalDias = prazoDiasBase + diasProrrogados;

        const dataLimite = ChamadoModel.calcularDataLimiteSLA(dataBaseSla, prazoTotalDias, tipoContagem, feriadosSets);

        const agora = new Date();
        const isConcluida = this.normalizedStatus === 'concluida';
        const dataFimCalculo = (isConcluida && this.dataConclusao && !isNaN(this.dataConclusao.getTime())) ? this.dataConclusao : agora;
        const diffMs = dataLimite.getTime() - dataFimCalculo.getTime();
        const diffHoras = diffMs / (3600 * 1000);

        // Atraso em dias corridos após o vencimento (23:59:59 do último dia do prazo)
        const diasAtrasoCorridos = diffMs < 0
            ? Math.max(1, Math.ceil(Math.abs(diffMs) / (24 * 3600 * 1000)))
            : 0;

        const alertaAmareloHoras = (cfg.alerta_vencimento_horas !== undefined && cfg.alerta_vencimento_horas !== null && !isNaN(parseInt(cfg.alerta_vencimento_horas, 10)))
            ? parseInt(cfg.alerta_vencimento_horas, 10)
            : ((parseInt(cfg.alerta_vencimento_dias, 10) || 1) * 24);
        const alertaCriticoHoras = (cfg.alerta_critico_horas !== undefined && cfg.alerta_critico_horas !== null && !isNaN(parseInt(cfg.alerta_critico_horas, 10)))
            ? parseInt(cfg.alerta_critico_horas, 10)
            : 6;

        const metaBase = {
            dataLimite,
            horasRestantes: diffHoras,
            diasAtrasoCorridos,
            categoriaSla,
            tipoContagem,
            prazoDiasBase,
            diasProrrogados,
            prazoTotalDias
        };

        if (isConcluida) {
            const noPrazo = diffMs >= 0;
            let label = 'No SLA';
            if (!noPrazo) {
                const horasAtraso = Math.abs(Math.round(diffHoras));
                const diasExib = Math.floor(horasAtraso / 24);
                label = diasExib > 0 ? `c/ ${diasExib}d atraso` : `c/ ${Math.max(1, horasAtraso)}h atraso`;
            }
            return {
                ...metaBase,
                statusSla: 'concluido',
                label,
                badgeClass: noPrazo ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-error-container text-on-error-container border border-error/25'
            };
        }

        if (diffMs < 0) {
            const horasAtraso = Math.abs(Math.round(diffHoras));
            const diasExib = Math.floor(horasAtraso / 24);
            const strAtraso = diasExib > 0 ? `${diasExib}d atrasada` : `${Math.max(1, horasAtraso)}h atrasada`;
            return {
                ...metaBase,
                statusSla: 'atrasado',
                label: strAtraso,
                badgeClass: 'bg-error-container text-on-error-container border border-error/25 font-bold'
            };
        }

        if (alertaCriticoHoras > 0 && diffHoras <= alertaCriticoHoras) {
            const hRest = Math.max(1, Math.round(diffHoras));
            return {
                ...metaBase,
                statusSla: 'critico',
                label: `Vence em ${hRest}h`,
                badgeClass: 'bg-error-container/70 text-error border border-error/25 font-bold animate-pulse'
            };
        }

        if (alertaAmareloHoras > 0 && diffHoras <= alertaAmareloHoras) {
            const diasRest = Math.max(1, Math.ceil(diffHoras / 24));
            return {
                ...metaBase,
                statusSla: 'amarelo',
                label: diffHoras <= 24 ? 'Vence hoje' : `Vence em ${diasRest}d`,
                badgeClass: 'bg-amber-50 text-amber-800 border border-amber-200 font-medium'
            };
        }

        const diasRest = Math.max(1, Math.ceil(diffHoras / 24));
        return {
            ...metaBase,
            statusSla: 'ok',
            label: `${diasRest}d restantes`,
            badgeClass: 'bg-surface-container text-on-surface-variant border border-outline-variant font-normal'
        };
    }

    /**
     * Maps problem string to standard HTML select values ('lampada-queimada', 'acesa-dia', 'lampada-quebrada', 'outro')
     */
    get problemSelectValue() {
        const prob = ChamadoModel.formatLocationText(this.problemaInicial).toLowerCase();
        if (prob.includes('queimada') || prob.includes('apagada') || prob.includes('desligada') || prob.includes('sem luz') || prob.includes('não acende') || prob.includes('nao acende')) return 'lampada-queimada';
        if (prob.includes('acesa')) return 'acesa-dia';
        if (prob.includes('quebrada') || prob.includes('danificada') || prob.includes('caída') || prob.includes('caida')) return 'lampada-quebrada';
        return 'outro';
    }

    /**
     * Maps problema_encontrado (finalization) to select values
     */
    get problemEncontradoSelectValue() {
        if (this.problemaEncontrado) {
            const prob = ChamadoModel.formatLocationText(this.problemaEncontrado).toLowerCase();
            if (prob.includes('queimada') || prob.includes('apagada') || prob.includes('desligada') || prob.includes('sem luz') || prob.includes('não acende') || prob.includes('nao acende')) return 'lampada-queimada';
            if (prob.includes('acesa')) return 'acesa-dia';
            if (prob.includes('quebrada') || prob.includes('danificada') || prob.includes('caída') || prob.includes('caida')) return 'lampada-quebrada';
            return 'outro';
        }
        return this.problemSelectValue;
    }

    /**
     * Helper estático para converter qualquer formato de material (JSON, Array, Object ou String) em um Array de strings formatadas
     */
    static parseMaterialsList(rawMaterial) {
        if (!rawMaterial) return [];
        
        let raw = rawMaterial;
        if (typeof raw === 'string') {
            const trimmed = raw.trim();
            if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
                try { raw = JSON.parse(trimmed); } catch (e) {}
            }
        }

        let list = [];

        if (Array.isArray(raw)) {
            list = raw.flatMap(item => {
                if (!item) return [];
                if (typeof item === 'string') {
                    const t = item.trim();
                    if (t === '[object Object]' || t.startsWith('[object Object]')) return [];
                    if (t.startsWith('{') || t.startsWith('[')) {
                        try { return ChamadoModel.parseMaterialsList(JSON.parse(t)); } catch(e) {}
                    }
                    if (t.includes('\n') || t.includes('\r') || t.includes(';') || t.includes('|')) {
                        return t.split(/[\n;\r|]+/).map(s => s.trim()).filter(s => s && s !== '[object Object]');
                    }
                    return [t];
                }
                if (typeof item === 'object') {
                    const qtd = item.qtd || item.quantidade || item.qtd_final || item.qtd_inicial;
                    const nome = item.nome || item.material || item.item || item.descricao || item.nome_material || item.material_nome;
                    if (nome && typeof nome === 'string' && nome.trim() && nome.trim() !== '[object Object]') {
                        return (qtd && parseInt(qtd, 10) > 1) ? [`${nome.trim()} (x${qtd})`] : [nome.trim()];
                    }
                    if (nome && typeof nome === 'object') {
                        const subNome = item.nome ? (item.nome.nome || item.nome.material || item.nome.descricao) : null;
                        if (subNome && typeof subNome === 'string') {
                            return (qtd && parseInt(qtd, 10) > 1) ? [`${subNome.trim()} (x${qtd})`] : [subNome.trim()];
                        }
                    }
                    return [];
                }
                return [String(item).trim()];
            }).filter(s => s && s !== '[object Object]');
        } else if (typeof raw === 'object' && raw !== null) {
            const values = Object.values(raw);
            list = values.flatMap(item => {
                if (!item) return [];
                if (typeof item === 'string') {
                    const t = item.trim();
                    return (t && t !== '[object Object]') ? [t] : [];
                }
                if (typeof item === 'object') {
                    const qtd = item.qtd || item.quantidade;
                    const nome = item.nome || item.material || item.item || item.descricao;
                    if (nome && typeof nome === 'string' && nome.trim() && nome.trim() !== '[object Object]') {
                        return (qtd && parseInt(qtd, 10) > 1) ? [`${nome.trim()} (x${qtd})`] : [nome.trim()];
                    }
                    return [];
                }
                return [String(item).trim()];
            }).filter(s => s && s !== '[object Object]');
        } else if (typeof raw === 'string') {
            const trimmed = raw.trim();
            if (trimmed && trimmed !== '[object Object]') {
                if (trimmed.includes('\n') || trimmed.includes('\r') || trimmed.includes(';') || trimmed.includes('|')) {
                    list = trimmed.split(/[\n;\r|]+/).map(s => s.trim()).filter(s => s && s !== '[object Object]');
                } else {
                    list = [trimmed];
                }
            }
        }

        return list;
    }

    /**
     * Retorna a lista parseada de materiais utilizados acumulada do campo principal, dos pontos individuais (pontos_inicial/pontos_final/pontos), dos fechamentos_os e das sessões
     */
    get materialsList() {
        const consol = this.materiaisConsolidados;
        if (consol && Array.isArray(consol) && consol.length > 0) {
            return consol.map(m => (m.qtd && parseInt(m.qtd, 10) > 1 ? `${m.nome} (x${m.qtd})` : m.nome));
        }

        let list = ChamadoModel.parseMaterialsList(this.materialUtilizado);

        // Agrega materiais da nova tabela fechamentos_os (fechamentosList, excluindo desconsiderados)
        // Para Praças com sessões de trabalho, as sessões têm precedência e fechamentos_os legados não devem poluir
        if ((!this.isPraca || !this.sessoesList || this.sessoesList.length === 0) && this.fechamentosList && this.fechamentosList.length > 0) {
            this.fechamentosList.forEach(f => {
                if (f.desconsiderado) return;
                if (f.materiais) {
                    const parsed = ChamadoModel.parseMaterialsList(f.materiais);
                    parsed.forEach(pMat => {
                        if (pMat && !list.includes(pMat)) list.push(pMat);
                    });
                }
            });
        }

        // Agrega materiais de cada sessão (sessoesList)
        if (this.sessoesList && this.sessoesList.length > 0) {
            this.sessoesList.forEach(s => {
                if (s.desconsiderada) return;
                if (s.materiais && Array.isArray(s.materiais)) {
                    s.materiais.forEach(m => {
                        if (!m) return;
                        const parsed = ChamadoModel.parseMaterialsList(m);
                        parsed.forEach(pMat => {
                            if (pMat && !list.includes(pMat)) list.push(pMat);
                        });
                    });
                }
            });
        }

        return list;
    }

    /**
     * Retorna a lista formatada de materiais separados por pipe (ex: "LAMPADA LED 100W | REATOR 150W (x2)")
     */
    get materiais() {
        return this.materialsList.length > 0 ? this.materialsList.join(' | ') : '';
    }

    /**
     * Returns human readable material string from JSONB/Text field
     */
    get formattedMaterialUtilizado() {
        return this.materiais;
    }

    /**
     * Retorna a representação formatada em texto de todos os pontos de abertura (pontos_inicial / pontos)
     */
    get pontosIniciaisFormatted() {
        const list = this.pontosDetalhados;
        if (!list || list.length === 0) return '';
        return list.map(p => {
            const parts = [];
            if (p.enderecoInicial) parts.push(p.enderecoInicial);
            if (p.plaquetaInicial) parts.push(`Plaqueta: ${p.plaquetaInicial}`);
            if (p.problemaInicial) parts.push(`Prob: ${p.problemaInicial}`);
            if (p.coordenadaInicial) parts.push(`Coord: ${p.coordenadaInicial}`);
            return parts.length > 0 ? `Ponto #${p.numero}: ${parts.join(' - ')}` : null;
        }).filter(Boolean).join(' | ');
    }

    /**
     * Retorna a representação formatada em texto de todos os pontos de conclusão (pontos_final)
     */
    get pontosFinaisFormatted() {
        const list = this.pontosDetalhados;
        if (!list || list.length === 0) return '';
        return list.filter(p => p.hasFinalData).map(p => {
            const parts = [];
            if (p.enderecoFinal) parts.push(p.enderecoFinal);
            if (p.plaquetaFinal) parts.push(`Plaqueta: ${p.plaquetaFinal}`);
            if (p.problemaEncontrado) parts.push(`Prob: ${p.problemaEncontrado}`);
            if (p.coordenadaFinal) parts.push(`Coord: ${p.coordenadaFinal}`);
            if (p.materiais && p.materiais.length > 0) parts.push(`Materiais: ${p.materiais.join(', ')}`);
            return parts.length > 0 ? `Ponto #${p.numero}: ${parts.join(' - ')}` : null;
        }).filter(Boolean).join(' | ');
    }

    /**
     * Retorna a lista formatada de todas as plaquetas de abertura/iniciais (da OS e dos pontos) sem duplicatas
     */
    get formattedPlaquetaInicial() {
        const list = [];
        const topPlq = ChamadoModel.formatLocationText(this.plaquetaInicial);
        if (topPlq && topPlq !== 'Não informada' && topPlq !== '---' && topPlq !== 'null') {
            list.push(topPlq);
        }
        const pts = this.pontosDetalhados;
        if (pts && pts.length > 0) {
            pts.forEach(p => {
                if (p.plaquetaInicial && p.plaquetaInicial !== 'Não informada' && p.plaquetaInicial !== '---' && p.plaquetaInicial !== 'null') {
                    if (!list.includes(p.plaquetaInicial)) list.push(p.plaquetaInicial);
                }
            });
        }
        return list.length > 0 ? list.join(' | ') : (topPlq || '');
    }

    /**
     * Retorna a lista formatada de todas as plaquetas de conclusão/finais (da OS e dos pontos) sem duplicatas
     */
    get formattedPlaquetaFinal() {
        const list = [];
        const topPlq = ChamadoModel.formatLocationText(this.plaquetaFinal);
        if (topPlq && topPlq !== 'Não informada' && topPlq !== '---' && topPlq !== 'null') {
            list.push(topPlq);
        }
        const pts = this.pontosDetalhados;
        if (pts && pts.length > 0) {
            pts.forEach(p => {
                if (p.plaquetaFinal && p.plaquetaFinal !== 'Não informada' && p.plaquetaFinal !== '---' && p.plaquetaFinal !== 'null') {
                    if (!list.includes(p.plaquetaFinal)) list.push(p.plaquetaFinal);
                }
            });
        }
        return list.length > 0 ? list.join(' | ') : (topPlq || '');
    }

    /**
     * Retorna a lista formatada de todos os problemas de abertura (da OS, da praça e dos pontos) sem duplicatas
     */
    get formattedProblemaInicial() {
        const list = [];
        if (this.problemaInicial) {
            list.push(ChamadoModel.formatLocationText(this.problemaInicial));
        }
        const pts = this.pontosDetalhados;
        if (pts && pts.length > 0) {
            pts.forEach(p => {
                if (p.problemaInicial && !list.includes(p.problemaInicial)) {
                    list.push(p.problemaInicial);
                }
            });
        }
        return list.length > 0 ? list.join(' | ') : '';
    }

    /**
     * Retorna a lista formatada de todos os problemas encontrados na finalização (da OS e dos pontos) sem duplicatas
     */
    get formattedProblemaEncontrado() {
        const list = [];
        if (this.problemaEncontrado) {
            list.push(ChamadoModel.formatLocationText(this.problemaEncontrado));
        }
        const pts = this.pontosDetalhados;
        if (pts && pts.length > 0) {
            pts.forEach(p => {
                if (p.problemaEncontrado && !list.includes(p.problemaEncontrado)) {
                    list.push(p.problemaEncontrado);
                }
            });
        }
        return list.length > 0 ? list.join(' | ') : '';
    }

    /**
     * Retorna a lista formatada de todas as coordenadas iniciais/abertura sem duplicatas
     */
    get formattedCoordenadaInicial() {
        const list = [];
        const topCoord = ChamadoModel.formatLocationText(this.coordenadaInicial);
        if (topCoord && topCoord !== 'Sem coordenadas') {
            list.push(topCoord);
        }
        const pts = this.pontosDetalhados;
        if (pts && pts.length > 0) {
            pts.forEach(p => {
                if (p.coordenadaInicial && p.coordenadaInicial !== 'Sem coordenadas' && !list.includes(p.coordenadaInicial)) {
                    list.push(p.coordenadaInicial);
                }
            });
        }
        return list.length > 0 ? list.join(' | ') : (topCoord || '');
    }

    /**
     * Retorna a lista formatada de todas as coordenadas de reparo/conclusão sem duplicatas
     */
    get formattedCoordenadaReparo() {
        const list = [];
        const topCoord = ChamadoModel.formatLocationText(this.coordenadaReparo);
        if (topCoord && topCoord !== 'Sem coordenadas') {
            list.push(topCoord);
        }
        const pts = this.pontosDetalhados;
        if (pts && pts.length > 0) {
            pts.forEach(p => {
                if (p.coordenadaFinal && p.coordenadaFinal !== 'Sem coordenadas' && !list.includes(p.coordenadaFinal)) {
                    list.push(p.coordenadaFinal);
                }
            });
        }
        return list.length > 0 ? list.join(' | ') : (topCoord || '');
    }

    /**
     * Retorna a lista de sessões de execução (Praça Pública) formatadas para exportação legível
     */
    get sessoesFormatted() {
        if (!this.sessoesList || this.sessoesList.length === 0) return '';
        return this.sessoesList.map(s => {
            const parts = [];
            parts.push(`Sessão #${s.numero}`);
            if (s.tecnico) parts.push(`Técnico: ${s.tecnico}`);
            if (s.status) parts.push(`Status: ${s.status}`);
            if (s.inicioStr) parts.push(`Início: ${s.inicioStr}`);
            if (s.fimStr) parts.push(`Fim: ${s.fimStr}`);
            if (s.duracao_minutos) parts.push(`Duração: ${s.duracao_minutos} min`);
            if (s.qtd_eletricistas) parts.push(`Eletricistas: ${s.qtd_eletricistas}`);
            if (s.materiais && s.materiais.length > 0) {
                const matParsed = ChamadoModel.parseMaterialsList(s.materiais);
                if (matParsed.length > 0) parts.push(`Materiais: ${matParsed.join(', ')}`);
            }
            return parts.join(' - ');
        }).join(' | ');
    }

    /**
     * Helper to safely format any location text/object (including PostGIS Point objects) into a string
     */
    static formatLocationText(val) {
        if (val === null || val === undefined) return '';
        if (typeof val === 'object') {
            if (val.coordinates && Array.isArray(val.coordinates) && val.coordinates.length >= 2) {
                return `${val.coordinates[1]}, ${val.coordinates[0]}`;
            }
            try {
                return JSON.stringify(val);
            } catch (e) {
                return '';
            }
        }
        return String(val).replace(/^"|"$/g, '').trim();
    }

    /**
     * Algoritmo de emparelhamento inteligente de pontos entre abertura (iniList) e finalização (finList).
     * Associa pontos por Plaqueta (identificador único), Coordenadas/Proximidade Geográfica, Endereço ou Fallback de Posição.
     */
    static alignPoints(iniList = [], finList = []) {
        const paired = [];
        const usedFinIndices = new Set();

        const getPlq = (p) => {
            if (!p) return '';
            const raw = ChamadoModel.formatLocationText(p.plaqueta || p.plaqueta_inicial || p.plaqueta_final || '').trim().toUpperCase();
            if (!raw || raw === 'NÃO INFORMADA' || raw === 'NAO INFORMADA' || raw === '---' || raw === 'NULL') return '';
            return raw;
        };

        const getCoord = (p) => {
            if (!p) return null;
            const cStr = p.coordenada || p.coordenada_inicial || p.coordenada_reparo || (p.lat && p.lng ? `${p.lat}, ${p.lng}` : '');
            return ChamadoModel.parseLatLng(cStr);
        };

        const getAddr = (p) => {
            if (!p) return '';
            const raw = ChamadoModel.formatLocationText(p.endereco || p.local || '').trim().toLowerCase();
            return ChamadoModel.isRealAddress(raw) ? raw : '';
        };

        // Passo 1: Emparelhamento por Plaqueta (correspondência exata)
        for (let i = 0; i < iniList.length; i++) {
            const pIni = iniList[i];
            const plqIni = getPlq(pIni);

            let bestFinIdx = -1;
            if (plqIni) {
                for (let j = 0; j < finList.length; j++) {
                    if (usedFinIndices.has(j)) continue;
                    if (getPlq(finList[j]) === plqIni) {
                        bestFinIdx = j;
                        break;
                    }
                }
            }

            if (bestFinIdx !== -1) {
                usedFinIndices.add(bestFinIdx);
                paired.push({ ini: pIni, fin: finList[bestFinIdx], iniIdx: i, finIdx: bestFinIdx });
            } else {
                paired.push({ ini: pIni, fin: null, iniIdx: i, finIdx: -1 });
            }
        }

        // Passo 2: Emparelhamento por Proximidade Geográfica (Coordenadas) para pontos não pareados
        for (let k = 0; k < paired.length; k++) {
            if (paired[k].fin !== null) continue;
            const cIni = getCoord(paired[k].ini);
            if (!cIni) continue;

            let minDist = Infinity;
            let bestFinIdx = -1;
            for (let j = 0; j < finList.length; j++) {
                if (usedFinIndices.has(j)) continue;
                const cFin = getCoord(finList[j]);
                if (!cFin) continue;
                const dist = ChamadoModel.calcularDistanciaMetros(`${cIni.lat},${cIni.lng}`, `${cFin.lat},${cFin.lng}`);
                if (dist !== null && !isNaN(dist) && dist < minDist) {
                    minDist = dist;
                    bestFinIdx = j;
                }
            }

            if (bestFinIdx !== -1) {
                usedFinIndices.add(bestFinIdx);
                paired[k].fin = finList[bestFinIdx];
                paired[k].finIdx = bestFinIdx;
            }
        }

        // Passo 3: Emparelhamento por Similaridade de Endereço
        for (let k = 0; k < paired.length; k++) {
            if (paired[k].fin !== null) continue;
            const addrIni = getAddr(paired[k].ini);
            if (!addrIni) continue;

            for (let j = 0; j < finList.length; j++) {
                if (usedFinIndices.has(j)) continue;
                const addrFin = getAddr(finList[j]);
                if (addrFin && (addrIni.includes(addrFin) || addrFin.includes(addrIni))) {
                    usedFinIndices.add(j);
                    paired[k].fin = finList[j];
                    paired[k].finIdx = j;
                    break;
                }
            }
        }

        // Passo 4: Fallback de Posição para pontos iniciais remanescentes
        for (let k = 0; k < paired.length; k++) {
            if (paired[k].fin !== null) continue;
            for (let j = 0; j < finList.length; j++) {
                if (!usedFinIndices.has(j)) {
                    usedFinIndices.add(j);
                    paired[k].fin = finList[j];
                    paired[k].finIdx = j;
                    break;
                }
            }
        }

        // Passo 5: Anexar quaisquer pontos finais extras que não tinham correspondência inicial
        for (let j = 0; j < finList.length; j++) {
            if (!usedFinIndices.has(j)) {
                usedFinIndices.add(j);
                paired.push({ ini: null, fin: finList[j], iniIdx: -1, finIdx: j });
            }
        }

        return paired;
    }

    /**
     * Helper to validate if a location field is valid (not empty, null, or '[---]')
     */
    static isValidLocationText(val) {
        if (val === null || val === undefined) return false;
        const formatted = ChamadoModel.formatLocationText(val);
        if (!formatted || formatted === '[---]' || formatted === '---' || formatted === 'null' || formatted === 'undefined') return false;
        const lower = formatted.toLowerCase().replace(/^[📍📡\s]+/, '').trim();
        if (lower.includes('buscando...') || lower.includes('buscando…') || lower === 'buscando') return false;
        return formatted.length > 0;
    }

    /**
     * Helper to validate if a string is a real human-readable address (and not empty, placeholder, or coordinate string)
     */
    static isRealAddress(val) {
        if (val === null || val === undefined) return false;
        const str = ChamadoModel.formatLocationText(val).trim();
        if (!str || str === '[---]' || str === '---' || str === 'null' || str === 'undefined') return false;
        const lower = str.toLowerCase().replace(/^[📍📡\s]+/, '').trim();
        if (lower.includes('buscando...') || lower.includes('buscando…') || lower === 'buscando') return false;
        if (lower === 'não informado' || lower === 'nao informado' || lower === 'endereço não informado' || lower === 'endereco nao informado') return false;
        if (lower.startsWith('coord:') || lower.startsWith('coordenada:') || lower.startsWith('coord ')) return false;
        if (/^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(str)) return false;
        return true;
    }

    /**
     * Returns location points using strictly opening/initial data (Endereço Abertura -> Plaqueta Inicial -> Coordenada Inicial)
     */
    get addressPointsIniciais() {
        try {
            const list = this.pontosDetalhados;
            if (list && list.length > 0) {
                const formatted = list.map(p => {
                    const parts = [];
                    const rawEnd = p.enderecoInicial || (ChamadoModel.isValidLocationText(this.endereco) ? ChamadoModel.formatLocationText(this.endereco) : null);
                    const end = (rawEnd && ChamadoModel.isValidLocationText(rawEnd)) ? rawEnd : null;
                    const plq = p.plaquetaInicial || this.plaquetaInicial;
                    const coord = p.coordenadaInicial || this.coordenadaInicial || this.coordenada;
                    if (end && end !== 'Endereço não informado' && end !== '---') parts.push(end);
                    if (plq && plq !== 'Não informada' && plq !== '---' && plq !== 'null') parts.push(`Plaqueta: ${plq}`);
                    if (coord && coord !== 'Sem coordenadas' && coord !== 'Não informada') {
                        const cClean = String(coord).replace(/^coord:\s*/i, '').trim();
                        parts.push(`Coord: ${cClean}`);
                    }
                    return parts.length > 0 ? parts.join(' | ') : null;
                }).filter(Boolean);

                if (formatted.length > 0) return formatted;
            }

            // Fallback 1: endereço direto em this.endereco
            if (ChamadoModel.isValidLocationText(this.endereco)) {
                const cleanAddress = ChamadoModel.formatLocationText(this.endereco);
                const lines = cleanAddress.split(/\r?\n/).map(l => l.trim()).filter(l => ChamadoModel.isValidLocationText(l));
                if (lines.length > 0) return lines;
            }

            // Fallback 2: praça
            if (this.pracaNome && ChamadoModel.isValidLocationText(this.pracaNome)) {
                return [ChamadoModel.formatLocationText(this.pracaNome)];
            }

            // Fallback 3: plaqueta ou coordenada no nível raiz da OS
            const rootParts = [];
            if (this.plaquetaInicial && this.plaquetaInicial !== 'Não informada' && this.plaquetaInicial !== '---' && this.plaquetaInicial !== 'null') {
                rootParts.push(`Plaqueta: ${this.plaquetaInicial}`);
            }
            const rootCoord = this.coordenadaInicial || this.coordenada;
            if (rootCoord && rootCoord !== 'Sem coordenadas' && rootCoord !== 'Não informada') {
                const cClean = String(rootCoord).replace(/^coord:\s*/i, '').trim();
                rootParts.push(`Coord: ${cClean}`);
            }
            if (rootParts.length > 0) {
                return [rootParts.join(' | ')];
            }

            return ['Ponto não informado'];
        } catch (err) {
            console.error('Erro ao processar addressPointsIniciais:', err);
            return ['Ponto não informado'];
        }
    }

    /**
     * Returns location points using strictly closing/finalization data (Endereço Final -> Plaqueta Final -> Coordenada Reparo)
     */
    get addressPointsFinais() {
        try {
            const list = this.pontosDetalhados;
            if (list && list.length > 0) {
                const formatted = list.map(p => {
                    const parts = [];
                    const rawEnd = p.enderecoFinal || (ChamadoModel.isValidLocationText(this.endereco) ? ChamadoModel.formatLocationText(this.endereco) : null);
                    const end = (rawEnd && ChamadoModel.isValidLocationText(rawEnd)) ? rawEnd : null;
                    const plq = p.plaquetaFinal || this.plaquetaFinal;
                    const coord = p.coordenadaFinal || this.coordenadaReparo;
                    if (end && end !== 'Endereço não informado' && end !== '---') parts.push(end);
                    if (plq && plq !== 'Não informada' && plq !== '---' && plq !== 'null') parts.push(`Plaqueta: ${plq}`);
                    if (coord && coord !== 'Sem coordenadas' && coord !== 'Não informada') {
                        const cClean = String(coord).replace(/^coord:\s*/i, '').trim();
                        parts.push(`Coord: ${cClean}`);
                    }
                    return parts.length > 0 ? parts.join(' | ') : null;
                }).filter(Boolean);

                if (formatted.length > 0) return formatted;
            }

            // Fallback 1: endereço direto em this.endereco
            if (ChamadoModel.isValidLocationText(this.endereco)) {
                const cleanAddress = ChamadoModel.formatLocationText(this.endereco);
                const lines = cleanAddress.split(/\r?\n/).map(l => l.trim()).filter(l => ChamadoModel.isValidLocationText(l));
                if (lines.length > 0) return lines;
            }

            // Fallback 2: praça
            if (this.pracaNome && ChamadoModel.isValidLocationText(this.pracaNome)) {
                return [ChamadoModel.formatLocationText(this.pracaNome)];
            }

            // Fallback 3: plaqueta final ou coordenada de reparo no nível raiz da OS
            const rootParts = [];
            const rPlq = this.plaquetaFinal || this.plaquetaInicial;
            if (rPlq && rPlq !== 'Não informada' && rPlq !== '---' && rPlq !== 'null') {
                rootParts.push(`Plaqueta: ${rPlq}`);
            }
            const rootCoord = this.coordenadaReparo || this.coordenadaInicial || this.coordenada;
            if (rootCoord && rootCoord !== 'Sem coordenadas' && rootCoord !== 'Não informada') {
                const cClean = String(rootCoord).replace(/^coord:\s*/i, '').trim();
                rootParts.push(`Coord: ${cClean}`);
            }
            if (rootParts.length > 0) {
                return [rootParts.join(' | ')];
            }

            return ['Ponto não informado'];
        } catch (err) {
            console.error('Erro ao processar addressPointsFinais:', err);
            return ['Ponto não informado'];
        }
    }

    /**
     * Returns location points with fallback hierarchy: Endereço -> Coordenada -> Plaqueta
     */
    get addressPoints() {
        try {
            const list = this.pontosDetalhados;
            if (list && list.length > 0) {
                const formatted = list.map(p => {
                    const parts = [];
                    const rawEnd = p.enderecoFinal || p.enderecoInicial || (ChamadoModel.isValidLocationText(this.endereco) ? ChamadoModel.formatLocationText(this.endereco) : null);
                    const end = (rawEnd && ChamadoModel.isValidLocationText(rawEnd)) ? rawEnd : null;
                    const plq = p.plaquetaFinal || p.plaquetaInicial || this.plaquetaFinal || this.plaquetaInicial;
                    const coord = p.coordenadaFinal || p.coordenadaInicial || this.coordenadaReparo || this.coordenadaInicial || this.coordenada;
                    if (end && end !== 'Endereço não informado' && end !== '---') parts.push(end);
                    if (plq && plq !== 'Não informada' && plq !== '---' && plq !== 'null') parts.push(`Plaqueta: ${plq}`);
                    if (coord && coord !== 'Sem coordenadas' && coord !== 'Não informada') {
                        const cClean = String(coord).replace(/^coord:\s*/i, '').trim();
                        parts.push(`Coord: ${cClean}`);
                    }
                    return parts.length > 0 ? parts.join(' | ') : null;
                }).filter(Boolean);

                if (formatted.length > 0) return formatted;
            }

            // Fallback 1: endereço direto em this.endereco
            if (ChamadoModel.isValidLocationText(this.endereco)) {
                const cleanAddress = ChamadoModel.formatLocationText(this.endereco);
                const lines = cleanAddress.split(/\r?\n/).map(l => l.trim()).filter(l => ChamadoModel.isValidLocationText(l));
                if (lines.length > 0) return lines;
            }

            // Fallback 2: praça
            if (this.pracaNome && ChamadoModel.isValidLocationText(this.pracaNome)) {
                return [ChamadoModel.formatLocationText(this.pracaNome)];
            }

            // Fallback 3: plaqueta ou coordenada no nível raiz da OS
            const rootParts = [];
            const rootPlq = this.plaquetaFinal || this.plaquetaInicial;
            if (rootPlq && rootPlq !== 'Não informada' && rootPlq !== '---' && rootPlq !== 'null') {
                rootParts.push(`Plaqueta: ${rootPlq}`);
            }
            const rootCoord = this.coordenadaReparo || this.coordenadaInicial || this.coordenada;
            if (rootCoord && rootCoord !== 'Sem coordenadas' && rootCoord !== 'Não informada') {
                const cClean = String(rootCoord).replace(/^coord:\s*/i, '').trim();
                rootParts.push(`Coord: ${cClean}`);
            }
            if (rootParts.length > 0) {
                return [rootParts.join(' | ')];
            }

            return ['Ponto não informado'];
        } catch (err) {
            console.error('Erro ao processar addressPoints:', err);
            return ['Ponto não informado'];
        }
    }

    /**
     * Normaliza uma string de problema para sua categoria canônica
     */
    static obterCategoriaProblema(texto) {
        if (!texto) return '';
        const t = ChamadoModel.formatLocationText(texto).trim().toLowerCase();
        if (!t) return '';

        if (t.includes('outro')) {
            return 'OUTROS';
        }

        if (t.includes('queimada') || t.includes('apagada') || t.includes('sem luz')) {
            return 'LAMPADA_APAGADA';
        }

        if (t.includes('intermitente')) {
            return 'INTERMITENTE';
        }

        if (t.includes('acesa')) {
            return 'ACESA_DIA';
        }

        if (t.includes('braco') || t.includes('braço')) {
            return 'BRACO_QUEBRADO';
        }

        return t;
    }

    /**
     * Static Factory method to build ChamadoModel instance from Supabase row
     */
    static fromRow(row) {
        return new ChamadoModel(row);
    }

    /**
     * Calcula distância em metros entre duas coordenadas via fórmula de Haversine
     */
    static calcularDistanciaMetros(coord1, coord2) {
        const c1 = ChamadoModel.parseLatLng(coord1);
        const c2 = ChamadoModel.parseLatLng(coord2);
        if (!c1 || !c2) return null;

        const R = 6371000;
        const dLat = (c2.lat - c1.lat) * Math.PI / 180;
        const dLng = (c2.lng - c1.lng) * Math.PI / 180;
        const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
                  Math.cos(c1.lat * Math.PI / 180) * Math.cos(c2.lat * Math.PI / 180) *
                  Math.sin(dLng / 2) * Math.sin(dLng / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        return R * c;
    }

    static parseLatLng(str) {
        if (!str) return null;
        if (typeof str === 'object' && str !== null) {
            if (str.lat !== undefined && str.lng !== undefined) {
                const lat = parseFloat(str.lat);
                const lng = parseFloat(str.lng);
                if (!isNaN(lat) && !isNaN(lng)) {
                    if (Math.abs(lat) > 35 && Math.abs(lng) < 35) {
                        return { lat: lng, lng: lat };
                    }
                    return { lat, lng };
                }
            }
            if (str.coordinates && Array.isArray(str.coordinates) && str.coordinates.length >= 2) {
                const p1 = parseFloat(str.coordinates[0]);
                const p2 = parseFloat(str.coordinates[1]);
                if (!isNaN(p1) && !isNaN(p2)) {
                    if (Math.abs(p1) > 35 && Math.abs(p2) < 35) {
                        return { lat: p2, lng: p1 };
                    }
                    return { lat: p1, lng: p2 };
                }
            }
        }

        const clean = ChamadoModel.formatLocationText(str);
        if (!clean || clean === '[---]' || clean === '---' || clean === 'null') return null;

        if (/POINT\s*\(([^)]+)\)/i.test(clean)) {
            const matches = clean.match(/POINT\s*\(([^)]+)\)/i);
            if (matches && matches[1]) {
                const parts = matches[1].trim().split(/\s+/);
                if (parts.length >= 2) {
                    const p1 = parseFloat(parts[0]);
                    const p2 = parseFloat(parts[1]);
                    if (!isNaN(p1) && !isNaN(p2)) {
                        if (Math.abs(p1) > 35 && Math.abs(p2) < 35) {
                            return { lat: p2, lng: p1 };
                        }
                        return { lat: p1, lng: p2 };
                    }
                }
            }
        }

        const parts = clean.split(',').map(s => parseFloat(s.trim()));
        if (parts.length >= 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
            const p1 = parts[0];
            const p2 = parts[1];
            if (Math.abs(p1) > 35 && Math.abs(p2) < 35) {
                return { lat: p2, lng: p1 };
            }
            return { lat: p1, lng: p2 };
        }
        return null;
    }


    /**
     * Formata qualquer representação de coordenada em par lat/lng limpo e legível
     */
    static formatCoordPair(coord) {
        const pt = ChamadoModel.parseLatLng(coord);
        if (!pt) {
            return { lat: '--', lng: '--', formatted: 'Não informada' };
        }
        const latStr = pt.lat.toFixed(6);
        const lngStr = pt.lng.toFixed(6);
        return {
            lat: latStr,
            lng: lngStr,
            formatted: `${latStr}, ${lngStr}`
        };
    }

    /**
     * Extrai e formata a lista de materiais em formato limpo
     * @param {Array|string|Object} val - Dados brutos de materiais
     * @returns {Array<string>} Lista de nomes/quantidades de materiais formatados
     */
    static parseMaterialsList(val) {
        if (!val) return [];
        let list = [];

        if (typeof val === 'string') {
            try {
                const parsed = JSON.parse(val);
                list = Array.isArray(parsed) ? parsed : [parsed];
            } catch(e) {
                if (val.includes(',') || val.includes(';')) {
                    list = val.split(/[,;]/).map(s => s.trim()).filter(Boolean);
                } else if (val.trim()) {
                    list = [val.trim()];
                }
            }
        } else if (Array.isArray(val)) {
            list = val;
        } else if (typeof val === 'object') {
            list = [val];
        }

        return list.map(item => {
            if (typeof item === 'string') return item.trim();
            if (item && typeof item === 'object') {
                const nome = item.nome || item.material || item.descricao || item.item || item.label || 'Material';
                const qtd = item.qtd || item.quantidade || item.qtd_utilizada || item.quantidade_utilizada;
                const un = item.unidade || item.un;
                if (qtd) {
                    return `${nome} (${qtd}${un ? ' ' + un : 'x'})`;
                }
                return nome;
            }
            return String(item);
        }).filter(Boolean);
    }

    /**
     * Extrai e sanitiza a lista de fotos/evidências para um fechamento específico
     * @param {Object} f - Objeto do fechamento (de fechamentosList)
     * @returns {Array<{url: string, titulo: string}>} Lista de objetos com url e titulo
     */
    static parseClosurePhotos(f) {
        if (!f) return [];
        const fechNum = f.numero || f.numero_fechamento || 1;
        const list = [];
        const seenUrls = new Set();

        const addPhoto = (rawUrl, defaultTitle) => {
            if (!rawUrl || typeof rawUrl !== 'string') return;
            const url = rawUrl.trim();
            if (!url || url.length < 5 || url === '#' || url.toLowerCase() === 'null') return;
            if (seenUrls.has(url)) return;
            seenUrls.add(url);
            const urlOtimizada = ChamadoModel.otimizarUrlCloudinary(url, { width: 1200, quality: 'auto' });
            const thumbUrl = ChamadoModel.otimizarUrlCloudinary(url, { width: 350, quality: 'auto' });
            list.push({
                url: urlOtimizada,
                thumbnailUrl: thumbUrl,
                urlOriginal: url,
                titulo: defaultTitle || `Foto Fechamento #${fechNum}`
            });
        };

        const processItem = (item, defaultPtIdx) => {
            if (!item) return;

            if (typeof item === 'string') {
                const trimmed = item.trim();
                if (trimmed.startsWith('http') || trimmed.startsWith('data:')) {
                    addPhoto(trimmed, `Fechamento #${fechNum} (Foto ${defaultPtIdx + 1})`);
                } else {
                    try {
                        const parsed = JSON.parse(trimmed);
                        processItem(parsed, defaultPtIdx);
                    } catch(e) {
                        if (trimmed.includes(',') || trimmed.includes(';') || trimmed.includes('\n')) {
                            trimmed.split(/[,;\n]/).forEach((subUrl, subIdx) => {
                                if (subUrl.trim()) addPhoto(subUrl.trim(), `Fechamento #${fechNum} (Foto ${subIdx + 1})`);
                            });
                        }
                    }
                }
                return;
            }

            if (Array.isArray(item)) {
                item.forEach((sub, subIdx) => processItem(sub, subIdx));
                return;
            }

            if (typeof item === 'object' && item !== null) {
                const ptNum = item.ponto || item.pontoIndex || (defaultPtIdx + 1);

                // 1. Dicionário evidencias / fotosEstagios (pode ser objeto ou JSON string)
                let ev = item.evidencias || item.fotosEstagios || item.estagios;
                if (typeof ev === 'string') {
                    try { ev = JSON.parse(ev); } catch(e) {}
                }
                if (typeof ev === 'object' && ev !== null) {
                    for (const estagio in ev) {
                        const urlEv = typeof ev[estagio] === 'string' ? ev[estagio] : (ev[estagio]?.url || ev[estagio]?.link || ev[estagio]?.foto);
                        if (urlEv) {
                            addPhoto(urlEv, `Ponto #${ptNum} (${estagio})`);
                        }
                    }
                }

                // 2. Propriedades diretas de foto / url / link / foto_url / foto_entrada / foto_saida
                ['foto', 'url', 'link', 'foto_url', 'url_foto', 'imagem', 'foto_entrada', 'foto_saida'].forEach(prop => {
                    if (item[prop] && typeof item[prop] === 'string') {
                        const title = item.titulo || item.estagio || (prop === 'foto_entrada' ? `Ponto #${ptNum} (Foto Entrada)` : prop === 'foto_saida' ? `Ponto #${ptNum} (Foto Saída)` : `Ponto #${ptNum} (Evidência)`);
                        addPhoto(item[prop], title);
                    }
                });

                // 3. Sub-arrays de fotos dentro do item
                ['fotos', 'evidencias_lista', 'fotosList', 'fotos_complementares'].forEach(prop => {
                    if (item[prop]) {
                        processItem(item[prop], defaultPtIdx);
                    }
                });
            }
        };

        // Coleta de todas as fontes possíveis no objeto do fechamento f
        const sources = [
            f.fotos,
            f.pontos,
            f.evidencias,
            f.fotos_evidencias,
            f.fotos_complementares,
            f.foto,
            f.foto_url,
            f.url_foto,
            f.foto_entrada,
            f.foto_saida,
            f.rawRow?.fotos,
            f.rawRow?.pontos,
            f.rawRow?.evidencias,
            f.rawRow?.fotos_complementares
        ];

        sources.forEach(src => {
            if (!src) return;
            let data = src;
            if (typeof data === 'string') {
                const trimmed = data.trim();
                if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
                    try { data = JSON.parse(trimmed); } catch(e) {}
                }
                if (typeof data === 'string') {
                    if (trimmed.includes(',') || trimmed.includes(';') || trimmed.includes('\n')) {
                        data = trimmed.split(/[,;\n]/).map(s => s.trim()).filter(Boolean);
                    } else {
                        data = [trimmed];
                    }
                }
            }

            if (Array.isArray(data)) {
                data.forEach((item, idx) => processItem(item, idx));
            } else if (data && typeof data === 'object') {
                processItem(data, 0);
            }
        });

        return list;
    }

    get isPostePlaquetaDivergente() {
        if (this.isDireto || this.isPraca) return false;
        
        // Verifica se algum ponto final possui poste com plaqueta vinculada diferente da digitada
        const pts = this.pontosDetalhados;
        if (pts && pts.length > 0) {
            for (const p of pts) {
                if (p.conflitoPlaquetaPoste === true) return true;
                const postePlaq = String(p.postePlaquetaVinculada || p.poste_plaqueta_vinculada || '').trim().toUpperCase();
                const plaqDigitada = String(p.plaquetaFinal || p.plaqueta || '').trim().toUpperCase();
                if (postePlaq && plaqDigitada && postePlaq !== plaqDigitada) {
                    return true;
                }
            }
        }

        // Verifica na lista bruta de pontos_final caso disponível
        const rawPts = (this.rawPontosFinal && Array.isArray(this.rawPontosFinal)) ? this.rawPontosFinal : [];
        for (const p of rawPts) {
            if (p && p.conflito_plaqueta_poste === true) return true;
            const postePlaq = String(p.poste_plaqueta_vinculada || '').trim().toUpperCase();
            const plaqDigitada = String(p.plaqueta || '').trim().toUpperCase();
            if (postePlaq && plaqDigitada && postePlaq !== plaqDigitada) {
                return true;
            }
        }

        if (this.audit && this.audit.conflito_plaqueta_poste !== undefined && this.audit.conflito_plaqueta_poste !== null) {
            return Boolean(this.audit.conflito_plaqueta_poste);
        }

        return false;
    }

    /**
     * Tabela centralizada de regras e descrições de auditoria (fonte única de verdade)
     */
    static AUDIT_RULES = [
        {
            key: 'problemaDivergente',
            label: 'Problema Divergente',
            headerText1: 'Problema',
            headerText2: 'Divergente?',
            modelProperty: 'isProblemaDivergente',
            explicacao: 'O problema cadastrado na abertura difere do identificado na finalização, ou o problema é "Outros" (exigindo verificação manual).'
        },
        {
            key: 'plaquetaDivergente',
            label: 'Plaqueta Divergente',
            headerText1: 'Plaqueta',
            headerText2: 'Divergente?',
            modelProperty: 'isPlaquetaDivergente',
            explicacao: 'A plaqueta cadastrada na abertura do protocolo é diferente da plaqueta informada na finalização.'
        },
        {
            key: 'quantidadeDivergente',
            label: 'Qtd. Divergente',
            headerText1: 'Quantidade',
            headerText2: 'Divergente?',
            modelProperty: 'isQuantidadeDivergente',
            explicacao: 'A quantidade de pontos da abertura do protocolo é diferente da quantidade de finalização.'
        },
        {
            key: 'distanciaAcima100m',
            label: 'Distância > 100m',
            headerText1: 'Distância',
            headerText2: 'acima 100m?',
            modelProperty: 'isDistanciaAcima100m',
            explicacao: 'A coordenada de abertura da ordem de serviço tem uma distância superior a 100m da coordenada do serviço realizado.'
        },
        {
            key: 'outraPlaquetaProxima',
            label: 'Plaqueta Próxima',
            headerText1: 'Outra plaqueta',
            headerText2: 'próxima?',
            modelProperty: 'isOutraPlaquetaProxima',
            explicacao: 'Uma nova plaqueta é cadastrada no banco de dados, e existe outra plaqueta cadastrada em menos de 20m.'
        },
        {
            key: 'plaquetaProblematica',
            label: 'Plaqueta Problemática',
            headerText1: 'Plaqueta',
            headerText2: 'Problemática?',
            modelProperty: 'isPlaquetaProblematica',
            explicacao: 'A plaqueta está duplicada na base de dados.'
        },
        {
            key: 'anexoPlaquetaDivergente',
            label: 'Anexo Plaqueta Div.',
            headerText1: 'Anexo Plaqueta',
            headerText2: 'Divergente?',
            modelProperty: 'isPrecisaAnexarFoto',
            explicacao: 'A imagem anexa da plaqueta tem um texto divergente da plaqueta informada na finalização.'
        },
        {
            key: 'anexoFaltante',
            label: 'Anexo Faltante',
            headerText1: 'Anexo',
            headerText2: 'Faltante?',
            modelProperty: 'isAnexoFaltante',
            explicacao: 'Algum dos 3 anexos não foram enviados.'
        },
        {
            key: 'materialDivergente',
            label: 'Material Divergente',
            headerText1: 'Material',
            headerText2: 'Divergente?',
            modelProperty: 'isMaterialDivergente',
            explicacao: 'Material estranho (fora da whitelist viária), quantidade de itens excedendo o limite por ponto, refletor em OS viária ou serviços viários em praça.'
        },
        {
            key: 'problemaExterno',
            label: 'Problema Externo',
            headerText1: 'Problema',
            headerText2: 'Externo?',
            modelProperty: 'isProblemaExterno',
            explicacao: 'O problema selecionado pela empresa prestadora de serviço necessita de intervenção da CPFL.'
        },
        {
            key: 'reincidencia30d',
            label: 'Reincidência / Garantia?',
            headerText1: 'Reincidência',
            headerText2: 'Garantia?',
            modelProperty: 'isReincidencia30d',
            explicacao: 'Algum componente com garantia configurada no catálogo foi trocado novamente na mesma plaqueta (OS Viária) dentro do prazo de garantia.'
        },
        {
            key: 'postePlaquetaDivergente',
            label: 'Poste/Plaqueta Div.',
            headerText1: 'Poste/Plaqueta',
            headerText2: 'Divergente?',
            modelProperty: 'isPostePlaquetaDivergente',
            explicacao: 'O operador selecionou no mapa um poste da base aérea previamente vinculado à Plaqueta A, porém digitou a Plaqueta B na finalização.'
        },
        {
            key: 'osRejeitada',
            label: 'OS Rejeitada?',
            headerText1: 'OS',
            headerText2: 'Rejeitada?',
            modelProperty: 'isRejeitada',
            explicacao: 'A Ordem de Serviço foi rejeitada/recusada e necessita de avaliação da auditoria.'
        },
        {
            key: 'sessaoAcima6h',
            label: 'Sessão > 6h?',
            headerText1: 'Sessão',
            headerText2: '> 6h?',
            modelProperty: 'isSessaoAcima6h',
            explicacao: 'Exclusivo para OS de Praça: aponta SIM quando houver alguma sessão de trabalho com duração superior a 6 horas (360 minutos).'
        }
    ];
}

window.ChamadoModel = ChamadoModel;
})();

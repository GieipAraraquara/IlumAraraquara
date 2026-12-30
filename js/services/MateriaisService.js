/**
 * Serviço de Gerenciamento do Catálogo de Materiais do Contrato (materiais_contrato)
 * Compatível com Supabase, importação/exportação CSV e invalidação imediata de cache
 * para sincronização com Finalizar.html, Auditoria.html, Medicao.html e Relatorio.html.
 */
class MateriaisService {
    constructor() {
        this.tableName = 'materiais_contrato';
        this.cache = null;
        this.storageKey = 'sistema_os_materiais_admin_cache';
        this.columnMap = {
            id: 'id',
            marca: 'Marca',
            descricao: 'Material/Serviço',
            unidade: 'Unidade de Medida',
            valor_unitario: 'valor_unitario',
            valor_unitario_bdi: 'valor_unitario_bdi',
            garantia_dias: 'garantia_dias'
        };
        this.hasPriceColumns = {
            valor_unitario: true,
            valor_unitario_bdi: true
        };
        this.hasGarantiaColumn = true;
        this.unidadesPadrao = ['UN', 'M', 'H', 'm²', 'm³', 'CJ', 'JG', 'KG', 'PÇ', 'L', 'CX', 'RL'];
    }

    getClient() {
        return window.supabaseClient || (window.supabase ? window.supabase : null);
    }

    normalizarTexto(str) {
        if (!str) return '';
        return String(str)
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .trim();
    }

    parsearNumeroBR(valor) {
        if (valor === null || valor === undefined || valor === '') return 0;
        if (typeof valor === 'number') return isNaN(valor) ? 0 : valor;
        let str = String(valor).trim().replace(/^R\$\s*/i, '').replace(/\s+/g, '');
        if (!str) return 0;
        // Se contém vírgula e ponto (ex: 1.234,56), remove ponto de milhar e troca vírgula por ponto
        if (str.includes(',') && str.includes('.')) {
            if (str.lastIndexOf(',') > str.lastIndexOf('.')) {
                str = str.replace(/\./g, '').replace(',', '.');
            } else {
                str = str.replace(/,/g, '');
            }
        } else if (str.includes(',')) {
            str = str.replace(',', '.');
        }
        const num = parseFloat(str);
        return isNaN(num) ? 0 : Math.round(num * 100) / 100;
    }

    formatarMoeda(valor) {
        const num = Number(valor) || 0;
        return num.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    }

    parsearGarantiaDias(valor) {
        if (valor === null || valor === undefined || valor === '') return null;
        if (typeof valor === 'number') {
            if (!Number.isFinite(valor)) return null;
            const n = Math.floor(valor);
            return n > 0 ? n : null;
        }
        const str = String(valor).trim();
        if (!str) return null;
        const lower = str.toLowerCase();
        if (['sem garantia', '-', '—', 'nenhuma', 'n/a'].includes(lower)) return null;

        const matchAnos = str.match(/^(\d+(?:[.,]\d+)?)\s*anos?$/i);
        if (matchAnos) {
            const num = parseFloat(matchAnos[1].replace(',', '.'));
            const dias = Math.round(num * 365);
            return Number.isFinite(dias) && dias > 0 ? dias : null;
        }

        const matchMeses = str.match(/^(\d+(?:[.,]\d+)?)\s*(?:m[eê]s|meses|m)$/i);
        if (matchMeses) {
            const num = parseFloat(matchMeses[1].replace(',', '.'));
            const dias = Math.round(num * 30);
            return Number.isFinite(dias) && dias > 0 ? dias : null;
        }

        const matchDias = str.match(/^(\d+)\s*(?:dias?|d)?$/i);
        if (matchDias) {
            const n = parseInt(matchDias[1], 10);
            return Number.isFinite(n) && n > 0 ? n : null;
        }

        if (/^\d+/.test(str)) {
            const fallback = parseInt(str, 10);
            return Number.isFinite(fallback) && fallback > 0 ? fallback : null;
        }
        return null;
    }

    formatarGarantia(dias) {
        if (!dias || Number(dias) <= 0) return 'Sem garantia';
        const d = Math.floor(Number(dias));
        if (!Number.isFinite(d) || d <= 0) return 'Sem garantia';
        if (d % 365 === 0) {
            const anos = d / 365;
            return `${anos} ${anos === 1 ? 'ano' : 'anos'} (${d}d)`;
        }
        if (d >= 60 && d % 30 === 0) {
            const meses = d / 30;
            return `${meses} meses (${d}d)`;
        }
        return `${d} ${d === 1 ? 'dia' : 'dias'}`;
    }

    formatarExibicaoFinalizar(marca, descricao, unidade) {
        const m = (marca || '').trim();
        const d = (descricao || '').trim();
        const u = (unidade || '').trim();
        let valFinal = '';
        if (m && d && !d.toLowerCase().startsWith(m.toLowerCase())) {
            valFinal = `${m} - ${d}`;
        } else {
            valFinal = d || m;
        }
        if (u && !valFinal.includes('(')) {
            valFinal += ` (${u})`;
        }
        return valFinal.trim();
    }

    detectarColunas(sampleRow) {
        if (!sampleRow || typeof sampleRow !== 'object') return;
        const keys = Object.keys(sampleRow);

        const findKey = (candidates, fallback) => {
            for (const c of candidates) {
                if (keys.includes(c)) return c;
            }
            return fallback;
        };

        this.columnMap = {
            id: findKey(['id', 'ID', 'codigo_id'], 'id'),
            marca: findKey(['Marca', 'marca', 'Fabricante', 'fabricante'], 'Marca'),
            descricao: findKey(['Material/Serviço', 'Material', 'Serviço', 'material_servico', 'material/servico', 'descricao', 'nome', 'material', 'item'], 'Material/Serviço'),
            unidade: findKey(['Unidade de Medida', 'Unidade', 'unidade_de_medida', 'unidade', 'und', 'medida'], 'Unidade de Medida'),
            valor_unitario: findKey(['valor_unitario', 'ValorUnitario', 'valor_unit', 'Valor Unitário'], 'valor_unitario'),
            valor_unitario_bdi: findKey(['valor_unitario_bdi', 'ValorUnitarioBdi', 'valor_bdi', 'Valor Unitário BDI'], 'valor_unitario_bdi'),
            garantia_dias: findKey(['garantia_dias', 'Garantia (dias)', 'garantia', 'Garantia'], 'garantia_dias')
        };

        this.hasPriceColumns = {
            valor_unitario: keys.includes(this.columnMap.valor_unitario),
            valor_unitario_bdi: keys.includes(this.columnMap.valor_unitario_bdi)
        };
        this.hasGarantiaColumn = keys.includes(this.columnMap.garantia_dias);
    }

    normalizarLinha(row, idx = 0) {
        const idKey = this.columnMap.id;
        const id = row[idKey] !== undefined && row[idKey] !== null ? row[idKey] : (row.id ?? (idx + 1));
        const marca = String(row[this.columnMap.marca] ?? row['Marca'] ?? row.marca ?? row.fabricante ?? '').trim();
        const descricao = String(
            row[this.columnMap.descricao] ??
            row['Material/Serviço'] ??
            row['Material'] ??
            row.descricao ??
            row.nome ??
            row.material ??
            ''
        ).trim();
        const unidade = String(
            row[this.columnMap.unidade] ??
            row['Unidade de Medida'] ??
            row['Unidade'] ??
            row.unidade ??
            row.und ??
            ''
        ).trim();
        const valor_unitario = this.parsearNumeroBR(
            row[this.columnMap.valor_unitario] ?? row.valor_unitario ?? row.ValorUnitario ?? row.valor_unit ?? 0
        );
        const valor_unitario_bdi = this.parsearNumeroBR(
            row[this.columnMap.valor_unitario_bdi] ?? row.valor_unitario_bdi ?? row.ValorUnitarioBdi ?? row.valor_bdi ?? 0
        );
        const garantia_dias = this.parsearGarantiaDias(
            row[this.columnMap.garantia_dias] ?? row.garantia_dias ?? null
        );

        return {
            id,
            marca,
            descricao,
            unidade,
            valor_unitario,
            valor_unitario_bdi,
            garantia_dias,
            exibicao: this.formatarExibicaoFinalizar(marca, descricao, unidade),
            _raw: row
        };
    }

    montarPayloadBanco(item) {
        const payload = {};
        payload[this.columnMap.marca] = (item.marca || '').trim();
        payload[this.columnMap.descricao] = (item.descricao || '').trim();
        payload[this.columnMap.unidade] = (item.unidade || '').trim();

        if (this.hasPriceColumns.valor_unitario) {
            payload[this.columnMap.valor_unitario] = this.parsearNumeroBR(item.valor_unitario);
        }
        if (this.hasPriceColumns.valor_unitario_bdi) {
            payload[this.columnMap.valor_unitario_bdi] = this.parsearNumeroBR(item.valor_unitario_bdi);
        }
        if (this.hasGarantiaColumn && item.garantia_dias !== undefined) {
            payload[this.columnMap.garantia_dias] = this.parsearGarantiaDias(item.garantia_dias);
        }
        return payload;
    }

    invalidarCaches() {
        this.cache = null;
        try {
            sessionStorage.removeItem('cache_materiais_contrato_v1');
            localStorage.removeItem('os_cached_materiais');
            localStorage.removeItem('os_cached_materiais_raw');
            localStorage.removeItem(this.storageKey);
            localStorage.setItem('luz_materiais_version', Date.now().toString());
            if (typeof window !== 'undefined') {
                window.opcoesMateriaisContrato = null;
            }
        } catch (e) {
            console.warn('[MateriaisService] Erro ao limpar caches:', e);
        }
    }

    async listarMateriais(forceReload = false) {
        if (!forceReload && this.cache && this.cache.length > 0) {
            return this.cache;
        }

        const client = this.getClient();
        if (client) {
            try {
                const { data, error } = await client
                    .from(this.tableName)
                    .select('*');

                if (error) throw error;

                if (Array.isArray(data)) {
                    if (data.length > 0) {
                        this.detectarColunas(data[0]);
                    }
                    const normalizados = data.map((row, idx) => this.normalizarLinha(row, idx));
                    normalizados.sort((a, b) => a.exibicao.localeCompare(b.exibicao, 'pt-BR', { sensitivity: 'base' }));

                    this.cache = normalizados;
                    try {
                        localStorage.setItem(this.storageKey, JSON.stringify(normalizados));
                    } catch (e) {}
                    return normalizados;
                }
            } catch (err) {
                console.error('[MateriaisService] Erro ao buscar materiais_contrato no Supabase:', err);
                throw err;
            }
        }

        try {
            const salvo = localStorage.getItem(this.storageKey);
            if (salvo) {
                this.cache = JSON.parse(salvo);
                return this.cache;
            }
        } catch (e) {}

        this.cache = [];
        return this.cache;
    }

    async salvarMaterial(item) {
        if (!item || !item.descricao || !item.descricao.trim()) {
            throw new Error('A descrição do Material/Serviço é obrigatória.');
        }

        const client = this.getClient();
        if (!client) {
            throw new Error('Supabase Client indisponível. Verifique sua conexão.');
        }

        // Garante detecção prévia de colunas se ainda não carregou
        if (!this.cache) {
            try { await this.listarMateriais(false); } catch (e) {}
        }

        const payload = this.montarPayloadBanco(item);
        const idCol = this.columnMap.id;

        try {
            let res;
            if (item.id !== undefined && item.id !== null && String(item.id).trim() !== '') {
                res = await client
                    .from(this.tableName)
                    .update(payload)
                    .eq(idCol, item.id)
                    .select()
                    .single();
            } else {
                res = await client
                    .from(this.tableName)
                    .insert(payload)
                    .select()
                    .single();
            }

            if (res.error) throw res.error;

            this.invalidarCaches();
            await this.listarMateriais(true);
            return this.normalizarLinha(res.data);
        } catch (err) {
            console.error('[MateriaisService] Erro ao salvar material:', err);
            throw err;
        }
    }

    async excluirMaterial(id) {
        if (id === undefined || id === null || String(id).trim() === '') {
            throw new Error('ID do material inválido.');
        }

        const client = this.getClient();
        if (!client) throw new Error('Cliente Supabase não inicializado.');

        const idCol = this.columnMap.id;
        const { error } = await client
            .from(this.tableName)
            .delete()
            .eq(idCol, id);

        if (error) throw error;

        this.invalidarCaches();
        await this.listarMateriais(true);
        return true;
    }

    /**
     * Exporta a lista de materiais em formato CSV (UTF-8 com BOM, separador ';' compatível com Excel PT-BR)
     */
    exportarCSV(lista) {
        const itens = Array.isArray(lista) && lista.length > 0 ? lista : (this.cache || []);
        const cabecalho = ['Marca', 'Material/Serviço', 'Unidade de Medida', 'Valor Unitário', 'Valor Unitário c/ BDI', 'Garantia (dias)'];

        const escapar = (val) => {
            const s = String(val ?? '').replace(/"/g, '""');
            return (s.includes(';') || s.includes('"') || s.includes('\n')) ? `"${s}"` : s;
        };

        const formatarDecimalBR = (num) => {
            const n = Number(num) || 0;
            return n.toFixed(2).replace('.', ',');
        };

        const linhas = [cabecalho.join(';')];
        for (const it of itens) {
            const gDias = Number(it.garantia_dias) > 0 ? String(Math.floor(Number(it.garantia_dias))) : '';
            linhas.push([
                escapar(it.marca),
                escapar(it.descricao),
                escapar(it.unidade),
                formatarDecimalBR(it.valor_unitario),
                formatarDecimalBR(it.valor_unitario_bdi),
                gDias
            ].join(';'));
        }

        return '\uFEFF' + linhas.join('\r\n');
    }

    /**
     * Faz parse de um arquivo CSV (suporta ';' ou ',' e campos com aspas)
     */
    parsearCSV(textoCSV) {
        if (!textoCSV || typeof textoCSV !== 'string') return [];
        const limpo = textoCSV.replace(/^\uFEFF/, '').trim();
        if (!limpo) return [];

        const linhasRaw = [];
        let atual = '';
        let emAspas = false;

        for (let i = 0; i < limpo.length; i++) {
            const ch = limpo[i];
            const prox = limpo[i + 1];
            if (ch === '"') {
                if (emAspas && prox === '"') {
                    atual += '"';
                    i++;
                } else {
                    emAspas = !emAspas;
                }
            } else if ((ch === '\n' || ch === '\r') && !emAspas) {
                if (ch === '\r' && prox === '\n') i++;
                if (atual.trim() !== '') linhasRaw.push(atual);
                atual = '';
            } else {
                atual += ch;
            }
        }
        if (atual.trim() !== '') linhasRaw.push(atual);
        if (linhasRaw.length < 2) return [];

        const primeiraLinha = linhasRaw[0];
        const countSemi = (primeiraLinha.match(/;/g) || []).length;
        const countComma = (primeiraLinha.match(/,/g) || []).length;
        const sep = countSemi >= countComma ? ';' : ',';

        const splitLinha = (linha) => {
            const cols = [];
            let buf = '';
            let inside = false;
            for (let i = 0; i < linha.length; i++) {
                const c = linha[i];
                const n = linha[i + 1];
                if (c === '"') {
                    if (inside && n === '"') {
                        buf += '"';
                        i++;
                    } else {
                        inside = !inside;
                    }
                } else if (c === sep && !inside) {
                    cols.push(buf.trim());
                    buf = '';
                } else {
                    buf += c;
                }
            }
            cols.push(buf.trim());
            return cols;
        };

        const headers = splitLinha(linhasRaw[0]).map(h => this.normalizarTexto(h));

        const acharIndice = (termos) => {
            for (const t of termos) {
                const idx = headers.findIndex(h => h === t || h.includes(t));
                if (idx !== -1) return idx;
            }
            return -1;
        };

        const idxMarca = acharIndice(['marca', 'fabricante']);
        const idxDesc = acharIndice(['material/servico', 'material', 'servico', 'descricao', 'nome', 'item']);
        const idxUnid = acharIndice(['unidade de medida', 'unidade', 'und', 'unid']);
        const idxBdi = acharIndice(['bdi', 'valor unitario c/ bdi', 'valor_unitario_bdi', 'valor bdi']);
        // Valor unitário sem BDI (evita casar com a coluna de BDI)
        let idxUnit = headers.findIndex((h, i) => i !== idxBdi && (h === 'valor unitario' || h === 'valor_unitario' || h === 'valor unit' || h === 'preco' || (h.includes('valor') && !h.includes('bdi'))));
        const idxGarantia = acharIndice(['garantia (dias)', 'garantia_dias', 'prazo garantia', 'dias garantia', 'garantia']);

        const resultado = [];
        for (let r = 1; r < linhasRaw.length; r++) {
            const cols = splitLinha(linhasRaw[r]);
            const descricao = idxDesc >= 0 ? (cols[idxDesc] || '').trim() : (cols[1] || cols[0] || '').trim();
            if (!descricao) continue;

            const marca = idxMarca >= 0 ? (cols[idxMarca] || '').trim() : '';
            const unidade = idxUnid >= 0 ? (cols[idxUnid] || '').trim() : 'UN';
            const valor_unitario = idxUnit >= 0 ? this.parsearNumeroBR(cols[idxUnit]) : 0;
            const valor_unitario_bdi = idxBdi >= 0 ? this.parsearNumeroBR(cols[idxBdi]) : 0;
            const garantia_dias = idxGarantia >= 0 ? this.parsearGarantiaDias(cols[idxGarantia]) : undefined;

            resultado.push({
                marca,
                descricao,
                unidade: unidade || 'UN',
                valor_unitario,
                valor_unitario_bdi,
                garantia_dias
            });
        }

        return resultado;
    }

    /**
     * Importa uma lista de materiais para o Supabase
     * @param {Array} itensLista Itens parseados do CSV
     * @param {'mesclar'|'somente_novos'} modo 'mesclar' atualiza existentes e insere novos; 'somente_novos' ignora existentes
     */
    async importarLote(itensLista, modo = 'mesclar') {
        if (!Array.isArray(itensLista) || itensLista.length === 0) {
            throw new Error('Nenhum item válido encontrado para importação.');
        }

        const client = this.getClient();
        if (!client) throw new Error('Supabase Client indisponível.');

        const existentes = await this.listarMateriais(true);
        const mapaExistentes = new Map();
        for (const ex of existentes) {
            const chave = `${this.normalizarTexto(ex.marca)}||${this.normalizarTexto(ex.descricao)}`;
            mapaExistentes.set(chave, ex);
        }

        const paraInserir = [];
        const paraAtualizar = [];
        let ignorados = 0;

        for (const item of itensLista) {
            const chave = `${this.normalizarTexto(item.marca)}||${this.normalizarTexto(item.descricao)}`;
            const existente = mapaExistentes.get(chave);
            if (existente) {
                if (modo === 'mesclar') {
                    paraAtualizar.push({ id: existente.id, payload: this.montarPayloadBanco(item) });
                } else {
                    ignorados++;
                }
            } else {
                paraInserir.push(this.montarPayloadBanco(item));
                // Evita duplicação dentro do próprio CSV
                mapaExistentes.set(chave, { id: null });
            }
        }

        let inseridos = 0;
        let atualizados = 0;
        const erros = [];

        // Inserção em lotes de 50
        const BATCH_SIZE = 50;
        for (let i = 0; i < paraInserir.length; i += BATCH_SIZE) {
            const slice = paraInserir.slice(i, i + BATCH_SIZE);
            const { error } = await client.from(this.tableName).insert(slice);
            if (error) {
                erros.push(`Lote inserção ${i + 1}-${i + slice.length}: ${error.message}`);
            } else {
                inseridos += slice.length;
            }
        }

        // Atualizações individuais (por ID)
        const idCol = this.columnMap.id;
        for (const upd of paraAtualizar) {
            const { error } = await client
                .from(this.tableName)
                .update(upd.payload)
                .eq(idCol, upd.id);
            if (error) {
                erros.push(`Atualização ID ${upd.id}: ${error.message}`);
            } else {
                atualizados++;
            }
        }

        this.invalidarCaches();
        await this.listarMateriais(true);

        return { inseridos, atualizados, ignorados, erros };
    }

    /**
     * Limpa sufixos/prefixos de quantidade e unidade de um item material usado em OS
     * (string ou objeto { qtd, nome, ... }), preservando maiúsculas e acentos para exibição.
     */
    limparNomeMaterialUsado(rawItem) {
        if (rawItem === null || rawItem === undefined) return '';
        let texto = '';
        if (typeof rawItem === 'string') {
            texto = rawItem;
        } else if (typeof rawItem === 'object') {
            texto = rawItem.nome || rawItem.descricao || rawItem.material || rawItem.item || rawItem.nome_material || rawItem.material_nome || '';
        } else {
            texto = String(rawItem);
        }
        texto = String(texto || '').trim();
        if (!texto || texto === '[object Object]') return '';

        for (let i = 0; i < 6; i++) {
            const anterior = texto;
            texto = texto
                .replace(/\s*\((?:x\s*\d+|\d+\s*x?)\)\s*$/i, '')
                .replace(/\s*\((?:UN|UND|UNID|M|MT|H|HR|HRS|M2|M²|M3|M³|CJ|JG|KG|PÇ|PC|L|CX|RL)\)\s*$/i, '')
                .replace(/^\s*\d+\s*x\s+/i, '')
                .trim();
            if (texto === anterior) break;
        }
        return texto;
    }

    /**
     * Constrói índice em memória para resolução rápida de componentes e prazos de garantia.
     */
    construirIndiceGarantia(listaMateriais = null) {
        const itens = Array.isArray(listaMateriais) ? listaMateriais : (this.cache || []);
        const byExibicaoNorm = new Map();
        const byDescNorm = new Map();
        const marcasSet = new Set();
        let maxGarantiaDias = 0;

        for (const item of itens) {
            if (!item || typeof item !== 'object') continue;
            const marca = String(item.marca || '').trim();
            const marcaNorm = this.normalizarTexto(marca);
            const descRaw = String(item.descricao || '').trim();
            const descLimpa = this.limparNomeMaterialUsado(descRaw);
            const descNorm = this.normalizarTexto(descLimpa);
            if (!descNorm) continue;

            const garantiaDias = this.parsearGarantiaDias(item.garantia_dias) || 0;
            if (garantiaDias > maxGarantiaDias) maxGarantiaDias = garantiaDias;
            if (marcaNorm) marcasSet.add(marcaNorm);

            let descEntry = byDescNorm.get(descNorm);
            if (!descEntry) {
                descEntry = {
                    descricaoCanon: descLimpa,
                    descNorm,
                    garantiaMaxDias: garantiaDias,
                    porMarca: new Map()
                };
                byDescNorm.set(descNorm, descEntry);
            } else if (garantiaDias > descEntry.garantiaMaxDias) {
                descEntry.garantiaMaxDias = garantiaDias;
            }
            if (marcaNorm) {
                const prevMarcaGar = descEntry.porMarca.get(marcaNorm) || 0;
                if (garantiaDias > prevMarcaGar || !descEntry.porMarca.has(marcaNorm)) {
                    descEntry.porMarca.set(marcaNorm, Math.max(prevMarcaGar, garantiaDias));
                }
            }

            const upsertExib = (chave) => {
                if (!chave) return;
                const prev = byExibicaoNorm.get(chave);
                if (!prev || garantiaDias > prev.garantiaDias) {
                    byExibicaoNorm.set(chave, {
                        id: item.id,
                        marca,
                        marcaNorm,
                        descricao: descLimpa,
                        descNorm,
                        garantiaDias,
                        garantiaMaxDias: garantiaDias
                    });
                }
            };

            const exibRaw = item.exibicao || this.formatarExibicaoFinalizar(marca, descRaw, item.unidade);
            const exibNorm = this.normalizarTexto(this.limparNomeMaterialUsado(exibRaw));
            upsertExib(exibNorm);
            if (marcaNorm && descNorm) {
                upsertExib(`${marcaNorm} - ${descNorm}`);
            }
        }

        for (const entry of byExibicaoNorm.values()) {
            entry.garantiaMaxDias = byDescNorm.get(entry.descNorm)?.garantiaMaxDias || 0;
        }

        const marcasOrdenadas = Array.from(marcasSet).sort((a, b) => b.length - a.length);
        const descricoesOrdenadas = Array.from(byDescNorm.values()).sort((a, b) => b.descNorm.length - a.descNorm.length);

        return {
            byExibicaoNorm,
            byDescNorm,
            marcasOrdenadas,
            descricoesOrdenadas,
            maxGarantiaDias
        };
    }

    /**
     * Resolve um material usado na OS para sua descrição normalizada canônica (ignorando Marca),
     * retornando prazos de garantia exato (quando há match de marca) e máximo por descrição.
     */
    resolverComponenteMaterial(rawItem, indice) {
        if (!indice) return null;
        const limpo = this.limparNomeMaterialUsado(rawItem);
        const norm = this.normalizarTexto(limpo);
        if (!norm) return null;

        // Passo 1: Match exato em byExibicaoNorm
        const hit = indice.byExibicaoNorm?.get(norm);
        if (hit) {
            return {
                descNorm: hit.descNorm,
                descricaoCanon: hit.descricao,
                marcaNorm: hit.marcaNorm,
                garantiaDiasExata: hit.garantiaDias > 0 ? hit.garantiaDias : null,
                garantiaMaxDias: hit.garantiaMaxDias || 0,
                nomeOriginal: limpo,
                foraDoCatalogo: false
            };
        }

        // Passo 2: Match exato em byDescNorm
        const exactDesc = indice.byDescNorm?.get(norm);
        if (exactDesc) {
            return {
                descNorm: exactDesc.descNorm,
                descricaoCanon: exactDesc.descricaoCanon,
                marcaNorm: '',
                garantiaDiasExata: null,
                garantiaMaxDias: exactDesc.garantiaMaxDias || 0,
                nomeOriginal: limpo,
                foraDoCatalogo: false
            };
        }

        // Passo 3: Remoção segura de marca conhecida
        if (Array.isArray(indice.marcasOrdenadas)) {
            for (const m of indice.marcasOrdenadas) {
                if (norm.startsWith(m + ' - ')) {
                    const restante = norm.slice(m.length + 3).trim();
                    const entry = indice.byDescNorm?.get(restante);
                    if (entry) {
                        const gExata = entry.porMarca?.get(m) || 0;
                        return {
                            descNorm: entry.descNorm,
                            descricaoCanon: entry.descricaoCanon,
                            marcaNorm: m,
                            garantiaDiasExata: gExata > 0 ? gExata : null,
                            garantiaMaxDias: entry.garantiaMaxDias || 0,
                            nomeOriginal: limpo,
                            foraDoCatalogo: false
                        };
                    }
                }
            }
        }

        // Passo 3b: Prefixo antes do primeiro ' - ' não conhecido como marca cadastrada
        if (norm.includes(' - ')) {
            const idxSep = norm.indexOf(' - ');
            const prefixo = norm.slice(0, idxSep).trim();
            const sufixo = norm.slice(idxSep + 3).trim();
            const entry = indice.byDescNorm?.get(sufixo);
            if (entry) {
                const gExata = (prefixo && entry.porMarca) ? (entry.porMarca.get(prefixo) || 0) : 0;
                return {
                    descNorm: entry.descNorm,
                    descricaoCanon: entry.descricaoCanon,
                    marcaNorm: (prefixo && entry.porMarca?.has(prefixo)) ? prefixo : '',
                    garantiaDiasExata: gExata > 0 ? gExata : null,
                    garantiaMaxDias: entry.garantiaMaxDias || 0,
                    nomeOriginal: limpo,
                    foraDoCatalogo: false
                };
            }
        }

        // Passo 4: Fallback por inclusão de descrição (>= 10 caracteres)
        if (Array.isArray(indice.descricoesOrdenadas)) {
            for (const entry of indice.descricoesOrdenadas) {
                if (!entry.descNorm || entry.descNorm.length < 10) continue;
                const contemDesc = norm.includes(entry.descNorm);
                const descContemNorm = norm.length >= 10 && entry.descNorm.includes(norm);
                if (contemDesc || descContemNorm) {
                    let marcaMatch = '';
                    let gExata = null;
                    if (contemDesc && entry.porMarca && entry.porMarca.size > 0) {
                        const posDesc = norm.indexOf(entry.descNorm);
                        const antes = norm.slice(0, posDesc);
                        const marcasCandidatas = Array.from(entry.porMarca.entries())
                            .sort((a, b) => b[0].length - a[0].length);
                        for (const [m, gDias] of marcasCandidatas) {
                            if (m && antes.includes(`${m} - `)) {
                                marcaMatch = m;
                                gExata = gDias > 0 ? gDias : null;
                                break;
                            }
                        }
                    }
                    return {
                        descNorm: entry.descNorm,
                        descricaoCanon: entry.descricaoCanon,
                        marcaNorm: marcaMatch,
                        garantiaDiasExata: gExata,
                        garantiaMaxDias: entry.garantiaMaxDias || 0,
                        nomeOriginal: limpo,
                        foraDoCatalogo: false
                    };
                }
            }
        }

        // Passo 5: Fora do catálogo
        return {
            descNorm: norm,
            descricaoCanon: limpo,
            marcaNorm: '',
            garantiaDiasExata: 0,
            garantiaMaxDias: 0,
            nomeOriginal: limpo,
            foraDoCatalogo: true
        };
    }
}

if (typeof window !== 'undefined') {
    window.MateriaisService = new MateriaisService();
}

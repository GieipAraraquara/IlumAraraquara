# Auditoria de Design System — Sistema OS

- **Padrão de Referência:** Executive Precision (Opção A) — [DESIGN.md](DESIGN.md), [BOAS_PRATICAS_TABELAS_FILTROS.md](BOAS_PRATICAS_TABELAS_FILTROS.md) e [PADRAO_MODAIS_E_ZINDEX.md](PADRAO_MODAIS_E_ZINDEX.md)
- **Motor de Auditoria:** [scripts/audit-design.js](../scripts/audit-design.js)
- **Gerado em:** `2026-12-29T19:19:48.541Z`
- **Status do Plano:** **TODAS AS 4 ONDAS CONCLUÍDAS (Onda 1, Onda 2, Onda 3 e Onda 4)** — **`100/100`** (`36/36` arquivos pontuados em `100/100`, `0` achados)
- **Escopo varrido:** 37 arquivos (`16` HTMLs [`15` visuais + `1` redirect `index.html`] e `21` módulos JS de UI)

---

## 1. Evolução do Projeto (Baseline → Pós-Onda 1 → Pós-Onda 2 → Pós-Onda 3 → Final Pós-Onda 4)

Com a conclusão da **Onda 4 (Telas de Autenticação)** somada às **Ondas 1, 2 e 3**, o Sistema OS atingiu **conformidade total (`100/100`)** em **todos os 36 arquivos pontuados** (`15/15` HTMLs visuais e `21/21` módulos JS de UI), com **`0` achados** em todas as severidades (`CRITICA`, `ALTA`, `MEDIA`, `BAIXA`), **`0` achados** em todas as 8 dimensões (`D1` a `D8`) e **`0` cores cruas** em todo o repositório auditado.

| Indicador | Baseline | Pós-Onda 1 | Pós-Onda 2 | Pós-Onda 3 | Final (Pós-Onda 4) | Variação (vs Baseline) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| Média Geral (36 arquivos pontuados) | **54.1/100** | **76.1/100** | **81.3/100** | **97/100** | **100/100** | **+45.9 pts** |
| Média HTMLs Visuais (15 páginas) | **42.6/100** | **42.6/100** | **55/100** | **92.7/100** | **100/100** | **+57.4 pts (15/15)** |
| Média Módulos JS UI (21 arquivos) | **62.2/100** | **100/100** | **100/100** | **100/100** | **100/100** | **+37.8 pts (21/21)** |
| Total de Achados | **213** | **152** | **127** | **19** | **0** | **-213** |
| Severidade `CRITICA` | **3** | **0** | **0** | **0** | **0** | **-3** |
| Severidade `ALTA` | **47** | **24** | **20** | **0** | **0** | **-47** |
| Severidade `MEDIA` | **88** | **67** | **52** | **8** | **0** | **-88** |
| Severidade `BAIXA` | **75** | **61** | **55** | **11** | **0** | **-75** |
| Tokens Semânticos (total) | **6936** | **8171** | **9243** | **10899** | **10939** | **+4.003** |
| Cores Cruas (total) | **3301** | **2232** | **1382** | **21** | **0** | **-3.301** |
| Linhas em `<style>` (HTMLs) | **2047** | **2047** | **1949** | **1493** | **1400** | **-647** |

### Destaques da Onda 4 — CONCLUÍDA (4/4 em 100/100)
1. **Tokens oficiais DSgov/gov.br formalizados no Design System:**
   - Adição dos tokens `govbr-blue`, `govbr-blue-dark` e `govbr-yellow` em [tailwind.config.js](../tailwind.config.js) e documentação em [docs/DESIGN.md](DESIGN.md), eliminando hex hardcoded e mantendo fidelidade visual ao botão oficial gov.br.
2. **Migração integral das 4 telas de Autenticação para `100/100`** (`0` achados, `0` cores cruas e `styleLines: 0` nas 4 páginas):
   - [callback-govbr.html](../callback-govbr.html): **`37 → 100/100`** (`0 → 21` tokens semânticos, `12 → 0` cores cruas, `18 → 0` linhas em `<style>`).
   - [Login.html](../Login.html): **`81 → 100/100`** (`14 → 17` tokens semânticos, `4 → 0` cores cruas, `25 → 0` linhas em `<style>`).
   - [Login-Servidor.html](../Login-Servidor.html): **`82 → 100/100`** (`38 → 48` tokens semânticos, `5 → 0` cores cruas, `25 → 0` linhas em `<style>`).
   - [Cadastro.html](../Cadastro.html): **`91 → 100/100`** (`62 → 68` tokens semânticos, `0` cores cruas, `25 → 0` linhas em `<style>`).
3. **Padronização de Assets e Validação Sintática:**
   - `css/tailwind.min.css?v=2` padronizado e verificado em **todos os 15 HTMLs visuais**.
   - Remoção de links duplicados do Google Fonts para Material Symbols e blocos `<style>` redundantes de `.material-symbols-outlined` nas 4 páginas.
   - **`7/7` scripts inline válidos via `vm.Script`** nas 4 páginas de autenticação.

### Resumo das Ondas Anteriores — CONCLUÍDAS
- **Onda 3 (CONCLUÍDA — 9/9 em 100/100):** Migração de [Controle-Plaquetas.html](../Controle-Plaquetas.html) (`6 → 100`), [Mapa.html](../Mapa.html) (`30 → 100`), [Fotos.html](../Fotos.html) (`35 → 100`), [Auditoria.html](../Auditoria.html) (`39 → 100`), [Configuracoes.html](../Configuracoes.html) (`41 → 100`), [Medicao.html](../Medicao.html) (`41 → 100`), [Painel-Manutentor.html](../Painel-Manutentor.html) (`46 → 100`), [Painel.html](../Painel.html) (`48 → 100`) e [Relatorio.html](../Relatorio.html) (`48 → 100`), zerando `D4`, `D5` e `D6`, consolidando `select.problem-select` em [css/input.css](../css/input.css#L189), atualizando Mapbox GL JS `v3.1.2` e validando `41/41` scripts inline via `vm.Script`.
- **Onda 2 (CONCLUÍDA — 2/2 em 100/100):** [Finalizar.html](../Finalizar.html) (`0 → 100`) e [Abrir.html](../Abrir.html) (`14 → 100`) migrados para `100/100`, incluindo troca do mapa de Leaflet para Mapbox GL JS `v3.1.2` e padronização de modais no `ModalStackManager`.
- **Onda 1 (CONCLUÍDA — 21/21 em 100/100):** Todos os `21` módulos JS de UI elevados de `62.2 → 100/100`, com `0` achados `CRITICA`, `D8` zerado (`2 → 0`), `0` cores cruas e eliminação de bypasses de `Escape` e colisões `z-index`.

---

## 2. Resumo Executivo (Final — Pós-Onda 4)

| Indicador | Valor |
| :--- | ---: |
| Média Geral (36 arquivos pontuados) | **100/100** |
| Média HTMLs Visuais (15 páginas) | **100/100** |
| Média Módulos JS UI (21 arquivos) | **100/100** |
| Arquivos em `100/100` | **36/36** (15 HTMLs + 21 JS) |
| Total de Achados | **0** |
| Severidade — CRITICA / ALTA / MEDIA / BAIXA | **0 / 0 / 0 / 0** |
| Tokens Semânticos (total) | **10939** |
| Cores Cruas (total) | **0** |
| Linhas em blocos `<style>` (HTMLs) | **1400** |

### Resumo por Grupo

| Grupo | Arquivos | Média Score | Achados | Crítica | Alta | Média | Baixa |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Painéis Operacionais | 3 | **100/100** | 0 | 0 | 0 | 0 | 0 |
| Fluxo de OS | 3 | **100/100** | 0 | 0 | 0 | 0 | 0 |
| Gestão & Controle | 5 | **100/100** | 0 | 0 | 0 | 0 | 0 |
| Autenticação | 4 | **100/100** | 0 | 0 | 0 | 0 | 0 |
| Redirect | 1 | N/A | 0 | 0 | 0 | 0 | 0 |
| Core / UI JS | 21 | **100/100** | 0 | 0 | 0 | 0 | 0 |

### Totais por Dimensão (D1–D8)

| Dimensão | Pós-Onda 1 | Pós-Onda 2 | Pós-Onda 3 | Final (Pós-Onda 4) | Status Final |
| :--- | ---: | ---: | ---: | ---: | :--- |
| D1 — Paleta & Tokens | 41 | 34 | 5 | **0** | **Zerado** (`0` cores cruas em todo o projeto) |
| D2 — Tipografia & Hierarquia | 10 | 8 | 1 | **0** | **Zerado** |
| D3 — Layout & Shell | 6 | 4 | 1 | **0** | **Zerado** |
| D4 — Botões & Inputs | 13 | 9 | 0 | **0** | **Zerado** |
| D5 — Tabelas & Filtros | 7 | 5 | 0 | **0** | **Zerado** |
| D6 — Modais, Overlays & z-index | 12 | 11 | 0 | **0** | **Zerado** |
| D7 — CSS Duplicado & Assets | 63 | 56 | 12 | **0** | **Zerado** (`css/tailwind.min.css?v=2` em 15/15 HTMLs) |
| D8 — Consistência de Dialogs & Badges | 0 | 0 | 0 | **0** | **Zerado** desde a Onda 1 |

---

## 3. Metodologia e Fórmula Determinística de Score (0–100)

A auditoria automatizada executada por [scripts/audit-design.js](../scripts/audit-design.js) avalia 8 dimensões (`D1` a `D8`) sobre todos os HTMLs da raiz e módulos JS de UI em `sidebar.js`, `header.js`, `js/components/`, `js/utils/`, `js/controllers/`, `js/domain/ChamadoModel.js`, `js/guards/authGuard.js`, `js/services/MapService.js` e `js/services/OfflineSyncService.js`.

- **Exclusão da média:** `index.html` é classificado como `Redirect` (`score: null`) e excluído das médias agregadas.
- **Dimensões verificadas:**
  - `D1` (**Paleta & Tokens**): `raw-colors` (`ALTA` >= 20, `MEDIA` >= 5, `BAIXA` < 5, ignorando `bg-slate-900/50|60|75` e `bg-slate-950/80` de backdrops oficiais), `raw-white-black` (`MEDIA` >= 10, `BAIXA` < 10), `hardcoded-hex` (`BAIXA`), `red-rose-mix` (`MEDIA`).
  - `D2` (**Tipografia & Hierarquia** — HTMLs): `missing-h1` (`MEDIA`), `nonstandard-h1` (`MEDIA`), `body-font-sans` (`BAIXA`, em páginas com `sidebar.js`).
  - `D3` (**Layout & Shell** — HTMLs): `body-shell-mismatch` (`MEDIA`), `main-shell-mismatch` (`MEDIA`), `standalone-bg-raw` (`MEDIA`).
  - `D4` (**Botões & Inputs**): `raw-primary-btn` (`MEDIA`), `raw-form-inputs` (`MEDIA`).
  - `D5` (**Tabelas & Filtros** — HTMLs com `<table>`): `table-header-raw` (`MEDIA`), `table-loose-filter-bar` (`BAIXA`, heurística nos ~1200 caracteres anteriores à `<table>`, ignorando formulários de inclusão com `onclick="adicionar..."`, `>Adicionar</span|button>` ou `id="inputMaterial..."`/`"inputQtd..."`).
  - `D6` (**Modais, Overlays & z-index** — exceto `modalManager.js`): `zindex-reserved-collision` (`110010–199990`, `CRITICA`), `zindex-excessive` (`>= 1000000`, `CRITICA`), `zindex-high-manual` (`90000–109999` ou `199991–999999`, exceto toast e `#audit-global-popover` em contexto de 3 linhas; `ALTA`, ou `MEDIA` em `authGuard.js`), `escape-listener-bypass` (`ALTA`, excluindo fallback `!window.ModalStackManager`, listener local de `<input>` e listeners restritos a dropdown/popover/tooltip), `missing-modal-manager` (`MEDIA`).
  - `D7` (**CSS Duplicado & Assets** — HTMLs): `dup-style-material-symbols` (`BAIXA`), `dup-style-sidebar-collapsed` (`MEDIA`), `dup-style-select-reset` (`BAIXA`), `dup-style-mapbox-marker` (`BAIXA`), `dup-material-symbols-link` (`MEDIA`), `mapbox-version-mismatch` (`MEDIA`), `legacy-leaflet` (`ALTA`), `tailwind-no-cachebust` (`BAIXA`).
  - `D8` (**Consistência de Dialogs & Badges** — `js/utils/*(dialog|modal|confirm)*.js`): `dialog-raw-theme` (`ALTA`).

### Fórmula Determinística

1. **Base inicial:** `100` pontos.
2. **Penalidade por achado (`findingPenalty`):** aplicada **uma única vez por `ruleId`** distinto no arquivo:
   - `CRITICA`: `-15` pontos
   - `ALTA`: `-10` pontos
   - `MEDIA`: `-5` pontos
   - `BAIXA`: `-2` pontos
3. **Penalidade proporcional de cores cruas vs tokens semânticos (`rawPenalty`):** aplicada apenas se `rawColorsCount > 0`:
   - `ratio = rawColorsCount / Math.max(1, rawColorsCount + semanticTokens)`
   - `rawPenalty = Math.min(35, Math.round(ratio * 35))`
4. **Score final:** `Math.max(0, Math.min(100, 100 - findingPenalty - rawPenalty))`.

---

## 4. Placar Completo — Páginas HTML (16)

| Arquivo | Grupo | Score | Pen. Regras | Pen. Cores | Tokens Sem. | Cores Cruas | Linhas `<style>` | C / A / M / B |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | :---: |
| [Mapa.html](../Mapa.html) | Painéis Operacionais | **100** | -0 | -0 | 660 | 0 | 203 | 0 / 0 / 0 / 0 |
| [Painel-Manutentor.html](../Painel-Manutentor.html) | Painéis Operacionais | **100** | -0 | -0 | 590 | 0 | 21 | 0 / 0 / 0 / 0 |
| [Painel.html](../Painel.html) | Painéis Operacionais | **100** | -0 | -0 | 676 | 0 | 28 | 0 / 0 / 0 / 0 |
| [Abrir.html](../Abrir.html) | Fluxo de OS | **100** | -0 | -0 | 470 | 0 | 508 | 0 / 0 / 0 / 0 |
| [Finalizar.html](../Finalizar.html) | Fluxo de OS | **100** | -0 | -0 | 604 | 0 | 44 | 0 / 0 / 0 / 0 |
| [Fotos.html](../Fotos.html) | Fluxo de OS | **100** | -0 | -0 | 583 | 0 | 47 | 0 / 0 / 0 / 0 |
| [Auditoria.html](../Auditoria.html) | Gestão & Controle | **100** | -0 | -0 | 1052 | 0 | 178 | 0 / 0 / 0 / 0 |
| [Configuracoes.html](../Configuracoes.html) | Gestão & Controle | **100** | -0 | -0 | 994 | 0 | 212 | 0 / 0 / 0 / 0 |
| [Controle-Plaquetas.html](../Controle-Plaquetas.html) | Gestão & Controle | **100** | -0 | -0 | 1361 | 0 | 71 | 0 / 0 / 0 / 0 |
| [Medicao.html](../Medicao.html) | Gestão & Controle | **100** | -0 | -0 | 801 | 0 | 44 | 0 / 0 / 0 / 0 |
| [Relatorio.html](../Relatorio.html) | Gestão & Controle | **100** | -0 | -0 | 359 | 0 | 44 | 0 / 0 / 0 / 0 |
| [Cadastro.html](../Cadastro.html) | Autenticação | **100** | -0 | -0 | 68 | 0 | 0 | 0 / 0 / 0 / 0 |
| [callback-govbr.html](../callback-govbr.html) | Autenticação | **100** | -0 | -0 | 21 | 0 | 0 | 0 / 0 / 0 / 0 |
| [Login-Servidor.html](../Login-Servidor.html) | Autenticação | **100** | -0 | -0 | 48 | 0 | 0 | 0 / 0 / 0 / 0 |
| [Login.html](../Login.html) | Autenticação | **100** | -0 | -0 | 17 | 0 | 0 | 0 / 0 / 0 / 0 |
| [index.html](../index.html) | Redirect | N/A (Redirect) | -0 | -0 | 0 | 0 | 0 | 0 / 0 / 0 / 0 |

---

## 5. Placar Completo — Módulos JS de UI (21)

Todos os **21 módulos JS de UI** mantêm score **100/100** (`0` achados e `0` cores cruas):

| Arquivo | Score | Pen. Regras | Pen. Cores | Tokens Sem. | Cores Cruas | C / A / M / B |
| :--- | ---: | ---: | ---: | ---: | ---: | :---: |
| [header.js](../header.js) | **100** | -0 | -0 | 122 | 0 | 0 / 0 / 0 / 0 |
| [js/components/SmartSearchBar.js](../js/components/SmartSearchBar.js) | **100** | -0 | -0 | 211 | 0 | 0 / 0 / 0 / 0 |
| [js/components/TermometroIluminacao.js](../js/components/TermometroIluminacao.js) | **100** | -0 | -0 | 96 | 0 | 0 / 0 / 0 / 0 |
| [js/controllers/FotosController.js](../js/controllers/FotosController.js) | **100** | -0 | -0 | 60 | 0 | 0 / 0 / 0 / 0 |
| [js/controllers/MedicaoController.js](../js/controllers/MedicaoController.js) | **100** | -0 | -0 | 420 | 0 | 0 / 0 / 0 / 0 |
| [js/controllers/OSController.js](../js/controllers/OSController.js) | **100** | -0 | -0 | 945 | 0 | 0 / 0 / 0 / 0 |
| [js/controllers/ProrrogacoesController.js](../js/controllers/ProrrogacoesController.js) | **100** | -0 | -0 | 104 | 0 | 0 / 0 / 0 / 0 |
| [js/controllers/RelatorioController.js](../js/controllers/RelatorioController.js) | **100** | -0 | -0 | 133 | 0 | 0 / 0 / 0 / 0 |
| [js/domain/ChamadoModel.js](../js/domain/ChamadoModel.js) | **100** | -0 | -0 | 44 | 0 | 0 / 0 / 0 / 0 |
| [js/guards/authGuard.js](../js/guards/authGuard.js) | **100** | -0 | -0 | 9 | 0 | 0 / 0 / 0 / 0 |
| [js/services/MapService.js](../js/services/MapService.js) | **100** | -0 | -0 | 61 | 0 | 0 / 0 / 0 / 0 |
| [js/services/OfflineSyncService.js](../js/services/OfflineSyncService.js) | **100** | -0 | -0 | 8 | 0 | 0 / 0 / 0 / 0 |
| [js/utils/confirmModal.js](../js/utils/confirmModal.js) | **100** | -0 | -0 | 68 | 0 | 0 / 0 / 0 / 0 |
| [js/utils/corrigirPlaquetaOS.js](../js/utils/corrigirPlaquetaOS.js) | **100** | -0 | -0 | 91 | 0 | 0 / 0 / 0 / 0 |
| [js/utils/galeriaFotosModal.js](../js/utils/galeriaFotosModal.js) | **100** | -0 | -0 | 25 | 0 | 0 / 0 / 0 / 0 |
| [js/utils/historicoPlaquetaModal.js](../js/utils/historicoPlaquetaModal.js) | **100** | -0 | -0 | 100 | 0 | 0 / 0 / 0 / 0 |
| [js/utils/imageZoom.js](../js/utils/imageZoom.js) | **100** | -0 | -0 | 0 | 0 | 0 / 0 / 0 / 0 |
| [js/utils/modalManager.js](../js/utils/modalManager.js) | **100** | -0 | -0 | 0 | 0 | 0 / 0 / 0 / 0 |
| [js/utils/SmartSearchEngine.js](../js/utils/SmartSearchEngine.js) | **100** | -0 | -0 | 21 | 0 | 0 / 0 / 0 / 0 |
| [js/utils/systemDialog.js](../js/utils/systemDialog.js) | **100** | -0 | -0 | 50 | 0 | 0 / 0 / 0 / 0 |
| [sidebar.js](../sidebar.js) | **100** | -0 | -0 | 67 | 0 | 0 / 0 / 0 / 0 |

---

## 6. Detalhamento de Achados (0 Achados)

### Severidade CRITICA (0)

_Nenhum achado registrado nesta severidade._

### Severidade ALTA (0)

_Nenhum achado registrado nesta severidade._

### Severidade MEDIA (0)

_Nenhum achado registrado nesta severidade._

### Severidade BAIXA (0)

_Nenhum achado registrado nesta severidade._

---

## 7. Roadmap de Ondas (100% Concluído)

| Onda | Escopo | Status | Resultado |
| :--- | :--- | :--- | :--- |
| **Onda 1** | Fundação & Core JS (`21` módulos JS de UI) | **CONCLUÍDA** | `21/21` em `100/100` (`62.2 → 100/100`), `0` críticas, `D8` zerado |
| **Onda 2** | Fluxo de OS Standalone/Iframe ([Abrir.html](../Abrir.html), [Finalizar.html](../Finalizar.html)) | **CONCLUÍDA** | `2/2` em `100/100` (`0` achados, `0` cores cruas, Mapbox `v3.1.2`) |
| **Onda 3** | Painéis Operacionais, Fotos e Gestão & Controle (`9` HTMLs) | **CONCLUÍDA** | `9/9` em `100/100` (`D4`/`D5`/`D6` zerados, `41/41` scripts inline válidos) |
| **Onda 4** | Telas de Autenticação ([callback-govbr.html](../callback-govbr.html), [Login.html](../Login.html), [Login-Servidor.html](../Login-Servidor.html), [Cadastro.html](../Cadastro.html)) | **CONCLUÍDA** | `4/4` em `100/100` (`0` achados, `0` cores cruas, `styleLines: 0`, tokens DSgov/gov.br, `7/7` scripts inline válidos) |

---

## 8. Governança Contínua

Para preservar o placar **100/100 (`0` achados)** em evoluções futuras, execute obrigatoriamente após qualquer alteração em HTML, JS de interface, [css/input.css](../css/input.css) ou [tailwind.config.js](../tailwind.config.js):

1. `npm run build:css` — recompila [css/tailwind.min.css](../css/tailwind.min.css) com os tokens oficiais e utilitários atualizados.
2. `node scripts/audit-design.js` — valida as 8 dimensões (`D1`–`D8`) e confirma ausência de regressões visuais ou estruturais.

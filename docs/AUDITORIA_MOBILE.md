# Auditoria Mobile & Responsividade — Sistema OS

- **Padrão de Referência:** `docs/PADRAO_MOBILE.md` e `docs/DESIGN.md`
- **Gerado em:** `2026-12-30T01:46:43.504Z`
- **Escopo varrido:** 36 arquivos (15 HTMLs visuais, 1 redirect `index.html`, 17 módulos JS de UI, 3 arquivos de Configuração/PWA)

## Fórmula Determinística de Score (0–100)

Cada arquivo avaliado (exceto `index.html`, com `score: null`) recebe um score de `0` a `100`:

1. **Base inicial:** `100` pontos.
2. **Penalidade por achado (`findingPenalty`):** aplicada por regra violada no arquivo:
   - `CRITICA`: `-15` pontos
   - `ALTA`: `-10` pontos
   - `MEDIA`: `-5` pontos
   - `BAIXA`: `-2` pontos
3. **Score do arquivo:** `Math.max(0, 100 - sumPenalties)`.
4. **Score global:** média simples dos arquivos pontuados com 1 casa decimal (`100` exato se `0` achados).

## Resumo Executivo

| Indicador | Valor |
| :--- | ---: |
| Score Global (arquivos pontuados) | **100/100** |
| Média HTMLs Visuais (15 páginas) | **100/100** |
| Média Módulos JS UI (17 arquivos) | **100/100** |
| Média Configuração & PWA (3 arquivos) | **100/100** |
| Total de Achados | **0** |
| Severidade — CRITICA / ALTA / MEDIA / BAIXA | 0 / 0 / 0 / 0 |

### Resumo por Grupo

| Grupo | Arquivos | Média Score | Achados | Crítica | Alta | Média | Baixa |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Painéis Operacionais | 3 | 100/100 | 0 | 0 | 0 | 0 | 0 |
| Fluxo de OS | 3 | 100/100 | 0 | 0 | 0 | 0 | 0 |
| Gestão & Controle | 5 | 100/100 | 0 | 0 | 0 | 0 | 0 |
| Autenticação | 4 | 100/100 | 0 | 0 | 0 | 0 | 0 |
| Redirect | 1 | N/A | 0 | 0 | 0 | 0 | 0 |
| Core / UI JS | 17 | 100/100 | 0 | 0 | 0 | 0 | 0 |
| Configuração & PWA | 3 | 100/100 | 0 | 0 | 0 | 0 | 0 |

### Métricas por Dimensão (M1–M8)

| Dimensão | Achados | Crítica | Alta | Média | Baixa |
| :--- | ---: | ---: | ---: | ---: | ---: |
| M1 — Viewport, Safe-Area, Auth & PWA | 0 | 0 | 0 | 0 | 0 |
| M2 — Shell Mobile (CSS, Sidebar, Header) | 0 | 0 | 0 | 0 | 0 |
| M3 — Tabelas Responsivas & Cards Mobile | 0 | 0 | 0 | 0 | 0 |
| M4 — Modais Mobile Contextuais | 0 | 0 | 0 | 0 | 0 |
| M5 — Grids Responsivos | 0 | 0 | 0 | 0 | 0 |
| M6 — Interações Touch & Hover-Only | 0 | 0 | 0 | 0 | 0 |
| M7 — Mapas, Câmera & Split Views | 0 | 0 | 0 | 0 | 0 |
| M8 — Anti-Zoom iOS & Tailwind Safelist | 0 | 0 | 0 | 0 | 0 |

## Placar Completo por Arquivo

| Arquivo | Grupo | Score | Penalidade | Linhas | Tabelas | Modais | C / A / M / B |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | :---: |
| `Mapa.html` | Painéis Operacionais | **100** | -0 | 6539 | 0 | 6 | 0 / 0 / 0 / 0 |
| `Painel-Manutentor.html` | Painéis Operacionais | **100** | -0 | 2252 | 1 | 6 | 0 / 0 / 0 / 0 |
| `Painel.html` | Painéis Operacionais | **100** | -0 | 3237 | 3 | 6 | 0 / 0 / 0 / 0 |
| `Abrir.html` | Fluxo de OS | **100** | -0 | 7859 | 0 | 6 | 0 / 0 / 0 / 0 |
| `Finalizar.html` | Fluxo de OS | **100** | -0 | 5591 | 2 | 7 | 0 / 0 / 0 / 0 |
| `Fotos.html` | Fluxo de OS | **100** | -0 | 2074 | 1 | 5 | 0 / 0 / 0 / 0 |
| `Auditoria.html` | Gestão & Controle | **100** | -0 | 4444 | 5 | 3 | 0 / 0 / 0 / 0 |
| `Configuracoes.html` | Gestão & Controle | **100** | -0 | 5659 | 4 | 7 | 0 / 0 / 0 / 0 |
| `Controle-Plaquetas.html` | Gestão & Controle | **100** | -0 | 10366 | 3 | 8 | 0 / 0 / 0 / 0 |
| `Medicao.html` | Gestão & Controle | **100** | -0 | 1559 | 5 | 8 | 0 / 0 / 0 / 0 |
| `Relatorio.html` | Gestão & Controle | **100** | -0 | 686 | 0 | 3 | 0 / 0 / 0 / 0 |
| `Cadastro.html` | Autenticação | **100** | -0 | 330 | 0 | 0 | 0 / 0 / 0 / 0 |
| `callback-govbr.html` | Autenticação | **100** | -0 | 208 | 0 | 0 | 0 / 0 / 0 / 0 |
| `Login-Servidor.html` | Autenticação | **100** | -0 | 489 | 0 | 0 | 0 / 0 / 0 / 0 |
| `Login.html` | Autenticação | **100** | -0 | 452 | 0 | 0 | 0 / 0 / 0 / 0 |
| `index.html` | Redirect | N/A (Redirect) | - | 18 | 0 | 0 | 0 / 0 / 0 / 0 |
| `header.js` | Core / UI JS | **100** | -0 | 625 | 0 | 0 | 0 / 0 / 0 / 0 |
| `js/components/SmartSearchBar.js` | Core / UI JS | **100** | -0 | 1408 | 0 | 0 | 0 / 0 / 0 / 0 |
| `js/components/TermometroIluminacao.js` | Core / UI JS | **100** | -0 | 217 | 0 | 0 | 0 / 0 / 0 / 0 |
| `js/controllers/FotosController.js` | Core / UI JS | **100** | -0 | 706 | 0 | 0 | 0 / 0 / 0 / 0 |
| `js/controllers/MedicaoController.js` | Core / UI JS | **100** | -0 | 6177 | 0 | 0 | 0 / 0 / 0 / 0 |
| `js/controllers/OSController.js` | Core / UI JS | **100** | -0 | 9228 | 0 | 0 | 0 / 0 / 0 / 0 |
| `js/controllers/ProrrogacoesController.js` | Core / UI JS | **100** | -0 | 1211 | 0 | 0 | 0 / 0 / 0 / 0 |
| `js/controllers/RelatorioController.js` | Core / UI JS | **100** | -0 | 4386 | 0 | 0 | 0 / 0 / 0 / 0 |
| `js/guards/authGuard.js` | Core / UI JS | **100** | -0 | 517 | 0 | 0 | 0 / 0 / 0 / 0 |
| `js/services/MapService.js` | Core / UI JS | **100** | -0 | 1454 | 0 | 0 | 0 / 0 / 0 / 0 |
| `js/utils/confirmModal.js` | Core / UI JS | **100** | -0 | 612 | 0 | 1 | 0 / 0 / 0 / 0 |
| `js/utils/corrigirPlaquetaOS.js` | Core / UI JS | **100** | -0 | 1125 | 0 | 1 | 0 / 0 / 0 / 0 |
| `js/utils/galeriaFotosModal.js` | Core / UI JS | **100** | -0 | 369 | 0 | 1 | 0 / 0 / 0 / 0 |
| `js/utils/historicoPlaquetaModal.js` | Core / UI JS | **100** | -0 | 604 | 0 | 1 | 0 / 0 / 0 / 0 |
| `js/utils/modalManager.js` | Core / UI JS | **100** | -0 | 515 | 0 | 0 | 0 / 0 / 0 / 0 |
| `js/utils/systemDialog.js` | Core / UI JS | **100** | -0 | 345 | 0 | 1 | 0 / 0 / 0 / 0 |
| `sidebar.js` | Core / UI JS | **100** | -0 | 1164 | 0 | 0 | 0 / 0 / 0 / 0 |
| `css/input.css` | Configuração & PWA | **100** | -0 | 377 | 0 | 0 | 0 / 0 / 0 / 0 |
| `manifest.json` | Configuração & PWA | **100** | -0 | 31 | 0 | 0 | 0 / 0 / 0 / 0 |
| `tailwind.config.js` | Configuração & PWA | **100** | -0 | 167 | 0 | 0 | 0 / 0 / 0 / 0 |

## Detalhamento de Achados

### Severidade CRITICA (0)

_Nenhum achado registrado nesta severidade._

### Severidade ALTA (0)

_Nenhum achado registrado nesta severidade._

### Severidade MEDIA (0)

_Nenhum achado registrado nesta severidade._

### Severidade BAIXA (0)

_Nenhum achado registrado nesta severidade._

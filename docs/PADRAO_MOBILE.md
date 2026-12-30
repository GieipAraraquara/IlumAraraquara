# Padrão Mobile & Responsividade — Sistema OS

Este documento é a **referência oficial da arquitetura mobile, responsiva e touch** do **Sistema OS**, complementar ao [Design System — Executive Precision (Opção A)](DESIGN.md), ao [Padrão de Modais e Z-Index](PADRAO_MODAIS_E_ZINDEX.md) e às [Boas Práticas de Tabelas e Filtros](BOAS_PRATICAS_TABELAS_FILTROS.md).

Toda adaptação, nova funcionalidade ou manutenção de interface deve preservar integralmente o layout desktop (`>= 1024px`) enquanto garante operação ergonômica em smartphones e tablets.

---

## 1. Decisões Oficiais Aprovadas

### 1A — Navegação Mobile (Off-Canvas Drawer + Bottom Navigation Bar)
- **Off-Canvas Drawer (`< 1024px`):**
  - A sidebar fixa desktop (`260px` / `80px` colapsada) converte-se em um **drawer lateral deslizante** (`translateX(-100%)` fechado -> `translateX(0)` aberto) acionado por botão hambúrguer no `#top-header`.
  - Utiliza o backdrop dedicado `#sidebar-mobile-backdrop` e a API `window.openMobileSidebar()` / `window.closeMobileSidebar()` em `sidebar.js`.
- **Bottom Navigation Bar fixa (`< 768px`):**
  - Barra fixa inferior `#mobile-bottom-nav` (`.mobile-bottom-nav`), com altura base `h-[60px]` acrescida de `env(safe-area-inset-bottom)` para dispositivos com notch/home indicator.
  - Exibe **5 atalhos** com ação central destacada por perfil:
    - **Admin:** `Painel` (`Painel.html`), `Mapa` (`Mapa.html`), `+ Nova OS` (ação central destacada -> `window.abrirModalNovaOS()`), `Auditoria` (`Auditoria.html`), `Menu` (abre o drawer completo).
    - **Manutentor:** `Painel` (`Painel-Manutentor.html`), `Mapa` (`Mapa.html`), `Finalizar` (ação central destacada -> `window.abrirModalFinalizarOS()`), `Medição` (`Medicao.html`), `Menu` (abre o drawer completo).

### 2A — Tabelas Densas no Mobile (`< 768px`)
- **Mobile Card View como visualização padrão:**
  - Nas 5 telas operacionais densas (`Painel.html`, `Painel-Manutentor.html`, `Auditoria.html`, `Medicao.html`, `Controle-Plaquetas.html`), os registros são renderizados por padrão em cartões verticais (`.mobile-card-list`) exibindo:
    - Número de **Protocolo** em destaque (`tabular-nums`);
    - **Status pill** semântico oficial (`.badge-info`, `.badge-success`, `.badge-warning`, `.badge-error`, `.badge-neutral`, `.badge-special`);
    - **Endereço / Ponto** legível sem truncamento agressivo;
    - **Indicador de SLA**;
    - **Botões rápidos de ação** com alvo mínimo de `44px` (`.touch-target`);
    - **Chips rápidos de filtro** que acionam diretamente os dropdowns portais existentes dos cabeçalhos de tabela (sem duplicar lógica de filtragem).
- **Toggle `Cards | Tabela`:**
  - O usuário pode alternar instantaneamente (`toggleMobileTableView()` / `data-mobile-view`) entre a visualização em **Cards** e a **Tabela completa** com rolagem horizontal (`.table-responsive-scroll`) e primeira coluna fixa (`.table-sticky-first`).

### 3A — Modais Contextuais (`< 640px`)
- **Fullscreen (`100vw × 100dvh`) — `.modal-mobile-fullscreen`:**
  - Obrigatório para fluxos ricos, densos ou imersivos em smartphones:
    - Detalhes da OS (`#modalDetalhesOSAuditoria`);
    - Iframes operacionais (`#modal-abertura-os` / `Abrir.html`, `#modal-finalizar-os` / `Finalizar.html`);
    - Modais de mapa (`#modal-mapa-ponto`, `#modal-mapa-pendentes-aprovacao`, `#modal-mapa-plaqueta`, `#modal-mapa-multi-plaquetas`, `#modal-mapa-geral-postes`, `#modal-historico-plaqueta`, `#modal-filtro-area`);
    - Galerias e câmera (`#modalGaleriaFotosCloudinary`, `#modal-foto-lightbox`, `#modalCameraInterna`);
    - Comparativo lado a lado / split (`#modal-comparativo-coords`).
- **Bottom Sheet (`rounded-t-2xl`, `max-h-[92dvh]`, safe-area bottom) — `.modal-mobile-sheet`:**
  - Obrigatório para fluxos curtos, confirmações e seleções contextuais:
    - Diálogos do sistema e confirmações (`#system-dialog-modal`, `#confirm-modal`, `#modal-confirmacao`);
    - Formulários curtos e edições pontuais (`#modal-corrigir-plaqueta-os`, `#modalSolicitarProrrogacao`, `#modalAnalisarProrrogacao`, modais de cadastro/whitelist/reset em `Configuracoes.html`);
    - Dropdowns portais de filtro e seletores no mobile (`.mobile-dropdown-sheet`).

---

## 2. Breakpoints Oficiais

| Faixa de Largura | Perfil de Tela | Navegação | Tabelas | Modais |
| :--- | :--- | :--- | :--- | :--- |
| **`< 640px`** | Smartphone | Drawer + Bottom Nav fixa | Cards (default) + toggle `Cards \| Tabela` | Fullscreen (`100vw × 100dvh`) ou Bottom Sheet (`max-h-[92dvh]`) |
| **`640px – 767px`** | Mobile largo | Drawer + Bottom Nav fixa | Cards (default) + toggle `Cards \| Tabela` | Modais centrais responsivos / adaptados |
| **`768px – 1023px`** | Tablet | Drawer (sem Bottom Nav) | Tabela com `.table-responsive-scroll` + `.table-sticky-first` | Modais centrais responsivos |
| **`>= 1024px`** | Desktop | **100% intocado** (Sidebar fixa `260px`/`80px` + `#top-header`) | Tabelas desktop com `.resizer` | Modais padrão desktop centralizados |

---

## 3. Catálogo de Classes Utilitárias Mobile (`css/input.css` + `safelist` em `tailwind.config.js`)

Todas as 12 classes abaixo devem estar definidas em `css/input.css` e registradas na `safelist` de `tailwind.config.js` para garantir disponibilidade mesmo em elementos injetados dinamicamente via JavaScript ou navegação SPA:

| Classe | Categoria | Propósito e Comportamento |
| :--- | :--- | :--- |
| `.modal-mobile-fullscreen` | Modal (`< 640px`) | Expande o container interno do modal para `100vw × 100dvh`, remove bordas/raios externos e aplica `env(safe-area-inset-top/bottom)` para fluxos densos, mapas, iframes, câmera e galerias. |
| `.modal-mobile-sheet` | Modal (`< 640px`) | Alinha o modal à base da viewport (`items-end`), aplica `rounded-t-2xl`, limita a altura em `max-h-[92dvh]` com rolagem interna e adiciona `padding-bottom: env(safe-area-inset-bottom)`. |
| `.modal-open-lock` | Body Lock | Aplicada ao `<body>` pelo `ModalStackManager` enquanto houver modais abertos, bloqueando rolagem de fundo (`overflow: hidden; overscroll-behavior: none`) sem deslocar o layout. |
| `.table-responsive-scroll` | Tabela | Envolve tabelas extensas com `overflow-x: auto`, `-webkit-overflow-scrolling: touch` e `overscroll-behavior-x: contain` para rolagem horizontal fluida sem quebrar a largura do viewport. |
| `.table-sticky-first` | Tabela | Mantém a 1ª coluna (geralmente Protocolo ou Identificação) fixa à esquerda (`position: sticky; left: 0`) com fundo sólido (`surface-container-lowest`/`low`) e sombra sutil durante o scroll horizontal. |
| `.mobile-bottom-nav` | Navegação (`< 768px`) | Estiliza a barra inferior fixa (`#mobile-bottom-nav`) com altura `60px + env(safe-area-inset-bottom)`, superfície `surface-container-lowest`, borda superior `outline-variant` e destaque central. |
| `.mobile-card-list` | Tabela -> Cards | Container da visualização em cartões no mobile (`< 768px`), oculto automaticamente em `>= 768px` e alternável via toggle `Cards \| Tabela`. |
| `.mobile-dropdown-sheet` | Dropdown Portal | Converte menus/filtros portais flutuantes em Bottom Sheet ancorado na base da tela em `< 640px`, com altura máxima controlada e área segura inferior. |
| `.mobile-map-fullscreen` | Mapa | Ajusta o `<main>` de `Mapa.html` em `< 1024px` para ocupar `100vw` e altura `calc(100dvh - 64px)` (descontando também a Bottom Nav em `< 768px`), evitando colisão de controles sobre o Mapbox. |
| `.touch-visible` | Touch / Hover | Mantém ações normalmente exibidas apenas no `:hover` (ex.: botões de exclusão/zoom em fotos) permanentemente visíveis e clicáveis quando `@media (hover: none)` ou em telas `< 768px`. |
| `.touch-target` | Acessibilidade Touch | Garante área mínima clicável/tocável de `44px × 44px` (`min-width: 44px; min-height: 44px`) em botões e controles operacionais abaixo de `768px`. |
| `.no-scrollbar` | Utilitário | Oculta barras de rolagem visuais em faixas horizontais de chips/abas (`scrollbar-width: none` e `::-webkit-scrollbar { display: none }`) mantendo o scroll tátil ativo. |

---

## 4. Regras Técnicas Obrigatórias

1. **Viewport com `viewport-fit=cover` em todas as páginas HTML:**
   ```html
   <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
   ```
2. **Safe-Areas (`env(safe-area-inset-*)`):**
   - Utilizar `env(safe-area-inset-top)`, `env(safe-area-inset-bottom)`, `env(safe-area-inset-left)` e `env(safe-area-inset-right)` na Bottom Nav (`.mobile-bottom-nav`), em modais `.modal-mobile-fullscreen` / `.modal-mobile-sheet`, no modal de câmera (`#modalCameraInterna`) e em quaisquer barras ou botões flutuantes fixos.
   - Toasts globais (ex.: `#sistema-notificacao-toast` em `header.js`) e botões FAB (ex.: `#btn-scroll-bottom`) devem posicionar-se acima da Bottom Nav no mobile (`bottom-20 sm:bottom-5` / `bottom-20 md:bottom-6`) para evitar sobreposição.
3. **Uso de `100dvh` em vez de `100vh` / `90vh`:**
   - Shells, modais fullscreen, câmera interna (`#modalCameraInterna`) e páginas de autenticação devem usar `dvh` (`100dvh`, `min-h-[100dvh]`, `max-h-[92dvh]`) para evitar cortes causados pela barra dinâmica do Safari/Chrome e pelo teclado virtual.
4. **Anti-Zoom no iOS Safari:**
   - Em `@media (max-width: 767px)`, todos os campos `<input>`, `<select>` e `<textarea>` (exceto `type="checkbox"`, `type="radio"`, `type="range"`, `type="color"` e `type="file"`) devem aplicar `font-size: 16px !important;` para impedir zoom automático indesejado ao focar campos.
5. **Alvos de Toque Mínimos (`40–44px`):**
   - Botões de ação em cards, headers, modais, barras de ferramentas e controles de mapa devem respeitar área mínima de toque de `40–44px` no mobile (`.touch-target`).
6. **Equivalência Touch para Elementos Hover-Only:**
   - Nenhum fluxo operacional pode depender exclusivamente de `mouseenter` / `hover`:
     - O `#audit-global-popover` (`OSController.js`, `MedicaoController.js`) deve oferecer acionamento por clique/toque em dispositivos `@media (hover: none)` ou sem hover fino.
     - Ações em miniaturas de fotos (`FotosController.js`) devem usar `.touch-visible`.
     - Galerias de imagens (`galeriaFotosModal.js`) devem suportar navegação por gesto horizontal (`touchstart` / `touchend`).
7. **Telas de Autenticação (`Login.html`, `Login-Servidor.html`, `Cadastro.html`, `callback-govbr.html`):**
   - O `<body>` deve usar `min-h-[100dvh]` e `overflow-y-auto` (proibido manter `overflow-hidden` sem `overflow-y-auto`, pois trava a rolagem quando o teclado virtual abre em telas pequenas).
8. **PWA (`manifest.json`) alinhado à Opção A:**
   - `background_color`: `"#fcf8fa"` (token `background`).
   - `theme_color`: `"#0051d5"` (token `secondary`).
   - Proibida a trava `"orientation": "portrait"` para permitir uso confortável em tablets e rotação de mapas/tabelas.
9. **Preservação do Design System Opção A e Ciclo SPA:**
   - Toda alteração mobile deve manter **100/100** em `node scripts/audit-design.js` (zero cores Tailwind cruas, zero hex hardcoded, uso estrito de tokens semânticos).
   - Elementos persistentes de shell mobile (`#mobile-bottom-nav`, `#sidebar-mobile-backdrop`, `#mobile-dropdown-backdrop`) devem ser explicitamente excluídos da limpeza `oldModals` na navegação SPA (`sidebar.js`) e listados em `IGNORED_IDS` do `ModalStackManager` (`js/utils/modalManager.js`).
   - Ao abrir/redimensionar modais com Mapbox ou alternar visualizações em mapas/splits (`#modal-comparativo-coords` com abas `comp-mobile-tab`), disparar `map.resize()` quando aplicável.

---

## 5. Governança e Auditoria Automatizada

Após qualquer alteração em CSS, HTML ou módulos JS de UI, compile o CSS e execute ambos os auditores antes de concluir a entrega:

```bash
# 1. Recompilar o bundle Tailwind minificado
npm run build:css

# 2. Validar conformidade do Design System (Opção A) — meta 100/100
node scripts/audit-design.js

# 3. Executar auditoria de conformidade Mobile (Dimensões M1–M8)
node scripts/audit-mobile.js

# Formatos alternativos do relatório mobile
node scripts/audit-mobile.js --json
node scripts/audit-mobile.js --markdown docs/AUDITORIA_MOBILE.md
```

---

## 6. Rodada 2 (Refinamento Visual & UX Mobile)

- **Header Mobile Compacto (`< 640px`):** Altura reduzida para `56px` (`3.5rem`) com superfície fosca (`backdrop-filter: blur(12px)`), mantendo a ajuda de busca movida para o popover em `< 640px`.
- **Drawer & Bottom Navigation Bar:**
  - Drawer off-canvas com cabeçalho de perfil (`AuthGuard`), agrupamentos (`Operação` / `Gestão`) e alvos de toque `min-h-[44px]`.
  - Bottom Nav com pílula ativa estilo M3 (`[data-nav-pill]`) e FAB central equilibrado.
- **Novos Utilitários (`css/input.css` + `safelist` em `tailwind.config.js`):**
  - `.mobile-card-well`: poço rebaixado sem borda dupla para listas de cartões mobile.
  - `.mobile-kpi-grid`: grade KPI `2×2` compacta preservando seletores `.grid.grid-cols-12.gap-card-gap.mb-card-gap`.
- **Mobile Card View v2:** Trilho semântico `3px`, separação visual Status × SLA/Data, rótulos curtos por ícone, rodapé em 1 linha hierarquizada e contador de registros.
- **Fluxos Específicos, Modais e Motion:**
  - `Mapa.html`: dock único inferior integrado ao `#mobile-map-layers-sheet`.
  - `Relatorio.html` e `Fotos.html`: filtros recolhíveis no mobile.
  - `.modal-mobile-sheet`: grab handle superior e animação `mobileSheetSlideUp`.
  - Neutralização de stagger e hover-lift em dispositivos touch e respeito a `prefers-reduced-motion: reduce`.
- **Cache-Busting Atual:** `css/tailwind.min.css?v=4` em todas as 15 páginas HTML visuais.

---

## 7. Rodada 3 (Reestruturação Mobile v3 — Padrão *Executive Precision*)

- **Diretrizes `ui-ux-pro-max` (`html-tailwind` + `pro-rules.md`):**
  - Remoção de emojis em controles estruturais (como em `Mapa.html`), substituídos por ícones vetoriais e rótulos técnicos consistentes.
  - Disciplina óptica de ícones com `.icon-active` / `.icon-default` para contraste e peso visual consistentes na navegação mobile.
- **Bottom Nav Executiva Plana:**
  - Barra inferior redesenhada com altura plana de `56px` (`+ env(safe-area-inset-bottom)`), hairline superior de `2px` (`bg-secondary`) no item ativo e botão central integrado ao alinhamento da barra (sem elevação `-mt-3` ou `ring-4`).
- **Motor `mobileTableCards.js?v=3`:**
  - **6 perfis dedicados:** `auditoria`, `painel-os`, `completed`, `medicao`, `plaquetas` e `generic`.
  - Leitura fiel da opção selecionada em controles `<select>` dentro das células.
  - Exclusão de `toggleInlinePoints` do rodapé de ações dos cartões e normalização do rótulo `close` → `Cancelar`.
  - Extração exclusiva de `.vertical-header-text` ao mapear cabeçalhos verticais (ignorando `.header-tooltip`).
  - Chips clicáveis filtrados apenas para critérios `S` na tela de `Auditoria.html`.
- **Planificação de Cards, Termômetro, Paginação e KPIs:**
  - `.mobile-flat-table-card`: elimina o efeito de "caixa-dentro-de-caixa" quando tabelas operacionais estão no modo Cards.
  - `TermometroIluminacao.js`: recolhido por padrão no mobile (`~72px` com resumo em `#termometro-mobile-summary`), expandível sob demanda.
  - Paginação mobile habilitada em `#completed-pagination-controls` e correção da cascata Tailwind nos cards KPI no viewport mobile.
- **Cache-Busting Sincronizado (`v154`):**
  - `sw.js` atualizado para `luz-araraquara-v154`, `css/tailwind.min.css?v=5`, `manifest.json?v=3` e versões `?v=` sincronizadas em todos os módulos JS compartilhados (`sidebar.js?v=34`, `header.js?v=6`, controladores, componentes e utilitários) nas 15 páginas HTML visuais.

# Padrão de Modais, Z-Index e Tecla ESC

Este documento define as regras obrigatórias para criação de **modais, overlays, dropdowns, barras flutuantes e atalhos de teclado (`Escape`)** no Sistema OS. O objetivo é evitar que:
1. Modais fiquem atrás de elementos da tela (não escurecendo o site inteiro);
2. Um modal aberto por cima de outro apareça atrás dele;
3. A tecla `ESC` feche a janela de trás ou feche múltiplas janelas de uma vez.

---

## 1. Gerenciador Global (`ModalStackManager`)

O controle de empilhamento e da tecla `ESC` é centralizado em [`js/utils/modalManager.js`](../js/utils/modalManager.js).

- **Páginas com menu lateral (`sidebar.js`):** o `modalManager.js` é carregado automaticamente pelo `sidebar.js` e re-escaneado a cada navegação SPA.
- **Páginas standalone (sem `sidebar.js`):** incluir manualmente no `<head>` ou antes dos scripts de modal:
  ```html
  <script src="js/utils/modalManager.js"></script>
  ```

### Como ele funciona
- Observa automaticamente os filhos diretos de `document.body` (`MutationObserver`).
- Sempre que um overlay modal (`fixed inset-0` ou `.modal-overlay`) fica visível, ele é empilhado no topo e recebe um `z-index` dinâmico crescente a partir de `110010` (`+10` por camada, com `!important`).
- Intercepta `Escape` no `window` em **capture phase** (antes de qualquer listener da página), interrompe a propagação e fecha **apenas o modal do topo da pilha**.

---

## 2. Escala Oficial de `z-index`

**Nunca chute valores gigantes** (`z-[99999]`, `z-[999999]`) em elementos comuns da interface. Respeite as faixas abaixo:

| Faixa de `z-index` | Uso permitido | Exemplos |
| :--- | :--- | :--- |
| `0` – `30` | Layout base, cabeçalhos sticky internos, header e sidebar | `top-header` (`z-10`), `sidebar` (`z-20`) |
| `40` – `60` | Botões flutuantes locais e sticky headers de tabela | `scroll-to-top-btn` (`z-40`), headers de tabela (`z-60`) |
| `100` – `500` | Dropdowns de filtro, popovers de busca e menus do header | `z-[100]` nos filtros de tabela/medição |
| `1000` – `10000` | Controles/popups de mapa (Mapbox) e barras flutuantes de ação | `barra-flutuante-rota-*` (`z-[5000]`), `.mapboxgl-popup` (`9999`) |
| `110010` – `199990` | **Reservado ao `ModalStackManager`** (pilha dinâmica de modais) | Atribuído automaticamente pelo `modalManager.js` |
| `999999`+ | Toasts globais de feedback e tooltips fixos de auditoria | Toasts de confirmação, `audit-global-popover` |

> **Regra de ouro:** nenhum dropdown, filtro, menu ou elemento de página pode usar `z-index >= 100000`.

---

## 3. Como Criar um Novo Modal

### ✅ Faça assim
1. **Coloque o modal como filho direto de `<body>`** (fora de `<main>`, `<header>`, `<nav>` ou containers com `overflow`, `transform` ou `backdrop-filter`).
2. **Use `fixed inset-0`** no container de backdrop escuro (`bg-slate-900/60 backdrop-blur-md`).
3. **Aplique animações de entrada no card interno**, e **não** no backdrop `fixed inset-0` (evite `animate-fade-in-up` no overlay externo, pois `transform` cria um novo stacking context).
4. **Prefira `onclick="if (event.target === this) fecharMeuModal()"`** no backdrop e adicione `data-modal-close` no botão `X` / Cancelar.

```html
<!-- Filho direto de <body> -->
<div id="meu-novo-modal"
     onclick="if (event.target === this) fecharMeuNovoModal()"
     class="fixed inset-0 z-[70000] hidden flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-md">
    <div class="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden">
        <div class="flex items-center justify-between px-5 py-4 border-b">
            <h3 class="font-bold text-base">Título do Modal</h3>
            <button type="button" data-modal-close onclick="fecharMeuNovoModal()" class="p-1 rounded-lg">
                <span class="material-symbols-outlined">close</span>
            </button>
        </div>
        <div class="p-5">...</div>
    </div>
</div>
```

### ❌ Não faça
- Não coloque modais dentro de `<main>` ou de divs com `transform` / `overflow-hidden`.
- Não use `z-50` em modais (mesmo que o `ModalStackManager` corrija em runtime, mantenha um fallback alto como `z-[70000]`).
- Não duplique o mesmo `id` de modal no mesmo HTML (ex.: dois `#modalGaleriaFotosCloudinary`).

---

## 4. Regras para a Tecla `ESC`

1. **Não crie novos `document.addEventListener('keydown', ...)` para fechar modais com `Escape`.**
   O `ModalStackManager` já cuida disso globalmente e garante que apenas a janela mais alta seja fechada.
2. **Se o modal tiver uma rotina especial de fechamento** (ex.: limpar estado, cancelar Promise, destruir instância de mapa), registre o closer explicitamente:
   ```js
   if (window.ModalStackManager) {
       window.ModalStackManager.registerCloser('meu-novo-modal', () => fecharMeuNovoModal());
   }
   ```
3. **Ordem de resolução automática ao pressionar `ESC`** (caso não registre um closer):
   1. Closer registrado via `ModalStackManager.registerCloser(...)` ou tabela `knownClosers`;
   2. Botão interno com atributo `data-modal-close`;
   3. Handler `onclick` do próprio backdrop;
   4. Botão interno com ícone `close` ou texto `Cancelar` / `Fechar`;
   5. Fallback: adiciona `hidden` no overlay.

### Atributos especiais disponíveis
- `data-modal-no-esc="true"` — impede que o `ESC` feche overlays obrigatórios/bloqueantes (ex.: tela de bloqueio offline em `authGuard.js`).
- `data-modal-ignore="true"` — faz o `ModalStackManager` ignorar o elemento (útil se algum elemento usar `fixed inset-0` apenas como camada decorativa/não-modal).
- `data-modal-keep-parent="true"` — impede que o gerenciador mova o elemento para `document.body`.

---

## 5. Checklist Rápido de Revisão

Antes de concluir qualquer alteração envolvendo modais ou elementos flutuantes:

- [ ] O modal é filho direto de `<body>` e usa `fixed inset-0`?
- [ ] Nenhum dropdown/filtro novo recebeu `z-index` acima de `500`?
- [ ] O modal não adicionou um novo listener solto de `Escape` em `document`?
- [ ] Se o modal abre sobre outro modal (ex.: confirmação sobre detalhes da OS), pressionar `ESC` fecha primeiro o de cima e só no segundo `ESC` fecha o de trás?
- [ ] O backdrop escurece a tela inteira (incluindo sidebar, header, filtros e mapa)?

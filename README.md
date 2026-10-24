# Rumo ao TJMS

Site de estudos estático (HTML/CSS/JS puro, sem build) para o concurso do TJMS:

- **Flashcards** por matéria e tema, com revisão espaçada (Errei / Difícil / Acertei → 1, 3, 7, 15, 30 dias).
- **Provas**: concursos TJMS (FGV, 2024 e 2026) com os cards ligados aos temas de cada edital.
- **Leis (lei seca)**: leitura diária em trechos curtos, com progresso, “mais cobrados”, estrelas e busca.
- **Importar lei**: cole o texto do Planalto e o site separa artigo por artigo.
- **Meus cards** + backup (exportar/importar JSON).

O progresso fica no `localStorage` do navegador. Use o backup para trocar de aparelho.

## Estrutura

```
index.html            página única (rotas por #)
css/style.css         visual (claro/escuro automático)
js/app.js             lógica
data/provas.js        lista de provas
data/flashcards.js    cards
data/leis/cf88.js     CF/88 (seleção) — uma lei por arquivo
```

## Como adicionar conteúdo

**Card:** em `data/flashcards.js`, copie um bloco `{ id, materia, tema, provas, q, a }` e troque o `id`.
Ou pelo próprio site, em “Meus cards”.

**Lei nova:** no site, *Leis → Importar lei*. Para deixar fixa no repositório (aparece em todos os aparelhos):
abra a lei importada → “Baixar como arquivo .js” → salve em `data/leis/` → adicione no `index.html`:

```html
<script src="data/leis/cpc.js"></script>
```

Marque `quente: true` nos dispositivos mais cobrados.

**Prova nova:** acrescente um objeto em `data/provas.js` e use o `id` dela no campo `provas` dos cards.

## Rodar localmente

Basta abrir `index.html` no navegador.

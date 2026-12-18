# Rumo à Aprovação

Site de estudos estático (HTML/CSS/JS puro, sem build) para o concurso de Analista Judiciário – Área Fim do TJMS:

- **Flashcards** por matéria e tema, juntando as questões das 3 provas (2022, 2024, 2025) + cards de resumo, com revisão espaçada (Errei / Difícil / Acertei → 1, 3, 7, 15, 30 dias).
- **Provas**: as 180 questões reais de Analista Judiciário – Área Fim do TJMS (FGV 2022, 2024 e 2025), com gabarito definitivo, comentário, estatística de acerto e filtro por matéria / não respondidas / erradas.
- **Leis (lei seca)**: leitura diária em trechos curtos (quando o trecho do dia começa no meio de um artigo, o começo dele aparece antes, em tom mais claro; a aba *Dias anteriores* relê o que foi lido em cada dia), com progresso, “mais cobrados”, estrelas e busca, e **marca-texto**: selecione um trecho e grife em 4 cores (Importante, Prazo, Exceção, Competência); toque no grifo para trocar a cor ou apagar; a aba *Grifados* junta tudo, com filtro por cor.
- **Importar lei**: cole o texto do Planalto e o site separa artigo por artigo.
- **Revisão diária (TRF3)**: anote no *Diário* os pontos principais de cada matéria estudada; no dia seguinte eles viram um checklist de revisão de 40 min dividido em blocos de tempo (com cronômetro e modo teste), e voltam como olhada rápida com 7 e 30 dias. Itens “pergunta: resposta” viram flashcards.
- **Discursiva semanal**: 1 treino por semana até 31/01/2027, com banco de temas (`data/discursivas.js`), cronômetro, contador de linhas, roteiro introdução/fundamentação/conclusão, autocorreção e histórico de falhas. Na correção, uma **pré-correção automática** (regras em JS, sem IA) põe ao lado de cada item um selo — ✓ indício de que atendeu, ⚠ pontos a revisar, ? ela marcou e o app não encontrou — com a evidência ao tocar; nunca marca nada sozinha. Usa o enunciado e os `pontos` do tema (ou as frases do espelho colado, no tema livre).
- **Meus cards** + backup (exportar/importar JSON).

O progresso fica no `localStorage` do navegador. Use o backup para trocar de aparelho.

## Estrutura

```
index.html            página única (rotas por #)
css/style.css         visual (claro/escuro automático)
js/app.js             lógica
data/provas.js        lista de provas (TJMS 2022, 2024, 2025)
data/questoes.js      180 questões das provas (gerado dos PDFs)
provas/               PDFs originais (cadernos tipos 1–4 e gabaritos)
data/flashcards.js    cards
data/leis/cf88.js     CF/88 (texto integral, com 🔥 e “caiu no TJMS”) — uma lei por arquivo
data/leis/lei3310.js  Estatuto dos Servidores do PJMS (Lei 3.310/2006, consolidado ALEMS)
data/leis/cp.js       Código Penal (compilado do Planalto, com epígrafes dos artigos)
data/discursivas.js   temas de treino de discursiva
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

**Prova nova:** coloque caderno(s) e gabarito em `provas/NOME/` e acrescente a prova em `data/provas.js`. As questões de `data/questoes.js` foram extraídas do caderno Tipo 1 e o gabarito conferido contra os 4 tipos — para uma prova nova, repita esse processo (peça ao Claude).

## Rodar localmente

Basta abrir `index.html` no navegador.

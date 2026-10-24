(() => {
  "use strict";

  // ───────── Estado (salvo no navegador) ─────────
  const KEY = "tjms:v1";
  const INTERVALOS = [0, 1, 3, 7, 15, 30]; // dias por caixa (Leitner)

  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s && typeof s === "object") return Object.assign(defaultState(), s);
    } catch (e) { /* sem storage: segue com estado vazio */ }
    return defaultState();
  }
  function defaultState() {
    return { cards: {}, questoes: {}, leis: {}, dias: {}, customCards: [], customLeis: [], porDiaPadrao: 4 };
  }
  let state = load();
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { alert("Não consegui salvar o progresso neste navegador."); }
  }

  // ───────── Utilidades ─────────
  const $app = document.getElementById("app");
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const hoje = () => isoDate(new Date());
  function isoDate(d) {
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  function addDias(n) { const d = new Date(); d.setDate(d.getDate() + n); return isoDate(d); }
  function unique(arr) { return [...new Set(arr)]; }
  function marcarDiaEstudado() { state.dias[hoje()] = true; save(); }
  function streak() {
    let n = 0;
    const d = new Date();
    if (!state.dias[isoDate(d)]) d.setDate(d.getDate() - 1); // ainda dá tempo de estudar hoje
    while (state.dias[isoDate(d)]) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  function slug(s) {
    return String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  }
  function download(nome, conteudo, tipo) {
    const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
    const a = Object.assign(document.createElement("a"), { href: url, download: nome });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // ───────── Dados ─────────
  const provas = () => window.PROVAS || [];
  const questoes = () => window.QUESTOES || [];
  // estatística de questões respondidas (anuladas não contam)
  function statsQuestoes(lista) {
    const validas = lista.filter((x) => !x.anulada);
    const resp = validas.filter((x) => state.questoes[x.id]);
    const acertos = resp.filter((x) => state.questoes[x.id].ok).length;
    return { total: validas.length, resp: resp.length, acertos, pct: resp.length ? Math.round((acertos / resp.length) * 100) : 0 };
  }
  // Toda questão válida das provas vira um flashcard (frente = questão, verso = resposta + comentário).
  const cardsDeProva = () => questoes().filter((x) => !x.anulada).map((x) => ({
    id: "q:" + x.id, materia: x.materia, tema: x.tema, provas: [x.prova], questao: x
  }));
  // cards antigos criados pelo botão "+ Flashcard" das questões já estão em cardsDeProva
  const allCards = () => [...cardsDeProva(), ...(window.FLASHCARDS || []),
    ...state.customCards.filter((c) => !c.id.startsWith("meu-tjms-"))];
  const ORDEM = ["Língua Portuguesa", "Legislação", "Direito Constitucional", "Direito Administrativo", "Direito Civil",
    "Direito Processual Civil", "Direito Penal", "Direito Processual Penal", "Legislação Especial"];
  const ordemMateria = (a, b) => ((ORDEM.indexOf(a) + 1 || 99) - (ORDEM.indexOf(b) + 1 || 99)) || a.localeCompare(b);
  const origem = (c) => c.questao ? `📝 ${provas().find((p) => p.id === c.questao.prova)?.sigla || c.questao.prova} · Q${c.questao.n}`
    : c.id.startsWith("meu-") ? "Meu card" : "Resumo";
  function frenteHtml(c) {
    if (!c.questao) return `<div class="q">${esc(c.q)}</div>`;
    const x = c.questao;
    return `${x.texto && window.TEXTOS[x.texto] ? `<details class="texto-apoio"><summary>📄 Ler o texto da questão</summary><div class="enun">${window.TEXTOS[x.texto]}</div></details>` : ""}
      <div class="enun">${x.enunciado}</div>
      <div class="alts-lista">${Object.entries(x.alternativas).map(([L, t]) => `<div><strong>${L})</strong> ${t}</div>`).join("")}</div>`;
  }
  function versoHtml(c) {
    if (!c.questao) return `<div class="a">${esc(c.a)}</div>`;
    const x = c.questao;
    return `<div class="a"><strong>Resposta: ${x.gabarito})</strong> ${x.alternativas[x.gabarito]}

${esc(x.comentario)}</div>`;
  }
  const allLeis = () => [...(window.LEIS || []), ...state.customLeis];
  const materias = () => unique(allCards().map((c) => c.materia)).sort(ordemMateria);
  const vencido = (c) => { const s = state.cards[c.id]; return !s || s.due <= hoje(); };
  const novo = (c) => !state.cards[c.id];

  function leiState(id) {
    if (!state.leis[id]) state.leis[id] = { lidos: {}, estrelas: {}, porDia: state.porDiaPadrao, ciclos: 0 };
    return state.leis[id];
  }
  function leituraDeHoje(lei) {
    const ls = leiState(lei.id);
    const lidosHoje = lei.dispositivos.filter((d) => ls.lidos[d.id] === hoje());
    const faltam = lei.dispositivos.filter((d) => !ls.lidos[d.id]);
    const extra = ls.extra && ls.extra.dia === hoje() ? ls.extra.n : 0;
    const n = Math.max(0, ls.porDia + extra - lidosHoje.length);
    return { feitos: lidosHoje, pendentes: faltam.slice(0, n), restante: faltam.length };
  }

  // ───────── Roteador ─────────
  function parseHash() {
    const raw = location.hash.replace(/^#\/?/, "");
    const [path, qs] = raw.split("?");
    return { parts: path.split("/").filter(Boolean).map(decodeURIComponent), q: new URLSearchParams(qs || "") };
  }
  function render() {
    const { parts, q } = parseHash();
    const rota = parts[0] || "inicio";
    document.querySelectorAll("[data-nav]").forEach((a) => {
      const ativo = a.dataset.nav === rota || (rota === "lei" && a.dataset.nav === "leis") || (rota === "estudar" && a.dataset.nav === "flashcards") || (rota === "importar" && a.dataset.nav === "leis") || (rota === "questoes" && a.dataset.nav === "provas");
      a.classList.toggle("active", ativo);
    });
    const views = { inicio: viewInicio, flashcards: viewFlashcards, estudar: viewEstudar, provas: viewProvas, questoes: viewQuestoes, leis: viewLeis, lei: viewLei, importar: viewImportar, meus: viewMeus };
    (views[rota] || viewInicio)(parts, q);
    window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", render);

  // ───────── Início ─────────
  function viewInicio() {
    const cards = allCards();
    const vencidos = cards.filter((c) => !novo(c) && vencido(c)).length;
    const novos = cards.filter(novo).length;
    const leis = allLeis();
    const dominados = cards.filter((c) => (state.cards[c.id]?.box || 0) >= 4).length;
    const sq = statsQuestoes(questoes());

    const leiHtml = leis.map((lei) => {
      const { feitos, pendentes } = leituraDeHoje(lei);
      const ok = pendentes.length === 0;
      return `<a class="tile" href="#/lei/${esc(lei.id)}">
        <div class="muted small">Lei seca do dia · ${esc(lei.sigla)}</div>
        <div class="big">${ok ? "✓ Feito" : pendentes.length + " trecho(s)"}</div>
        <div class="small muted">${ok ? "Leitura de hoje concluída" : pendentes.map((d) => esc(d.rotulo)).join(" · ")}</div>
      </a>`;
    }).join("");

    $app.innerHTML = `
      <h1>Bons estudos! 📚</h1>
      <p class="muted">Um pouco por dia: lei seca, questões de prova e flashcards. Constância vence volume.</p>
      <div class="grid">
        <div class="tile"><div class="muted small">Sequência</div><div class="big">🔥 ${streak()} dia(s)</div><div class="small muted">dias seguidos estudando</div></div>
        <a class="tile" href="#/estudar?modo=revisao"><div class="muted small">Cards para hoje</div><div class="big">${vencidos + novos}</div><div class="small muted">${vencidos} revisão(ões) · ${novos} novo(s) · ${dominados} dominados</div></a>
        <a class="tile" href="#/provas"><div class="muted small">Questões de prova</div><div class="big">${sq.resp}/${sq.total}</div><div class="small muted">${sq.resp ? `${sq.pct}% de acerto` : "TJMS 2022, 2024 e 2025"}</div></a>
        ${leiHtml}
      </div>
      <div class="card" style="margin-top:1rem">
        <h2>Começar agora</h2>
        <div class="row">
          <a class="btn primary" href="#/questoes?filtro=pendentes">Resolver questões</a>
          <a class="btn" href="#/estudar?modo=revisao">Revisar cards do dia</a>
          ${leis[0] ? `<a class="btn" href="#/lei/${esc(leis[0].id)}">Ler lei seca de hoje</a>` : ""}
          <a class="btn" href="#/flashcards">Escolher matéria</a>
        </div>
      </div>`;
  }

  // ───────── Flashcards: escolher ─────────
  function viewFlashcards() {
    const cards = allCards();
    const tiles = materias().map((m) => {
      const cs = cards.filter((c) => c.materia === m);
      const v = cs.filter(vencido).length;
      const dom = cs.filter((c) => (state.cards[c.id]?.box || 0) >= 4).length;
      const pct = Math.round((dom / cs.length) * 100);
      const nq = cs.filter((c) => c.questao).length, nt = unique(cs.map((c) => c.tema)).length;
      return `<a class="tile" href="#/estudar?materia=${encodeURIComponent(m)}">
        <h3>${esc(m)}</h3>
        <div class="small muted">${nq} questões de prova${cs.length > nq ? ` + ${cs.length - nq} resumos` : ""} · ${nt} temas</div>
        <div class="small muted">${v} para revisar hoje</div>
        <div class="progress" style="margin-top:.5rem"><span style="width:${pct}%"></span></div>
        <div class="small muted">${pct}% dominado</div>
      </a>`;
    }).join("");

    $app.innerHTML = `
      <h1>Flashcards</h1>
      <p class="muted">Todas as questões das provas do TJMS (2022, 2024 e 2025) juntas, por matéria e tema. Toque no card para ver a resposta. “Errei” volta ainda hoje; “Acertei” espaça a revisão (1, 3, 7, 15, 30 dias).</p>
      <div class="row" style="margin-bottom:1rem">
        <a class="btn primary" href="#/estudar?modo=revisao">Revisar todos os vencidos</a>
        <a class="btn" href="#/estudar?modo=todos">Estudar tudo (embaralhado)</a>
      </div>
      <div class="grid">${tiles}</div>`;
  }

  // ───────── Flashcards: sessão ─────────
  function viewEstudar(_, q) {
    const materia = q.get("materia");
    const tema = q.get("tema");
    const prova = q.get("prova");
    const modo = q.get("modo") || "revisao";

    let base = allCards();
    if (materia) base = base.filter((c) => c.materia === materia);
    if (prova) base = base.filter((c) => (c.provas || []).includes(prova));
    const temas = unique(base.map((c) => c.tema)).sort((a, b) => a.localeCompare(b));
    if (tema) base = base.filter((c) => c.tema === tema);

    let fila = modo === "todos" ? [...base] : base.filter(vencido);
    fila.sort(() => Math.random() - 0.5);
    const total = fila.length;
    let feitos = 0, acertos = 0;

    const titulo = [materia, tema, prova && (provas().find((p) => p.id === prova)?.titulo || prova)].filter(Boolean).join(" · ") || "Todas as matérias";
    const linkFiltro = (extra) => {
      const p = new URLSearchParams(q); Object.entries(extra).forEach(([k, v]) => v == null ? p.delete(k) : p.set(k, v));
      return "#/estudar?" + p.toString();
    };

    const temaSel = temas.length > 1 || tema ? `<select id="temaSel">
        <option value="">Todos os temas</option>
        ${temas.map((t) => `<option ${t === tema ? "selected" : ""}>${esc(t)}</option>`).join("")}
      </select>` : "";

    $app.innerHTML = `
      <div class="row" style="margin-bottom:.75rem">
        <a href="#/flashcards" class="small">← Matérias</a>
      </div>
      <h1>${esc(titulo)}</h1>
      <div class="row" style="margin-bottom:1rem">
        ${temaSel}
        <a class="btn sm ${modo === "revisao" ? "primary" : ""}" href="${linkFiltro({ modo: "revisao" })}">Só vencidos</a>
        <a class="btn sm ${modo === "todos" ? "primary" : ""}" href="${linkFiltro({ modo: "todos" })}">Todos</a>
      </div>
      <div class="progress"><span id="bar" style="width:0%"></span></div>
      <p class="small muted" id="contador"></p>
      <div id="area"></div>`;

    const sel = document.getElementById("temaSel");
    if (sel) sel.onchange = () => { location.hash = linkFiltro({ tema: sel.value || null }); };

    const area = document.getElementById("area");
    const NOMES = ["Errei", "Difícil", "Acertei"];
    const hist = []; // cards já respondidos nesta sessão: { c, r }
    let pos = -1;    // -1 = card atual da fila; >= 0 = revendo hist[pos]

    function navHtml(podeVoltar, avancar) {
      return `<div class="row" style="margin-top:.75rem">
        <button class="btn sm" id="voltar" ${podeVoltar ? "" : "disabled"}>← Anterior</button>
        <span class="spacer"></span>
        ${avancar ? `<button class="btn sm" id="avancar">${avancar} →</button>` : ""}
      </div>`;
    }
    function ligarNav() {
      const v = document.getElementById("voltar"), a = document.getElementById("avancar");
      if (v) v.onclick = voltar;
      if (a) a.onclick = avancar;
    }
    function voltar() {
      if (pos === -1 && hist.length) pos = hist.length - 1;
      else if (pos > 0) pos--;
      mostrar();
    }
    function avancar() {
      if (pos >= 0) { pos = pos + 1 < hist.length ? pos + 1 : -1; }
      else if (fila.length > 1) fila.push(fila.shift()); // pular: vai para o fim da fila
      mostrar();
    }

    function mostrar() {
      document.getElementById("bar").style.width = total ? `${Math.round((feitos / total) * 100)}%` : "100%";
      document.getElementById("contador").textContent = total ? `${feitos} de ${total} · ${fila.length} na fila` : "";

      if (pos >= 0) { // revendo um card anterior
        const { c, r } = hist[pos];
        area.innerHTML = `
          <div class="card flash">
            <div><span class="chip accent">${esc(c.materia)}</span><span class="chip">${esc(c.tema)}</span><span class="chip">${esc(origem(c))}</span><span class="chip">você marcou: ${NOMES[r]}</span></div>
            ${frenteHtml(c)}
            ${versoHtml(c)}
          </div>
          ${navHtml(pos > 0, pos + 1 < hist.length ? "Próximo" : "Voltar ao atual")}`;
        ligarNav();
        return;
      }

      const c = fila[0];
      if (!c) {
        area.innerHTML = total
          ? `<div class="card empty"><h2>Sessão concluída! 🎉</h2><p>${acertos} acerto(s) de primeira em ${total} card(s).</p>
             <a class="btn primary" href="#/">Voltar ao início</a></div>`
          : `<div class="card empty"><h2>Nada para revisar aqui hoje ✓</h2>
             <p>Quer reforçar mesmo assim?</p><a class="btn primary" href="${linkFiltro({ modo: "todos" })}">Estudar todos deste filtro</a></div>`;
        return;
      }
      const s = state.cards[c.id];
      area.innerHTML = `
        <div class="card flash ${c.questao ? "questao" : ""}" id="flash">
          <div><span class="chip accent">${esc(c.materia)}</span><span class="chip">${esc(c.tema)}</span><span class="chip">${esc(origem(c))}</span>${s ? `<span class="chip">caixa ${s.box}</span>` : `<span class="chip">novo</span>`}</div>
          ${frenteHtml(c)}
          <div class="hint">toque para ver a resposta</div>
        </div>
        <div id="botoes"></div>
        ${navHtml(hist.length > 0, fila.length > 1 ? "Pular" : "")}`;
      ligarNav();
      const flash = document.getElementById("flash");
      flash.onclick = (e) => {
        if (flash.querySelector(".a") || e.target.closest("details")) return;
        flash.querySelector(".hint").remove();
        flash.insertAdjacentHTML("beforeend", versoHtml(c));
        document.getElementById("botoes").innerHTML = `
          <div class="answer-bar">
            <button class="btn bad" data-r="0">Errei</button>
            <button class="btn warn" data-r="1">Difícil</button>
            <button class="btn ok" data-r="2">Acertei</button>
          </div>`;
        document.querySelectorAll("[data-r]").forEach((b) => b.onclick = () => responder(c, +b.dataset.r));
      };
    }
    const errouNaSessao = new Set();
    function responder(c, r) {
      const s = state.cards[c.id] || { box: 0, due: hoje() };
      fila.shift();
      hist.push({ c, r });
      if (r === 0) {
        s.box = 0; s.due = hoje();
        errouNaSessao.add(c.id);
        fila.push(c); // volta para o fim da fila
      } else {
        s.box = r === 2 ? Math.min(s.box + 1, INTERVALOS.length - 1) : Math.max(1, s.box);
        s.due = addDias(r === 2 ? INTERVALOS[s.box] : 1);
        feitos++;
        if (!errouNaSessao.has(c.id) && r === 2) acertos++;
      }
      state.cards[c.id] = s;
      marcarDiaEstudado();
      mostrar();
    }

    // Atalhos no computador: ← →, espaço vira o card, 1/2/3 responde
    document.onkeydown = (e) => {
      if (!document.getElementById("area") || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.key === "ArrowLeft") voltar();
      else if (e.key === "ArrowRight") avancar();
      else if (e.key === " ") { e.preventDefault(); document.getElementById("flash")?.click(); }
      else if (["1", "2", "3"].includes(e.key)) document.querySelector(`[data-r="${+e.key - 1}"]`)?.click();
    };
    mostrar();
  }

  // ───────── Provas ─────────
  function viewProvas() {
    const qs = questoes();
    $app.innerHTML = `
      <h1>Provas</h1>
      <p class="muted">Questões reais das provas anteriores, com gabarito definitivo da banca e comentário.</p>
      ${provas().map((p) => {
        const daProva = qs.filter((x) => x.prova === p.id);
        const st = statsQuestoes(daProva);
        const porMat = unique(daProva.map((x) => x.materia)).map((m) => {
          const sm = statsQuestoes(daProva.filter((x) => x.materia === m));
          return `<a class="chip ${sm.resp ? "accent" : ""}" href="#/questoes?prova=${encodeURIComponent(p.id)}&materia=${encodeURIComponent(m)}">${esc(m)} · ${sm.resp}/${sm.total}</a>`;
        }).join("");
        const pct = st.total ? Math.round((st.resp / st.total) * 100) : 0;
        return `<div class="card">
          <h2>${esc(p.titulo)}</h2>
          <p class="small muted">${esc(p.cargo)} · ${esc(p.banca)} · prova em ${esc(p.data)}</p>
          <p class="small">${esc(p.formato)}</p>
          <div class="progress"><span style="width:${pct}%"></span></div>
          <p class="small muted">${st.resp} de ${st.total} respondidas${st.resp ? ` · ${st.acertos} acertos (${st.pct}%)` : ""}${daProva.length > st.total ? ` · ${daProva.length - st.total} anulada(s)` : ""}</p>
          <div style="margin-bottom:.75rem">${porMat}</div>
          <div class="row">
            <a class="btn primary sm" href="#/questoes?prova=${encodeURIComponent(p.id)}&filtro=pendentes">${st.resp ? "Continuar" : "Resolver prova"}</a>
            ${st.resp - st.acertos ? `<a class="btn sm" href="#/questoes?prova=${encodeURIComponent(p.id)}&filtro=erradas">Refazer erradas (${st.resp - st.acertos})</a>` : ""}
            <a class="btn sm" href="#/questoes?prova=${encodeURIComponent(p.id)}">Ver todas</a>
            ${p.pdf ? `<a class="btn sm" href="${esc(p.pdf)}" target="_blank" rel="noopener">Caderno (PDF)</a>` : ""}
            ${p.gabarito ? `<a class="btn sm" href="${esc(p.gabarito)}" target="_blank" rel="noopener">Gabarito (PDF)</a>` : ""}
          </div>
        </div>`;
      }).join("")}
      <div class="card small muted">Questões do caderno Tipo 1. Os 4 tipos de caderno só mudam a ordem; o gabarito foi conferido em todos.</div>`;
  }

  // ───────── Questões: resolver ─────────
  function viewQuestoes(_, q) {
    const prova = q.get("prova");
    const materia = q.get("materia");
    const filtro = q.get("filtro") || "todas";
    let base = questoes();
    if (prova) base = base.filter((x) => x.prova === prova);
    const mats = unique(base.map((x) => x.materia));
    if (materia) base = base.filter((x) => x.materia === materia);
    let lista = base;
    if (filtro === "pendentes") lista = base.filter((x) => !state.questoes[x.id] && !x.anulada);
    if (filtro === "erradas") lista = base.filter((x) => state.questoes[x.id] && !state.questoes[x.id].ok);

    const p = provas().find((x) => x.id === prova);
    const titulo = [p ? p.titulo : "Todas as provas", materia].filter(Boolean).join(" · ");
    const link = (extra) => {
      const u = new URLSearchParams(q); Object.entries(extra).forEach(([k, v]) => v == null ? u.delete(k) : u.set(k, v));
      return "#/questoes?" + u.toString();
    };
    const btnF = (id, nome) => `<a class="btn sm ${filtro === id ? "primary" : ""}" href="${link({ filtro: id })}">${nome}</a>`;

    $app.innerHTML = `
      <a href="#/provas" class="small">← Provas</a>
      <h1 style="margin-top:.5rem">${esc(titulo)}</h1>
      <div class="row" style="margin-bottom:1rem">
        <select id="matSel"><option value="">Todas as matérias</option>
          ${mats.map((m) => `<option ${m === materia ? "selected" : ""}>${esc(m)}</option>`).join("")}</select>
        ${btnF("todas", "Todas")}${btnF("pendentes", "Não respondidas")}${btnF("erradas", "Erradas")}
      </div>
      <div class="progress"><span id="bar" style="width:0%"></span></div>
      <p class="small muted" id="contador"></p>
      <div id="area"></div>`;
    document.getElementById("matSel").onchange = (e) => { location.hash = link({ materia: e.target.value || null }); };

    const area = document.getElementById("area");
    let i = 0;
    const riscadas = {}; // alternativas riscadas nesta sessão: { idQuestao: Set }

    function mostrar() {
      const st = statsQuestoes(lista);
      document.getElementById("bar").style.width = lista.length ? `${Math.round(((i + 1) / lista.length) * 100)}%` : "100%";
      document.getElementById("contador").textContent = lista.length
        ? `Questão ${i + 1} de ${lista.length} · ${st.resp} respondidas · ${st.acertos} acertos` : "";
      const x = lista[i];
      if (!x) {
        area.innerHTML = `<div class="card empty"><h2>${filtro === "erradas" ? "Nenhuma questão errada aqui 🎉" : filtro === "pendentes" ? "Você já respondeu todas deste filtro ✓" : "Nenhuma questão"}</h2>
          <a class="btn primary" href="${link({ filtro: "todas" })}">Ver todas</a></div>`;
        return;
      }
      const r = state.questoes[x.id];
      const riscos = riscadas[x.id] || (riscadas[x.id] = new Set());
      const pv = provas().find((y) => y.id === x.prova);
      const alts = Object.entries(x.alternativas).map(([L, t]) => {
        let cls = "alt";
        if (r) { if (L === x.gabarito) cls += " certa"; else if (L === r.resp) cls += " errada"; }
        if (riscos.has(L)) cls += " riscada";
        return `<div class="alt-row">
          <button class="${cls}" data-alt="${L}" ${r ? "disabled" : ""}><span class="letra">${L}</span><span>${t}</span></button>
          ${r ? "" : `<button class="riscar" data-riscar="${L}" title="Riscar alternativa">✂</button>`}
        </div>`;
      }).join("");
      const fb = r ? `
        <div class="card feedback ${x.anulada ? "" : r.ok ? "ok" : "bad"}">
          <strong>${x.anulada ? "Questão anulada pela banca" : r.ok ? "✓ Você acertou!" : `✗ Resposta correta: ${x.gabarito}`}</strong>
          <p style="margin:.5rem 0 0">${esc(x.comentario)}</p>
        </div>` : x.anulada ? `<div class="card notice small">Esta questão foi <strong>anulada</strong> pela banca. Resolva para treinar; ela não conta na estatística.</div>` : "";

      area.innerHTML = `
        <div class="card">
          <div><span class="chip accent">${esc(pv ? pv.sigla : x.prova)} · Q${x.n}</span><span class="chip">${esc(x.materia)}</span><span class="chip">${esc(x.tema)}</span></div>
          ${x.texto && window.TEXTOS[x.texto] ? `<details class="texto-apoio"><summary>📄 Ler o texto da questão</summary><div class="enun">${window.TEXTOS[x.texto]}</div></details>` : ""}
          <div class="enun">${x.enunciado}</div>
          <div class="alts">${alts}</div>
        </div>
        ${fb}
        <div class="row">
          <button class="btn sm" id="voltar" ${i > 0 ? "" : "disabled"}>← Anterior</button>
          ${r ? `<button class="btn sm" id="refazer">Responder de novo</button>` : ""}
          <a class="btn sm" href="${esc(x.pdf)}#page=${x.pagina}" target="_blank" rel="noopener">Ver no caderno (p. ${x.pagina})</a>
          <span class="spacer"></span>
          <button class="btn sm ${r ? "primary" : ""}" id="avancar" ${i + 1 < lista.length ? "" : "disabled"}>${r ? "Próxima" : "Pular"} →</button>
        </div>`;

      area.querySelectorAll("[data-alt]").forEach((b) => b.onclick = () => responder(x, b.dataset.alt));
      area.querySelectorAll("[data-riscar]").forEach((b) => b.onclick = () => {
        const L = b.dataset.riscar; riscos.has(L) ? riscos.delete(L) : riscos.add(L); mostrar();
      });
      document.getElementById("voltar").onclick = () => { if (i > 0) { i--; mostrar(); } };
      document.getElementById("avancar").onclick = () => { if (i + 1 < lista.length) { i++; mostrar(); } };
      const rf = document.getElementById("refazer");
      if (rf) rf.onclick = () => { delete state.questoes[x.id]; save(); mostrar(); };
    }
    function responder(x, L) {
      state.questoes[x.id] = { resp: L, ok: !x.anulada && L === x.gabarito, data: hoje() };
      marcarDiaEstudado();
      mostrar();
    }
    // Atalhos: ← → navegam, A–E respondem
    document.onkeydown = (e) => {
      if (!document.getElementById("area") || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.key === "ArrowLeft") document.getElementById("voltar")?.click();
      else if (e.key === "ArrowRight") document.getElementById("avancar")?.click();
      else if (/^[a-eA-E]$/.test(e.key)) document.querySelector(`[data-alt="${e.key.toUpperCase()}"]:not([disabled])`)?.click();
    };
    mostrar();
  }

  // ───────── Leis: lista ─────────
  function viewLeis() {
    const leis = allLeis();
    $app.innerHTML = `
      <h1>Lei seca</h1>
      <p class="muted">Leitura diária em pedacinhos. Você escolhe quantos trechos por dia; o site lembra onde parou.</p>
      <div class="grid">
        ${leis.map((lei) => {
          const ls = leiState(lei.id);
          const lidos = lei.dispositivos.filter((d) => ls.lidos[d.id]).length;
          const pct = Math.round((lidos / (lei.dispositivos.length || 1)) * 100);
          const { pendentes } = leituraDeHoje(lei);
          return `<a class="tile" href="#/lei/${esc(lei.id)}">
            <div class="chip accent">${esc(lei.sigla)}</div>
            <h3>${esc(lei.nome)}</h3>
            <div class="progress"><span style="width:${pct}%"></span></div>
            <div class="small muted">${lidos}/${lei.dispositivos.length} trechos · ${pct}%${ls.ciclos ? ` · ${ls.ciclos} volta(s) completa(s)` : ""}</div>
            <div class="small">${pendentes.length ? `Hoje: ${pendentes.length} trecho(s)` : "✓ Leitura de hoje feita"}</div>
          </a>`;
        }).join("")}
      </div>
      <div class="card" style="margin-top:1rem">
        <h2>Adicionar outra lei</h2>
        <p class="small muted">Copie o texto do Planalto (ex.: CPC, CPP, Código de Organização Judiciária de MS) e cole — o site separa artigo por artigo.</p>
        <a class="btn primary" href="#/importar">Importar lei</a>
      </div>`;
  }

  // ───────── Lei: leitura ─────────
  function viewLei(parts, q) {
    const lei = allLeis().find((l) => l.id === parts[1]);
    if (!lei) { $app.innerHTML = `<div class="card empty">Lei não encontrada. <a href="#/leis">Voltar</a></div>`; return; }
    const ls = leiState(lei.id);
    const aba = q.get("aba") || "hoje";
    const busca = (q.get("busca") || "").trim();
    const custom = state.customLeis.some((l) => l.id === lei.id);

    const realce = (txt) => {
      const t = esc(txt);
      if (!busca) return t;
      const re = new RegExp(esc(busca).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
      return t.replace(re, (m) => `<mark>${m}</mark>`);
    };
    const itemHtml = (d, comCheck) => `
      <div class="dispositivo ${ls.lidos[d.id] ? "lido" : ""}" id="d-${esc(d.id)}">
        <div class="row">
          <span class="rot">${esc(d.rotulo)}</span>
          ${d.quente ? `<span class="chip accent">🔥 muito cobrado</span>` : ""}
          ${d.caiu ? `<span class="chip">📝 caiu: ${esc(d.caiu)}</span>` : ""}
          <span class="spacer"></span>
          <button class="star" data-star="${esc(d.id)}" title="Marcar para revisar">${ls.estrelas[d.id] ? "⭐" : "☆"}</button>
        </div>
        ${d.secao ? `<div class="small muted">${esc(d.secao)}</div>` : ""}
        <div class="txt">${realce(d.texto)}</div>
        ${comCheck ? `<div class="tools"><button class="btn sm" data-toggle="${esc(d.id)}">${ls.lidos[d.id] ? "Desmarcar lido" : "Marcar como lido"}</button></div>` : ""}
      </div>`;

    let corpo = "";
    if (aba === "hoje") {
      const { feitos, pendentes, restante } = leituraDeHoje(lei);
      if (!pendentes.length && !feitos.length && restante === 0) {
        corpo = `<div class="card empty"><h2>Você leu a lei inteira! 🏆</h2>
          <p>Que tal começar outra volta? As estrelas são mantidas.</p>
          <button class="btn primary" id="novoCiclo">Começar nova volta</button></div>`;
      } else if (!pendentes.length) {
        corpo = `<div class="card empty"><h2>Leitura de hoje concluída ✓</h2>
          <p>${feitos.length} trecho(s) lido(s) hoje. Faltam ${restante} na lei.</p>
          <button class="btn" id="maisUm">Ler mais um trecho</button></div>
          <div class="card">${feitos.map((d) => itemHtml(d, false)).join("")}</div>`;
      } else {
        corpo = `<div class="card">${pendentes.map((d) => itemHtml(d, false)).join("")}</div>
          <button class="btn primary" id="concluir" style="width:100%">✓ Concluí a leitura de hoje</button>`;
      }
    } else if (aba === "estrelas") {
      const est = lei.dispositivos.filter((d) => ls.estrelas[d.id]);
      corpo = est.length ? `<div class="card">${est.map((d) => itemHtml(d, false)).join("")}</div>`
        : `<div class="card empty">Nenhum trecho marcado. Toque na ☆ de um dispositivo para guardar aqui.</div>`;
    } else {
      let lista = lei.dispositivos;
      const tituloDe = (d) => (d.secao || "").split(" › ")[0];
      const titulos = unique(lei.dispositivos.map(tituloDe).filter(Boolean));
      const titulo = q.get("titulo") || "";
      if (titulo) lista = lista.filter((d) => tituloDe(d) === titulo);
      if (busca) {
        const b = busca.toLowerCase();
        lista = lista.filter((d) => (d.rotulo + " " + d.texto).toLowerCase().includes(b));
      }
      if (aba === "quentes") lista = lista.filter((d) => d.quente);
      corpo = `<form id="buscaForm" class="row" style="margin-bottom:1rem">
          <input id="buscaInput" type="search" placeholder="Buscar na lei (ex.: habeas, estáveis)" value="${esc(busca)}" style="flex:1">
          <button class="btn">Buscar</button>
        </form>
        ${titulos.length > 1 ? `<select id="tituloSel" style="width:100%;margin-bottom:1rem">
          <option value="">Todos os títulos</option>
          ${titulos.map((t) => `<option ${t === titulo ? "selected" : ""}>${esc(t)}</option>`).join("")}
        </select>` : ""}
        <div class="card">${lista.length ? lista.map((d) => itemHtml(d, true)).join("") : `<div class="empty">Nada encontrado.</div>`}</div>`;
    }

    const lidos = lei.dispositivos.filter((d) => ls.lidos[d.id]).length;
    const pct = Math.round((lidos / (lei.dispositivos.length || 1)) * 100);
    const tab = (id, nome) => `<a class="btn sm ${aba === id ? "primary" : ""}" href="#/lei/${esc(lei.id)}?aba=${id}">${nome}</a>`;

    $app.innerHTML = `
      <a href="#/leis" class="small">← Leis</a>
      <h1 style="margin-top:.5rem">${esc(lei.nome)}</h1>
      <div class="progress"><span style="width:${pct}%"></span></div>
      <p class="small muted">${lidos} de ${lei.dispositivos.length} trechos lidos (${pct}%) ${lei.fonte ? `· <a href="${esc(lei.fonte)}" target="_blank" rel="noopener">texto oficial</a>` : ""}</p>
      ${lei.nota ? `<p class="small muted">${esc(lei.nota)}</p>` : ""}
      <div class="row" style="margin-bottom:1rem">
        ${tab("hoje", "📖 Hoje")}${tab("tudo", "Lei completa")}${tab("quentes", "🔥 Mais cobrados")}${tab("estrelas", "⭐ Marcados")}
        <span class="spacer"></span>
        <label class="small muted" style="margin:0;font-weight:400">Trechos/dia
          <select id="porDia">${[1, 2, 3, 4, 5, 6, 8, 10, 15].map((n) => `<option ${n === ls.porDia ? "selected" : ""}>${n}</option>`).join("")}</select>
        </label>
      </div>
      ${corpo}
      <div class="row" style="margin-top:1.5rem">
        <button class="btn sm" id="zerar">Zerar progresso desta lei</button>
        ${custom ? `<button class="btn sm" id="baixarLei">Baixar como arquivo .js</button><button class="btn sm bad" id="excluirLei">Excluir lei</button>` : ""}
      </div>`;

    const on = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
    document.getElementById("porDia").onchange = (e) => { ls.porDia = +e.target.value; save(); render(); };
    on("concluir", () => {
      leituraDeHoje(lei).pendentes.forEach((d) => ls.lidos[d.id] = hoje());
      marcarDiaEstudado(); render();
    });
    on("maisUm", () => {
      const n = ls.extra && ls.extra.dia === hoje() ? ls.extra.n : 0;
      ls.extra = { dia: hoje(), n: n + 1 }; save(); render();
    });
    on("novoCiclo", () => { ls.lidos = {}; ls.ciclos = (ls.ciclos || 0) + 1; save(); render(); });
    on("zerar", () => { if (confirm("Zerar o progresso de leitura desta lei? As estrelas ficam.")) { ls.lidos = {}; save(); render(); } });
    on("baixarLei", () => download(`${lei.id}.js`, leiParaJs(lei), "text/javascript"));
    on("excluirLei", () => {
      if (!confirm(`Excluir “${lei.nome}”?`)) return;
      state.customLeis = state.customLeis.filter((l) => l.id !== lei.id);
      delete state.leis[lei.id]; save(); location.hash = "#/leis";
    });
    const form = document.getElementById("buscaForm");
    if (form) form.onsubmit = (e) => {
      e.preventDefault();
      location.hash = `#/lei/${lei.id}?aba=${aba}&busca=${encodeURIComponent(document.getElementById("buscaInput").value)}${q.get("titulo") ? `&titulo=${encodeURIComponent(q.get("titulo"))}` : ""}`;
    };
    const sel = document.getElementById("tituloSel");
    if (sel) sel.onchange = () => {
      location.hash = `#/lei/${lei.id}?aba=${aba}${busca ? `&busca=${encodeURIComponent(busca)}` : ""}${sel.value ? `&titulo=${encodeURIComponent(sel.value)}` : ""}`;
    };
    $app.querySelectorAll("[data-star]").forEach((b) => b.onclick = () => {
      const id = b.dataset.star;
      if (ls.estrelas[id]) delete ls.estrelas[id]; else ls.estrelas[id] = true;
      save(); b.textContent = ls.estrelas[id] ? "⭐" : "☆";
    });
    $app.querySelectorAll("[data-toggle]").forEach((b) => b.onclick = () => {
      const id = b.dataset.toggle;
      if (ls.lidos[id]) delete ls.lidos[id]; else { ls.lidos[id] = hoje(); marcarDiaEstudado(); }
      save(); render();
    });
  }

  function leiParaJs(lei) {
    const { id, nome, sigla, fonte, nota, dispositivos } = lei;
    return "// Gerado pelo site. Salve em data/leis/ e adicione o <script> no index.html.\n" +
      "window.LEIS = window.LEIS || [];\nwindow.LEIS.push(" + JSON.stringify({ id, nome, sigla, fonte, nota, dispositivos }, null, 2) + ");\n";
  }

  // ───────── Importar lei ─────────
  // Separa um texto colado (ex.: do planalto.gov.br) em artigos.
  function parseLei(texto, limparNotas) {
    const linhas = texto.replace(/\r/g, "").split("\n").map((l) => l.trim()).filter(Boolean);
    const reArt = /^(?:Art|ART)\.?\s*(\d+(?:\.\d{3})*)\s*(?:[º°ª]|o(?![a-zà-ú]))?(-[A-Z])?\s*[.\-–]?\s*/;
    const reSecao = /^(PARTE|LIVRO|T[ÍI]TULO|CAP[ÍI]TULO|SE[ÇC][ÃA]O|SUBSE[ÇC][ÃA]O)\b/i;
    const disp = [];
    let secao = "", atual = null, pegarNomeSecao = false;

    for (let l of linhas) {
      if (limparNotas) l = l.replace(/\((Reda[çc][ãa]o dada|Inclu[íi]d[oa]|Vide|Revogad[oa]|Vig[êe]ncia|Regulamento|Promulga[çc][ãa]o)[^)]*\)/gi, "").trim();
      if (!l) continue;
      if (reSecao.test(l)) { secao = l; pegarNomeSecao = true; continue; }
      if (pegarNomeSecao && !reArt.test(l) && l === l.toUpperCase() && l.length < 140) { secao += " — " + l; pegarNomeSecao = false; continue; }
      pegarNomeSecao = false;
      const m = l.match(reArt);
      if (m) {
        const num = m[1].replace(/\.$/, "") + (m[2] || "");
        atual = { id: "a" + slug(num), secao, rotulo: `Art. ${num}${/^\d$/.test(num) ? "º" : ""}`, texto: l.slice(m[0].length) };
        // evita ids repetidos (ex.: artigos de leis alteradoras citadas)
        let base = atual.id, k = 2;
        while (disp.some((d) => d.id === atual.id)) atual.id = `${base}-${k++}`;
        disp.push(atual);
      } else if (atual) {
        atual.texto += "\n" + l;
      }
    }
    return disp.filter((d) => d.texto.trim());
  }

  function viewImportar() {
    $app.innerHTML = `
      <a href="#/leis" class="small">← Leis</a>
      <h1 style="margin-top:.5rem">Importar lei</h1>
      <div class="card">
        <ol class="small">
          <li>Abra a lei no <a href="https://www.planalto.gov.br/ccivil_03/" target="_blank" rel="noopener">planalto.gov.br</a> (ou site da ALEMS para leis estaduais).</li>
          <li>Selecione o texto a partir do “Art. 1º”, copie e cole abaixo.</li>
          <li>O site separa em artigos; cada artigo vira um trecho da leitura diária.</li>
        </ol>
        <label for="nome">Nome da lei</label>
        <input id="nome" placeholder="Ex.: Código de Processo Civil" style="width:100%">
        <label for="sigla">Sigla curta</label>
        <input id="sigla" placeholder="Ex.: CPC">
        <label for="fonte">Link do texto oficial (opcional)</label>
        <input id="fonte" placeholder="https://..." style="width:100%">
        <label for="texto">Texto da lei</label>
        <textarea id="texto" placeholder="Art. 1º ..."></textarea>
        <label style="font-weight:400"><input type="checkbox" id="limpar" checked> Remover notas como “(Redação dada pela Lei...)”</label>
        <div class="row" style="margin-top:1rem">
          <button class="btn" id="previa">Pré-visualizar</button>
          <button class="btn primary" id="salvar">Salvar lei</button>
        </div>
        <p class="small muted" id="info"></p>
      </div>
      <div id="preview"></div>`;

    const val = (id) => document.getElementById(id).value.trim();
    const gerar = () => parseLei(document.getElementById("texto").value, document.getElementById("limpar").checked);
    document.getElementById("previa").onclick = () => {
      const d = gerar();
      document.getElementById("info").textContent = `${d.length} artigo(s) encontrados.`;
      document.getElementById("preview").innerHTML = `<div class="card">${d.slice(0, 8).map((x) => `
        <div class="dispositivo"><span class="rot">${esc(x.rotulo)}</span>${x.secao ? `<div class="small muted">${esc(x.secao)}</div>` : ""}<div class="txt">${esc(x.texto)}</div></div>`).join("")}
        ${d.length > 8 ? `<p class="small muted">… e mais ${d.length - 8}.</p>` : ""}</div>`;
    };
    document.getElementById("salvar").onclick = () => {
      const nome = val("nome"), sigla = val("sigla") || nome;
      const d = gerar();
      if (!nome) return alert("Dê um nome para a lei.");
      if (!d.length) return alert("Não encontrei nenhum “Art.” no texto colado.");
      let id = slug(sigla) || "lei", k = 2;
      while (allLeis().some((l) => l.id === id)) id = `${slug(sigla)}-${k++}`;
      state.customLeis.push({ id, nome, sigla, fonte: val("fonte"), nota: "", dispositivos: d });
      save();
      location.hash = `#/lei/${id}`;
    };
  }

  // ───────── Meus cards + backup ─────────
  function viewMeus() {
    const ms = materias();
    $app.innerHTML = `
      <h1>Meus cards</h1>
      <div class="card">
        <h2>Criar card</h2>
        <label for="materia">Matéria</label>
        <input id="materia" list="listaMaterias" placeholder="Ex.: Direito Administrativo" style="width:100%">
        <datalist id="listaMaterias">${ms.map((m) => `<option value="${esc(m)}">`).join("")}</datalist>
        <label for="tema">Tema</label>
        <input id="tema" placeholder="Ex.: Atos administrativos" style="width:100%">
        <label for="prova">Prova (opcional)</label>
        <select id="prova"><option value="">—</option>${provas().map((p) => `<option value="${esc(p.id)}">${esc(p.titulo)}</option>`).join("")}</select>
        <label for="q">Pergunta (frente)</label>
        <textarea id="q" style="min-height:70px"></textarea>
        <label for="a">Resposta (verso)</label>
        <textarea id="a" style="min-height:100px"></textarea>
        <button class="btn primary" id="criar" style="margin-top:.75rem">Salvar card</button>
      </div>

      <div class="card">
        <h2>Cards criados por você (${state.customCards.length})</h2>
        ${state.customCards.length ? state.customCards.map((c) => `
          <div class="dispositivo">
            <div class="row"><span class="chip accent">${esc(c.materia)}</span><span class="chip">${esc(c.tema)}</span><span class="spacer"></span>
            <button class="btn sm bad" data-del="${esc(c.id)}">Excluir</button></div>
            <div><strong>${esc(c.q)}</strong></div>
            <div class="small muted" style="white-space:pre-line">${esc(c.a)}</div>
          </div>`).join("") : `<p class="muted small">Nenhum ainda. Dica: crie cards com os erros dos simulados.</p>`}
      </div>

      <div class="card">
        <h2>Backup</h2>
        <p class="small muted">O progresso fica salvo só neste navegador. Exporte para levar ao celular/computador ou para não perder.</p>
        <div class="row">
          <button class="btn" id="exportar">Exportar backup</button>
          <label class="btn" style="margin:0">Importar backup<input type="file" id="importar" accept=".json" hidden></label>
        </div>
      </div>`;

    document.getElementById("criar").onclick = () => {
      const g = (id) => document.getElementById(id).value.trim();
      if (!g("materia") || !g("q") || !g("a")) return alert("Preencha matéria, pergunta e resposta.");
      state.customCards.push({
        id: "meu-" + Date.now().toString(36), materia: g("materia"), tema: g("tema") || "Geral",
        provas: g("prova") ? [g("prova")] : [], q: g("q"), a: g("a")
      });
      save(); render();
    };
    $app.querySelectorAll("[data-del]").forEach((b) => b.onclick = () => {
      if (!confirm("Excluir este card?")) return;
      state.customCards = state.customCards.filter((c) => c.id !== b.dataset.del);
      delete state.cards[b.dataset.del]; save(); render();
    });
    document.getElementById("exportar").onclick = () =>
      download(`tjms-backup-${hoje()}.json`, JSON.stringify(state, null, 2), "application/json");
    document.getElementById("importar").onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try {
        const s = JSON.parse(await f.text());
        if (!s || typeof s !== "object" || !s.cards) throw new Error();
        if (!confirm("Substituir o progresso atual pelo backup?")) return;
        state = Object.assign(defaultState(), s); save(); render();
      } catch { alert("Arquivo de backup inválido."); }
    };
  }

  render();
})();

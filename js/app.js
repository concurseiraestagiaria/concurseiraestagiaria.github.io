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
    return { cards: {}, questoes: {}, leis: {}, dias: {}, customCards: [], customLeis: [], porDiaPadrao: 4,
      registros: [], minutosRevisao: 40, discursivas: [], temasDisc: [] };
  }
  let state = load();
  const nativo = window.AndroidApp; // presente quando roda dentro do app Android
  let timerBackup = null;
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { alert("Não consegui salvar o progresso neste navegador."); }
    if (nativo && !state.restaurarPendente) { // cópia automática (não grava backup vazio de instalação nova) em Download/RumoAprovacao (um arquivo por dia)
      clearTimeout(timerBackup);
      timerBackup = setTimeout(() => { try { nativo.backupAuto(JSON.stringify(state)); } catch (e) { /* segue */ } }, 2000);
    }
  }

  // ───────── Link do app Android (GitHub Releases) ─────────
  // Se o site não estiver em usuario.github.io/repositorio, coloque aqui o link completo do .apk.
  const APK_URL_FIXO = "";
  function apkUrl() {
    if (APK_URL_FIXO) return APK_URL_FIXO;
    if (location.protocol === "file:") return "android/RumoAprovacao.apk"; // aberto do computador: apk gerado localmente
    const m = location.hostname.match(/^([^.]+)\.github\.io$/i);
    if (!m) return "";
    const repo = location.pathname.split("/").filter(Boolean)[0] || `${m[1]}.github.io`;
    return `https://github.com/${m[1]}/${repo}/releases/latest/download/RumoAprovacao.apk`;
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
    if (nativo) { nativo.salvarArquivo(nome, conteudo, tipo); return; }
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
    grifoCtx = null; esconderBarraGrifo();
    const { parts, q } = parseHash();
    const rota = parts[0] || "inicio";
    document.querySelectorAll("[data-nav]").forEach((a) => {
      const ativo = a.dataset.nav === rota || ((rota === "lei" || rota === "juris") && a.dataset.nav === "leis") || (rota === "estudar" && a.dataset.nav === "flashcards") || (rota === "importar" && a.dataset.nav === "leis") || (rota === "questoes" && a.dataset.nav === "provas");
      a.classList.toggle("active", ativo);
    });
    document.querySelectorAll("[data-nav]").forEach((a) => {
      if ((rota === "diario" && a.dataset.nav === "revisao") || (rota === "treino" && a.dataset.nav === "discursiva")) a.classList.add("active");
    });
    clearInterval(window.__timer); document.onkeydown = null;
    const views = { inicio: viewInicio, flashcards: viewFlashcards, estudar: viewEstudar, provas: viewProvas, questoes: viewQuestoes, leis: viewLeis, lei: viewLei, juris: viewJuris, importar: viewImportar, meus: viewMeus,
      revisao: viewRevisao, diario: viewDiario, discursiva: viewDiscursiva, treino: viewTreino };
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

    const rv = revisaoDeHoje();
    const nItensRev = rv.principais.reduce((n, r) => n + itensDe(r).length, 0);
    const nFeitosRev = rv.principais.reduce((n, r) => n + itensDe(r).filter((it) => r.checks?.[it.k]).length, 0);
    const nRelOk = rv.relembrar.filter(({ r, n }) => r.etapas?.[n] === hoje()).length;
    const sem = semanaDisc();
    const diasProva = Math.ceil((new Date(DATA_PROVA + "T12:00") - new Date(hoje() + "T12:00")) / 864e5);

    $app.innerHTML = `
      ${state.restaurarPendente && nativo ? `<div class="card notice">
        <h2>Instalação nova</h2>
        <p class="small">Se você já usava o app, restaure seu progresso: toque no botão, abra a pasta <strong>Download/RumoAprovacao</strong> e escolha o arquivo mais recente (<em>backup-auto-…</em> ou <em>backup-atualizacao-…</em>).</p>
        <div class="row"><button class="btn primary" id="restaurar">Restaurar meu progresso</button><button class="btn sm" id="doZero">Começar do zero</button></div>
      </div>` : ""}
      <h1>Bons estudos! 📚</h1>
      <p class="muted">Rotina: estudar → anotar no Diário → revisar no dia seguinte (40 min) → 1 discursiva por semana.${diasProva > 0 ? ` <strong>Faltam ${diasProva} dias para a prova do TRF3.</strong>` : ""}</p>
      <div class="grid">
        <a class="tile" href="#/revisao"><div class="muted small">Revisão de hoje · ${state.minutosRevisao} min</div>
          <div class="big">${rv.principais.length ? (nFeitosRev === nItensRev ? "✓ Feita" : `${nFeitosRev}/${nItensRev}`) : rv.relembrar.length ? (nRelOk === rv.relembrar.length ? "✓ Feita" : `${nRelOk}/${rv.relembrar.length}`) : "—"}</div>
          <div class="small muted">${rv.principais.length ? rv.principais.map((r) => esc(r.materia)).join(" · ") : "Anote no Diário o que estudar hoje"}${rv.relembrar.length ? ` · +${rv.relembrar.length} relembrar` : ""}</div></a>
        <a class="tile" href="#/discursiva"><div class="muted small">Discursiva da semana</div>
          <div class="big">${sem.feita ? "✓ Feita" : "Pendente"}</div>
          <div class="small muted">${sem.feitas}/${sem.total} semanas até 31/01/2027</div></a>
        <div class="tile"><div class="muted small">Sequência</div><div class="big">🔥 ${streak()} dia(s)</div><div class="small muted">dias seguidos estudando</div></div>
        <a class="tile" href="#/estudar?modo=revisao"><div class="muted small">Cards para hoje</div><div class="big">${vencidos + novos}</div><div class="small muted">${vencidos} revisão(ões) · ${novos} novo(s) · ${dominados} dominados</div></a>
        <a class="tile" href="#/provas"><div class="muted small">Questões de prova</div><div class="big">${sq.resp}/${sq.total}</div><div class="small muted">${sq.resp ? `${sq.pct}% de acerto` : "TJMS 2022, 2024 e 2025"}</div></a>
        ${leiHtml}
        ${colecoes().length ? (() => {
          const { pendentes, feitos, col, previsto } = jurisDeHoje();
          const ok = !pendentes.length;
          return `<a class="tile" href="#/juris"><div class="muted small">Jurisprudência do dia${col ? ` · ${esc(col.curto)}` : ""}</div>
            <div class="big">${!previsto ? "—" : ok ? "✓ Feito" : pendentes.length + " item(ns)"}</div>
            <div class="small muted">${!previsto ? "Fim de semana: livre" : ok ? `${feitos.length} lido(s) hoje` : pendentes.map(({ it }) => esc(it.rotulo)).join(" · ")}</div></a>`;
        })() : ""}
      </div>
      <div class="card" style="margin-top:1rem">
        <h2>Começar agora</h2>
        <div class="row">
          <a class="btn primary" href="#/revisao">Revisar o que estudei</a>
          <a class="btn" href="#/diario">Anotar o estudo de hoje</a>
          <a class="btn" href="#/questoes?filtro=pendentes">Resolver questões</a>
          <a class="btn" href="#/estudar?modo=revisao">Revisar cards do dia</a>
          ${leis[0] ? `<a class="btn" href="#/lei/${esc(leis[0].id)}">Ler lei seca de hoje</a>` : ""}
          <a class="btn" href="#/flashcards">Escolher matéria</a>
        </div>
      </div>
      ${apkUrl() && !nativo ? `<div class="card" style="margin-top:1rem">
        <h2>📱 App para Android</h2>
        <p class="small muted">Funciona sem internet e guarda o progresso no celular, com backup automático diário em Downloads/RumoAprovacao.</p>
        <a class="btn primary" href="${esc(apkUrl())}">Baixar o app (.apk)</a>
        <details class="small" style="margin-top:.75rem"><summary>Como instalar e atualizar</summary>
          <ol>
            <li>Toque em <strong>Baixar o app</strong> e abra o arquivo baixado.</li>
            <li>Na primeira vez, o Android pede para <strong>permitir instalar apps</strong> desta origem: permita e volte.</li>
            <li>Para levar o progresso deste navegador: aqui em <a href="#/meus">Meus cards → Exportar backup</a>; no app, <strong>Meus cards → Importar backup</strong>.</li>
            <li><strong>Atualizar:</strong> baixe de novo e instale por cima. O progresso continua (e o app guarda uma cópia antes).</li>
          </ol>
        </details>
      </div>` : ""}`;
    const rb = document.getElementById("restaurar");
    if (rb) rb.onclick = () => nativo.escolherBackup();
    const dz = document.getElementById("doZero");
    if (dz) dz.onclick = () => { if (confirm("Começar sem restaurar o progresso?")) { delete state.restaurarPendente; save(); render(); } };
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
    const reg = q.get("reg");
    if (reg) base = base.filter((c) => c.reg === reg);
    if (materia) base = base.filter((c) => c.materia === materia);
    if (prova) base = base.filter((c) => (c.provas || []).includes(prova));
    const temas = unique(base.map((c) => c.tema)).sort((a, b) => a.localeCompare(b));
    if (tema) base = base.filter((c) => c.tema === tema);

    let fila = modo === "todos" ? [...base] : base.filter(vencido);
    fila.sort(() => Math.random() - 0.5);
    const total = fila.length;
    let feitos = 0, acertos = 0;

    const regObj = reg && state.registros.find((r) => r.id === reg);
    const titulo = [regObj && `Diário: ${regObj.materia} — ${regObj.titulo}`, materia, tema, prova && (provas().find((p) => p.id === prova)?.titulo || prova)].filter(Boolean).join(" · ") || "Todas as matérias";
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
        ${colecoes().length ? (() => {
          const { pendentes, col, previsto } = jurisDeHoje();
          const js = jurisState();
          const total = colecoes().reduce((n, c) => n + itensLeitura(c).length, 0);
          const lidos = colecoes().reduce((n, c) => n + itensLeitura(c).filter((it) => js.lidos[it.id]).length, 0);
          return `<a class="tile" href="#/juris">
            <div class="chip accent">STF · STJ</div>
            <h3>⚖️ Jurisprudência</h3>
            <div class="progress"><span style="width:${Math.round((lidos / (total || 1)) * 100)}%"></span></div>
            <div class="small muted">${lidos}/${total} itens · súmulas e repetitivos</div>
            <div class="small">${!previsto ? "Fim de semana: livre" : pendentes.length ? `Hoje: ${pendentes.length} · ${esc(col.curto)}` : "✓ Jurisprudência de hoje feita"}</div>
          </a>`;
        })() : ""}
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

    if (!ls.grifos) ls.grifos = {};
    grifoCtx = { lei, ls, busca };
    // Artigo longo é dividido em vários trechos: "Art. 5º, IV a IX" → "Art. 5º".
    const artigoDe = (d) => d.rotulo.split(/,| \(/)[0].trim();
    // Trechos do mesmo artigo que vêm antes do primeiro trecho da lista (ex.: o caput lido ontem).
    const contextoDe = (lista) => {
      if (!lista.length) return [];
      const ctx = [], art = artigoDe(lista[0]);
      for (let j = lei.dispositivos.indexOf(lista[0]) - 1; j >= 0 && artigoDe(lei.dispositivos[j]) === art; j--) ctx.unshift(lei.dispositivos[j]);
      return ctx;
    };
    const contextoHtml = (lista) => {
      const ctx = contextoDe(lista);
      if (!ctx.length) return "";
      const quando = (d) => typeof ls.lidos[d.id] === "string" ? `lido em ${dataCurta(ls.lidos[d.id])}` : "ainda não lido";
      const item = (d) => itemHtml(d, false, `<span class="chip">↩ ${quando(d)}</span>`);
      const visiveis = ctx.slice(-2), antes = ctx.slice(0, -2);
      return `<div class="contexto-anterior">
        <div class="small muted">↩ Começo do ${esc(artigoDe(lista[0]))}, para ler o trecho de hoje no contexto:</div>
        ${antes.length ? `<details><summary class="small">Ver os ${antes.length} trecho(s) anteriores do artigo</summary>${antes.map(item).join("")}</details>` : ""}
        ${visiveis.map(item).join("")}
      </div>`;
    };
    // Dias em que houve leitura (mais recente primeiro), sem contar hoje.
    const diasLidos = unique(Object.values(ls.lidos).filter((v) => typeof v === "string" && v < hoje())).sort().reverse();
    const itemHtml = (d, comCheck, selo = "") => `
      <div class="dispositivo ${ls.lidos[d.id] ? "lido" : ""} ${selo ? "anterior" : ""}" ${selo ? "" : `id="d-${esc(d.id)}"`}>
        <div class="row">
          <span class="rot">${esc(d.rotulo)}</span>
          ${d.epigrafe ? `<span class="small muted">${esc(d.epigrafe)}</span>` : ""}
          ${d.quente ? `<span class="chip accent">🔥 muito cobrado</span>` : ""}
          ${d.caiu ? `<span class="chip">📝 caiu: ${esc(d.caiu)}</span>` : ""}
          ${(() => { const n = jurisDoDispositivo(lei.id, d.id).length; return n ? `<a class="chip accent" href="#/juris?aba=tudo&disp=${esc(lei.id)}:${esc(d.id)}" title="Jurisprudência ligada a este trecho">⚖️ ${n} jurisprudência${n > 1 ? "s" : ""}</a>` : ""; })()}
          ${selo}
          <span class="spacer"></span>
          <button class="star" data-star="${esc(d.id)}" title="Marcar para revisar">${ls.estrelas[d.id] ? "⭐" : "☆"}</button>
        </div>
        ${d.secao ? `<div class="small muted">${esc(d.secao)}</div>` : ""}
        <div class="txt" data-d="${esc(d.id)}">${textoGrifadoHtml(d.texto, ls.grifos[d.id], busca)}</div>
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
          <div class="card">${contextoHtml(feitos)}${feitos.map((d) => itemHtml(d, false)).join("")}</div>`;
      } else {
        corpo = `<div class="card">${contextoHtml(pendentes)}${pendentes.map((d) => itemHtml(d, false)).join("")}</div>
          <button class="btn primary" id="concluir" style="width:100%">✓ Concluí a leitura de hoje</button>`;
      }
      if (diasLidos.length) corpo += `<p class="small" style="margin-top:1rem"><a href="#/lei/${esc(lei.id)}?aba=dias">← Reler a leitura de ${dataBR(diasLidos[0])} e dias anteriores</a></p>`;
    } else if (aba === "dias") {
      const dia = diasLidos.includes(q.get("dia")) ? q.get("dia") : diasLidos[0];
      if (!dia) corpo = `<div class="card empty">Nenhuma leitura de dias anteriores ainda. Os trechos que você concluir aparecem aqui nos próximos dias.</div>`;
      else {
        const i = diasLidos.indexOf(dia), maisAntigo = diasLidos[i + 1], maisNovo = diasLidos[i - 1];
        const lista = lei.dispositivos.filter((d) => ls.lidos[d.id] === dia);
        const ir = (d) => `#/lei/${esc(lei.id)}?aba=dias&dia=${d}`;
        corpo = `<div class="row" style="margin-bottom:1rem">
            ${maisAntigo ? `<a class="btn sm" href="${ir(maisAntigo)}">← ${dataCurta(maisAntigo)}</a>` : `<button class="btn sm" disabled>←</button>`}
            <select id="diaSel" style="flex:1">${diasLidos.map((d) => `<option value="${d}" ${d === dia ? "selected" : ""}>${dataBR(d)} · ${lei.dispositivos.filter((x) => ls.lidos[x.id] === d).length} trecho(s)</option>`).join("")}</select>
            ${maisNovo ? `<a class="btn sm" href="${ir(maisNovo)}">${dataCurta(maisNovo)} →</a>` : `<a class="btn sm" href="#/lei/${esc(lei.id)}?aba=hoje">Hoje →</a>`}
          </div>
          <div class="card">${contextoHtml(lista)}${lista.map((d) => itemHtml(d, false)).join("")}</div>`;
      }
    } else if (aba === "grifos") {
      const cor = q.get("cor") || "";
      const comGrifo = lei.dispositivos.filter((d) => (ls.grifos[d.id] || []).length);
      const conta = (c) => comGrifo.filter((d) => ls.grifos[d.id].some((g) => g.c === c)).length;
      const lista = cor ? comGrifo.filter((d) => ls.grifos[d.id].some((g) => g.c === cor)) : comGrifo;
      const filtro = (c, nome, n) => `<a class="btn sm ${cor === c ? "primary" : ""}" href="#/lei/${esc(lei.id)}?aba=grifos${c ? `&cor=${c}` : ""}">${nome} (${n})</a>`;
      corpo = comGrifo.length ? `<div class="row" style="margin-bottom:1rem">
          ${filtro("", "Todos", comGrifo.length)}
          ${CORES_GRIFO.map((c) => filtro(c.id, `<span class="g-dot g-${c.id}"></span>${c.nome}`, conta(c.id))).join("")}
        </div>
        <div class="card">${lista.length ? lista.map((d) => itemHtml(d, false)).join("") : `<div class="empty">Nenhum grifo dessa cor.</div>`}</div>`
        : `<div class="card empty">Nenhum trecho grifado ainda. Na leitura, selecione um pedaço do texto (no celular: toque e segure) e escolha a cor na barra que aparece embaixo.</div>`;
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
      if (q.get("ver")) lista = lista.filter((d) => d.id === q.get("ver"));
      if (busca) {
        const b = busca.toLowerCase();
        lista = lista.filter((d) => (d.rotulo + " " + (d.epigrafe || "") + " " + d.texto).toLowerCase().includes(b));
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
        ${q.get("ver") ? `<p class="small"><a href="#/lei/${esc(lei.id)}?aba=tudo">← Mostrar a lei inteira</a></p>` : ""}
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
        ${tab("hoje", "📖 Hoje")}${diasLidos.length ? tab("dias", "📅 Dias anteriores") : ""}${tab("tudo", "Lei completa")}${tab("quentes", "🔥 Mais cobrados")}${tab("estrelas", "⭐ Marcados")}${tab("grifos", "🖍️ Grifados")}
        <span class="spacer"></span>
        <label class="small muted" style="margin:0;font-weight:400">Trechos/dia
          <select id="porDia">${[1, 2, 3, 4, 5, 6, 8, 10, 15].map((n) => `<option ${n === ls.porDia ? "selected" : ""}>${n}</option>`).join("")}</select>
        </label>
      </div>
      <p class="small muted grifo-dica">🖍️ Marca-texto: selecione um trecho (no celular, toque e segure) e escolha a cor —
        ${CORES_GRIFO.map((c) => `<span class="grifo g-${c.id}">${c.nome}</span>`).join(" ")}. Toque num grifo para trocar a cor ou apagar.</p>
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
    const diaSel = document.getElementById("diaSel");
    if (diaSel) diaSel.onchange = () => { location.hash = `#/lei/${lei.id}?aba=dias&dia=${diaSel.value}`; };
    const sel = document.getElementById("tituloSel");
    if (sel) sel.onchange = () => {
      location.hash = `#/lei/${lei.id}?aba=${aba}${busca ? `&busca=${encodeURIComponent(busca)}` : ""}${sel.value ? `&titulo=${encodeURIComponent(sel.value)}` : ""}`;
    };
    $app.querySelectorAll("[data-star]").forEach((b) => b.onclick = () => {
      const id = b.dataset.star;
      if (ls.estrelas[id]) delete ls.estrelas[id]; else ls.estrelas[id] = true;
      save(); b.textContent = ls.estrelas[id] ? "⭐" : "☆";
    });
    $app.querySelectorAll(".txt[data-d]").forEach((el) => el.onclick = (e) => {
      const m = e.target.closest("mark.grifo");
      const sel = document.getSelection();
      if (!m || (sel && !sel.isCollapsed)) return;
      grifoTocado = { dId: el.dataset.d, gi: +m.dataset.gi };
      mostrarBarraGrifo("toque");
    });
    $app.querySelectorAll("[data-toggle]").forEach((b) => b.onclick = () => {
      const id = b.dataset.toggle;
      if (ls.lidos[id]) delete ls.lidos[id]; else { ls.lidos[id] = hoje(); marcarDiaEstudado(); }
      save(); render();
    });
  }

  // ───────── Jurisprudência ─────────
  // Coleções em data/juris/*.js (window.JURIS), geradas por gerar_juris.py só com texto oficial
  // (STF/STJ, domínio público ou CC-BY). Comentário do Damásio fica no site deles: aqui só o link.
  // Leitura diária em rodízio (10–15 min): cada dia da semana tem uma coleção; tema repetitivo "pesa" 2.
  const RODIZIO = { 1: "sv", 2: "stf-sumulas", 3: "stj-sumulas", 4: "stf-rg", 5: "stj-temas" };
  const NOMES_RODIZIO = { "sv": "Súmulas Vinculantes", "stf-sumulas": "Súmulas do STF", "stj-sumulas": "Súmulas do STJ", "stf-rg": "Repercussão geral (STF)", "stj-temas": "Repetitivos do STJ" };
  const DIAS_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  const colecoes = () => window.JURIS || [];
  const colecao = (id) => colecoes().find((c) => c.id === id);
  function jurisState() {
    if (!state.juris) state.juris = { lidos: {}, estrelas: {}, porDia: 4, areas: ["Administrativo", "Constitucional"], ciclos: {} };
    if (!state.juris.v2) { state.juris.v2 = true; if (!state.juris.areas.includes("Constitucional")) state.juris.areas.push("Constitucional"); } // súmulas do STF entraram depois
    return state.juris;
  }
  // itens que entram na leitura (súmulas do STF/STJ filtradas pelas áreas escolhidas)
  const COM_AREAS = ["stf-sumulas", "stj-sumulas"];
  const itensLeitura = (c) => COM_AREAS.includes(c.id) ? c.itens.filter((it) => jurisState().areas.includes(it.area)) : c.itens;
  const areasJuris = () => unique(colecoes().filter((c) => COM_AREAS.includes(c.id)).flatMap((c) => c.itens.map((it) => it.area))).sort();
  const pesoDe = (c) => c.peso || 1;
  const diaSemana = () => new Date(hoje() + "T12:00").getDay();
  // Coleção do dia; se a do dia ainda não tem conteúdo (ou acabou), segue para a próxima do rodízio com itens pendentes.
  function colecaoDoDia() {
    const js = jurisState(), d = diaSemana();
    if (js.hojeCol && js.hojeCol.dia === hoje() && colecao(js.hojeCol.id)) return { col: colecao(js.hojeCol.id), previsto: RODIZIO[d], trocada: js.hojeCol.trocada };
    if (!RODIZIO[d]) return { col: null, previsto: null };
    const ordem = [1, 2, 3, 4, 5].map((n) => RODIZIO[((d - 1 + n - 1) % 5) + 1]);
    const temPendente = (c) => c && itensLeitura(c).some((it) => !js.lidos[it.id]);
    const id = ordem.find((id) => temPendente(colecao(id)));
    return { col: id ? colecao(id) : null, previsto: RODIZIO[d], trocada: id !== RODIZIO[d] };
  }
  function jurisDeHoje() {
    const js = jurisState();
    const todos = colecoes().flatMap((c) => c.itens.map((it) => ({ it, c })));
    const feitos = todos.filter(({ it }) => js.lidos[it.id] === hoje());
    const { col, previsto, trocada } = colecaoDoDia();
    if (!col) return { feitos, pendentes: [], col, previsto, trocada };
    const usado = feitos.reduce((n, { c }) => n + pesoDe(c), 0);
    const extra = js.extra && js.extra.dia === hoje() ? js.extra.n : 0;
    const n = Math.max(0, Math.floor((js.porDia + extra * pesoDe(col) - usado) / pesoDe(col)));
    const faltam = itensLeitura(col).filter((it) => !js.lidos[it.id]);
    return { feitos, pendentes: faltam.slice(0, n).map((it) => ({ it, c: col })), col, previsto, trocada, restante: faltam.length };
  }
  // índice lei → dispositivo → itens de jurisprudência ligados
  let jurisIdx = null;
  function jurisDoDispositivo(leiId, dId) {
    if (!jurisIdx) {
      jurisIdx = {};
      colecoes().forEach((c) => c.itens.forEach((it) => (it.disp || []).forEach((v) => {
        const k = v.lei + ":" + v.id; (jurisIdx[k] = jurisIdx[k] || []).push({ it, c });
      })));
    }
    return jurisIdx[leiId + ":" + dId] || [];
  }
  function rotuloDisp(v) {
    const lei = allLeis().find((l) => l.id === v.lei);
    const d = lei && lei.dispositivos.find((x) => x.id === v.id);
    return lei && d ? `${lei.sigla}, ${d.rotulo}` : "";
  }
  function jurisItemHtml({ it, c }, comCheck) {
    const js = jurisState();
    const vinc = (it.disp || []).map((v) => { const r = rotuloDisp(v); return r ? `<a class="chip accent" href="#/lei/${esc(v.lei)}?aba=tudo&ver=${esc(v.id)}">📜 ${esc(r)}</a>` : ""; }).join("");
    const refs = (it.refs || []).map((r) => `<span class="chip">📜 ${esc(r)}</span>`).join("");
    return `<div class="dispositivo juris-card ${js.lidos[it.id] ? "lido" : ""}" id="j-${esc(it.id)}">
      <div class="row">
        <span class="rot">${esc(it.rotulo)}</span>
        ${it.area && it.area !== "Súmula Vinculante" ? `<span class="chip">${esc(it.area)}</span>` : ""}
        ${it.data ? `<span class="small muted">${esc(it.data)}</span>` : ""}
        <span class="spacer"></span>
        <button class="star" data-jstar="${esc(it.id)}" title="Marcar para revisar">${js.estrelas[it.id] ? "⭐" : "☆"}</button>
      </div>
      ${it.questao ? `<div class="small muted" style="margin-top:.3rem"><strong>Tese firmada:</strong></div>` : ""}
      <div class="txt">${esc(it.texto)}</div>
      ${it.questao ? `<details class="small" style="margin-top:.4rem"><summary>Questão julgada</summary>${esc(it.questao)}</details>` : ""}
      ${it.obs ? `<details class="small" style="margin-top:.4rem"><summary>Observação do STF</summary><div style="white-space:pre-line">${esc(it.obs)}</div></details>` : ""}
      ${it.nota ? `<div class="small muted" style="margin-top:.3rem">ℹ️ ${esc(it.nota)}</div>` : ""}
      ${vinc || refs ? `<div class="row juris-vinc">${vinc}${refs}</div>` : ""}
      <div class="row juris-links">
        <a class="btn sm" href="${esc(it.damasio)}" target="_blank" rel="noopener">📘 Ler comentário no Damásio ↗</a>
        ${it.oficial ? `<a class="btn sm" href="${esc(it.oficial)}" target="_blank" rel="noopener">🏛️ Página oficial ↗</a>` : ""}
        ${comCheck ? `<span class="spacer"></span><button class="btn sm" data-jtoggle="${esc(it.id)}">${js.lidos[it.id] ? "Desmarcar lido" : "Marcar como lido"}</button>` : ""}
      </div>
    </div>`;
  }
  function viewJuris(_, q) {
    const js = jurisState();
    const aba = q.get("aba") || "hoje";
    const tab = (id, nome) => `<a class="btn sm ${aba === id ? "primary" : ""}" href="#/juris?aba=${id}">${nome}</a>`;
    const total = colecoes().reduce((n, c) => n + itensLeitura(c).length, 0);
    const lidos = colecoes().reduce((n, c) => n + itensLeitura(c).filter((it) => js.lidos[it.id]).length, 0);
    let corpo = "";
    if (aba === "hoje") {
      const { feitos, pendentes, col, previsto, trocada, restante } = jurisDeHoje();
      const aviso = !previsto ? `<div class="card notice small">Fim de semana: sem jurisprudência no rodízio. Se quiser adiantar, use <a href="#/juris?aba=tudo">Tudo</a>.</div>`
        : trocada && col ? `<div class="card notice small">Hoje seria <strong>${esc(NOMES_RODIZIO[previsto])}</strong>${colecao(previsto) ? " (já lidas)" : " (ainda sem conteúdo no app)"}; seguindo com <strong>${esc(col.nome)}</strong>.${previsto === "stf-rg" ? ` Se sobrar tempo, leia um tema no <a href="https://juris.damasio.com.br/temas/stf" target="_blank" rel="noopener">Damásio Juris ↗</a>.` : ""}</div>` : "";
      if (col && !pendentes.length && !feitos.length) corpo = `${aviso}<div class="card empty">Nada pendente hoje.</div>`;
      else if (col && !pendentes.length) corpo = `${aviso}<div class="card empty"><h2>Jurisprudência de hoje concluída ✓</h2>
          <p>${feitos.length} item(ns) lido(s) hoje. Faltam ${restante} em ${esc(col.curto)}.</p>
          <button class="btn" id="jMais">Ler mais um</button></div>
          <div class="card">${feitos.map((x) => jurisItemHtml(x, false)).join("")}</div>`;
      else if (col) corpo = `${aviso}<p class="small muted">Hoje: <strong>${esc(col.nome)}</strong> · ${restante} pendente(s) nesta coleção.</p>
          <div class="card">${feitos.map((x) => jurisItemHtml(x, false)).join("")}${pendentes.map((x) => jurisItemHtml(x, false)).join("")}</div>
          <button class="btn primary" id="jConcluir" style="width:100%">✓ Concluí a jurisprudência de hoje</button>`;
      else corpo = aviso || `<div class="card empty"><h2>Você leu tudo! 🏆</h2><p>Comece outra volta em uma coleção na aba Tudo.</p></div>`;
    } else if (aba === "estrelas") {
      const lista = colecoes().flatMap((c) => c.itens.filter((it) => js.estrelas[it.id]).map((it) => ({ it, c })));
      corpo = lista.length ? `<div class="card">${lista.map((x) => jurisItemHtml(x, true)).join("")}</div>` : `<div class="card empty">Nenhum item marcado. Toque na ☆ para guardar aqui.</div>`;
    } else {
      const disp = q.get("disp");
      const colId = q.get("col") || "";
      const busca = (q.get("busca") || "").trim();
      let lista, titulo = "";
      if (disp) {
        const [leiId, dId] = disp.split(":");
        lista = jurisDoDispositivo(leiId, dId);
        titulo = `<p class="small">Ligado a <strong>${esc(rotuloDisp({ lei: leiId, id: dId }))}</strong> · <a href="#/lei/${esc(leiId)}?aba=tudo&ver=${esc(dId)}">ver na lei seca</a> · <a href="#/juris?aba=tudo">ver tudo</a></p>`;
      } else {
        const cs = colId ? [colecao(colId)].filter(Boolean) : colecoes();
        lista = cs.flatMap((c) => (colId ? c.itens : itensLeitura(c)).map((it) => ({ it, c })));
        if (COM_AREAS.includes(colId) && q.get("area")) lista = lista.filter(({ it }) => it.area === q.get("area"));
        if (busca) { const b = busca.toLowerCase(); lista = lista.filter(({ it }) => (it.rotulo + " " + it.texto + " " + (it.questao || "")).toLowerCase().includes(b)); }
      }
      const link = (extra) => { const u = new URLSearchParams(q); u.set("aba", "tudo"); Object.entries(extra).forEach(([k, v]) => v ? u.set(k, v) : u.delete(k)); return "#/juris?" + u.toString(); };
      const areas = colId ? unique(colecao(colId)?.itens.map((it) => it.area) || []).sort() : [];
      const MAX = 60;
      corpo = `${titulo}${disp ? "" : `
        <form id="jBusca" class="row" style="margin-bottom:.6rem">
          <input id="jBuscaInput" type="search" placeholder="Buscar (ex.: concurso, servidor, nepotismo)" value="${esc(busca)}" style="flex:1">
          <button class="btn">Buscar</button>
        </form>
        <div class="row" style="flex-wrap:wrap;gap:.4rem;margin-bottom:.6rem">
          <a class="btn sm ${!colId ? "primary" : ""}" href="${link({ col: null, area: null })}">Todas</a>
          ${colecoes().map((c) => `<a class="btn sm ${colId === c.id ? "primary" : ""}" href="${link({ col: c.id, area: null })}">${esc(c.curto)}</a>`).join("")}
        </div>
        ${COM_AREAS.includes(colId) ? `<div class="row" style="flex-wrap:wrap;gap:.4rem;margin-bottom:.6rem">${areas.map((a) => `<a class="chip ${q.get("area") === a ? "accent" : ""}" href="${link({ area: q.get("area") === a ? null : a })}">${esc(a)}</a>`).join("")}</div>` : ""}`}
        <p class="small muted">${lista.length} item(ns)${lista.length > MAX ? ` — mostrando ${MAX}; use a busca para achar outros` : ""}.</p>
        <div class="card">${lista.length ? lista.slice(0, MAX).map((x) => jurisItemHtml(x, true)).join("") : `<div class="empty">Nada encontrado.</div>`}</div>`;
    }
    const areas = areasJuris();
    $app.innerHTML = `
      <a href="#/leis" class="small">← Lei seca</a>
      <h1 style="margin-top:.5rem">⚖️ Jurisprudência</h1>
      <div class="card notice small">📌 Material de estudo; confira o texto atual na fonte oficial. Súmulas antigas podem ter sido superadas, e a área de cada item é uma classificação automática.</div>
      <div class="progress" style="margin:.4rem 0"><span style="width:${Math.round((lidos / (total || 1)) * 100)}%"></span></div>
      <p class="small muted">${lidos} de ${total} itens lidos · rodízio: ${[1, 2, 3, 4, 5].map((d) => `<span class="${diaSemana() === d ? "" : "muted"}">${DIAS_SEMANA[d]} ${esc(NOMES_RODIZIO[RODIZIO[d]])}${colecao(RODIZIO[d]) ? "" : " (sem fonte aberta ainda)"}</span>`).join(" · ")}</p>
      <div class="row" style="flex-wrap:wrap;gap:.4rem;margin:.6rem 0">
        ${tab("hoje", "📖 Hoje")}${tab("tudo", "Tudo")}${tab("estrelas", "⭐ Marcados")}
        <span class="spacer"></span>
        <label class="small">Por dia <select id="jPorDia">${[2, 4, 6, 8].map((n) => `<option value="${n}" ${n === js.porDia ? "selected" : ""}>${n === 4 ? "4 (~10–15 min)" : n}</option>`).join("")}</select></label>
      </div>
      ${aba === "hoje" ? `<details class="small" style="margin-bottom:.6rem"><summary>Áreas das súmulas (STF e STJ) que entram na leitura</summary>
        <div class="row" style="flex-wrap:wrap;gap:.6rem;margin-top:.4rem">${areas.map((a) => `<label><input type="checkbox" data-jarea="${esc(a)}" ${js.areas.includes(a) ? "checked" : ""}> ${esc(a)}</label>`).join("")}</div></details>` : ""}
      ${corpo}
      <div class="small muted" style="margin-top:1rem">
        <p><strong>Fontes:</strong> ${colecoes().map((c) => `${esc(c.nome)} — ${esc(c.fonte)}`).join("<br>")}</p>
        <p>Julgados comentados (para ler no site deles): <a href="https://juris.damasio.com.br/jurisprudencia/tribunal/stf" target="_blank" rel="noopener">STF ↗</a> · <a href="https://juris.damasio.com.br/jurisprudencia/tribunal/stj" target="_blank" rel="noopener">STJ ↗</a> · <a href="https://juris.damasio.com.br/temas/stf" target="_blank" rel="noopener">Repercussão geral ↗</a></p>
        <p>Os botões “Ler comentário no Damásio” abrem o <a href="https://juris.damasio.com.br" target="_blank" rel="noopener">Damásio Juris</a>; o comentário é conteúdo deles e não é copiado para o app.</p>
      </div>`;

    const on = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
    document.getElementById("jPorDia").onchange = (e) => { js.porDia = +e.target.value; save(); render(); };
    on("jConcluir", () => {
      const { pendentes, col, trocada } = jurisDeHoje();
      js.hojeCol = { dia: hoje(), id: col.id, trocada };
      pendentes.forEach(({ it }) => js.lidos[it.id] = hoje());
      marcarDiaEstudado(); save(); render(); scrollTo(0, 0);
    });
    on("jMais", () => { const n = js.extra && js.extra.dia === hoje() ? js.extra.n : 0; js.extra = { dia: hoje(), n: n + 1 }; save(); render(); });
    const form = document.getElementById("jBusca");
    if (form) form.onsubmit = (e) => {
      e.preventDefault();
      const u = new URLSearchParams(q); u.set("aba", "tudo"); const v = document.getElementById("jBuscaInput").value.trim();
      if (v) u.set("busca", v); else u.delete("busca");
      location.hash = "#/juris?" + u.toString();
    };
    $app.querySelectorAll("[data-jarea]").forEach((cb) => cb.onchange = () => {
      const a = cb.dataset.jarea;
      js.areas = cb.checked ? unique([...js.areas, a]) : js.areas.filter((x) => x !== a);
      save(); render();
    });
    $app.querySelectorAll("[data-jstar]").forEach((b) => b.onclick = () => {
      const id = b.dataset.jstar;
      if (js.estrelas[id]) delete js.estrelas[id]; else js.estrelas[id] = true;
      save(); b.textContent = js.estrelas[id] ? "⭐" : "☆";
    });
    $app.querySelectorAll("[data-jtoggle]").forEach((b) => b.onclick = () => {
      const id = b.dataset.jtoggle;
      if (js.lidos[id]) delete js.lidos[id]; else { js.lidos[id] = hoje(); marcarDiaEstudado(); }
      save(); const y = scrollY; render(); scrollTo(0, y);
    });
  }

  // ───────── Marca-texto da lei seca ─────────
  // Grifos ficam em state.leis[lei].grifos[dispositivo] = [{ i, f, c }] (posições no texto puro; c = cor).
  const CORES_GRIFO = [
    { id: "amarelo", nome: "Importante" },
    { id: "verde", nome: "Prazo" },
    { id: "rosa", nome: "Exceção" },
    { id: "azul", nome: "Competência" },
  ];
  let grifoCtx = null, grifoRange = null, grifoTocado = null, grifoTimer = null;

  function textoGrifadoHtml(texto, grifos, busca) {
    if (!(grifos && grifos.length) && !busca) return esc(texto);
    const n = texto.length;
    const cor = new Int32Array(n).fill(-1);
    (grifos || []).forEach((g, gi) => cor.fill(gi, Math.max(0, g.i), Math.min(n, g.f)));
    const achou = new Uint8Array(n);
    if (busca) {
      const t = texto.toLowerCase(), b = busca.toLowerCase();
      for (let p = t.indexOf(b); p >= 0; p = t.indexOf(b, p + b.length)) achou.fill(1, p, p + b.length);
    }
    let html = "";
    for (let i = 0; i < n;) {
      let j = i + 1;
      while (j < n && cor[j] === cor[i] && achou[j] === achou[i]) j++;
      let seg = esc(texto.slice(i, j));
      if (achou[i]) seg = `<mark>${seg}</mark>`;
      if (cor[i] >= 0) seg = `<mark class="grifo g-${esc(grifos[cor[i]].c)}" data-gi="${cor[i]}">${seg}</mark>`;
      html += seg; i = j;
    }
    return html;
  }
  // Põe a cor c em [i, f) por cima do que já havia (c vazio = apagar) e junta pedaços vizinhos da mesma cor.
  function aplicarGrifo(lista, i, f, c) {
    const out = [];
    (lista || []).forEach((g) => {
      if (g.f <= i || g.i >= f) { out.push(g); return; }
      if (g.i < i) out.push({ i: g.i, f: i, c: g.c });
      if (g.f > f) out.push({ i: f, f: g.f, c: g.c });
    });
    if (c) out.push({ i, f, c });
    out.sort((a, b) => a.i - b.i);
    const junt = [];
    out.forEach((g) => {
      const u = junt[junt.length - 1];
      if (u && u.c === g.c && u.f >= g.i) u.f = Math.max(u.f, g.f); else junt.push({ ...g });
    });
    return junt;
  }
  // Ajusta a seleção para palavras inteiras, sem espaços nas pontas (como passar o marca-texto no papel).
  function ajustarPalavras(texto, i, f) {
    const letra = (ch) => /[\p{L}\p{N}º°ª§%]/u.test(ch || "");
    while (i > 0 && letra(texto[i - 1]) && letra(texto[i])) i--;
    while (f < texto.length && letra(texto[f]) && letra(texto[f - 1])) f++;
    while (i < f && /\s/.test(texto[i])) i++;
    while (f > i && /\s/.test(texto[f - 1])) f--;
    return [i, f];
  }
  const txtDe = (node) => (node.nodeType === 1 ? node : node.parentElement)?.closest(".txt[data-d]");
  function posicaoEm(el, node, off) {
    const r = document.createRange();
    r.selectNodeContents(el); r.setEnd(node, off);
    return r.toString().length;
  }
  function redesenharTxt(dId) {
    const el = $app.querySelector(`.txt[data-d="${CSS.escape(dId)}"]`);
    const d = grifoCtx.lei.dispositivos.find((x) => x.id === dId);
    if (el && d) el.innerHTML = textoGrifadoHtml(d.texto, grifoCtx.ls.grifos[dId], grifoCtx.busca);
  }
  function salvarGrifos(dId, lista) {
    const gr = grifoCtx.ls.grifos;
    if (lista.length) gr[dId] = lista; else delete gr[dId];
    redesenharTxt(dId);
  }
  function grifar(c) {
    if (!grifoCtx) return;
    if (grifoTocado) {
      const { dId, gi } = grifoTocado;
      const g = (grifoCtx.ls.grifos[dId] || [])[gi];
      if (g) salvarGrifos(dId, aplicarGrifo(grifoCtx.ls.grifos[dId], g.i, g.f, c));
    } else if (grifoRange) {
      const r = grifoRange;
      $app.querySelectorAll(".txt[data-d]").forEach((el) => {
        if (!r.intersectsNode(el)) return;
        const d = grifoCtx.lei.dispositivos.find((x) => x.id === el.dataset.d);
        if (!d) return;
        let i = el.contains(r.startContainer) ? posicaoEm(el, r.startContainer, r.startOffset) : 0;
        let f = el.contains(r.endContainer) ? posicaoEm(el, r.endContainer, r.endOffset) : d.texto.length;
        [i, f] = ajustarPalavras(d.texto, i, f);
        if (f > i) salvarGrifos(d.id, aplicarGrifo(grifoCtx.ls.grifos[d.id], i, f, c));
      });
    }
    save();
    try { document.getSelection().removeAllRanges(); } catch (e) { /* segue */ }
    esconderBarraGrifo();
  }
  function barraGrifo() {
    let bar = document.getElementById("grifoBar");
    if (bar) return bar;
    bar = document.createElement("div");
    bar.id = "grifoBar"; bar.className = "grifo-bar"; bar.hidden = true;
    bar.innerHTML = `<span class="small muted" id="grifoMsg"></span>
      <div class="grifo-cores">
        ${CORES_GRIFO.map((c) => `<button type="button" class="btn sm grifo-btn g-${c.id}" data-cor="${c.id}">${c.nome}</button>`).join("")}
        <button type="button" class="btn sm" data-cor="">🧽 Apagar</button>
        <button type="button" class="btn sm" data-fechar aria-label="Fechar">✕</button>
      </div>`;
    // age no pointerdown para não perder a seleção do texto antes do clique
    bar.addEventListener("pointerdown", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      e.preventDefault();
      if (b.hasAttribute("data-fechar")) { grifoTocado = null; esconderBarraGrifo(); return; }
      grifar(b.dataset.cor);
    });
    document.body.appendChild(bar);
    return bar;
  }
  function mostrarBarraGrifo(modo) {
    clearTimeout(grifoTimer);
    const bar = barraGrifo();
    bar.querySelector("#grifoMsg").textContent = modo === "toque" ? "Trocar a cor deste grifo ou apagar:" : "Grifar trecho selecionado como:";
    bar.hidden = false;
  }
  function esconderBarraGrifo() {
    grifoRange = null; grifoTocado = null;
    const bar = document.getElementById("grifoBar");
    if (bar) bar.hidden = true;
  }
  document.addEventListener("selectionchange", () => {
    const sel = document.getSelection();
    if (grifoCtx && sel && sel.rangeCount && !sel.isCollapsed) {
      const r = sel.getRangeAt(0);
      if (txtDe(r.startContainer) || txtDe(r.endContainer)) {
        grifoRange = r.cloneRange(); grifoTocado = null; mostrarBarraGrifo("selecao"); return;
      }
    }
    // espera um pouco: no celular a seleção some antes do toque no botão chegar
    if (!grifoTocado) { clearTimeout(grifoTimer); grifoTimer = setTimeout(esconderBarraGrifo, 400); }
  });

  function leiParaJs(lei) {
    const { id, nome, sigla, fonte, nota, dispositivos } = lei;
    return "// Gerado pelo site. Salve em data/leis/ e adicione o <script> no index.html.\n" +
      "window.LEIS = window.LEIS || [];\nwindow.LEIS.push(" + JSON.stringify({ id, nome, sigla, fonte, nota, dispositivos }, null, 2) + ");\n";
  }

  // ───────── Importar lei ─────────
  // Separa um texto colado (ex.: do planalto.gov.br) em artigos.
  function parseLei(texto, limparNotas) {
    const linhas = texto.replace(/\r/g, "").split("\n").map((l) => l.trim()).filter(Boolean);
    const reArt = /^(?:Art|ART)\.?\s*(\d+(?:\.\d{3})*)\s*(?:[º°ª]|o(?![a-zà-ú]))?((?:-[A-Z])*)\s*[.\-–]?\s*/;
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

  // ───────── Rotina: Diário de estudo + Revisão diária + Discursiva semanal ─────────
  const DATA_PROVA = "2027-01-31";
  const ETAPAS = [1, 7, 30]; // revisão completa no dia seguinte; olhada rápida com 7 e 30 dias
  const relogio = {};        // início dos cronômetros desta sessão: { chave: ms }
  const relogioFim = {};     // cronômetros encerrados nesta sessão: { chave: { seg, esgotou } }
  const relogioPausa = {};   // cronômetros pausados: { chave: ms em que pausou }
  const diasEntre = (a, b) => Math.round((new Date(b + "T12:00") - new Date(a + "T12:00")) / 864e5);
  const dataBR = (d) => d.split("-").reverse().join("/");
  const dataCurta = (d) => d.split("-").reverse().slice(0, 2).join("/");
  function segundaDe(d) {
    const x = new Date(d + "T12:00");
    x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
    return isoDate(x);
  }
  function somaDias(d, n) { const x = new Date(d + "T12:00"); x.setDate(x.getDate() + n); return isoDate(x); }
  const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

  // Lê o resumo colado (do caderno, do ChatGPT etc.) e separa em seções e itens.
  function parseResumo(texto, tituloPadrao) {
    const secoes = [];
    let atual = null;
    const reMarcador = /^(?:[-*•✓✔☐☑□▪◦·➤>]|\[[ xX]?\])\s*/;
    for (let l of texto.replace(/\r/g, "").split("\n")) {
      l = l.trim();
      if (!l) continue;
      const temMarcador = reMarcador.test(l);
      l = l.replace(reMarcador, "").replace(/^\d+\s*[–-]\s*\d+\s*min\s*[—–-]\s*/i, "").trim();
      if (!l) continue;
      const titulo = !temMarcador && (/^#+\s/.test(l) || /^\*\*.+\*\*$/.test(l) || /^\d+[.)]\s+\S/.test(l) || (/:$/.test(l) && l.length < 90));
      if (titulo) {
        atual = { t: l.replace(/^#+\s*|\*\*/g, "").replace(/:$/, "").trim(), itens: [] };
        secoes.push(atual);
      } else {
        if (!atual) { atual = { t: tituloPadrao, itens: [] }; secoes.push(atual); }
        atual.itens.push(l.replace(/\*\*/g, ""));
      }
    }
    return secoes.filter((s) => s.itens.length);
  }
  const itensDe = (r) => r.secoes.flatMap((s, si) => s.itens.map((t, ii) => ({ k: `${si}-${ii}`, t, si })));
  // "Pagamento voluntário: 15 dias" → pergunta / resposta (para modo teste e flashcards)
  function dividir(t) {
    const m = t.match(/^(.{3,120}?)\s*(?::|=|→| — | – )\s+(.{2,})$/);
    return m ? { p: m[1], r: m[2] } : null;
  }
  function gerarCardsDoRegistro(r) {
    state.customCards = state.customCards.filter((c) => c.reg !== r.id);
    if (!r.cards) return;
    itensDe(r).forEach((it) => {
      const d = dividir(it.t);
      if (d) state.customCards.push({ id: `reg-${r.id}-${it.k}`, reg: r.id, materia: r.materia, tema: r.secoes[it.si].t, provas: [], q: d.p, a: d.r });
    });
  }
  const nCardsReg = (r) => state.customCards.filter((c) => c.reg === r.id).length;

  function revisaoDeHoje(regId) {
    const h = hoje();
    const regs = state.registros;
    const etapa = (r, n) => (r.etapas || {})[n];
    let principais;
    const candidatos = regs.filter((r) => r.data < h && (!etapa(r, 1) || etapa(r, 1) === h));
    if (regId) principais = regs.filter((r) => r.id === regId);
    else {
      const ultimoDia = candidatos.map((r) => r.data).sort().pop();
      principais = candidatos.filter((r) => r.data === ultimoDia);
    }
    const atrasadas = candidatos.filter((r) => !principais.includes(r) && !etapa(r, 1)).sort((a, b) => b.data.localeCompare(a.data));
    const relembrar = [];
    regs.forEach((r) => {
      const idade = diasEntre(r.data, h);
      if (!etapa(r, 1) || etapa(r, 1) === h) return;
      for (const n of [7, 30]) {
        if (idade >= n && (!etapa(r, n) || etapa(r, n) === h)) { relembrar.push({ r, n }); break; }
        if (!etapa(r, n)) break;
      }
    });
    return { principais, atrasadas, relembrar: relembrar.sort((a, b) => a.r.data.localeCompare(b.r.data)) };
  }

  // Cronômetro regressivo que sobrevive à troca de tela (enquanto a aba estiver aberta)
  // pararNoFim: em vez de contar o tempo extra, para no 0:00 e chama aoEncerrar.
  // Pausa: guarda o instante da pausa; ao continuar, empurra o início para frente pelo tempo parado.
  function cronometro(chave, minutos, el, aoTick, { pararNoFim = false, aoEncerrar } = {}) {
    const agora = () => relogioPausa[chave] || Date.now();
    const mostrarFim = () => {
      const f = relogioFim[chave];
      el.textContent = f.esgotou ? "⏱ Tempo esgotado — revisão encerrada" : `✓ Encerrada em ${mmss(f.seg)}`;
      el.classList.toggle("esgotado", f.esgotou);
    };
    const encerrar = (esgotou = false) => {
      const ini = relogio[chave];
      if (!ini) return;
      relogioFim[chave] = { seg: Math.min(minutos * 60, Math.floor((agora() - ini) / 1000)), esgotou };
      delete relogio[chave]; delete relogioPausa[chave];
      clearInterval(window.__timer);
      mostrarFim();
      if (esgotou && navigator.vibrate) navigator.vibrate([300, 150, 300]);
      if (aoEncerrar) aoEncerrar();
    };
    const tick = () => {
      const ini = relogio[chave];
      if (!ini) return;
      const passou = Math.floor((agora() - ini) / 1000);
      const resta = minutos * 60 - passou;
      if (pararNoFim && resta <= 0) return encerrar(true);
      const pausado = !!relogioPausa[chave];
      el.textContent = (pausado ? "⏸ " : "⏱ ") + (resta >= 0 ? `${mmss(resta)} restantes` : `tempo esgotado (+${mmss(-resta)})`) + (pausado ? " — pausado" : "");
      el.classList.toggle("pausado", pausado);
      el.classList.toggle("esgotado", resta < 0);
      if (aoTick) aoTick(passou / 60);
    };
    clearInterval(window.__timer);
    if (relogio[chave]) { tick(); if (!relogioPausa[chave]) window.__timer = setInterval(tick, 1000); }
    else if (relogioFim[chave]) mostrarFim();
    const iniciar = () => { delete relogioFim[chave]; delete relogioPausa[chave]; el.classList.remove("esgotado"); relogio[chave] = Date.now(); tick(); clearInterval(window.__timer); window.__timer = setInterval(tick, 1000); };
    iniciar.encerrar = () => encerrar(false);
    iniciar.rodando = () => !!relogio[chave];
    iniciar.pausado = () => !!relogioPausa[chave];
    iniciar.pausar = () => {
      if (!relogio[chave] || relogioPausa[chave]) return;
      relogioPausa[chave] = Date.now();
      clearInterval(window.__timer); tick();
    };
    iniciar.continuar = () => {
      if (!relogioPausa[chave]) return;
      relogio[chave] += Date.now() - relogioPausa[chave];
      delete relogioPausa[chave];
      tick(); clearInterval(window.__timer); window.__timer = setInterval(tick, 1000);
    };
    return iniciar;
  }

  // ───────── Revisão diária ─────────
  // Revisão antecipada (anotação de hoje) usa marcações próprias: amanhã a D+1 começa do zero.
  const checksDe = (r) => r.data === hoje() ? (r.checksHoje = r.checksHoje || {}) : (r.checks = r.checks || {});
  function viewRevisao(_, q) {
    const regId = q.get("reg");
    const teste = q.get("teste") === "1";
    const { principais, atrasadas, relembrar } = revisaoDeHoje(regId);
    const total = state.minutosRevisao;
    const tRelembrar = relembrar.length ? Math.min(10, relembrar.length * 3) : 0;
    const tPrincipal = total - tRelembrar;

    // divide o tempo entre as seções, proporcional ao número de itens
    const blocos = principais.flatMap((r) => r.secoes.map((s, si) => ({ r, s, si })));
    const nItens = blocos.reduce((n, b) => n + b.s.itens.length, 0);
    let t0 = 0;
    blocos.forEach((b, i) => {
      b.ini = t0;
      b.fim = i === blocos.length - 1 ? tPrincipal : Math.max(t0 + 1, Math.round(t0 + (tPrincipal * b.s.itens.length) / nItens));
      t0 = b.fim;
    });
    const feitos = principais.reduce((n, r) => n + itensDe(r).filter((it) => checksDe(r)[it.k]).length, 0);
    const pct = nItens ? Math.round((feitos / nItens) * 100) : 0;
    const link = (extra) => {
      const u = new URLSearchParams(q); Object.entries(extra).forEach(([k, v]) => v == null ? u.delete(k) : u.set(k, v));
      return "#/revisao?" + u.toString();
    };

    const itemHtml = (r, s, si, t, ii) => {
      const k = `${si}-${ii}`, ok = checksDe(r)[k], d = teste && !ok && dividir(t);
      return `<li class="check ${ok ? "ok" : ""}" data-reg="${esc(r.id)}" data-k="${k}">
        <span class="caixa">${ok ? "✓" : ""}</span>
        <span>${d ? `${esc(d.p)}: <span class="oculto" title="toque para ver">mostrar</span><span class="resp" hidden>${esc(d.r)}</span>` : esc(t)}</span>
      </li>`;
    };
    const blocosHtml = blocos.map((b) => `
      <div class="bloco" data-ini="${b.ini}" data-fim="${b.fim}">
        <h3>${b.ini}–${b.fim} min — ${esc(b.s.t)}</h3>
        ${principais.length > 1 || b.s.t !== b.r.titulo ? `<div class="small muted">${esc(b.r.materia)}${b.s.t !== b.r.titulo ? ` · ${esc(b.r.titulo)}` : ""}</div>` : ""}
        <ul class="checklist">${b.s.itens.map((t, ii) => itemHtml(b.r, b.s, b.si, t, ii)).join("")}</ul>
      </div>`).join("");

    const relembrarHtml = relembrar.length ? `
      <div class="card">
        <h2>${principais.length ? `${tPrincipal}–${total} min — ` : ""}Relembrar rápido</h2>
        <p class="small muted">Assuntos de 7 e 30 dias atrás. Leia os títulos, tente lembrar os pontos e só depois abra para conferir.</p>
        ${relembrar.map(({ r, n }) => {
          const ok = r.etapas?.[n] === hoje();
          return `<details class="relembrar ${ok ? "ok" : ""}">
            <summary><strong>${esc(r.materia)}</strong> — ${esc(r.titulo)} <span class="chip">há ${n} dias</span>${ok ? `<span class="chip accent">✓ relembrado</span>` : ""}</summary>
            ${r.secoes.map((s) => `<div class="small" style="margin-top:.5rem"><strong>${esc(s.t)}</strong><ul>${s.itens.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></div>`).join("")}
            ${ok ? "" : `<button class="btn sm ok" data-relembrei="${esc(r.id)}" data-n="${n}">Relembrei ✓</button>`}
          </details>`;
        }).join("")}
      </div>` : "";

    const atrasadasHtml = atrasadas.length && !regId ? `
      <div class="card notice">
        <h2>Ficaram sem revisão (${atrasadas.length})</h2>
        <p class="small muted">Não tente pôr tudo em dia de uma vez: faça a revisão de hoje primeiro. Se sobrar tempo, revise uma destas; se não, pule — ela volta na olhada de 7 dias.</p>
        ${atrasadas.map((r) => `<div class="row" style="margin-bottom:.4rem">
          <span class="small"><strong>${dataCurta(r.data)}</strong> · ${esc(r.materia)} — ${esc(r.titulo)}</span><span class="spacer"></span>
          <a class="btn sm" href="#/revisao?reg=${esc(r.id)}">Revisar</a>
          <button class="btn sm" data-pular="${esc(r.id)}">Pular</button></div>`).join("")}
      </div>` : "";

    const cardsBtns = principais.filter(nCardsReg).map((r) =>
      `<a class="btn sm" href="#/estudar?reg=${esc(r.id)}&modo=todos">🃏 Flashcards: ${esc(r.materia)} (${nCardsReg(r)})</a>`).join("");

    const vazio = !principais.length;
    const antecipada = principais.some((r) => r.data === hoje());
    const deHoje = state.registros.filter((r) => r.data === hoje() && r.id !== regId);
    const hojeHtml = deHoje.length ? `
      <div class="card">
        <h2>Anotado hoje (${deHoje.length})</h2>
        <p class="small muted">Entra na revisão de amanhã. Se quiser, já dá uma passada agora — amanhã a revisão completa acontece normalmente.</p>
        ${deHoje.map((r) => `<div class="row" style="margin-bottom:.4rem">
          <span class="small"><strong>${esc(r.materia)}</strong> — ${esc(r.titulo)} <span class="muted">(${itensDe(r).length} itens)</span></span><span class="spacer"></span>
          <a class="btn sm" href="#/revisao?reg=${esc(r.id)}">Revisar agora</a></div>`).join("")}
      </div>` : "";
    $app.innerHTML = `
      ${regId ? `<a href="#/revisao" class="small">← Revisão de hoje</a>` : ""}
      <div class="row" style="${regId ? "margin-top:.5rem" : ""}"><h1 style="margin:0">Checklist de revisão — ${total} min</h1><span class="spacer"></span>
        <a class="btn sm primary" href="#/diario">+ Anotar estudo</a></div>
      <p class="muted small">${vazio ? "" : `Revisando o estudo de <strong>${dataBR(principais[0].data)}</strong>. `}A ideia é recordar os pontos principais e fixar os prazos que mais confundem nas provas. Revisão curta todo dia rende mais que um dia inteiro de revisão.</p>
      ${antecipada ? `<div class="card notice small"><strong>Revisão antecipada</strong> (estudo de hoje): não conta como a revisão do dia seguinte — amanhã ela aparece de novo, completa.</div>` : ""}
      ${vazio ? `<div class="card empty">
          <h2>Nada para revisar hoje</h2>
          <p>A revisão de amanhã sai do que você anotar hoje no Diário.</p>
          <a class="btn primary" href="#/diario">Anotar o estudo de hoje</a>
        </div>${hojeHtml}` : `
      <div class="card">
        <div class="row"><h2 style="margin:0">Progresso da revisão</h2><span class="spacer"></span><span class="pct">${pct}%</span></div>
        <div class="progress ok" style="margin:.6rem 0 .4rem"><span style="width:${pct}%"></span></div>
        <div class="small muted">${feitos} de ${nItens} itens revisados${pct === 100 ? " · ✓ revisão concluída 🎉" : ""}</div>
        ${pct === 100 && !antecipada ? `<p class="small" style="margin:.5rem 0 0">Estudou mais hoje? <a href="#/diario">Anote no Diário</a> — vira a revisão de amanhã.</p>` : ""}
        <div class="row" style="margin-top:.8rem">
          <button class="btn sm primary" id="iniciar">▶ Iniciar ${total} min</button>
          <button class="btn sm" id="pausar" hidden>⏸ Pausar</button>
          <button class="btn sm ok" id="encerrar" hidden title="Terminou antes do tempo? Encerra o cronômetro">■ Encerrar revisão</button>
          <span id="relogio" class="relogio small"></span>
          <span class="spacer"></span>
          <a class="btn sm ${teste ? "primary" : ""}" href="${link({ teste: teste ? null : "1" })}" title="Esconde a resposta dos itens 'pergunta: resposta'">🙈 Modo teste</a>
          <select id="minutos" title="Minutos de revisão">${[20, 30, 40, 50, 60].map((n) => `<option value="${n}" ${n === total ? "selected" : ""}>${n} min</option>`).join("")}</select>
        </div>
        ${teste ? `<p class="small muted" style="margin:.6rem 0 0">Modo teste: tente responder de cabeça, toque em “mostrar” para conferir e depois marque o item.</p>` : ""}
      </div>
      <div class="card">${blocosHtml}
        <div class="row" style="margin-top:.75rem">
          ${cardsBtns}
          <span class="spacer"></span>
          ${principais.map((r) => `<a class="btn sm" href="#/diario?edit=${esc(r.id)}">Editar ${principais.length > 1 ? esc(r.materia) : "anotação"}</a>`).join("")}
          ${pct < 100 ? `<button class="btn sm" id="tudo">Marcar tudo</button>` : ""}
        </div>
      </div>`}
      ${vazio ? "" : hojeHtml}
      ${relembrarHtml}
      ${atrasadasHtml}`;

    // Relembrar e pular existem mesmo sem revisão principal no dia: ligar antes do return.
    $app.querySelectorAll("[data-relembrei]").forEach((b) => b.onclick = (e) => {
      e.preventDefault();
      const r = state.registros.find((x) => x.id === b.dataset.relembrei);
      r.etapas = r.etapas || {}; r.etapas[b.dataset.n] = hoje();
      marcarDiaEstudado(); save(); const y = window.scrollY; render(); window.scrollTo(0, y);
    });
    $app.querySelectorAll("[data-pular]").forEach((b) => b.onclick = () => {
      const r = state.registros.find((x) => x.id === b.dataset.pular);
      r.etapas = r.etapas || {}; r.etapas[1] = "pulado"; save(); render();
    });

    if (vazio) return;
    const atualizar = (min) => $app.querySelectorAll(".bloco").forEach((b) =>
      b.classList.toggle("agora", min >= +b.dataset.ini && min < +b.dataset.fim));
    const btIni = document.getElementById("iniciar"), btFim = document.getElementById("encerrar"), btPausa = document.getElementById("pausar");
    const botoes = () => {
      const rodando = iniciar.rodando();
      btIni.hidden = rodando; btFim.hidden = !rodando; btPausa.hidden = !rodando;
      btPausa.textContent = iniciar.pausado() ? "▶ Continuar" : "⏸ Pausar";
      btIni.textContent = relogioFim[chaveRel] ? `↻ Recomeçar ${total} min` : `▶ Iniciar ${total} min`;
      if (!rodando) atualizar(-1);
    };
    const chaveRel = "rev:" + hoje() + ":" + (regId || "dia");
    const iniciar = cronometro(chaveRel, total, document.getElementById("relogio"), atualizar, { pararNoFim: true, aoEncerrar: () => setTimeout(botoes) });
    botoes();
    btIni.onclick = () => { iniciar(); botoes(); };
    btFim.onclick = () => { iniciar.encerrar(); botoes(); };
    btPausa.onclick = () => { if (iniciar.pausado()) iniciar.continuar(); else iniciar.pausar(); botoes(); };
    document.getElementById("minutos").onchange = (e) => { state.minutosRevisao = +e.target.value; save(); render(); };

    const concluirSe = (r) => {
      if (r.data === hoje()) return; // revisão antecipada não conta como D+1
      const its = itensDe(r);
      r.etapas = r.etapas || {};
      if (its.every((it) => r.checks[it.k])) r.etapas[1] = r.etapas[1] || hoje();
      else if (r.etapas[1] === hoje()) delete r.etapas[1];
    };
    $app.querySelectorAll("li.check").forEach((li) => li.onclick = (e) => {
      const oc = e.target.closest(".oculto");
      if (oc) { oc.hidden = true; oc.nextElementSibling.hidden = false; return; }
      const r = state.registros.find((x) => x.id === li.dataset.reg);
      const ck = checksDe(r);
      if (ck[li.dataset.k]) delete ck[li.dataset.k]; else ck[li.dataset.k] = true;
      concluirSe(r); marcarDiaEstudado(); save();
      const y = window.scrollY; render(); window.scrollTo(0, y);
    });
    const tudo = document.getElementById("tudo");
    if (tudo) tudo.onclick = () => {
      principais.forEach((r) => { const ck = checksDe(r); itensDe(r).forEach((it) => ck[it.k] = true); concluirSe(r); });
      marcarDiaEstudado(); save(); render();
    };
  }

  // ───────── Diário de estudo ─────────
  function viewDiario(_, q) {
    const edit = state.registros.find((r) => r.id === q.get("edit"));
    const mats = unique([...state.registros.map((r) => r.materia), ...materias()]).sort(ordemMateria);
    const textoDe = (r) => r.secoes.map((s) => `${s.t}:\n${s.itens.map((t) => "- " + t).join("\n")}`).join("\n\n");
    const porDia = {};
    [...state.registros].sort((a, b) => b.data.localeCompare(a.data)).forEach((r) => (porDia[r.data] = porDia[r.data] || []).push(r));
    const status = (r) => {
      const e = r.etapas || {};
      return ETAPAS.map((n) => {
        const nome = n === 1 ? "D+1" : `${n} dias`;
        if (e[n] === "pulado") return `<span class="chip">${nome}: pulada</span>`;
        if (e[n]) return `<span class="chip accent">${nome} ✓</span>`;
        return diasEntre(r.data, hoje()) >= n ? `<span class="chip warn">${nome} pendente</span>` : "";
      }).join("");
    };

    $app.innerHTML = `
      <a href="#/revisao" class="small">← Revisão</a>
      <h1 style="margin-top:.5rem">Diário de estudo</h1>
      <p class="muted small">Ao terminar cada matéria do dia, anote aqui os pontos principais (5 a 15 itens curtos). Amanhã eles viram o checklist da revisão de ${state.minutosRevisao} min, e voltam como olhada rápida com 7 e 30 dias.</p>
      <div class="card">
        <h2>${edit ? "Editar anotação" : "O que estudei"}</h2>
        <div class="row">
          <div><label for="data">Dia</label><input type="date" id="data" value="${esc(edit ? edit.data : hoje())}"></div>
          <div style="flex:1;min-width:200px"><label for="materia">Matéria</label>
            <input id="materia" list="listaMat" style="width:100%" placeholder="Ex.: Direito Processual Civil" value="${esc(edit?.materia || "")}">
            <datalist id="listaMat">${mats.map((m) => `<option value="${esc(m)}">`).join("")}</datalist></div>
        </div>
        <label for="titulo">Assunto / tópicos</label>
        <input id="titulo" style="width:100%" placeholder="Ex.: Execução em geral e cumprimento de sentença" value="${esc(edit?.titulo || "")}">
        <label for="resumo">Pontos principais</label>
        <textarea id="resumo" style="min-height:220px" placeholder="1. Cumprimento de Sentença (arts. 513–538)
- Pagamento voluntário: 15 dias (art. 523)
- Se não pagar: multa de 10% + honorários de 10%
- Impugnação: 15 dias após o prazo do pagamento voluntário (art. 525)

2. Execução em Geral
- Título executivo: certeza, liquidez e exigibilidade (art. 783)">${esc(edit ? textoDe(edit) : "")}</textarea>
        <p class="small muted">Linha com número (“1. …”) ou terminada em “:” vira título de bloco; as demais viram itens. Pode colar o checklist que o ChatGPT gerar. Escreva itens no formato <strong>“pergunta: resposta”</strong> para usar o modo teste e virar flashcard.</p>
        <label style="font-weight:400"><input type="checkbox" id="cards" ${!edit || edit.cards ? "checked" : ""}> Criar flashcards dos itens “pergunta: resposta”</label>
        <div class="row" style="margin-top:.75rem">
          <button class="btn primary" id="salvar">${edit ? "Salvar alterações" : "Salvar no diário"}</button>
          ${edit ? `<a class="btn" href="#/diario">Cancelar</a><span class="spacer"></span><button class="btn bad sm" id="excluir">Excluir</button>` : ""}
        </div>
        <div id="previa"></div>
      </div>
      <div class="card">
        <h2>Últimos registros</h2>
        ${Object.keys(porDia).length ? Object.entries(porDia).slice(0, 30).map(([d, rs]) => `
          <div class="dispositivo">
            <div class="rot">${dataBR(d)}${d === hoje() ? " · hoje" : ""}</div>
            ${rs.map((r) => `<div class="row" style="margin-top:.3rem">
              <span><strong>${esc(r.materia)}</strong> — ${esc(r.titulo)} <span class="small muted">(${itensDe(r).length} itens${nCardsReg(r) ? `, ${nCardsReg(r)} cards` : ""})</span></span>
              <span class="spacer"></span>${status(r)}
              <a class="btn sm" href="#/diario?edit=${esc(r.id)}">Editar</a></div>`).join("")}
          </div>`).join("") : `<p class="small muted">Nada anotado ainda.</p>`}
      </div>`;

    const g = (id) => document.getElementById(id).value.trim();
    const previa = () => {
      const s = parseResumo(document.getElementById("resumo").value, g("titulo") || g("materia") || "Pontos principais");
      const n = s.reduce((a, x) => a + x.itens.length, 0);
      const nc = s.flatMap((x) => x.itens).filter(dividir).length;
      document.getElementById("previa").innerHTML = n ? `<p class="small muted" style="margin:.75rem 0 0">${s.length} bloco(s), ${n} item(ns)${nc ? `, ${nc} no formato pergunta: resposta` : ""}${n > 25 ? " · <strong>muitos itens</strong>: tente deixar só o essencial para caber na revisão" : ""}.</p>` : "";
      return s;
    };
    document.getElementById("resumo").oninput = previa;
    previa();
    document.getElementById("salvar").onclick = () => {
      const secoes = previa();
      if (!g("materia")) return alert("Informe a matéria.");
      if (!secoes.length) return alert("Escreva pelo menos um ponto principal.");
      const r = edit || { id: Date.now().toString(36), checks: {}, etapas: {} };
      const mudouTexto = edit && JSON.stringify(edit.secoes) !== JSON.stringify(secoes);
      Object.assign(r, { data: g("data") || hoje(), materia: g("materia"), titulo: g("titulo") || secoes[0].t, secoes, cards: document.getElementById("cards").checked });
      if (mudouTexto) { r.checks = {}; delete r.checksHoje; }
      if (!edit) state.registros.push(r);
      gerarCardsDoRegistro(r);
      marcarDiaEstudado(); save();
      if (location.hash === "#/diario") render(); else location.hash = "#/diario";
    };
    const ex = document.getElementById("excluir");
    if (ex) ex.onclick = () => {
      if (!confirm("Excluir esta anotação (e os flashcards gerados dela)?")) return;
      state.registros = state.registros.filter((r) => r.id !== edit.id);
      state.customCards.filter((c) => c.reg === edit.id).forEach((c) => delete state.cards[c.id]);
      state.customCards = state.customCards.filter((c) => c.reg !== edit.id);
      save(); location.hash = "#/diario";
    };
  }

  // ───────── Discursiva semanal ─────────
  const CHECK_DISC = [
    ["Estrutura", [
      ["intro", "Introdução apresenta o tema e já responde a pergunta central"],
      ["paragrafos", "Fundamentação em parágrafos próprios, um argumento por parágrafo"],
      ["conclusao", "Conclusão retoma e fecha a resposta, sem argumento novo"],
      ["quesitos", "Respondi a todos os quesitos do enunciado, na ordem pedida"]]],
    ["Fundamentação", [
      ["artigos", "Citei os dispositivos legais corretos (artigo e lei)"],
      ["conferi", "Conferi na lei seca tudo o que citei"],
      ["juris", "Mencionei súmula ou jurisprudência quando cabia"],
      ["conceito", "Nenhum erro de conceito"]]],
    ["Escrita", [
      ["linhas", "Respeitei o limite de linhas"],
      ["formal", "Linguagem formal e impessoal (sem “eu acho”)"],
      ["gramatica", "Sem erros de ortografia, acentuação e concordância"],
      ["conectivos", "Frases curtas e conectivos claros (portanto, ademais, assim)"]]]
  ];
  const temasDisc = () => [...(window.TEMAS_DISCURSIVA || []), ...state.temasDisc];

  // ───────── Pré-correção automática da discursiva (só regras, sem IA) ─────────
  // Lê o enunciado e os pontos esperados do tema e procura, na resposta, as referências
  // (artigos, leis, súmulas, prazos) e as palavras mais específicas de cada ponto.
  // Só dá indícios: nunca marca nada; quem avalia é ela.
  const normTxt = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const NUM_EXT = [["cento e oitenta", 180], ["cento e vinte", 120], ["quarenta e cinco", 45], ["noventa", 90], ["sessenta", 60], ["cinquenta", 50], ["quarenta", 40],
    ["trinta", 30], ["vinte", 20], ["dezenove", 19], ["dezoito", 18], ["dezessete", 17], ["dezesseis", 16], ["quinze", 15], ["quatorze", 14], ["catorze", 14], ["treze", 13],
    ["doze", 12], ["onze", 11], ["dez", 10], ["nove", 9], ["oito", 8], ["sete", 7], ["seis", 6], ["cinco", 5], ["quatro", 4], ["tres", 3], ["dois", 2], ["duas", 2], ["um", 1], ["uma", 1]];
  function prepTxt(s) {
    let n = normTxt(s).replace(/(\d)\.(?=\d{3}\b)/g, "$1").replace(/\bpor cento\b/g, "%");
    for (const [w, v] of NUM_EXT) n = n.replace(new RegExp(`\\b${w}\\s+(?=(?:dias?|anos?|mes(?:es)?|horas?|%))`, "g"), v + " ");
    return n;
  }
  // referências "duras": art. 523 · Lei 8112 · Súmula 7 · Tema 940 · 15 dias · 10%
  function refsDe(n) {
    const r = new Map();
    for (const m of n.matchAll(/\bart(?:igo)?s?\.?\s*(\d+(?:\s*(?:,|e|a)\s*\d+(?![\d\s]*(?:%|dias?|anos?|mes|horas?)))*)/g))
      for (const x of m[1].match(/\d+/g)) r.set("art " + x, "art. " + x);
    for (const m of n.matchAll(/\blei\s*(?:complementar\s*)?(?:n[o°º.]*\s*)?(\d{3,})/g)) r.set("lei " + m[1], "Lei " + m[1]);
    for (const m of n.matchAll(/\bsumula\s*(?:vinculante\s*)?(?:n[o°º.]*\s*)?(\d+)/g)) r.set("sum " + m[1], "Súmula " + m[1]);
    for (const m of n.matchAll(/\btema\s*(?:n[o°º.]*\s*)?(\d+)/g)) r.set("tema " + m[1], "Tema " + m[1]);
    for (const m of n.matchAll(/(\d+)\s*(?:(%)|(dias?|anos?|mes(?:es)?|horas?)\b)/g)) {
      const u = m[2] ? "%" : { dia: "dias", dias: "dias", ano: "anos", anos: "anos", mes: "meses", meses: "meses", hora: "horas", horas: "horas" }[m[3]];
      r.set("q " + m[1] + u, m[1] + (u === "%" ? "%" : " " + u));
    }
    return r;
  }
  // radical grosseiro: tira plural, gênero e terminações verbais/nominais comuns
  const raiz = (w) => {
    const r = w.replace(/(mente|coes|cao|oes|ando|endo|indo|aram|eram|iram|ados|idos|adas|idas|ado|ido|ada|ida|am|em|ar|er|ir|s)$/, "").replace(/[aoe]$/, "");
    return (r.length >= 4 ? r : w).slice(0, 5);
  };
  const PARADAS = new Set(("para pelo pela pelos pelas como mais sobre entre quando cada essa esse esta este estas estes isso isto aquele aquela qual quais sera serao pode podem " +
    "deve devem sendo seja sejam apenas ainda tambem outro outra outros outras mesmo mesma onde desde apos ante contra caso forma modo tanto assim portanto todo toda todos " +
    "todas possui seus suas dele dela deles delas nesse nessa neste nesta desse dessa deste desta houver havera tera terao fica ficam bem muito pela quanto conforme seguinte " +
    "explique discorra diferencie indique indicando abordando dando aponte apontando explicando analise esclareca responda disserte descreva comente especificando base exemplos " +
    "exemplo situacao situacoes possiveis principais trazidas dias anos meses horas tema sumula vinculante inciso paragrafo caput").split(" "));
  const GENERICAS = new Set(("direito direitos juridico legal lei leis artigo norma normas regra regras hipotese hipoteses previsto prevista termos poder publico publica " +
    "processo pessoa pessoas parte partes caso casos efeito juiz juizo administracao cabe cabivel").split(" ").map(raiz));
  // raízes das palavras do texto → palavra como foi escrita (com acento, para mostrar)
  function raizesDe(s) {
    const m = new Map();
    for (const w of String(s || "").toLowerCase().match(/\p{L}{4,}/gu) || []) {
      const n = normTxt(w);
      if (n.length < 4) continue;
      const r = raiz(n);
      if (!PARADAS.has(n) && !m.has(r)) m.set(r, w);
    }
    return m;
  }
  const CONCLUSAO = /\b(portanto|diante do exposto|ante o exposto|pelo exposto|por todo o exposto|conclui-se|concluindo|em conclusao|em suma|em sintese|assim sendo|dessa forma|desse modo|logo|por fim|destarte)\b/;
  const CONECTIVOS = ["portanto", "assim", "ademais", "alem disso", "dessa forma", "desse modo", "contudo", "entretanto", "todavia", "no entanto", "logo", "por conseguinte",
    "outrossim", "nesse sentido", "diante do exposto", "com efeito", "ou seja", "isto e", "por fim", "inicialmente", "consoante", "haja vista", "porquanto", "uma vez que",
    "visto que", "ja que", "por outro lado", "em suma", "em sintese", "por sua vez", "nesse contexto", "alias", "destarte", "dessarte", "ainda que", "embora"];
  const palavraRe = (w) => new RegExp(`(?<![\\p{L}\\d])(?:${w})(?![\\p{L}\\d])`, "iu");
  const INFORMAL = ["eu", "acho", "acredito", "na minha opinião", "pra", "né", "vc", "você", "tá", "a gente", "etc\\.?", "meio que", "daí"];
  const ERROS_COMUNS = [["excess[ãa]o|excess[õo]es", "exceção"], ["previl[ée]gio", "privilégio"], ["impecilho", "empecilho"], ["beneficiente", "beneficente"],
    ["seje", "seja"], ["esteje", "esteja"], ["menas", "menos"], ["concerteza", "com certeza"], ["derrepente", "de repente"], ["houveram", "houve (haver = existir não vai ao plural)"],
    ["à partir", "a partir"], ["à respeito", "a respeito"], ["à prazo", "a prazo"], ["à nível", "a nível"], ["a nível de", "“quanto a” ou “em relação a”"],
    ["ao meu ver", "a meu ver"], ["sobre o ponto de vista", "sob o ponto de vista"], ["afim de", "a fim de"], ["porisso", "por isso"], ["entre eu", "entre mim"],
    ["possue", "possui"], ["rúbrica", "rubrica"], ["gratuíto", "gratuito"], ["interviu", "interveio"]];
  const linhasDe = (p) => Math.max(1, Math.ceil(p.length / 70));
  const ordinal = (i) => `${i + 1}º parágrafo`;
  const listaE = (xs) => xs.length <= 1 ? xs.join("") : xs.slice(0, -1).join(", ") + " e " + xs[xs.length - 1];
  const aspas = (xs) => listaE(xs.map((x) => `“${x}”`));

  // Pontos do espelho colado (tema livre): uma frase com conteúdo = um ponto.
  const pontosDoEspelho = (esp) => String(esp || "").replace(/\b(arts?|incs?|al|n|p|cf)\.\s/gi, "$1§§ ")
    .split(/(?<=[.;!?])\s+|\n+/).map((s) => s.replace(/§§/g, ".").replace(/^[-•*\d.)\s]+/, "").trim()).filter((s) => s.length >= 25);

  function quesitosDe(enun) {
    const partes = String(enun || "").split(/\(\s*([a-h])\s*\)/i);
    if (partes.length > 3) {
      const qs = [];
      for (let i = 1; i < partes.length; i += 2) qs.push({ rot: `(${partes[i].toLowerCase()})`, t: partes[i + 1].replace(/[;.]?\s*(e\s*)?$/, "").trim() });
      return qs;
    }
    const pedido = String(enun || "").split(/(?<=[.?!])\s+/).filter((s) => /\b(explique|discorra|diferencie|indique|aponte|analise|esclare[çc]a|responda|disserte|descreva|comente)\b/i.test(s)).join(" ");
    const qs = pedido.split(/,\s*(?:e\s+)?(?=indicando|dando|abordando|explicando|apontando|esclarecendo|especificando)|;\s*/i).map((t) => t.trim()).filter((t) => t.length > 10);
    return qs.length > 1 ? qs.map((t, i) => ({ rot: `${i + 1}º pedido`, t })) : [];
  }

  function preCorrigir(d) {
    const texto = String(d.texto || "").trim();
    const res = { pontos: {}, ck: {} };
    if (!texto) return res;
    const paras = texto.split(/\n+/).map((t) => t.trim()).filter(Boolean).map((t) => {
      const n = prepTxt(t);
      return { t, n, refs: refsDe(n), raizes: raizesDe(t), linhas: linhasDe(t) };
    });
    const refsTodas = new Map(paras.flatMap((p) => [...p.refs]));
    const raizesTodas = new Map(paras.flatMap((p) => [...p.raizes]).reverse());
    const enunRaizes = raizesDe(d.enunciado);
    const doEspelho = !d.pontos.length;
    const pontos = doEspelho ? pontosDoEspelho(d.espelho) : d.pontos;

    // peso de cada palavra: rara no banco de temas = específica = pesa mais
    const corpus = [...temasDisc().flatMap((t) => t.pontos || []), ...pontos].map((p) => raizesDe(p));
    const df = new Map();
    corpus.forEach((m) => m.forEach((_, r) => df.set(r, (df.get(r) || 0) + 1)));
    const peso = (r) => {
      let w = Math.log(1 + corpus.length / (df.get(r) || 1));
      if (GENERICAS.has(r)) w *= 0.3;
      if (enunRaizes.has(r)) w *= 0.35; // copiar o enunciado não vale
      return w;
    };
    const especificas = new Set(); // palavras dos pontos que não vêm do enunciado
    const artsEsperados = new Map();

    pontos.forEach((p, i) => {
      const n = prepTxt(p), ancoras = refsDe(n);
      const termos = [...raizesDe(p)].map(([r, w]) => ({ r, w, peso: peso(r) }));
      ancoras.forEach((lab, k) => { if (k.startsWith("art ")) artsEsperados.set(k, lab); });
      termos.forEach((x) => { if (!enunRaizes.has(x.r) && !GENERICAS.has(x.r)) especificas.add(x.r); });
      const achados = termos.filter((x) => raizesTodas.has(x.r));
      const ancOk = [...ancoras.keys()].filter((k) => refsTodas.has(k));
      // cada referência (artigo, prazo…) pesa como a palavra mais rara
      const pAnc = Math.log(1 + corpus.length);
      const total = termos.reduce((s, x) => s + x.peso, 0) + ancoras.size * pAnc;
      const cob = total ? (achados.reduce((s, x) => s + x.peso, 0) + ancOk.length * pAnc) / total : 1;
      const ancFaltam = [...ancoras].filter(([k]) => !refsTodas.has(k)).map(([, l]) => l);
      const ok = !ancFaltam.length && cob >= (ancoras.size ? 0.5 : 0.6) && (ancoras.size > 0 || termos.length >= 2);
      const chave = doEspelho ? "e" + i : String(i);
      if (ok) {
        // parágrafo com mais evidência
        let melhor = 0, nota = -1;
        paras.forEach((pa, j) => {
          const s = ancOk.filter((k) => pa.refs.has(k)).length * 2 + achados.filter((x) => pa.raizes.has(x.r)).reduce((a, x) => a + x.peso, 0);
          if (s > nota) { nota = s; melhor = j; }
        });
        const vistos = [...ancOk.map((k) => refsTodas.get(k)), ...achados.sort((a, b) => b.peso - a.peso).slice(0, 3).map((x) => raizesTodas.get(x.r))].slice(0, 4);
        res.pontos[chave] = { tipo: "ok", evid: `Encontrei ${aspas(vistos)}${paras.length > 1 ? ` no ${ordinal(melhor)}` : ""}.` };
      } else {
        const faltam = [...ancFaltam, ...termos.filter((x) => !raizesTodas.has(x.r)).sort((a, b) => b.peso - a.peso).slice(0, 3).map((x) => x.w)].slice(0, 4);
        res.pontos[chave] = { tipo: "nao", evid: faltam.length ? `Procurei ${aspas(faltam)}.` : "Encontrei poucas palavras deste ponto." };
      }
    });

    const ck = res.ck, ult = paras.length - 1;
    // Estrutura
    const p0 = paras[0];
    const introResp = !pontos.length || [...p0.raizes.keys()].some((r) => especificas.has(r)) || [...p0.refs.keys()].some((k) => refsTodas.has(k) && pontos.some((p) => refsDe(prepTxt(p)).has(k)));
    if (p0.linhas > 5 && paras.length > 1) ck.intro = { tipo: "alerta", itens: [`Introdução com ≈ ${p0.linhas} linhas (ideal 2–4).`] };
    else if (paras.length > 1 && introResp) ck.intro = { tipo: "ok", evid: pontos.length ? `A introdução (≈ ${p0.linhas} linha${p0.linhas > 1 ? "s" : ""}) já traz termos da resposta esperada.` : `Introdução com ≈ ${p0.linhas} linha${p0.linhas > 1 ? "s" : ""}; confira se ela já dá a resposta.` };
    else ck.intro = { tipo: "nao", evid: paras.length < 2 ? "Não encontrei uma introdução separada do resto do texto." : "Procurei, na introdução, termos da resposta esperada." };

    const avisosPar = [];
    if (paras.length < 3) avisosPar.push(`Só ${paras.length} parágrafo${paras.length > 1 ? "s" : ""} — separe introdução, fundamentação e conclusão.`);
    paras.forEach((pa, j) => { if (pa.linhas > 12) avisosPar.push(`O ${ordinal(j)} tem ≈ ${pa.linhas} linhas — vale dividir.`); });
    ck.paragrafos = avisosPar.length ? { tipo: "alerta", itens: avisosPar } : { tipo: "ok", evid: `${paras.length} parágrafos, o maior com ≈ ${Math.max(...paras.map((p) => p.linhas))} linha(s).` };

    if (paras.length < 2) ck.conclusao = { tipo: "nao", evid: "Não encontrei um parágrafo de conclusão separado." };
    else {
      const antes = new Set(paras.slice(0, ult).flatMap((p) => [...p.refs.keys()]));
      const novos = [...paras[ult].refs].filter(([k]) => k.startsWith("art ") && !antes.has(k)).map(([, l]) => l);
      const marca = paras[ult].n.match(CONCLUSAO);
      if (novos.length) ck.conclusao = { tipo: "alerta", itens: [`A conclusão cita ${listaE(novos)}, que não apareceu antes — argumento novo?`] };
      else if (marca) ck.conclusao = { tipo: "ok", evid: `O último parágrafo fecha com “${paras[ult].t.slice(marca.index, marca.index + marca[0].length)}” e não traz artigo novo.` };
      else ck.conclusao = { tipo: "nao", evid: "Procurei no último parágrafo uma expressão de fechamento (“Portanto”, “Diante do exposto”…)." };
    }

    const qs = quesitosDe(d.enunciado);
    if (qs.length) {
      const temSubst = (pa) => pa.refs.size > 0 || [...pa.raizes.keys()].some((r) => especificas.has(r)) || (!pontos.length && pa.linhas >= 2);
      // quesito com palavras demais genéricas ("cabimento", "quem pode ser parte") não dá para avaliar: fica de fora
      const avaliaveis = [];
      const onde = qs.map((qq) => {
        const termos = [...raizesDe(qq.t)].map(([r]) => ({ r, w: GENERICAS.has(r) ? 0.3 : 1 }));
        const total = termos.reduce((s, x) => s + x.w, 0);
        if (total < 1.5) return null;
        avaliaveis.push(qq);
        const cob = (ms) => termos.filter((x) => ms.has(x.r)).reduce((s, x) => s + x.w, 0) / total;
        let melhor = -1, mc = 0;
        paras.forEach((pa, j) => { const c = temSubst(pa) ? cob(pa.raizes) : 0; if (c > mc) { mc = c; melhor = j; } });
        return mc >= 0.5 || (melhor >= 0 && cob(raizesTodas) >= 0.6) ? melhor : -1;
      });
      const usados = qs.map((q, i) => [q, onde[i]]).filter(([, v]) => v !== null);
      const faltam = usados.filter(([, v]) => v < 0).map(([q]) => q.rot);
      const pos = usados.map(([, v]) => v);
      const foraOrdem = pos.some((v, i) => v >= 0 && pos.slice(0, i).some((u) => u > v));
      const semAval = qs.filter((_, i) => onde[i] === null).map((x) => x.rot);
      const obs = semAval.length ? ` Não consegui avaliar ${listaE(semAval)} — confira você.` : "";
      if (!usados.length) { /* nada avaliável: sem selo */ }
      else if (faltam.length) ck.quesitos = { tipo: "nao", evid: `Faltou resposta clara para ${listaE(faltam)}.${obs}` };
      else if (foraOrdem) ck.quesitos = { tipo: "alerta", itens: ["Os quesitos aparecem fora da ordem do enunciado." + obs] };
      else ck.quesitos = { tipo: "ok", evid: `Encontrei ${listaE(usados.map(([q, v]) => `${q.rot} no ${ordinal(v)}`))}.${obs}` };
    }

    // Fundamentação
    const citados = [...refsTodas].filter(([k]) => !k.startsWith("q ")).map(([, l]) => l);
    const artsCit = [...refsTodas.keys()].filter((k) => k.startsWith("art "));
    if (!citados.length) ck.artigos = { tipo: "nao", evid: "Não encontrei citação de artigo, lei ou súmula." };
    else if (!artsEsperados.size) ck.artigos = { tipo: "ok", evid: `Você citou ${listaE(citados.slice(0, 6))}. Confira se são os dispositivos certos.` };
    else {
      const hits = [...artsEsperados.keys()].filter((k) => artsCit.includes(k));
      const falt = [...artsEsperados].filter(([k]) => !artsCit.includes(k)).map(([, l]) => l);
      ck.artigos = hits.length >= Math.ceil(artsEsperados.size / 2)
        ? { tipo: "ok", evid: `Você citou ${listaE(citados.slice(0, 6))}.${falt.length ? ` Dos esperados, não encontrei ${listaE(falt)}.` : ""}` }
        : { tipo: "nao", evid: `Procurei ${listaE([...artsEsperados.values()])}; encontrei ${artsCit.length ? listaE(artsCit.map((k) => "art. " + k.slice(4))) : "nenhum deles"}.` };
    }
    const reJuris = /\b(sumula(?:\s+vinculante)?\s*(?:n[o°º.]*\s*)?\d+|stf|stj|tema\s*\d+|jurisprudencia|repercussao geral|recursos? repetitivos?|adi|adpf|supremo tribunal federal|superior tribunal de justica)\b/;
    const juris = paras.map((p) => p.n.match(reJuris)).find(Boolean);
    const jurisEsperada = pontos.some((p) => reJuris.test(prepTxt(p)));
    if (juris) ck.juris = { tipo: "ok", evid: `Encontrei “${juris[0].toUpperCase().startsWith("ST") || juris[0].startsWith("ad") ? juris[0].toUpperCase() : juris[0]}”.` };
    else if (jurisEsperada) ck.juris = { tipo: "nao", evid: "Os pontos esperados citam súmula ou tribunal, e não encontrei nenhum no texto." };

    // Escrita
    const lim = +d.linhas || 30, nLin = paras.reduce((s, p) => s + p.linhas, 0);
    ck.linhas = nLin > lim ? { tipo: "alerta", itens: [`≈ ${nLin} linhas para um limite de ${lim}.`] } : { tipo: "ok", evid: `≈ ${nLin} de ${lim} linhas.` };

    const achar = (lista) => {
      const out = [];
      paras.forEach((pa, j) => lista.forEach(([re, dica]) => {
        const m = pa.t.match(palavraRe(re));
        if (m) out.push(`“${m[0]}” (${ordinal(j)})${dica ? ` → ${dica}` : ""}`);
      }));
      return out;
    };
    const inf = achar(INFORMAL.map((w) => [w, ""]));
    ck.formal = inf.length ? { tipo: "alerta", itens: inf.slice(0, 6) } : { tipo: "ok", evid: "Não encontrei 1ª pessoa nem expressões informais." };
    const err = achar(ERROS_COMUNS);
    if (err.length) ck.gramatica = { tipo: "alerta", itens: err.slice(0, 6) };

    const frases = paras.flatMap((pa, j) => pa.n.replace(/\b(arts?|incs?|al|n|p|pp|ex|cf|fls?|sr|sra|dr|dra|min|des)\./g, "$1")
      .split(/[.!?]+(?:\s|$)/).map((s) => ({ j, nP: (s.match(/\S+/g) || []).length })));
    const longas = frases.filter((f) => f.nP > 40);
    const conUsados = CONECTIVOS.filter((c) => paras.some((pa) => new RegExp(`\\b${c}\\b`).test(pa.n)));
    const avisosEsc = [];
    longas.slice(0, 3).forEach((f) => avisosEsc.push(`Frase com ${f.nP} palavras (${ordinal(f.j)}).`));
    if (conUsados.length < 2 && paras.length > 1) avisosEsc.push(`Poucos conectivos${conUsados.length ? ` (só “${conUsados[0]}”)` : ""} — use “ademais”, “portanto”, “contudo”…`);
    ck.conectivos = avisosEsc.length ? { tipo: "alerta", itens: avisosEsc }
      : { tipo: "ok", evid: `Usou ${aspas(conUsados.slice(0, 5))}; a frase mais longa tem ${Math.max(...frases.map((f) => f.nP))} palavras.` };
    return res;
  }

  // Selo ao lado do item: ✓ indício de que atendeu · ⚠ pontos a revisar · ? ela marcou e o app não encontrou
  const AVISO_AUTO = "Esta análise é automática e não substitui a sua avaliação.";
  function seloDe(r, marcado) {
    if (!r) return null;
    if (r.tipo === "ok") return { cls: "ok", ico: "✓", tit: "Parabéns, parece que você está no caminho de atender este critério.", linhas: [r.evid], rod: AVISO_AUTO };
    if (r.tipo === "alerta") return { cls: "warn", ico: "⚠", tit: "Encontrei pontos para revisar:", linhas: r.itens, rod: AVISO_AUTO };
    if (r.tipo === "nao" && marcado) return { cls: "warn", ico: "?", tit: "Não encontrei este critério no texto.", linhas: [r.evid], rod: "Vale reler o trecho; se estiver certo, mantenha sua marcação." };
    return null;
  }
  const seloAberto = new Set();
  function seloHtml(id, r, marcado) {
    const s = seloDe(r, marcado);
    if (!s) return { botao: "", caixa: "" };
    const aberto = seloAberto.has(id);
    return {
      botao: `<button type="button" class="selo ${s.cls}" data-selo="${esc(id)}" aria-expanded="${aberto}" title="${esc([s.tit, ...s.linhas, s.rod].join("\n"))}">${s.ico}</button>`,
      caixa: `<li class="selo-msg ${s.cls}" ${aberto ? "" : "hidden"} data-selo-msg="${esc(id)}"><strong>${s.ico} ${esc(s.tit)}</strong>
        ${s.linhas.length > 1 ? `<ul>${s.linhas.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : `<div>${esc(s.linhas[0])}</div>`}
        <em>${esc(s.rod)}</em></li>`,
    };
  }
  function semanasDisc() {
    if (!state.discInicio) { state.discInicio = segundaDe(hoje()); save(); }
    const fim = segundaDe(DATA_PROVA), sems = [];
    for (let s = state.discInicio; s <= fim; s = somaDias(s, 7)) sems.push(s);
    return sems;
  }
  const corrigidas = () => state.discursivas.filter((d) => d.status === "corrigida");
  function semanaDisc() {
    const sems = semanasDisc(), feitasSem = new Set(corrigidas().map((d) => segundaDe(d.data)));
    return { sems, feitasSem, total: sems.length, feitas: sems.filter((s) => feitasSem.has(s)).length, feita: feitasSem.has(segundaDe(hoje())) };
  }

  function viewDiscursiva() {
    const { sems, feitasSem, feita } = semanaDisc();
    const atual = segundaDe(hoje());
    const emAndamento = state.discursivas.find((d) => d.status !== "corrigida");
    const feitasTemas = new Set(state.discursivas.map((d) => d.temaId));
    const temas = temasDisc();
    const sugerido = temas.find((t) => !feitasTemas.has(t.id));

    // pontos fracos: itens da autocorreção que ficaram desmarcados
    const falhas = {};
    corrigidas().forEach((d) => CHECK_DISC.forEach(([, its]) => its.forEach(([k, nome]) => { if (!d.checks?.[k]) falhas[nome] = (falhas[nome] || 0) + 1; })));
    const topFalhas = Object.entries(falhas).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const notas = corrigidas().filter((d) => d.nota !== "" && d.nota != null);

    $app.innerHTML = `
      <h1>Discursiva da semana</h1>
      <p class="muted small">1 treino por semana até a prova (31/01/2027): escrever com tempo marcado → corrigir com a lei aberta → anotar as falhas. A semana só conta depois da correção.</p>
      <div class="card">
        <h2>${feita ? "✓ Semana cumprida" : "Treino desta semana pendente"}</h2>
        <div class="semanas">${sems.map((s) => `<span class="sem ${feitasSem.has(s) ? "ok" : s < atual ? "perdida" : ""} ${s === atual ? "atual" : ""}" title="Semana de ${dataBR(s)}">${dataCurta(s)}${feitasSem.has(s) ? " ✓" : ""}</span>`).join("")}</div>
        <div class="row" style="margin-top:1rem">
          ${emAndamento ? `<a class="btn primary" href="#/treino/${esc(emAndamento.id)}">Continuar: ${esc(emAndamento.titulo)}</a>`
            : sugerido ? `<a class="btn primary" href="#/treino?tema=${esc(sugerido.id)}">Treinar: ${esc(sugerido.titulo)}</a>` : ""}
          <a class="btn" href="#/treino">Tema livre</a>
        </div>
      </div>
      ${topFalhas.length ? `<div class="card notice">
        <h2>Onde você mais erra</h2>
        <ul class="small">${topFalhas.map(([n, c]) => `<li>${esc(n)} <span class="muted">(${c} de ${corrigidas().length} treinos)</span></li>`).join("")}</ul>
        ${notas.length ? `<p class="small muted" style="margin:0">Notas: ${notas.map((d) => esc(d.nota)).join(" → ")}</p>` : ""}
      </div>` : ""}
      <div class="card">
        <h2>Banco de temas</h2>
        <p class="small muted">Temas de treino escritos para conteúdos que costumam cair em Técnico Judiciário de TRF. Confira sempre com o edital do TRF3 e acrescente as discursivas de provas anteriores que encontrar.</p>
        ${temas.map((t) => `<div class="dispositivo"><div class="row">
            <span class="chip accent">${esc(t.materia)}</span>${feitasTemas.has(t.id) ? `<span class="chip">✓ treinado</span>` : ""}${t.custom ? `<span class="chip">meu</span>` : ""}
            <span class="spacer"></span><a class="btn sm" href="#/treino?tema=${esc(t.id)}">Treinar</a>
            ${t.custom ? `<button class="btn sm bad" data-deltema="${esc(t.id)}">Excluir</button>` : ""}</div>
            <div><strong>${esc(t.titulo)}</strong></div>
            <div class="small muted" style="white-space:pre-line">${esc(t.enunciado)}</div></div>`).join("")}
        <details style="margin-top:1rem"><summary class="btn sm">+ Adicionar tema (ex.: discursiva de prova anterior)</summary>
          <label for="tMat">Matéria</label><input id="tMat" style="width:100%">
          <label for="tTit">Título curto</label><input id="tTit" style="width:100%" placeholder="Ex.: TRF3 2019 — Processo administrativo">
          <label for="tEnun">Enunciado</label><textarea id="tEnun"></textarea>
          <label for="tPontos">Pontos esperados / espelho (um por linha, opcional)</label><textarea id="tPontos" style="min-height:90px"></textarea>
          <label for="tLin">Limite de linhas</label><input id="tLin" type="number" value="30" min="5" max="90">
          <button class="btn primary" id="addTema" style="margin-top:.75rem">Salvar tema</button>
        </details>
      </div>
      <div class="card">
        <h2>Histórico (${state.discursivas.length})</h2>
        ${state.discursivas.length ? [...state.discursivas].reverse().map((d) => `<div class="row dispositivo">
          <span><strong>${dataBR(d.data)}</strong> · ${esc(d.titulo)}</span><span class="spacer"></span>
          ${d.status === "corrigida" ? `<span class="chip accent">nota ${esc(d.nota ?? "—")}</span>` : `<span class="chip warn">${d.status === "escrita" ? "falta corrigir" : "escrevendo"}</span>`}
          <a class="btn sm" href="#/treino/${esc(d.id)}">Abrir</a></div>`).join("") : `<p class="small muted">Nenhum treino ainda.</p>`}
      </div>`;

    const add = document.getElementById("addTema");
    add.onclick = () => {
      const g = (id) => document.getElementById(id).value.trim();
      if (!g("tTit") || !g("tEnun")) return alert("Preencha título e enunciado.");
      state.temasDisc.push({ id: "meu-" + Date.now().toString(36), custom: true, materia: g("tMat") || "Geral", titulo: g("tTit"),
        enunciado: g("tEnun"), linhas: +g("tLin") || 30, pontos: g("tPontos").split("\n").map((x) => x.trim()).filter(Boolean) });
      save(); render();
    };
    $app.querySelectorAll("[data-deltema]").forEach((b) => b.onclick = () => {
      if (!confirm("Excluir este tema?")) return;
      state.temasDisc = state.temasDisc.filter((t) => t.id !== b.dataset.deltema); save(); render();
    });
  }

  function viewTreino(parts, q) {
    let d = state.discursivas.find((x) => x.id === parts[1]);
    if (!d) {
      const t = temasDisc().find((x) => x.id === q.get("tema"));
      d = { id: Date.now().toString(36), data: hoje(), temaId: t?.id || null, titulo: t?.titulo || "Tema livre", materia: t?.materia || "",
        enunciado: t?.enunciado || "", pontos: t?.pontos || [], linhas: t?.linhas || 30, texto: "", minutos: 60, status: "escrevendo",
        checks: {}, pontosOk: {}, falhas: { fund: "", org: "", esc: "" }, leis: "", nota: "", proxima: "", espelho: "" };
      state.discursivas.push(d); save();
      history.replaceState(null, "", "#/treino/" + d.id);
    }
    const livre = !d.temaId;
    const corrigindo = d.status !== "escrevendo";
    const ultimaDica = [...corrigidas()].reverse().find((x) => x.id !== d.id && x.proxima);
    const pre = corrigindo ? preCorrigir(d) : { pontos: {}, ck: {} };
    const pontosCorr = d.pontos.length ? d.pontos.map((p, i) => [String(i), p]) : pontosDoEspelho(d.espelho).map((p, i) => ["e" + i, p]);
    const itemCorr = (attr, k, nome, marcado, r) => {
      const s = seloHtml(`${d.id}:${attr}:${k}`, r, marcado);
      return `<li class="check ${marcado ? "ok" : ""}" ${attr}="${esc(k)}"><span class="caixa">${marcado ? "✓" : ""}</span><span>${esc(nome)}</span>${s.botao}</li>${s.caixa}`;
    };

    $app.innerHTML = `
      <a href="#/discursiva" class="small">← Discursiva</a>
      <h1 style="margin-top:.5rem">${esc(d.titulo)}</h1>
      ${ultimaDica && !corrigindo ? `<div class="card notice small"><strong>Lembrete do último treino:</strong> ${esc(ultimaDica.proxima)}</div>` : ""}
      <div class="card">
        ${livre && !corrigindo ? `<label for="eTit">Título</label><input id="eTit" style="width:100%" value="${esc(d.titulo === "Tema livre" ? "" : d.titulo)}" placeholder="Ex.: Responsabilidade civil do Estado">
          <label for="eEnun">Enunciado (cole a questão)</label><textarea id="eEnun" style="min-height:90px">${esc(d.enunciado)}</textarea>`
          : `<div class="enun" style="margin-top:0">${esc(d.enunciado)}</div>`}
        <div class="row small muted">
          <span>Limite: <input id="eLin" type="number" min="5" max="90" value="${esc(d.linhas)}" style="width:4.5rem" ${corrigindo ? "disabled" : ""}> linhas</span>
          ${corrigindo ? "" : `<span>Tempo: <select id="eMin">${[30, 45, 60, 90].map((n) => `<option ${n === d.minutos ? "selected" : ""}>${n}</option>`).join("")}</select> min</span>
          <button class="btn sm primary" id="iniciar">▶ Iniciar cronômetro</button>
          <button class="btn sm" id="pausar" hidden>⏸ Pausar</button>`}
          <span id="relogio" class="relogio"></span>
        </div>
      </div>
      <details class="card small" ${corrigindo ? "" : "open"}><summary><strong>Roteiro da resposta</strong></summary>
        <ol>
          <li><strong>Antes de escrever (5 min):</strong> sublinhe o que o enunciado pede e liste os artigos que vai usar.</li>
          <li><strong>Introdução (2–4 linhas):</strong> situe o tema e já dê a resposta direta.</li>
          <li><strong>Fundamentação:</strong> um parágrafo por quesito, com artigo/lei, súmula ou jurisprudência e a aplicação ao caso.</li>
          <li><strong>Conclusão (2–3 linhas):</strong> retome a resposta, sem argumento novo.</li>
        </ol>
      </details>
      <div class="card">
        <label for="texto" style="margin-top:0">Sua resposta</label>
        <textarea id="texto" class="folha" ${corrigindo ? "readonly" : ""} placeholder="Introdução…&#10;&#10;Fundamentação…&#10;&#10;Conclusão…">${esc(d.texto)}</textarea>
        <p class="small muted" id="contagem"></p>
        ${corrigindo ? `<button class="btn sm" id="reabrir">Voltar a editar o texto</button>` : `<button class="btn primary" id="terminei">Terminei — corrigir</button>`}
      </div>
      ${corrigindo ? `
      <div class="card">
        <h2>Correção</h2>
        <p class="small muted">Abra a lei seca e confira cada artigo citado. Marque só o que realmente está certo.</p>
        ${pontosCorr.length ? `<h3>${d.pontos.length ? "Pontos esperados" : "Pontos do espelho"}</h3>
          ${d.pontos.length ? "" : `<p class="small muted" style="margin:0">Gerados a partir do espelho que você colou.</p>`}
          <ul class="checklist">${pontosCorr.map(([k, p]) => itemCorr("data-ponto", k, p, d.pontosOk[k], pre.pontos[k])).join("")}</ul>` : ""}
        <label for="espelho">Espelho / gabarito oficial (cole depois de escrever, opcional)</label>
        <textarea id="espelho" style="min-height:80px">${esc(d.espelho || "")}</textarea>
        ${CHECK_DISC.map(([grupo, its]) => `<h3 style="margin-top:1rem">${grupo}</h3><ul class="checklist">${its.map(([k, nome]) =>
          itemCorr("data-ck", k, nome, d.checks[k], pre.ck[k])).join("")}</ul>`).join("")}
        <p class="small muted" style="margin:.8rem 0 0">✓ ⚠ ? ao lado dos itens: análise automática do texto. Toque para ver o que o app encontrou — quem marca é você.</p>
        <label for="fFund">Falhas de fundamentação</label><textarea id="fFund" style="min-height:60px" placeholder="Ex.: citei art. 523 mas o prazo da impugnação é do art. 525">${esc(d.falhas.fund)}</textarea>
        <label for="fOrg">Falhas de organização</label><textarea id="fOrg" style="min-height:60px">${esc(d.falhas.org)}</textarea>
        <label for="fEsc">Falhas de escrita</label><textarea id="fEsc" style="min-height:60px">${esc(d.falhas.esc)}</textarea>
        <label for="leis">Artigos que conferi na lei</label><input id="leis" style="width:100%" value="${esc(d.leis)}" placeholder="Ex.: CPC arts. 523, 525">
        <div class="row">
          <div><label for="nota">Nota (0 a 10)</label><input id="nota" type="number" min="0" max="10" step="0.5" value="${esc(d.nota)}" style="width:6rem"></div>
          <div style="flex:1;min-width:220px"><label for="proxima">O que fazer diferente na próxima</label><input id="proxima" style="width:100%" value="${esc(d.proxima)}"></div>
        </div>
        <div class="row" style="margin-top:1rem">
          <button class="btn primary" id="salvarCorr">${d.status === "corrigida" ? "Salvar correção" : "Concluir correção ✓"}</button>
          <span class="spacer"></span><button class="btn sm bad" id="excluir">Excluir treino</button>
        </div>
      </div>` : `<div class="row"><span class="spacer"></span><button class="btn sm bad" id="excluir">Excluir treino</button></div>`}`;

    const $ = (id) => document.getElementById(id);
    const contar = () => {
      const t = $("texto").value;
      const palavras = (t.match(/\S+/g) || []).length;
      // folha de prova: ~70 caracteres por linha; cada parágrafo começa linha nova
      const linhas = t.split("\n").reduce((n, p) => n + Math.max(1, Math.ceil(p.length / 70)), 0) * (t.trim() ? 1 : 0);
      const lim = +($("eLin").value) || d.linhas;
      $("contagem").innerHTML = `${palavras} palavras · ≈ ${linhas} de ${lim} linhas${linhas > lim ? ` · <strong style="color:var(--bad)">passou do limite</strong>` : ""}`;
    };
    contar();
    const guardar = () => {
      d.texto = $("texto").value;
      if ($("eLin")) d.linhas = +$("eLin").value || d.linhas;
      if ($("eMin")) d.minutos = +$("eMin").value;
      if ($("eTit")) d.titulo = $("eTit").value.trim() || "Tema livre";
      if ($("eEnun")) d.enunciado = $("eEnun").value;
      save();
    };
    if (!corrigindo) {
      $("texto").oninput = () => { contar(); guardar(); };
      ["eLin", "eMin", "eTit", "eEnun"].forEach((id) => { if ($(id)) $(id).onchange = () => { guardar(); contar(); }; });
      const k = "disc:" + d.id;
      if (d.inicio && !relogio[k]) { relogio[k] = d.inicio; if (d.pausa) relogioPausa[k] = d.pausa; }
      const iniciar = cronometro(k, d.minutos, $("relogio"));
      const botoes = () => {
        const rodando = iniciar.rodando();
        $("iniciar").textContent = rodando ? "↻ Recomeçar" : "▶ Iniciar cronômetro";
        $("iniciar").classList.toggle("primary", !rodando);
        $("pausar").hidden = !rodando;
        $("pausar").textContent = iniciar.pausado() ? "▶ Continuar" : "⏸ Pausar";
        $("pausar").classList.toggle("primary", iniciar.pausado());
      };
      botoes();
      $("iniciar").onclick = () => {
        if (iniciar.rodando() && !confirm("Recomeçar o cronômetro do zero?")) return;
        guardar(); iniciar(); d.inicio = relogio[k]; delete d.pausa; save(); botoes();
      };
      $("pausar").onclick = () => {
        if (iniciar.pausado()) { iniciar.continuar(); d.inicio = relogio[k]; delete d.pausa; }
        else { iniciar.pausar(); d.pausa = relogioPausa[k]; }
        save(); botoes();
      };
      $("terminei").onclick = () => {
        guardar();
        if (!d.texto.trim()) return alert("Escreva a resposta antes de corrigir.");
        if (relogio[k]) d.tempoUsado = Math.round(((relogioPausa[k] || Date.now()) - relogio[k]) / 60000);
        d.status = "escrita"; save(); render();
      };
    } else {
      if (d.tempoUsado) $("relogio").textContent = `escrita em ${d.tempoUsado} min`;
      $("reabrir").onclick = () => { d.status = "escrevendo"; save(); render(); };
      const lerCampos = () => {
        Object.assign(d.falhas, { fund: $("fFund").value, org: $("fOrg").value, esc: $("fEsc").value });
        Object.assign(d, { leis: $("leis").value, nota: $("nota").value, proxima: $("proxima").value, espelho: $("espelho").value });
      };
      $app.querySelectorAll("[data-selo]").forEach((b) => b.onclick = (e) => {
        e.stopPropagation();
        const id = b.dataset.selo, aberto = !seloAberto.has(id);
        if (aberto) seloAberto.add(id); else seloAberto.delete(id);
        b.setAttribute("aria-expanded", aberto);
        $app.querySelector(`[data-selo-msg="${CSS.escape(id)}"]`).hidden = !aberto;
      });
      $("espelho").onchange = () => { lerCampos(); save(); if (!d.pontos.length) { const y = window.scrollY; render(); window.scrollTo(0, y); } };
      $app.querySelectorAll("[data-ck],[data-ponto]").forEach((li) => li.onclick = () => {
        lerCampos();
        const [obj, k] = li.dataset.ck ? [d.checks, li.dataset.ck] : [d.pontosOk, li.dataset.ponto];
        if (obj[k]) delete obj[k]; else obj[k] = true;
        save(); const y = window.scrollY; render(); window.scrollTo(0, y);
      });
      $("salvarCorr").onclick = () => {
        lerCampos();
        if (d.status !== "corrigida") { d.status = "corrigida"; d.data = hoje(); }
        marcarDiaEstudado(); save(); location.hash = "#/discursiva";
      };
    }
    $("excluir").onclick = () => {
      if (!confirm("Excluir este treino?")) return;
      state.discursivas = state.discursivas.filter((x) => x.id !== d.id); save(); location.hash = "#/discursiva";
    };
  }

  // ───────── Meus cards + backup ─────────
  function viewMeus() {
    const ms = materias();
    const meus = state.customCards.filter((c) => !c.reg);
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
        <h2>Cards criados por você (${meus.length})</h2>
        ${meus.length ? meus.map((c) => `
          <div class="dispositivo">
            <div class="row"><span class="chip accent">${esc(c.materia)}</span><span class="chip">${esc(c.tema)}</span><span class="spacer"></span>
            <button class="btn sm bad" data-del="${esc(c.id)}">Excluir</button></div>
            <div><strong>${esc(c.q)}</strong></div>
            <div class="small muted" style="white-space:pre-line">${esc(c.a)}</div>
          </div>`).join("") : `<p class="muted small">Nenhum ainda. Dica: crie cards com os erros dos simulados.</p>`}
      </div>

      <div class="card">
        <h2>Backup</h2>
        <p class="small muted">${nativo ? "No app, o progresso fica salvo no celular e uma cópia automática é gravada todo dia em Downloads/RumoAprovacao (últimos 14 dias). Para restaurar, use Importar backup e escolha um desses arquivos." : "O progresso fica salvo só neste navegador. Exporte para levar ao celular/computador ou para não perder."}</p>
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
        state = Object.assign(defaultState(), s); delete state.restaurarPendente; save(); render();
      } catch { alert("Arquivo de backup inválido."); }
    };
  }

  // ───────── App Android: proteção dos dados em atualização / reinstalação ─────────
  function aplicarBackup(texto) {
    const s = JSON.parse(texto);
    if (!s || typeof s !== "object" || !s.cards) throw new Error("backup inválido");
    state = Object.assign(defaultState(), s);
    delete state.restaurarPendente;
    save();
  }
  if (nativo) {
    const local = localStorage.getItem(KEY);
    if (local) {
      // primeira abertura de uma versão nova: guarda uma cópia antes de qualquer alteração
      try { nativo.backupAtualizacao(local); } catch (e) { /* segue */ }
    } else {
      // instalação nova: tenta restaurar sozinho o backup mais recente da pasta
      let restaurou = false;
      try { const b = nativo.lerUltimoBackup(); if (b) { aplicarBackup(b); restaurou = true; } } catch (e) { /* segue */ }
      if (restaurou) setTimeout(() => alert("Seu progresso foi restaurado do último backup ✓"), 300);
      else { state.restaurarPendente = true; save(); }
    }
    window.__restaurarBackup = (texto) => {
      if (!texto) return;
      try { aplicarBackup(texto); alert("Progresso restaurado ✓"); location.hash = "#/"; render(); }
      catch (e) { alert("Esse arquivo não é um backup válido. Escolha um arquivo backup-auto-… ou backup-atualizacao-…"); }
    };
  }

  render();
})();

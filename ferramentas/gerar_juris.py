# Gera data/juris/*.js a partir de fontes oficiais / domínio público.
# Uso: python3 -I ferramentas/gerar_juris.py <pasta_fontes> .
# <pasta_fontes> precisa ter:
#   stj-raw.txt  = pdftotext do PDF oficial "Enunciados das Súmulas do STJ"
#                  (scon.stj.jus.br/docs_internet/jurisprudencia/tematica/download/SU/Verbetes/VerbetesSTJ.pdf)
#   stf.txt      = pdftotext -layout do PDF oficial "Súmulas 1 a 736" do STF (cópia no TJSP, URL na seção 4)
#   temas.csv    = Dados Abertos do STJ, conjunto "precedentes-qualificados" (Temas.csv mais recente)
# Regra de direitos: só texto oficial (domínio público, Lei 9.610/98 art. 8º IV, ou CC-BY dos Dados Abertos);
# comentário do Damásio NÃO é copiado — o app só guarda o link.
import csv, io, json, re, sys

FONTES, SITE = sys.argv[1], sys.argv[2]
ROM = r"[IVXLC]+"

# ── dispositivos da lei seca, para ligar "art. 37, II, da CF" ao trecho certo ──
def carregar_lei(arq):
    s = open(f"{SITE}/data/leis/{arq}.js", encoding="utf-8").read()
    return [dict(zip(("id", "rotulo", "texto"), m)) for m in
            re.findall(r'\{"id": "([^"]+)", "secao": "[^"]*", "rotulo": "([^"]+)".*?"texto": "((?:[^"\\]|\\.)*)"', s)]
LEIS = {"cf88": carregar_lei("cf88"), "cp": carregar_lei("cp")}
def num_art(rot):
    m = re.match(r"Art\.\s*(\d+(?:-[A-Z])?)", rot)
    return m and m.group(1)
def achar(lei, art, inc=None, par=None):
    ds = [d for d in LEIS[lei] if num_art(d["rotulo"]) == art]
    if not ds: return None
    for d in ds:
        t = d["texto"]
        if inc and re.search(rf"(^|\\n){inc} -", t): return d["id"]
        if par and re.search(rf"§ {par}º?\b", t): return d["id"]
    return ds[0]["id"]
PAD_LEI = {"cf88": r"(?:Constituição|CF|Carta)", "cp": r"(?:Código Penal|CP\b)"}
def vinculos(texto):
    out = []
    for lei, nome in PAD_LEI.items():
        for m in re.finditer(rf"art(?:igo)?s?\.?\s*(\d+)(?:º|°)?(-[A-Z])?((?:[^.;()]{{0,60}}?))\s*(?:,\s*)?(?:da|do)\s+{nome}", texto, re.I):
            art = m.group(1) + (m.group(2) or "")
            resto = m.group(3) or ""
            inc = re.search(rf"\b({ROM})\b", resto); par = re.search(r"§\s*(\d+)", resto)
            d = achar(lei, art, inc and inc.group(1), par and par.group(1))
            if d and {"lei": lei, "id": d} not in out: out.append({"lei": lei, "id": d})
        # forma invertida: "(CF, art. 5º, LXXII)"
        for m in re.finditer(rf"{nome}\s*,?\s*art(?:igo)?\.?\s*(\d+)(?:º|°|\.)?(-[A-Z])?((?:[^.;()]{{0,40}}))", texto, re.I):
            art = m.group(1) + (m.group(2) or "")
            resto = m.group(3) or ""
            inc = re.search(rf"\b({ROM})\b", resto); par = re.search(r"§\s*(\d+)", resto)
            d = achar(lei, art, inc and inc.group(1), par and par.group(1))
            if d and {"lei": lei, "id": d} not in out: out.append({"lei": lei, "id": d})
    return out
def outras_leis(texto):
    refs = []
    for m in re.finditer(r"Lei(?: Complementar)?\s*(?:n\.?\s*[º°]?\s*)?(\d{1,2}\.?\d{3})\s*/\s*(\d{2,4})", texto):
        r = f"Lei {m.group(1)}/{m.group(2)}"
        if r not in refs: refs.append(r)
    return refs

def js(var, meta, itens, cabecalho):
    corpo = ",\n".join("    " + json.dumps(i, ensure_ascii=False) for i in itens)
    meta_js = ",\n".join(f"  {k}: {json.dumps(v, ensure_ascii=False)}" for k, v in meta.items())
    return f"""{cabecalho}
window.JURIS = window.JURIS || [];
window.JURIS.push({{
{meta_js},
  itens: [
{corpo}
  ],
}});
"""

# ── 1. Súmulas Vinculantes (mapeamento manual feito antes, em cf88.js) ──
# Fonte das SVs: o próprio sv.js já gerado (texto + ligação manual com a CF); edite-o à mão para incluir SV nova.
antigo = open(f"{SITE}/data/juris/sv.js", encoding="utf-8").read()
svs = [dict(i, disp=[d["id"] for d in i["disp"]]) for i in json.loads("[" + antigo[antigo.index("itens: [") + 8: antigo.rindex("]")] + "]")]
sv_itens = []
for s in svs:
    it = {"id": f"sv-{s['n']}", "rotulo": f"Súmula Vinculante {s['n']}", "n": s["n"], "data": s["data"], "area": "Súmula Vinculante",
          "texto": s["texto"], "disp": [{"lei": "cf88", "id": d} for d in s["disp"]], "refs": outras_leis(s["texto"]),
          "damasio": f"https://juris.damasio.com.br/sumulas/stf-vinculante/{s['n']}"}
    if s.get("nota"): it["nota"] = s["nota"]
    sv_itens.append(it)
open(f"{SITE}/data/juris/sv.js", "w", encoding="utf-8").write(js("sv", {
    "id": "sv", "nome": "Súmulas Vinculantes (STF)", "curto": "Súmulas Vinculantes",
    "fonte": "Texto: STF (enunciados oficiais, domínio público — Lei 9.610/98, art. 8º, IV). Ligação com a CF feita à mão.",
}, sv_itens, """// Súmulas Vinculantes 1 a 62 (SV 24 não aponta dispositivo da CF e SV 30 nunca foi publicada: fora).
// Gerado por gerar_juris.py em 21/12/2026. "disp" liga ao dispositivo da lei seca; "damasio" é só link (comentário fica no site deles)."""))

# ── 2. Súmulas do STJ (PDF oficial "Enunciados das Súmulas do STJ") ──
t = open(f"{FONTES}/stj-raw.txt", encoding="utf-8").read()
t = re.sub(r"scon\.stj\.jus\.br/SCON/sumstj/\s*\d+", "", t).replace("\f", " ")
partes = re.split(r"●\s*SÚMULA\s+(\d+)\s*(?:\(SÚMULA (\w+)\))?\s*VEJA MAIS", t)
ADM_FORTE = r"servidor|concurso|cargo público|disciplinar|improbidade|licita|desapropria|Tribunal de Contas"
ADM = r"servidor|concurso|cargo|administra|licita|desapropria|improbidade|disciplinar|serviço público|concession|permission|Tribunal de Contas|poder de polícia|militar|Fazenda Pública|responsabilidade civil do Estado"
TRIB = r"ICMS|IPI|\bISS\b|IPTU|ITR|imposto|tribut|contribuiç|\bPIS\b|COFINS|Finsocial|execução fiscal|fiscal|\bIR\b|alíquota|CSLL|Simples|crédito presumido|repetição de indébito|taxa"
PREV = r"INSS|previdenci|benefício previdenci|auxílio-|aposentadoria|pensão"
stj_itens, canc = [], 0
for i in range(1, len(partes), 3):
    n, status, corpo = int(partes[i]), (partes[i + 1] or "").upper(), re.sub(r"\s+", " ", partes[i + 2]).strip()
    if status in ("CANCELADA", "REVOGADA") or re.search(r"SÚMULA (CANCELADA|REVOGADA)", corpo): canc += 1; continue
    m = re.search(r"\((?:SÚMULA \d+, )?(PRIMEIRA SEÇÃO|SEGUNDA SEÇÃO|TERCEIRA SEÇÃO|CORTE ESPECIAL)[,\s][^)]*?(?:julgad[oa] em|DJe?)\s*(?:de\s*)?([\d/]+)", corpo)
    if not m: print("sem órgão:", n, corpo[:80]); continue
    org, data = m.group(1), m.group(2)
    texto = corpo[:corpo.rfind("(", 0, m.end())].strip()
    if re.search(ADM_FORTE if org != "PRIMEIRA SEÇÃO" else ADM, texto, re.I) and not (org == "PRIMEIRA SEÇÃO" and re.search(TRIB, texto)): area = "Administrativo"
    elif org == "PRIMEIRA SEÇÃO": area = "Tributário" if re.search(TRIB, texto) else "Previdenciário" if re.search(PREV, texto, re.I) else "Administrativo"
    elif org == "TERCEIRA SEÇÃO": area = "Previdenciário" if re.search(PREV, texto, re.I) else "Penal e Processo Penal"
    elif org == "SEGUNDA SEÇÃO": area = "Civil e Consumidor"
    else: area = "Processo Civil"
    it = {"id": f"stj-{n}", "rotulo": f"Súmula {n} do STJ", "n": n, "data": data, "area": area, "orgao": org.title().replace("Seção", "Seção"),
          "texto": texto, "disp": vinculos(texto), "refs": outras_leis(texto),
          "damasio": f"https://juris.damasio.com.br/sumulas/stj/{n}"}
    if status == "ALTERADA": it["nota"] = "Súmula com redação alterada pelo STJ (texto acima já é o atual)."
    stj_itens.append(it)
stj_itens.sort(key=lambda x: x["n"])
open(f"{SITE}/data/juris/stj-sumulas.js", "w", encoding="utf-8").write(js("stj", {
    "id": "stj-sumulas", "nome": "Súmulas do STJ", "curto": "Súmulas STJ",
    "fonte": "Texto: STJ — “Enunciados das Súmulas do STJ” (PDF oficial, scon.stj.jus.br). Área: classificação automática pelo órgão julgador e por palavras-chave.",
}, stj_itens, f"""// Súmulas do STJ em vigor ({len(stj_itens)}; {canc} canceladas/revogadas ficaram de fora).
// Gerado por gerar_juris.py em 21/12/2026 a partir do PDF oficial do STJ."""))

# ── 3. Temas repetitivos do STJ — Direito Administrativo (Dados Abertos STJ, CC-BY) ──
rows = list(csv.DictReader(io.StringIO(open(f"{FONTES}/temas.csv", encoding="utf-8-sig").read())))
tem_itens = []
for r in rows:
    if r["tipoPrecedente"] != "Tema" or not r["teseFirmada"].strip(): continue
    if r["situacao"] not in ("Trânsito em Julgado", "Acórdão Publicado", "Acórdão Publicado - RE Pendente"): continue
    if "9985-" not in r["Assuntos"]: continue
    n = int(r["numeroPrecedente"])
    tese = re.sub(r"\s+", " ", r["teseFirmada"]).strip()
    questao = re.sub(r"\s+", " ", r["questaoSubmetidaAJulgamento"]).strip()
    tudo = f"{tese} {questao} {r['referenciaLegislativa']}"
    assuntos = [a.split("- ", 1)[1].strip() for a in r["Assuntos"].split(", ") if "- " in a and not a.split("- ", 1)[1].isupper()]
    it = {"id": f"tema-stj-{n}", "rotulo": f"Tema {n} do STJ (repetitivo)", "n": n, "data": "/".join(reversed(r["dataJulgamento"].split("-"))), "area": "Administrativo",
          "texto": tese, "questao": questao, "assuntos": assuntos[:4], "disp": vinculos(tudo), "refs": outras_leis(tudo),
          "damasio": f"https://juris.damasio.com.br/temas/stj/{n}",
          "oficial": f"https://processo.stj.jus.br/repetitivos/temas_repetitivos/pesquisa.jsp?novaConsulta=true&tipo_pesquisa=T&cod_tema_inicial={n}&cod_tema_final={n}"}
    if r["situacao"] != "Trânsito em Julgado": it["nota"] = f"Situação no STJ: {r['situacao']}."
    tem_itens.append(it)
tem_itens.sort(key=lambda x: -x["n"])
open(f"{SITE}/data/juris/stj-temas.js", "w", encoding="utf-8").write(js("temas", {
    "id": "stj-temas", "nome": "Recursos Repetitivos do STJ — Administrativo", "curto": "Repetitivos STJ",
    "peso": 2,
    "fonte": "Texto: Superior Tribunal de Justiça — Portal de Dados Abertos, conjunto “Precedentes Qualificados” (dadosabertos.web.stj.jus.br), licença Creative Commons Atribuição (creativecommons.org/licenses/by/4.0/deed.pt-br). Adaptado: só temas julgados com tese em Direito Administrativo, texto reformatado e ligado à lei seca.",
}, tem_itens, f"""// Temas repetitivos do STJ com tese firmada, assunto “Direito Administrativo e outras matérias de direito público” ({len(tem_itens)}).
// Gerado por gerar_juris.py em 21/12/2026 a partir de dadosabertos.web.stj.jus.br (precedentes-qualificados/temas.csv). Mais novos primeiro."""))

# ── 4. Súmulas do STF — PDF oficial do STF ("Súmula 1 ... 736", com Fonte, Legislação, Precedentes, Observação),
#    republicado pelo TJSP: tjsp.jus.br/Download/SecaoDireitoPublico/pdf/SumulasEnunciados/SumulasSTFEnunciados_1_a_736.pdf
#    Texto oficial = domínio público (Lei 9.610/98, art. 8º, IV). O PDF é de jan/2011: o texto das súmulas não mudou
#    (a última é de 2003), mas a marcação de superada/cancelada pode estar desatualizada. Damásio: só o link.
import os
stf_itens = []
arq = f"{FONTES}/stf.txt"   # pdftotext -layout SumulasSTFEnunciados_1_a_736.pdf stf.txt
SIGLAS = {"STF", "STJ", "TFR", "TST", "TSE", "TRF", "ICM", "ICMS", "IPI", "ISS", "IPTU", "ITBI", "ITR", "IOF", "CTN", "CPC", "CPP", "CLT",
          "FGTS", "INSS", "INPS", "IAPI", "IAPC", "IAPB", "IAPM", "IPASE", "OAB", "DF", "PIS", "PASEP", "CF", "ADCT", "IR", "URV", "BNH", "SFH",
          "ORTN", "OTN", "UFIR", "SUNAB", "RFFSA", "DNER", "IBC", "IAA", "CEF", "SESI", "SENAI", "SESC", "SENAC", "LBA"}
NOMES = ["Supremo Tribunal Federal", "Superior Tribunal de Justiça", "Tribunal Federal de Recursos", "Tribunal Superior do Trabalho",
         "Tribunal Superior Eleitoral", "Constituição da República", "Tribunal de Contas da União", "Tribunal de Contas", "Tribunal do Júri", "Tribunal Pleno",
         "Justiça Federal", "Justiça do Trabalho", "Justiça Eleitoral", "Justiça Militar", "Justiça Comum", "Constituição Federal",
         "Constituição", "Presidente da República", "Congresso Nacional", "Senado Federal", "Câmara dos Deputados", "Ministério Público",
         "Ministro de Estado", "Distrito Federal", "União", "Fazenda Pública", "Fazenda Nacional", "Fazenda Estadual", "Poder Executivo",
         "Poder Legislativo", "Poder Judiciário", "Código Civil", "Código Penal", "Código de Processo Civil", "Código de Processo Penal",
         "Código Tributário Nacional", "Código Eleitoral", "Código Comercial", "Consolidação das Leis do Trabalho", "Lei de Execução Penal",
         "Lei de Falências", "Regimento Interno", "Emenda Constitucional", "Ato Institucional", "Lei Complementar", "Decreto-Lei",
         "Previdência Social", "Banco do Brasil", "Banco Central", "Território", "Territórios", "Estados", "Estado-membro", "Município"]
def caixa(orig):
    t = orig.lower()
    for nome in NOMES:
        t = re.sub(rf"\b{re.escape(nome.lower())}\b", nome, t)
    t = re.sub(r"\b(do|o|os|dos|pelo|pelos|ao|aos|ou|e|cada|outro|próprio)\s+estado\b(?!\s+de\s)", lambda m: m.group(1) + " Estado", t)
    t = re.sub(r"\blei(s?)\s+(n[º°.]|\d)", lambda m: "Lei" + m.group(1) + " " + m.group(2), t)
    t = re.sub(r"\b(lei|decreto|decreto-lei)\b(?=\s+[\d.]+)", lambda m: m.group(1).capitalize(), t)
    toks_orig = re.findall(r"\w+", orig)
    for tok in set(toks_orig):
        if tok in SIGLAS: t = re.sub(rf"\b{tok.lower()}\b", tok, t)
    t = re.sub(r"(?<=[\s,(])([ivxl]{2,}|[ivxl](?=,))(?=[\s,.;)])", lambda m: m.group(1).upper(), t)   # incisos romanos
    t = re.sub(r"(^|[.!?]\s+)([a-zà-ú])", lambda m: m.group(1) + m.group(2).upper(), t)
    t = re.sub(r"\(vide observação\)", "(vide observação)", t)
    return t
def vinc_cf88(leg):
    out = []
    for linha in leg.split("\n"):
        if not linha.startswith("Constituição Federal de 1988"): continue
        for parte in linha.split(";"):
            m = re.search(r"art\.\s*(\d+)(?:º)?(-[A-Z])?(.*)", parte)
            if not m: continue
            art, resto = m.group(1) + (m.group(2) or ""), m.group(3)
            inc = re.search(rf"\b({ROM})\b", resto); par = re.search(r"§\s*(\d+)", resto)
            d = achar("cf88", art, inc and inc.group(1), par and par.group(1))
            if d and {"lei": "cf88", "id": d} not in out: out.append({"lei": "cf88", "id": d})
    return out[:6]
if os.path.exists(arq):
    t = open(arq, encoding="utf-8").read()
    t = re.sub(r"\n\s*\d+/297\s*\n", "\n", t)
    t = re.sub(r"\n\s*Supremo Tribunal Federal\s*\n", "\n", t)
    t = t.replace("\f", "\n")
    blocos = re.split(r"\n\s*Súmula (\d+)\s*\n", "\n" + t)
    AREAS_STF = [
        ("Administrativo", r"servidor|funcionári|concurso|cargo|administraç|Tribunal de Contas|desapropria|licita|aposentad|vencimentos|serviço público|militar|disciplinar|autarquia|economia mista|empresa pública|nomeação"),
        ("Tributário", r"imposto|tribut|\bICM|\btaxa|contribuiç|isenção|fiscal|IPTU|\bISS\b|alíquota|selo"),
        ("Penal e Processo Penal", r"crime|\bpena\b|penal|\bréu\b|denúncia|prisão|júri|queixa|sursis|condena|habeas corpus|extradi"),
        ("Trabalho", r"trabalh|empregad|aviso prévio|férias"),
        ("Constitucional", r"constitu|mandado de segurança|habeas data|ação direta|ação popular|imunidade|parlamentar|Supremo Tribunal|recurso extraordinário|reclamação|lei estadual|lei municipal|competência"),
        ("Processo Civil", r"recurso|agravo|embargos|rescisória|execução|citação|prazo|honorários|sentença|ação"),
    ]
    fora = 0
    for k in range(1, len(blocos), 2):
        n, corpo = int(blocos[k]), blocos[k + 1]
        secs = re.split(r"\n(Fonte de Publicação|Legislação|Precedentes|Observação)\s*\n", corpo)
        enun = re.sub(r"\s+", " ", secs[0]).strip()
        campos = {secs[x]: secs[x + 1].strip() for x in range(1, len(secs) - 1, 2)}
        if re.search(r"\((SUPERADA|CANCELADA|REVOGADA)\)", enun): fora += 1; continue
        texto = caixa(enun)
        obs = re.sub(r"\s*\n\s*", " ", campos.get("Observação", "")).strip()
        obs = re.sub(r"(?<!^)\s+- ", "\n- ", obs)
        fonte_pub = re.sub(r"\s+", " ", campos.get("Fonte de Publicação", ""))
        dm = re.search(r"DJ de (\d+/\d+/\d{4})", fonte_pub); ano = re.search(r"\b(19\d\d|20\d\d)\b", fonte_pub)
        area = next((a for a, pad in AREAS_STF if re.search(pad, texto, re.I)), "Civil e outros")
        leg = campos.get("Legislação", "")
        it = {"id": f"stf-{n}", "rotulo": f"Súmula {n} do STF", "n": n, "data": dm.group(1) if dm else (ano.group(1) if ano else ""),
              "area": area, "texto": texto, "disp": vinc_cf88(leg) or vinculos(texto), "refs": outras_leis(texto),
              "damasio": f"https://juris.damasio.com.br/sumulas/stf/{n}"}
        if obs: it["obs"] = obs
        if "VIDE OBSERVAÇÃO" in enun: it["nota"] = "O próprio STF anotou uma observação sobre esta súmula — leia antes de confiar nela."
        stf_itens.append(it)
    open(f"{SITE}/data/juris/stf-sumulas.js", "w", encoding="utf-8").write(js("stf", {
        "id": "stf-sumulas", "nome": "Súmulas do STF", "curto": "Súmulas STF",
        "fonte": "Texto, legislação e observações: STF — “Súmulas 1 a 736” (documento oficial do STF, republicado pelo TJSP), domínio público. Original em maiúsculas, adaptado para leitura. Documento de 2011: confira a situação atual (superada/cancelada) no link. Área: classificação automática por palavras-chave.",
    }, stf_itens, f"""// Súmulas do STF ({len(stf_itens)}; {fora} marcadas como superadas/canceladas/revogadas no documento ficaram de fora).
// Gerado por gerar_juris.py a partir do PDF oficial do STF (cópia no TJSP). Nada do Damásio além do link."""))

from collections import Counter
print("STF", len(stf_itens), Counter(i["area"] for i in stf_itens), "vínculos CF:", sum(1 for i in stf_itens if i["disp"]))
print("SV", len(sv_itens), "| STJ", len(stj_itens), Counter(i["area"] for i in stj_itens), "| temas", len(tem_itens))
print("vínculos CF/CP STJ:", sum(1 for i in stj_itens if i["disp"]), "temas:", sum(1 for i in tem_itens if i["disp"]))

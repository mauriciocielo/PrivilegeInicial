// Gera lib/leo-versiculos-dados.ts a partir do texto oficial da Bíblia Livre (eBible porbr2018, VPL).
// Uso:
//   1. Baixe https://ebible.org/Scriptures/porbr2018_vpl.zip e extraia porbr2018_vpl.txt (fora do projeto)
//   2. node scripts/gerar-versiculos-biblia-livre.mjs <caminho/porbr2018_vpl.txt> lib/leo-versiculos-dados.ts
// Para trocar versículos, edite REFS abaixo; o texto sempre vem do arquivo oficial.
import fs from 'node:fs';

const [, , vplPath, saida] = process.argv;
const REFS = `
PRO 3:5-6|PRO 3:9-10|PRO 3:27|PRO 4:23|PRO 6:6-8|PRO 10:4|PRO 10:22|PRO 11:24-25|PRO 11:28|PRO 12:11|PRO 12:25|PRO 13:11|PRO 13:22|PRO 14:23|PRO 15:1|PRO 15:16|PRO 15:22|PRO 16:3|PRO 16:8|PRO 16:9|PRO 16:24|PRO 16:32|PRO 17:17|PRO 17:22|PRO 18:10|PRO 19:17|PRO 19:21|PRO 21:5|PRO 21:20|PRO 22:1|PRO 22:6|PRO 22:7|PRO 22:9|PRO 23:4-5|PRO 24:3-4|PRO 24:27|PRO 27:1|PRO 27:17|PRO 27:23-24|PRO 28:13|PRO 28:20|PRO 30:8|PRO 31:10|PRO 31:30|PRO 1:7|PRO 2:6|PRO 3:13-14|PRO 8:11|PRO 9:10|PRO 10:9|PRO 11:2|PRO 12:15|PRO 13:4|PRO 13:20|PRO 14:29|PRO 15:3|PRO 15:13|PRO 16:16|PRO 16:18|PRO 18:24|PRO 19:20|PRO 20:13|PRO 21:21|PRO 25:11|PRO 29:25
PSA 1:1-2|PSA 4:8|PSA 5:3|PSA 16:8|PSA 16:11|PSA 18:2|PSA 19:14|PSA 23:1|PSA 23:4|PSA 25:4-5|PSA 27:1|PSA 27:14|PSA 28:7|PSA 29:11|PSA 30:5|PSA 31:24|PSA 32:8|PSA 34:4|PSA 34:8|PSA 34:18|PSA 37:4|PSA 37:5|PSA 37:7|PSA 37:23-24|PSA 37:25|PSA 40:1|PSA 42:11|PSA 46:1|PSA 46:10|PSA 51:10|PSA 55:22|PSA 56:3|PSA 62:8|PSA 63:1|PSA 73:26|PSA 84:11|PSA 86:5|PSA 90:12|PSA 90:17|PSA 91:1-2|PSA 91:11|PSA 95:1|PSA 100:4-5|PSA 103:1-2|PSA 103:8|PSA 107:1|PSA 112:5|PSA 116:1|PSA 118:24|PSA 119:105|PSA 119:114|PSA 121:1-2|PSA 121:7-8|PSA 126:5|PSA 127:1|PSA 127:2|PSA 133:1|PSA 136:1|PSA 138:8|PSA 139:14|PSA 143:8|PSA 145:9|PSA 145:18|PSA 147:3|PSA 150:6|PSA 9:1|PSA 9:10|PSA 20:4|PSA 33:20-21|PSA 36:5|PSA 40:5|PSA 50:15|PSA 57:1
ISA 26:3|ISA 40:8|ISA 40:29|ISA 40:31|ISA 41:10|ISA 41:13|ISA 43:2|ISA 43:18-19|ISA 54:10|ISA 55:8-9|ISA 58:11|ISA 30:15|ISA 12:2|ISA 25:1|ISA 32:17|ISA 46:4|ISA 49:16|JER 17:7-8|JER 29:11|JER 29:13|JER 31:3|JER 33:3|LAM 3:22-23|LAM 3:25|JOS 1:9|JOS 24:15|DEU 31:6|DEU 31:8|DEU 8:18|NUM 6:24-26|EXO 14:14|1SA 16:7|1CH 16:11|2CH 7:14|NEH 8:10|ECC 3:1|ECC 4:9-10|ECC 9:10|ECC 11:6|MIC 6:8|HAB 3:17-18|ZEP 3:17|ZEC 4:6|MAL 3:10|RUT 1:16|JOB 19:25|GEN 28:15|GEN 50:20|EXO 33:14|NAH 1:7
MAT 5:7|MAT 5:8|MAT 5:9|MAT 5:14|MAT 5:16|MAT 5:44|MAT 6:19-21|MAT 6:24|MAT 6:26|MAT 6:33|MAT 6:34|MAT 7:7|MAT 7:12|MAT 7:24|MAT 11:28|MAT 11:29-30|MAT 18:20|MAT 19:26|MAT 22:37-39|MAT 25:21|MAT 25:40|MAT 28:20|MAT 5:4|MAT 5:6|MAT 6:3-4|MAT 6:14|MAT 7:1|MAT 10:31|MAT 17:20|MAT 21:22
MAR 9:23|MAR 10:27|MAR 11:24|MAR 12:30-31|MAR 10:45|LUK 1:37|LUK 6:31|LUK 6:38|LUK 6:36|LUK 11:9|LUK 12:15|LUK 12:34|LUK 14:28|LUK 16:10|LUK 12:22-23|LUK 18:27|LUK 6:27-28|LUK 10:27
JOH 1:5|JOH 3:16|JOH 8:12|JOH 8:32|JOH 10:10|JOH 13:34-35|JOH 14:1|JOH 14:6|JOH 14:27|JOH 15:5|JOH 15:12|JOH 15:13|JOH 16:33|JOH 11:25|JOH 6:35|JOH 15:7|JOH 4:14|JOH 1:16
ACT 1:8|ACT 20:35|ACT 2:42|ACT 16:31
ROM 5:3-4|ROM 5:5|ROM 5:8|ROM 8:18|ROM 8:28|ROM 8:31|ROM 8:38-39|ROM 12:2|ROM 12:10|ROM 12:12|ROM 12:18|ROM 12:21|ROM 13:8|ROM 15:13
1CO 10:13|1CO 13:4-5|1CO 13:7|1CO 13:13|1CO 15:58|1CO 16:13|1CO 2:9|1CO 16:14
2CO 4:16|2CO 4:17-18|2CO 5:7|2CO 5:17|2CO 9:6|2CO 9:7|2CO 9:8|2CO 12:9|2CO 4:8-9
GAL 5:22-23|GAL 6:2|GAL 6:9|GAL 6:10|GAL 2:20
EPH 2:8-9|EPH 2:10|EPH 3:20|EPH 4:2|EPH 4:26|EPH 4:29|EPH 4:32|EPH 5:15-16|EPH 6:10|EPH 4:28
PHI 1:6|PHI 2:3-4|PHI 2:14|PHI 3:13-14|PHI 4:4|PHI 4:6-7|PHI 4:8|PHI 4:11-12|PHI 4:13|PHI 4:19|PHI 2:5
COL 3:2|COL 3:12-13|COL 3:14|COL 3:15|COL 3:17|COL 3:23-24|COL 4:2|COL 4:6
1TH 5:11|1TH 5:16-18|1TH 4:11-12|1TH 5:15|2TH 3:13|2TH 3:16
1TI 4:12|1TI 6:6-7|1TI 6:10|1TI 6:17-18|1TI 6:8|2TI 1:7|2TI 2:15|2TI 3:16|TIT 2:7
HEB 4:16|HEB 10:23|HEB 10:24|HEB 11:1|HEB 11:6|HEB 12:1|HEB 12:11|HEB 13:5|HEB 13:8|HEB 13:16|HEB 6:10|HEB 13:2
JAM 1:2-3|JAM 1:5|JAM 1:12|JAM 1:17|JAM 1:19|JAM 1:22|JAM 2:17|JAM 3:17|JAM 4:8|JAM 4:10|JAM 4:13-14|JAM 5:16
1PE 3:8|1PE 4:8|1PE 4:10|1PE 5:6-7|1PE 5:10|1PE 2:9|2PE 1:5-7|2PE 3:9
1JO 1:9|1JO 3:18|1JO 4:7|1JO 4:16|1JO 4:18|1JO 4:19|1JO 5:14|1JO 3:1|3JO 1:2|JUD 1:24-25|REV 3:20|REV 21:4|REV 21:5
`;

const NOMES = {
  GEN: 'Gênesis', EXO: 'Êxodo', NUM: 'Números', DEU: 'Deuteronômio', JOS: 'Josué', RUT: 'Rute', '1SA': '1 Samuel', '1CH': '1 Crônicas',
  '2CH': '2 Crônicas', NEH: 'Neemias', JOB: 'Jó', PSA: 'Salmos', PRO: 'Provérbios', ECC: 'Eclesiastes', ISA: 'Isaías', JER: 'Jeremias',
  LAM: 'Lamentações', MIC: 'Miqueias', NAH: 'Naum', HAB: 'Habacuque', ZEP: 'Sofonias', ZEC: 'Zacarias', MAL: 'Malaquias',
  MAT: 'Mateus', MAR: 'Marcos', LUK: 'Lucas', JOH: 'João', ACT: 'Atos', ROM: 'Romanos', '1CO': '1 Coríntios', '2CO': '2 Coríntios',
  GAL: 'Gálatas', EPH: 'Efésios', PHI: 'Filipenses', COL: 'Colossenses', '1TH': '1 Tessalonicenses', '2TH': '2 Tessalonicenses',
  '1TI': '1 Timóteo', '2TI': '2 Timóteo', TIT: 'Tito', HEB: 'Hebreus', JAM: 'Tiago', '1PE': '1 Pedro', '2PE': '2 Pedro',
  '1JO': '1 João', '3JO': '3 João', JUD: 'Judas', REV: 'Apocalipse',
};

const versos = new Map();
for (const linha of fs.readFileSync(vplPath, 'utf8').split(/\r?\n/)) {
  const m = linha.match(/^(\S+) (\d+):(\d+) (.*)$/);
  if (m) versos.set(`${m[1]} ${m[2]}:${m[3]}`, m[4]);
}

// Palavras acrescentadas pelo tradutor vêm entre colchetes ("[levam ] à"): ficam no texto, sem os colchetes
const limpar = (t, livro, v) => {
  let s = t.replace(/\[\s*/g, '').replace(/\s*\]/g, '').replace(/\s+/g, ' ').replace(/\s+([,.;:!?])/g, '$1').trim();
  // Título do salmo grudado no versículo 1 ("Salmo de Davi: O SENHOR é meu pastor")
  if (livro === 'PSA' && v === 1) s = s.replace(/^(?:[^:]{0,120}?\b(?:Salmo|Cântico|Masquil|Mictão|Oração|regente|músicos|Davi|Corá|Asafe|Salomão|Moisés)\b[^:]{0,120}?):\s*/i, '');
  return s;
};

const vistos = new Set();
const saidaArr = [];
const problemas = [];
for (const ref of REFS.split(/[|\n]/).map((r) => r.trim()).filter(Boolean)) {
  if (vistos.has(ref)) { problemas.push(`repetido: ${ref}`); continue; }
  vistos.add(ref);
  const m = ref.match(/^(\S+) (\d+):(\d+)(?:-(\d+))?$/);
  if (!m || !NOMES[m[1]]) { problemas.push(`formato/livro: ${ref}`); continue; }
  const [, livro, cap, ini, fim] = m;
  const partes = [];
  let ok = true;
  for (let v = Number(ini); v <= Number(fim || ini); v++) {
    const t = versos.get(`${livro} ${cap}:${v}`);
    if (!t) { ok = false; break; }
    partes.push(limpar(t, livro, v));
  }
  if (!ok) { problemas.push(`não existe: ${ref}`); continue; }
  const texto = partes.join(' ');
  if (texto.length > 420) { problemas.push(`longo (${texto.length}): ${ref}`); continue; }
  saidaArr.push({ ref: `${NOMES[livro]} ${cap}:${ini}${fim ? `-${fim}` : ''}`, texto });
}

// Mistura com semente fixa: livros variados de um dia para o outro, sempre na mesma ordem
let s = 20261201;
const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
for (let i = saidaArr.length - 1; i > 0; i--) {
  const j = Math.floor(rnd() * (i + 1));
  [saidaArr[i], saidaArr[j]] = [saidaArr[j], saidaArr[i]];
}

const ts = `// GERADO a partir do texto oficial da Bíblia Livre (eBible.org, porbr2018, fev/2018).
// Bíblia Livre © Diego Santos, Mario Sérgio e Marco Teles — Creative Commons Atribuição 3.0 Brasil
// (http://creativecommons.org/licenses/by/3.0/br/). Reprodução permitida citando fonte e autores.
// Só livros comuns às Bíblias católica e evangélica. Não edite o texto à mão: regenere com o script.
// Palavras que o tradutor acrescentou (entre colchetes no original) aparecem sem os colchetes.

export const VERSICULOS: ReadonlyArray<{ ref: string; texto: string }> = ${JSON.stringify(saidaArr, null, 1)};
`;
fs.writeFileSync(saida, ts, 'utf8');
console.log(`OK ${saidaArr.length} versículos`);
for (const p of problemas) console.log('PROBLEMA', p);

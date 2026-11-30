import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'o-rio-e-a-lampada.pdf');

const PAGE_W = 595;
const PAGE_H = 842;
const MARGIN_X = 90;
const MARGIN_TOP = 88;
const MARGIN_BOTTOM = 72;
const BODY = 10;
const KICKER = 14;
const LEADING = 15;
const COL_W = PAGE_W - MARGIN_X * 2;

const paragraphs = [
  { type: 'kicker', text: 'Capítulo 1' },
  { type: 'title', text: 'O rio e a lâmpada' },
  {
    type: 'body',
    text:
      'A lâmpada de cobre ficava no parapeito, um pouco inclinada, e a luz caía sobre as páginas em uma faixa estreita, como se o livro pudesse ser lido apenas no centro. Nas margens largas do volume, o papel guardava a sombra da madeira e o cheiro velho da tinta. Quem passava pela rua via só o retângulo amarelo na janela e imaginava, com certa justiça, que ali alguém insistia em decifrar um texto pequeno demais para o fim de uma jornada.',
  },
  {
    type: 'body',
    text:
      'O rio ia logo abaixo, largo e pouco fundo naquela altura do ano, e arrastava gravetos com uma paciência de ofício. De quando em quando uma barca passava sem apitar, e a água devolveria o reflexo da lâmpada por um segundo, partido em pedaços. Não havia pressa na casa, nem no curso d\'água; havia só a obrigação, um tanto antiga, de acompanhar cada linha até o fim, mesmo quando as letras pareciam ter sido compostas para outro olhar, mais jovem, mais disposto a aproximar o rosto do papel.',
  },
  {
    type: 'body',
    text:
      'Às vezes o vento entrava pela fresta e virava a folha sozinho, e era preciso voltar, com o dedo no canto, até a frase interrompida. Nessas voltas o texto revelava uma teimosia particular: parágrafos justificados que avançavam até a beira da mancha, palavras partidas com hífen no fim da linha, um capítulo que começava com solenidade e depois se deixava levar por observações miúdas, quase caseiras. A leitura, então, pedia mais do que paciência; pedia uma escala diferente, um modo de habitar o período sem perder o fôlego no espaço branco que o tipógrafo havia deixado ao redor.',
  },
  {
    type: 'body',
    text:
      'Havia quem dissesse que livros assim foram feitos para a mesa, não para a palma. A afirmação tinha o peso de uma verdade prática e, ainda assim, deixava de fora o essencial: a pessoa na janela não escolhia o formato da página, escolhia apenas continuar. Se as margens fossem largas, ela se aproximava. Se o corpo do texto fosse miúdo, ela procurava outra luz, outro ângulo, outro tempo. O que não admitia era desistir no meio de uma frase, como se o sentido pudesse esperar na margem até o dia seguinte.',
  },
  {
    type: 'body',
    text:
      'Quando a noite fechava de todo, a lâmpada aquecia um pouco o vidro e um círculo opaco se formava ao redor da chama. O rio, já invisível, continuava audível, e a casa inteira parecia respirar no mesmo compasso das páginas. Era nesse intervalo — entre o ruído da água e o silêncio da tinta — que a leitura se tornava clara, não porque as letras houvessem crescido, mas porque a atenção finalmente cabia nelas.',
  },
  { type: 'break' },
  { type: 'kicker', text: 'Capítulo 2' },
  { type: 'title', text: 'A escala da atenção' },
  {
    type: 'body',
    text:
      'No dia seguinte a mesma página parecia outra. A luz da manhã entrava direita, sem a cumplicidade amarela da véspera, e o bloco de texto, ainda miúdo, já não se escondia tanto nas margens. Restava, porém, a mesma geometria do volume: um campo estreito de leitura cercado por branco demais, como um caminho de pedras no meio de um terreiro. Quem quisesse atravessá-lo de um fôlego só precisaria de um instrumento que a página, sozinha, não oferecia.',
  },
  {
    type: 'body',
    text:
      'Talvez por isso a memória da noite anterior insistisse em reordenar as frases. O parágrafo deixava de ser uma faixa rígida e virava um curso contínuo, capaz de ocupar a largura de uma janela ou a palma que segura um aparelho. As palavras partidas se soldavam; os títulos recobravam a voz alta que já tinham na composição original; o resto, enfim, podia ser lido com a naturalidade de uma carta, e não com o esforço de um mapa reduzido.',
  },
  {
    type: 'body',
    text:
      'A lâmpada ficou no parapeito, apagada, à espera da próxima margem demasiado larga. O rio não precisou de testemunha. E a pessoa que havia lido até ali aprendeu, sem alarde, que o tamanho da letra é também o tamanho do tempo que se consente a cada linha — e que há mais de um modo honesto de aproximar um livro do olho que o procura.',
  },
];

// Helvetica WinAnsi widths, 1000 units per em. Missing glyphs fall back to 556.
const WIDTHS = {
  ' ': 278, '!': 278, '"': 355, '%': 889, "'": 191, '(': 333, ')': 333, ',': 278, '-': 333,
  '.': 278, '/': 278, ':': 278, ';': 278, '?': 556, '—': 1000, '–': 556, '“': 500, '”': 500,
  '‘': 222, '’': 222,
  '0': 556, '1': 556, '2': 556, '3': 556, '4': 556, '5': 556, '6': 556, '7': 556, '8': 556, '9': 556,
  A: 667, B: 667, C: 722, D: 722, E: 667, F: 611, G: 778, H: 722, I: 278, J: 500, K: 667, L: 556,
  M: 833, N: 722, O: 778, P: 667, Q: 778, R: 722, S: 667, T: 611, U: 722, V: 667, W: 944, X: 667,
  Y: 667, Z: 611,
  a: 556, b: 556, c: 500, d: 556, e: 556, f: 278, g: 556, h: 556, i: 222, j: 222, k: 500, l: 222,
  m: 833, n: 556, o: 556, p: 556, q: 556, r: 333, s: 500, t: 278, u: 556, v: 500, w: 722, x: 500,
  y: 500, z: 500,
  Á: 667, À: 667, Â: 667, Ã: 667, É: 667, Ê: 667, Í: 278, Ó: 778, Ô: 778, Õ: 778, Ú: 722, Ü: 722,
  á: 556, à: 556, â: 556, ã: 556, é: 556, ê: 556, í: 278, ó: 556, ô: 556, õ: 556, ú: 556, ü: 556,
  ç: 500, Ç: 722, Ñ: 722, ñ: 556,
};

const BOLD = { ...WIDTHS, i: 278, I: 278, j: 278, f: 333, t: 333, r: 389, l: 278 };

function widthOf(text, size, bold = false) {
  const table = bold ? BOLD : WIDTHS;
  let width = 0;
  for (const char of text) width += (table[char] ?? 556) * (size / 1000);
  return width;
}

function hyphenate(word, available, size, bold) {
  if (widthOf(word, size, bold) <= available) return [word, ''];
  const hyphen = widthOf('-', size, bold);
  for (let cut = word.length - 3; cut >= 3; cut -= 1) {
    const left = `${word.slice(0, cut)}-`;
    if (widthOf(left, size, bold) + 0 <= available - 0 && widthOf(left, size, bold) <= available) {
      if (hyphen <= available) return [left, word.slice(cut)];
    }
  }
  return null;
}

function wrapParagraph(text, size, bold) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let current = [];
  let used = 0;
  const space = widthOf(' ', size, bold);

  const push = (line, last) => {
    lines.push({ text: line.join(' '), last, words: line });
  };

  const startLine = (word) => {
    current = [word];
    used = widthOf(word, size, bold);
  };

  for (const word of words) {
    const w = widthOf(word, size, bold);
    if (current.length === 0) {
      startLine(word);
      continue;
    }
    if (used + space + w <= COL_W) {
      current.push(word);
      used += space + w;
      continue;
    }
    const split = hyphenate(word, COL_W - used - space, size, bold);
    if (split && current.length > 0) {
      current.push(split[0]);
      push(current, false);
      if (split[1]) startLine(split[1]);
      else current = [];
      continue;
    }
    push(current, false);
    startLine(word);
  }
  if (current.length) push(current, true);
  return lines;
}

function toWinAnsi(text) {
  const map = {
    '—': 0x97,
    '–': 0x96,
    '“': 0x93,
    '”': 0x94,
    '‘': 0x91,
    '’': 0x92,
  };
  const bytes = [];
  for (const char of text) {
    if (Object.hasOwn(map, char)) bytes.push(map[char]);
    else {
      const code = char.codePointAt(0) ?? 63;
      bytes.push(code <= 255 ? code : 63);
    }
  }
  return Buffer.from(bytes);
}

function hex(text) {
  return `<${toWinAnsi(text).toString('hex')}>`;
}

function justifyOps(line, size, bold, y) {
  const font = bold ? 'F2' : 'F1';
  const words = line.words;
  const start = [`BT /${font} ${size} Tf ${MARGIN_X.toFixed(2)} ${y.toFixed(2)} Td`];
  if (line.last || words.length < 2) {
    start.push(`${hex(line.text)} Tj`);
    start.push('ET');
    return start;
  }
  const textWidth = widthOf(words.join(''), size, bold);
  const gaps = words.length - 1;
  const extra = (COL_W - textWidth) / gaps;
  const tw = extra.toFixed(3);
  start.push(`${tw} Tw`);
  start.push(`${hex(words.join(' '))} Tj`);
  start.push('ET');
  return start;
}

function layoutPages(blocks) {
  const pages = [];
  let y = PAGE_H - MARGIN_TOP;
  let ops = [];

  const newPage = () => {
    if (ops.length) pages.push(ops);
    ops = [];
    y = PAGE_H - MARGIN_TOP;
  };

  for (const block of blocks) {
    if (block.type === 'break') {
      newPage();
      continue;
    }
    const bold = block.type !== 'body';
    const size = block.type === 'kicker' ? KICKER : block.type === 'title' ? 22 : BODY;
    const leading = block.type === 'title' ? 28 : block.type === 'kicker' ? 18 : LEADING;
    const before = block.type === 'kicker' && ops.length ? 28 : block.type === 'title' ? 8 : 10;
    if (y - before - leading < MARGIN_BOTTOM) newPage();
    y -= before;
    if (block.type !== 'body') {
      if (y - leading < MARGIN_BOTTOM) newPage();
      const font = bold ? 'F2' : 'F1';
      ops.push(`BT /${font} ${size} Tf ${MARGIN_X.toFixed(2)} ${y.toFixed(2)} Td ${hex(block.text)} Tj ET`);
      y -= leading;
      continue;
    }
    const lines = wrapParagraph(block.text, size, false);
    for (const line of lines) {
      if (y - leading < MARGIN_BOTTOM) newPage();
      ops.push(...justifyOps(line, size, false, y));
      y -= leading;
    }
  }
  if (ops.length) pages.push(ops);
  return pages;
}

const pages = layoutPages(paragraphs).map((ops, index, all) => {
  const number = String(index + 1);
  const footerY = 44;
  const label = `${number}`;
  const labelW = widthOf(label, 9, false);
  ops.push(
    `BT /F1 9 Tf ${(PAGE_W / 2 - labelW / 2).toFixed(2)} ${footerY} Td ${hex(label)} Tj ET`,
  );
  const bg = [
    '0.98 0.96 0.92 rg',
    `0 0 ${PAGE_W} ${PAGE_H} re f`,
    '0.16 0.12 0.09 rg',
  ];
  return [...bg, ...ops].join('\n');
});

function streamFor(contents) {
  return contents;
}

const objects = [];
objects[1] = '<< /Type /Catalog /Pages 3 0 R >>';
objects[2] = '<< /Title (O rio e a lâmpada) /Author (Leitor) /Producer (Leitor) >>';
objects[3] = `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, index) => `${7 + index * 2} 0 R`).join(' ')}] >>`;
objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
objects[5] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';

pages.forEach((contents, index) => {
  const stream = streamFor(contents);
  const contentId = 6 + index * 2;
  const pageId = 7 + index * 2;
  objects[contentId] = `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`;
  objects[pageId] =
    `<< /Type /Page /Parent 3 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Contents ${contentId} 0 R /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> >>`;
});

const chunks = [Buffer.from('%PDF-1.4\n', 'latin1')];
const offsets = [0];
for (let id = 1; id < objects.length; id += 1) {
  offsets[id] = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  chunks.push(Buffer.from(`${id} 0 obj\n${objects[id]}\nendobj\n`, 'latin1'));
}
const xref = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
let table = `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
for (let id = 1; id < objects.length; id += 1) {
  table += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
}
table += `trailer << /Size ${objects.length} /Root 1 0 R /Info 2 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
chunks.push(Buffer.from(table, 'latin1'));

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, Buffer.concat(chunks));
console.log(out, 'pages:', pages.length);

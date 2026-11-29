import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'notas-de-campo.pdf');

const pages = [
  {
    band: [0.91, 0.75, 0.52],
    number: '01',
    title: 'O começo',
    lines: ['A leitura começa aqui.', 'Ela fica só neste aparelho.'],
  },
  {
    band: [0.58, 0.74, 0.66],
    number: '02',
    title: 'A página seguinte',
    lines: ['Toque na direita para avançar.', 'Ou use as setas do teclado.'],
  },
  {
    band: [0.68, 0.62, 0.8],
    number: '03',
    title: 'Marcadores',
    lines: ['Guarde esta página.', 'Volte a ela quando quiser.'],
  },
  {
    band: [0.84, 0.68, 0.5],
    number: '04',
    title: 'Temas',
    lines: ['Claro, sépia ou escuro.', 'A leitura acompanha você.'],
  },
  {
    band: [0.55, 0.68, 0.82],
    number: '05',
    title: 'Zoom',
    lines: ['Aumente o texto.', 'A página segue nítida.'],
  },
  {
    band: [0.45, 0.4, 0.36],
    number: '06',
    title: 'Até logo',
    lines: ['Feche o livro.', 'A página fica salva.'],
  },
];

function hex(text) {
  return `<${Buffer.from(text, 'latin1').toString('hex')}>`;
}

function streamFor(page) {
  const [red, green, blue] = page.band;
  return [
    '0.98 0.96 0.93 rg',
    '0 0 420 640 re f',
    `${red} ${green} ${blue} rg`,
    '0 548 420 92 re f',
    '0.16 0.12 0.09 rg',
    'BT',
    '/F2 48 Tf',
    '36 568 Td',
    `${hex(page.number)} Tj`,
    'ET',
    'BT',
    '/F2 26 Tf',
    '36 470 Td',
    `${hex(page.title)} Tj`,
    'ET',
    'BT',
    '/F1 14 Tf',
    '36 430 Td',
    `${hex(`Página ${Number(page.number)} de 6`)} Tj`,
    'ET',
    'BT',
    '/F1 16 Tf',
    '36 360 Td',
    `${hex(page.lines[0])} Tj`,
    '0 -28 Td',
    `${hex(page.lines[1])} Tj`,
    'ET',
  ].join('\n');
}

const objects = [];
objects[1] = '<< /Type /Catalog /Pages 3 0 R >>';
objects[2] = '<< /Title (Guia de leitura) /Author (Leitor) /Producer (Leitor) >>';
objects[3] = `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, index) => `${7 + index * 2} 0 R`).join(' ')}] >>`;
objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
objects[5] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';

pages.forEach((page, index) => {
  const stream = streamFor(page);
  const contentId = 6 + index * 2;
  const pageId = 7 + index * 2;
  objects[contentId] = `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`;
  objects[pageId] =
    `<< /Type /Page /Parent 3 0 R /MediaBox [0 0 420 640] /Contents ${contentId} 0 R /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> >>`;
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
console.log(out);

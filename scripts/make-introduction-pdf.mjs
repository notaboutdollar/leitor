import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'introduction.pdf');

const paragraphs = [
  'This book is about a shift already under way: machines that can see, speak, and decide with a fluency that once belonged only to people. The pages that follow are written for readers who want to understand that change without drowning in jargon.',
  'I first noticed the difference not in a laboratory, but in an ordinary afternoon. A translation appeared in a second. A diagnosis was suggested before the specialist had finished her notes. The tools were imperfect, and still they were fast enough to rearrange how work got done.',
  'Progress of this kind is rarely even. One industry leaps while another waits. One country builds the data, the talent, and the habit of trust; another debates the same questions a decade later. The gap is not only technical. It is cultural, political, and, in the end, personal.',
  'The purpose of this introduction is modest. It will not predict a single future. It will name the forces that matter, the tradeoffs we cannot postpone, and the places where human judgment still has to sit in the room.',
  'If you are a student, I hope these chapters give you a map. If you are a manager, I hope they give you language for the conversation you are already having. If you are simply curious, I hope they read as a story: a story about tools, about power, and about the people who will have to live with both.',
  'Read slowly if you can. The argument builds. And when you pause, the book will keep your place so you can return to the same sentence, on the same page, as if you had never left.',
  'What follows is not a manual for building machines. It is a companion for living beside them, written in the belief that clarity is a form of care, and that a careful reader is already doing the most important work.',
];

const later = [
  'The next chapter takes the story from the workshop to the world: how a laboratory result becomes a product, and how a product becomes a habit.',
  'Along the way we will meet teachers, doctors, and factory supervisors who had to decide, on an ordinary Tuesday, whether to trust a system they did not fully understand.',
];

function wrap(text, width = 78) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > width && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function hex(text) {
  return `<${Buffer.from(text, 'latin1').toString('hex')}>`;
}

function bodyStream(title, kicker, paragraphs, pageLabel) {
  const commands = [
    '0.98 0.97 0.95 rg',
    '0 0 612 792 re f',
    '0.16 0.13 0.1 rg',
    'BT',
    '/F1 10 Tf',
    '54 730 Td',
    `${hex(kicker)} Tj`,
    'ET',
    'BT',
    '/F2 28 Tf',
    '54 690 Td',
    `${hex(title)} Tj`,
    'ET',
  ];
  let y = 648;
  for (const paragraph of paragraphs) {
    const lines = wrap(paragraph);
    commands.push('BT', '/F1 12 Tf', `54 ${y} Td`);
    lines.forEach((line, index) => {
      if (index === 0) commands.push(`${hex(line)} Tj`);
      else commands.push('0 -18 Td', `${hex(line)} Tj`);
    });
    commands.push('ET');
    y -= 18 * lines.length + 16;
  }
  commands.push('BT', '/F1 10 Tf', `54 48 Td`, `${hex(pageLabel)} Tj`, 'ET');
  return commands.join('\n');
}

const pages = [
  bodyStream(
    'Introduction',
    'AI Superpowers',
    paragraphs,
    'Page 1 of 3',
  ),
  bodyStream('A map of the argument', 'Chapter 1', later, 'Page 2 of 3'),
  bodyStream(
    'Where we left off',
    'Chapter 2',
    [
      'You can leave a mark on any page and find it again from the list of bookmarks. The last page you read is also saved, so the book can meet you where you stopped.',
    ],
    'Page 3 of 3',
  ),
];

const objects = [];
objects[1] = '<< /Type /Catalog /Pages 3 0 R >>';
objects[2] = '<< /Title (AI Superpowers) /Author (Leitor) /Producer (Leitor) >>';
objects[3] = `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, index) => `${7 + index * 2} 0 R`).join(' ')}] >>`;
objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>';
objects[5] = '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold /Encoding /WinAnsiEncoding >>';

pages.forEach((stream, index) => {
  const contentId = 6 + index * 2;
  const pageId = 7 + index * 2;
  objects[contentId] = `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`;
  objects[pageId] =
    `<< /Type /Page /Parent 3 0 R /MediaBox [0 0 612 792] /Contents ${contentId} 0 R /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> >>`;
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

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Verifica todos os caminhos de imagens locais em fallbackImages.ts
const fallbackSrc = fs.readFileSync(
  path.join(process.cwd(), 'src/data/fallbackImages.ts'),
  'utf8'
);

const imgRegex = /'(\/images\/[^']+)'/g;
const referenced = new Set();
let match;
while ((match = imgRegex.exec(fallbackSrc)) !== null) {
  referenced.add(match[1]);
}

const missing = [];
for (const rel of referenced) {
  const full = path.join(process.cwd(), 'public', rel.replace(/^\//, ''));
  if (!fs.existsSync(full)) missing.push(rel);
}

console.log(`Imagens de fallback referenciadas: ${referenced.size}`);
console.log(`Imagens faltantes: ${missing.length}`);
assert.equal(missing.length, 0, `Imagens faltantes: ${missing.join(', ')}`);
console.log('Verificação de ativos concluída!');

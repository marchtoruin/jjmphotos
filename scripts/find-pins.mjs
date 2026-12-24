import { readFile } from 'node:fs/promises';

async function main() {
  const tsContent = await readFile('src/data/photos.generated.ts', 'utf8');
  const photosMatch = tsContent.match(/export const generatedPhotos = (\[[\s\S]*?\])\s*as const/);
  const photos = JSON.parse(photosMatch[1]);
  console.log('Total photos:', photos.length);

  const keywords = ['pond', 'window', 'tunnel', 'mouth', 'mukilteo', 'lantern', 'light station', 'crossing', 'breaking light', 'rainbow', 'ferry', 'carpenter', 'skeletal', 'arboretum', 'maple', 'deception', 'maryhill', 'stonehenge', 'dalles', 'goldendale', 'narbeck', 'meadowdale'];

  for (const p of photos) {
    const text = `${p.id} ${p.title} ${p.description || ''} ${p.location || ''} ${p.source || ''}`.toLowerCase();
    const matched = keywords.filter(k => text.includes(k));
    if (matched.length > 0) {
      console.log(`[${matched.join(', ')}] id: ${p.id} | title: "${p.title}" | loc: "${p.location}" | src: ${p.source}`);
    }
  }
}

main().catch(console.error);

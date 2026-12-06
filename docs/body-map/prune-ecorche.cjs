// Prune ecorche.glb to the superficial muscle layer and write a small GLB.
// node prune-ecorche.cjs <in.glb> <structures.json> <out.glb>
const fs = require('fs');
const path = require('path');
const { NodeIO } = require('@gltf-transform/core');
const { prune, dedup } = require('@gltf-transform/functions');
const { ALL_EXTENSIONS } = require('@gltf-transform/extensions');

(async () => {
  const [inFile, structFile, outFile] = process.argv.slice(2);
  const structures = JSON.parse(fs.readFileSync(structFile, 'utf8'));
  const layerOf = new Map(structures.map((s) => [s.name, s.layer]));

  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.read(inFile);
  const root = doc.getRoot();

  let kept = 0, dropped = 0;
  for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const layer = layerOf.get(node.getName()) || layerOf.get(mesh.getName()) || '';
    if (layer === 'superficial muscles') kept++;
    else { node.dispose(); dropped++; }
  }
  await doc.transform(prune(), dedup());
  await io.write(outFile, doc);

  const size = fs.statSync(outFile).size;
  console.log(JSON.stringify({ kept, dropped, bytes: size, mb: +(size / 1048576).toFixed(2) }));
})();

// Simplify the pruned muscle model for the web: weld vertices, then decimate
// with meshoptimizer, then quantise. Visual target: 280 x 420 px.
// node simplify-muscles.cjs <in.glb> <out.glb> [ratio]
const fs = require('fs');
const { NodeIO } = require('@gltf-transform/core');
const { ALL_EXTENSIONS, KHRMeshQuantization } = require('@gltf-transform/extensions');
const { weld, simplify, prune, dedup, quantize } = require('@gltf-transform/functions');
const { MeshoptSimplifier } = require('meshoptimizer');

(async () => {
  const [inFile, outFile, ratioArg] = process.argv.slice(2);
  const ratio = Number(ratioArg || 0.35);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.read(inFile);

  await MeshoptSimplifier.ready;
  await doc.transform(
    weld(),
    simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.002 }),
    prune(),
    dedup(),
  );
  await io.write(outFile, doc);
  const before = fs.statSync(inFile).size, after = fs.statSync(outFile).size;
  console.log(JSON.stringify({ ratio, before, after, mb: +(after / 1048576).toFixed(2) }));
})();

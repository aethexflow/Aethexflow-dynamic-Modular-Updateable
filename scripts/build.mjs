import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { buildModules } from './build-modules.mjs';
import { zipSync } from '../site/launch-kit/vendor/fflate.mjs';

const output = resolve('dist');
const model = {
  url: 'https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx',
  output: 'models/u2netp.onnx',
  sha256: '309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8',
};
const runtime = [
  {
    input: 'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm',
    output: 'assets/ort-wasm-simd-threaded-qh98TCA_.wasm',
    sha256: '4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d',
  },
  {
    input: 'node_modules/pdfjs-dist/build/pdf.worker.min.mjs',
    output: 'assets/pdf.worker.min-CIqJB0yW.mjs',
    sha256: '1e64c8240e54735ec5913b37acd5134747799cb8c6bb3777c70adbc01232d2aa',
  },
];

async function bytesFor(asset) {
  if (asset.input) return readFile(asset.input);
  const response = await fetch(asset.url, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`Download failed for ${asset.output} (HTTP ${response.status}).`);
  return Buffer.from(await response.arrayBuffer());
}

const assets = await Promise.all([...runtime, model].map(async asset => {
  const bytes = await bytesFor(asset);
  const actual = createHash('sha256').update(bytes).digest('hex');
  if (actual !== asset.sha256) throw new Error(`Checksum mismatch for ${asset.output}.`);
  return { ...asset, bytes };
}));

await rm(output, { recursive: true, force: true });
await cp('site', output, { recursive: true });
await buildModules(output);
const web = resolve('apps/web/dist');
await cp(resolve(web,'workspace-assets'),resolve(output,'workspace-assets'),{recursive:true});
const shell = await readFile(resolve(web,'index.html'),'utf8');
for(const route of ['','chat','membership']){const target=resolve(output,route,'index.html');await mkdir(dirname(target),{recursive:true});await writeFile(target,shell);}
await Promise.all(assets.map(async asset => {
  const path = resolve(output, asset.output);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, asset.bytes);
}));
// Package the current companion source on every production build.
const companionFiles = ['aethi_local.py', 'README.txt', 'Start-Aethi.cmd'];
const archive = zipSync(Object.fromEntries(await Promise.all(companionFiles.map(async name =>
  [name, new Uint8Array(await readFile(resolve('aethi-local', name)))]
))), { level: 6, mtime: new Date(2000, 0, 1) });
const downloadDir = resolve(output, 'downloads');
await mkdir(downloadDir, { recursive: true });
await writeFile(resolve(downloadDir, 'aethi-local.zip'), archive);
await writeFile(resolve(downloadDir, 'aethi-local.zip.sha256'),
  createHash('sha256').update(archive).digest('hex') + '  aethi-local.zip\n');
console.log('Built AethexFlow frontend in dist/ and packaged Aethi Local');

// Stamp Cloudflare's own build, not just the independent CI build.
const {version} = JSON.parse(await readFile(resolve('package.json'), 'utf8'));
const commit = process.env.CF_PAGES_COMMIT_SHA || process.env.GITHUB_SHA || process.env.AETHEXFLOW_COMMIT_SHA || null;
await writeFile(resolve(output, 'version.json'), JSON.stringify({app:'aethexflow-site',version,commit,branch:process.env.CF_PAGES_BRANCH || process.env.GITHUB_REF_NAME || null,built_at_utc:new Date().toISOString()},null,2)+'\n');

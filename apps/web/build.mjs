import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const distDir = resolve('dist');
rmSync(distDir, { recursive: true, force: true });
mkdirSync(distDir, { recursive: true });

const apiUrl = process.env.VITE_API_URL || process.env.PUBLIC_API_URL || '';
const html = readFileSync(resolve('index.html'), 'utf-8').replace('__API_URL__', apiUrl.replace(/"/g, '&quot;'));

writeFileSync(resolve(distDir, 'index.html'), html, 'utf-8');
cpSync(resolve('src/styles.css'), resolve(distDir, 'styles.css'));
cpSync(resolve('src/app.js'), resolve(distDir, 'app.js'));
console.info('Built @aethexflow/web -> dist/');

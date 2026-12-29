import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';

const js = await build({
  entryPoints: ['demo/app.ts'], platform: 'browser', format: 'iife',
  target: 'es2022', bundle: true, minify: true, write: false,
});
const template = await readFile('demo/template.html', 'utf8');
const styles = ['style','editor','gallery'];
const css = (await Promise.all(styles.map(file=>readFile('demo/'+file+'.css','utf8')))).join('\n');
const license = await readFile('LICENSE', 'utf8');
const page = template.replace('<!doctype html>', '<!doctype html>\n<!--\n' + license.trimEnd() + '\n-->').replace('/* STYLE */', () => css)
  .replace('/* SCRIPT */', () => js.outputFiles[0].text.replaceAll('</script', '<\\/script'));
await writeFile('index.html', page);
console.log('Offline demo built in index.html');

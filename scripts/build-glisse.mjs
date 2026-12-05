import {readFile,writeFile} from 'node:fs/promises';
import {build} from 'esbuild';
const legacy = (await readFile('style.css','utf8')+'\n'+await readFile('clean.css','utf8'))
  .replace(/\.leaflet-control-zoom[^{}]*\{[^{}]*\}/g, rule=>rule.replaceAll(' !important',''));
await writeFile('legacy.css',`@layer legacy {\n${legacy}\n}`);
await build({entryPoints:['glisse-entry.jsx'],bundle:true,format:'esm',minify:true,
  define:{'process.env.NODE_ENV':'"production"'},legalComments:'eof',
  external:['./app.js','./clean.js','./turkey-welcome.js','./i18n.js'],outfile:'glisse-bundle.js'});

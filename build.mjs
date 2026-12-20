import {mkdir,cp,readdir} from 'node:fs/promises';
await mkdir('public/vendor',{recursive:true});
const files={'chart.js/dist/chart.umd.js':'chart.js','tesseract.js/dist/tesseract.min.js':'tesseract.js','tesseract.js/dist/worker.min.js':'worker.min.js','jspdf/dist/jspdf.umd.min.js':'jspdf.js','exceljs/dist/exceljs.min.js':'exceljs.js'};
for(const [src,dst] of Object.entries(files)) await cp('node_modules/'+src,'public/vendor/'+dst);
for(const f of await readdir('node_modules/tesseract.js-core')) if(/\.wasm(\.js)?$/.test(f)) await cp('node_modules/tesseract.js-core/'+f,'public/vendor/'+f);
await cp('node_modules/@tesseract.js-data/por/4.0.0_best_int/por.traineddata.gz','public/vendor/por.traineddata.gz');

import {mkdir,cp} from 'node:fs/promises';
await mkdir('public/vendor',{recursive:true});
const files={'chart.js/dist/chart.umd.js':'chart.js','jspdf/dist/jspdf.umd.min.js':'jspdf.js','exceljs/dist/exceljs.min.js':'exceljs.js'};
for(const [src,dst] of Object.entries(files)) await cp('node_modules/'+src,'public/vendor/'+dst);

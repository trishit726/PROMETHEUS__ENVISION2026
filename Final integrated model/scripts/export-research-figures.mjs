import { readFileSync, writeFileSync } from 'node:fs';
const root=new URL('../public/eda/',import.meta.url);
const names=['anomaly_intervals_by_channel','sampling_intervals','annotation_categories',
  'annotation_timeline','hourly_correlations','example_telemetry'];
const figures={};
for(const name of names) {
  const html=readFileSync(new URL('figures/'+name+'.html',root),'utf8');
  const match=html.match(/const \[data,layout\]=([\s\S]*?);/);
  if(!match) throw new Error('Missing figure data: '+name);
  const [data,layout]=JSON.parse(match[1]);
  delete layout.template;
  figures[name]={data,layout};
}
writeFileSync(new URL('research-figures.json',root),JSON.stringify(figures));

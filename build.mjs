import {build} from 'esbuild';
import fs from 'node:fs';
// 仅重建第三方按钮包与图标映射。业务 JS、页面、样式和 GIS 数据都直接使用 dist 中的文件。
await build({entryPoints:['fluent-entry.js'],bundle:true,minify:true,outfile:'dist/fluent.js',target:'es2020'});
// 维护页面图标键名与 Tabler SVG 资源名之间的映射。
const names={map:'map',target:'focus-2',pin:'map-pin',chart:'chart-bar',book:'book',download:'download',people:'users',clock:'clock',balance:'scale',layers:'stack-2',walk:'walk',bike:'bike',food:'tools-kitchen-2',medical:'first-aid-kit',sports:'ball-football',commerce:'shopping-bag',culture:'books',home:'home',plus:'plus',minus:'minus',check:'check',close:'x',chevron:'chevron-down',info:'info-circle',menu:'menu-2',reset:'restore',arrow:'arrow-right'};
const icons={};for(const [key,name] of Object.entries(names)){const s=fs.readFileSync('node_modules/@tabler/icons/icons/outline/'+name+'.svg','utf8');icons[key]=s.slice(s.indexOf('>')+1,s.lastIndexOf('</svg>'));}
fs.writeFileSync('dist/icons.js','/* Tabler Icons, MIT license. */\nwindow.UIIcons='+JSON.stringify(icons)+';\nwindow.uiIcon=(name,size=20)=>`<svg class="ui-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${UIIcons[name]||UIIcons.map}</svg>`;\ndocument.querySelectorAll("[data-icon]").forEach(el=>el.innerHTML=uiIcon(el.dataset.icon));');
fs.copyFileSync('node_modules/@tabler/icons/LICENSE','dist/TABLER-LICENSE.txt');

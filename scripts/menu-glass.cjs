// Build-time only: npm install --no-save --package-lock=false @resvg/resvg-js wawoff2
// The six panorama faces are independent artwork. This regenerates the UI sprites.
const fs = require('node:fs');
const path = require('node:path');
const { Resvg } = require('@resvg/resvg-js');
const { decompress } = require('wawoff2');
const base = path.join(__dirname,'../src/assets/menu-pack');
const gui = path.join(base,'assets/minecraft/textures/gui');
const assets = path.join(__dirname,'../src/renderer/assets');
const mark = fs.readFileSync(path.join(assets,'mark.svg'),'utf8').split('>').slice(1).join('>').split('</svg>')[0];
const tmp = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'nexo-art-'));
const font = path.join(tmp,'archivo.ttf');
function draw(file,w,h,content,scale=1,border) {
  const out = path.join(gui,file+'.png');
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="'+w*scale+'" height="'+h*scale+'" viewBox="0 0 '+w+' '+h+'">'+content+'</svg>';
  fs.writeFileSync(out,new Resvg(svg,{font:{fontFiles:[font],loadSystemFonts:false}}).render().asPng());
  if(border) fs.writeFileSync(out+'.mcmeta',JSON.stringify({gui:{scaling:{type:'nine_slice',width:w,height:h,border,stretch_inner:true}}}));
}
function glass(w,h,r,fill,edge,alpha) {
  return `<defs><linearGradient id="shine" x2="0" y2="1"><stop stop-color="#ffffff" stop-opacity=".14"/><stop offset=".46" stop-color="#ffffff" stop-opacity=".025"/><stop offset="1" stop-color="#170107" stop-opacity=".14"/></linearGradient></defs>
    <rect width="${w}" height="${h}" rx="${r}" fill="${fill}" opacity="${alpha}"/>
    <rect x=".4" y=".4" width="${w-.8}" height="${h-.8}" rx="${r-.4}" fill="url(#shine)" stroke="${edge}" stroke-opacity=".75" stroke-width=".8"/>`;
}
async function build() {
  fs.writeFileSync(font,await decompress(fs.readFileSync(path.join(assets,'fonts/archivo-black-latin-400-normal.woff2'))));
  const widget=(name,w,h,r,fill,edge,opacity,border,detail='')=>draw('sprites/widget/'+name,w,h,glass(w,h,r,fill,edge,opacity)+detail,4,border);
  for(const hi of [false,true]){
    const suffix=hi?'_highlighted':'';
    const edge=hi?'#fff3ee':'#b59a9e';
    widget('button'+suffix,200,20,7,hi?'#c71931':'#21181c',edge,hi?.94:.83,8);
    widget('text_field'+suffix,200,20,4,'#100d0e',hi?'#ff6371':'#73595c',.88,5);
    widget('slider'+suffix,200,20,5,'#160d0f',edge,.86,6);
    widget('slider_handle'+suffix,8,20,3,hi?'#ffe7df':'#f02b41','#ffb6ba',.97,3);
    for(const selected of [false,true]){
      const state=(selected?'_selected':'')+suffix;
      widget('tab'+state,130,24,5,selected?'#b0162b':'#21191a',selected?'#ff8594':edge,.91,6);
      widget('checkbox'+state,20,20,5,selected?'#d81c37':'#171215',edge,.91,null,
        selected?'<path d="M5 10L8.5 13.5L15 6.5" stroke="white" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>':'');
    }
  }
  widget('button_disabled',200,20,7,'#181416','#514649',.68,8);
  widget('scroller',6,32,2,'#f43b4b','#ffdadb',.94,2);
  widget('scroller_background',6,32,2,'#181214','#3b2e31',.72,2);
  draw('sprites/tooltip/background',100,100,'<rect x="8" y="8" width="84" height="84" rx="3" fill="#171215" opacity=".96"/>',3,12);
  draw('sprites/tooltip/frame',100,100,'<rect x="8.5" y="8.5" width="83" height="83" rx="3" fill="none" stroke="#ff5066" opacity=".86"/>',3,12);
  for(const prefix of ['','inworld_']){
    for(const [name,opacity] of [['menu_background',.54],['menu_list_background',.63],['tab_header_background',.81]]){
      if(prefix && name==='tab_header_background') continue;
      draw(prefix+name,16,16,`<rect width="16" height="16" fill="#150d0f" opacity="${opacity}"/>`);
    }
    for(const name of ['header','footer']) draw(prefix+name+'_separator',32,2,'<rect width="32" height="1" fill="#ff6a77" opacity=".38"/>');
  }
  const brand = `<g transform="translate(73 30) scale(3.2)">${mark}</g>
    <text x="255" y="156" font-family="Archivo Black" font-size="139" letter-spacing="-5" fill="#fff">NEXO<tspan fill="#ff3545">MC</tspan></text>`;
  for (const file of ['minecraft','minceraft']) draw('title/'+file,1024,256,
    '<g transform="translate(0 9)" opacity=".57"><rect x="48" y="14" width="928" height="176" rx="56" fill="#130c0e"/></g>'+brand);
  draw('title/edition',512,64,'<rect x="76" y="4" width="360" height="54" rx="27" fill="#290f15" opacity=".86"/><text x="256" y="43" text-anchor="middle" fill="#fff7f7" font-size="30" letter-spacing="5" font-family="Archivo Black">JAVA EDITION</text>');
  draw('../../../../pack',256,256,'<rect width="256" height="256" rx="54" fill="#1e1114"/><g transform="translate(32 40) scale(4)">'+mark+'</g>');
}
build().finally(()=>fs.rmSync(tmp,{recursive:true,force:true})).catch(e=>{console.error(e);process.exitCode=1;});

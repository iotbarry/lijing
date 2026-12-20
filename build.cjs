const esbuild=require("esbuild"),fs=require("fs"),path=require("path"),sharp=require("sharp")
process.chdir(__dirname)
const read=f=>fs.readFileSync(f,'utf8'),from=n=>'src/'+n
const logo='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" fill="none"><path fill="#2C5BF6" d="M20 2 39 12.4 20 23 1 12.4Z"/><path fill="#153AC9" d="M20 23 39 12.4V20L20 30.6Z"/><path fill="#769AFF" d="M1 12.4 20 23v7.6L1 20Z"/><path fill="#2C5BF6" d="m1 25 5.1-2.8L20 30l13.9-7.8L39 25 20 36Z"/><path fill="white" d="m20 8 8 4.4-8 4.4-8-4.4Z"/></svg>'
async function bundle(){
const imgs={}
fs.mkdirSync('cache',{recursive:true})
for (const name of ['cat','bridge','orca','floor','shade','asphalt']){
 const orig='assets/'+name+'.png',f='cache/'+name+'.webp'
 if(!fs.existsSync(f)||fs.statSync(f).mtime<fs.statSync(orig).mtime)
    await sharp(orig).webp({quality:['cat','orca','bridge'].includes(name)?96:88,alphaQuality:97,effort:5}).toFile(f)
 imgs[name]='data:image/webp;base64,'+fs.readFileSync(f).toString('base64')
}
const icons={}
for (const name of 'chevron-up chevron-down help-circle photo crop pencil chevron-right download device-floppy arrow-back-up arrow-forward-up folder-open file-plus plus minus check viewfinder restore ruler-measure link eye perspective route hand-move focus-2 maximize minimize photo-up x info-circle grid-3x3 polygon rectangle camera'.split(' ')){
 const p='node_modules/@tabler/icons/icons/outline/'+name+'.svg'
 if(!fs.existsSync(p)){console.log('unknown icon',name);continue}
 icons[name]='<svg class="ico" aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none">'+read(p).split('>\n').slice(1).join('>\n').trim().replace(/<path stroke="none"[^>]*>/,'')
}
const settings={absWorkingDir:__dirname,bundle:true,minify:true,write:false,platform:'browser',target:'es2020',format:'iife',charset:'utf8'}
const worker=(await esbuild.build({...settings,entryPoints:[from('print-worker.js')]})).outputFiles[0].text
const script=(await esbuild.build({...settings,entryPoints:[from('app.js')],plugins:[{name:'embed',setup(b){
 b.onResolve({filter:/\?raw$/},args=>({path:'worker.js',namespace:'raw'}))
 b.onLoad({filter:/.*/,namespace:'raw'},()=>({contents:worker,loader:'text'}))
}}]})).outputFiles[0].text
const js='const IMGS='+JSON.stringify(imgs)+',ICONS='+JSON.stringify(icons)+';\n'+script
const html=read(from('index.html')).replace('/*STYLE*/',()=>read(from('style.css'))).replace('LOGO_DATA',encodeURIComponent(logo)).replace('LOGO_SVG',logo).replace('/*APP*/',()=>js.replace(/<\/script/ig,'<\\/script'))
const outfile='dist/index.html'
fs.mkdirSync('dist',{recursive:true})
fs.writeFileSync(outfile,html+'\n<!--\n'+read('LICENSE')+'\n'+read('node_modules/@tabler/icons/LICENSE')+'\n'+read('node_modules/fflate/LICENSE')+'\n-->')
fs.copyFileSync(outfile,'dist/lijing.html')
console.log('Built',Math.round(fs.statSync(outfile).size/1024),'KiB')
}
bundle()

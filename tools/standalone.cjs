/* Run with Node.js from any directory. The website itself requires no build. */
const {readFileSync,writeFileSync}=require('node:fs')
const {resolve}=require('node:path')
const root=resolve(__dirname,'..')
const text=path=>readFileSync(resolve(root,path),'utf8')
const destination=resolve(process.argv[2]||resolve(root,'..','FrameBack.html'))
if(destination===resolve(root,'index.html'))throw new Error('请勿覆盖源码入口')
const html=text('index.html')
  .replace(/<link rel="stylesheet" href="([^"]+)">/g,(_,path)=>'<style>\n'+text(path)+'\n</style>')
  .replace(/<script src="([^"]+)"><\/script>/g,(_,path)=>'<script>\n'+text(path)+'\n</script>')
  .replace(/'assets\/([a-z0-9_.-]+\.(?:jpg|jpeg|png|webp))'/g,(_,file)=>{
    const mime=file.endsWith('.png')?'png':file.endsWith('.webp')?'webp':'jpeg'
    return "'data:image/"+mime+";base64,"+readFileSync(resolve(root,'assets',file)).toString('base64')+"'"
  })
if(/<script src|rel="stylesheet"|['"]assets\//.test(html))throw new Error('单文件仍有外部资源')
// Keep the license and all photo credits with copies shared outside the repository.
const notices=[text('LICENSE'),text('docs/ASSETS.md')].join('\n').replaceAll('-->','--&gt;')
writeFileSync(destination,html+'\n<!--\n'+notices+'\n-->\n')
console.log(destination)

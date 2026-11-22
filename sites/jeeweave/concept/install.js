(() => {
  const button=document.querySelector('#install-app');let prompt=null
  const installed=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone
  if(installed())button.hidden=true
  window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();prompt=event;button.textContent='安装几微'})
  window.addEventListener('appinstalled',()=>{prompt=null;button.hidden=true})
  button.addEventListener('click',async()=>{
    if(prompt){const event=prompt;prompt=null;try{await event.prompt()}catch{button.textContent='请使用浏览器菜单安装'};return}
    const help=document.querySelector('#install-help');help.hidden=!help.hidden
  })
  if('serviceWorker' in navigator&&/^https?:$/.test(location.protocol))navigator.serviceWorker.register('./sw.js',{scope:'./'}).catch(()=>{document.querySelector('#install-help').textContent='离线准备失败。仍可在线使用；请联网重新打开后再试。'})
})()

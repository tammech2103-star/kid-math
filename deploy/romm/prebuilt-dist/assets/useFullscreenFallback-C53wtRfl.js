import{ft as e,st as t}from"./vue.runtime.esm-bundler-hYsbMmGA.js";var n=`data-fullscreen-fallback`,r=`
  [${n}] {
    position: fixed !important;
    top: var(--r-safe-t) !important;
    left: var(--r-safe-l) !important;
    right: auto !important;
    bottom: auto !important;
    width: calc(100vw - var(--r-safe-l) - var(--r-safe-r)) !important;
    height: calc(100svh - var(--r-safe-t) - var(--r-safe-b)) !important;
    z-index: 99999 !important;
    background: var(--r-color-canvas-bg, black) !important;
    /* Paints the safe-area strips around the stage, which stays clear of them. */
    box-shadow: 0 0 0 100vmax var(--r-color-canvas-bg, black) !important;
  }
`;function i(){return`requestFullscreen`in HTMLElement.prototype||`webkitRequestFullscreen`in HTMLElement.prototype}function a(){if(i())return()=>{};let e=HTMLElement.prototype,t=[],a=(e,n,r)=>{t.push({target:e,key:n,prev:Object.getOwnPropertyDescriptor(e,n)}),Object.defineProperty(e,n,{configurable:!0,...r})},o=document.createElement(`style`);o.textContent=r,document.head.appendChild(o);let s=null,c=e=>{document.dispatchEvent(new Event(`fullscreenchange`)),e.dispatchEvent(new Event(`fullscreenchange`))},l=new MutationObserver(()=>{s&&!s.isConnected&&d()}),u=e=>(s===e||(s&&d(),e.setAttribute(n,``),s=e,l.observe(document,{childList:!0,subtree:!0}),c(e)),Promise.resolve()),d=()=>{let e=s;return e&&(e.removeAttribute(n),s=null,l.disconnect(),c(e)),Promise.resolve()};return a(document,`fullscreenEnabled`,{get:()=>!0}),a(document,`fullscreenElement`,{get:()=>s}),a(document,`fullScreen`,{get:()=>s!==null}),a(document,`exitFullscreen`,{value:d,writable:!0}),a(e,`requestFullscreen`,{value:function(){return u(this)},writable:!0}),a(e,`webkitRequestFullscreen`,{value:function(){u(this)},writable:!0}),()=>{for(d(),l.disconnect(),o.remove();t.length;){let{target:e,key:n,prev:r}=t.pop();r?Object.defineProperty(e,n,r):Reflect.deleteProperty(e,n)}}}var o=1e3;async function s(){if(!document.fullscreenElement)return;let e;await Promise.race([document.exitFullscreen().catch(()=>void 0),new Promise(t=>{e=setTimeout(t,o)})]),clearTimeout(e)}t();var c=0,l=null;function u(){c++===0&&(l=a()),e(()=>{--c>0||(l?.(),l=null)})}export{s as n,u as t};
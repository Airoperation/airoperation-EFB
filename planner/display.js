'use strict';
(function(){
 const key='airoperation-display04';
 function read(){try{return JSON.parse(localStorage.getItem(key))||{}}catch{return {}}}
 function apply(){const s=read(),b=Math.max(35,Math.min(100,Number(s.brightness)||100));document.documentElement.style.filter='brightness('+b+'%)'+(s.invert?' invert(1) hue-rotate(180deg)':'');for(const frame of document.querySelectorAll('iframe[data-chart]'))frame.style.filter=s.document?'invert(1) hue-rotate(180deg)':''}
 window.airoDisplay={read,apply,save(s){try{localStorage.setItem(key,JSON.stringify(s))}catch{}apply()}};
 apply();window.addEventListener('storage',apply);
})();

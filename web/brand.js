// Shop branding. One codebase, one brand per install:
//  - Android: each app flavor ships brand-id.js setting window.BRAND_ID before this file.
//  - Web: picked by the site's host name (grand-price-check.netlify.app → grand), or ?brand=grand once (remembered).
(function(root){
  const BRANDS={
    yamie:{
      // V1.10.16 partner shop: Grand (parent) shares a picked list of its stock with Yamie (child)
      partner:{name:'Grand',full:'Grand Jewellers',c1:'#C41230',c2:'#8C0D24',c3:'#5C0817',gold:'#D9B574',mark:'G'},
      id:'yamie',name:'Yamie',full:'Yamie Fine Jewellery',wm:'YAMIE',wsub:'FINE JEWELLERY',app:'KLARO by Yamie',short:'KLARO',klaro:true,
      // V1.11.0 KLARO by Yamie: in-app logos (customer quotes and labels keep the Yamie Fine Jewellery logos)
      appLogo:'brand/klaro/lock-red.png',appLogoW:'brand/klaro/lock-w.png',appMarkRed:'brand/klaro/mark-red.png',
      site:'https://yamie-price-check.netlify.app',
      look:'https://look.yamiejewellery.com',   // V1.9.39 customer web links use the shop's own address by default
      orderDesk:'https://yamie-order-desk.netlify.app',
      serviceDesk:'https://yamie-orders-repairs.netlify.app',   // orders with a CZ → diamond conversion go here
      manifest:'manifest.webmanifest',icon:'icons/icon-192.png',touch:'icons/icon-180.png',
      theme:'#5B1E24',
      logoHeader:'brand/yamie/header-w.png',logoLogin:'brand/klaro/logo-cream.png',mark:'brand/klaro/mark-w.png',tagline:'Legacy 1986',erp:'Yamie ERP',
      address:['YAMIE FINE JEWELLERY','63/322 Aa, Level G','Grand Business Center','K K Road, Kadavanthra','Kochi, Kerala - 682020','Contact: +91 8714122750','Website: www.yamie.in','GSTIN 32AACFY4685K1ZR'],
      // Quote image and WhatsApp text: firm name, then the address in 2 lines
      addr2:['63/322 Aa, Level G, Grand Business Center, K K Road, Kadavanthra, Kochi, Kerala - 682020','Contact: +91 8714122750 · www.yamie.in · GSTIN 32AACFY4685K1ZR'],
      logoHeaderColor:'brand/yamie/header-red.png',markColor:'brand/yamie/mark-red.png',appIcon:'brand/klaro/app-icon.png',
      // V1.9.17 courier label: logo and sender ("From") block; admins can change the sender in the app
      labelLogo:'brand/yamie/logo-2026.png',ship:{name:'Yamie Fine Jewellery',lines:['63/322Aa, Ground Level, Grand Business Center,','K K Road, Kadavanthra, Ernakulam, Kerala – 682020'],phone:'+91 87141 22750',email:'yamiefj@gmail.com',gstin:'32AACFY4685K1ZR',ipCust:'1299074893'},
      // Yamie primary palette (Nov 2026): Signature Burgundy, Rose Gold, Signature Nude, Cashmere Silk, Porcelain Ivory; SF Pro
      // V1.11.0 KLARO palette: burgundy #5B1E24, antique gold #B08D57, fair-value green #1A7F5A, warm ivory; Google Sans Flex
      light:{'--maroon':'#5B1E24','--band':'#4A171D','--gold':'#B08D57','--acc':'#B08D57','--acc-ink':'#3A1217',
        '--bg':'#FDFBF9','--surface':'#FFFFFF','--sunk':'#F5F1ED','--fg':'#1F191A','--muted':'#6E6263','--line':'#ECE6E0',
        '--nude':'#E6D7BA','--cashmere':'#FAF5EB','--ok':'#1A7F5A','--ok-bg':'#EAF6F0',
        '--grad':'linear-gradient(135deg,#4A171D,#5B1E24 60%,#6E2730)','--grad-hd':'linear-gradient(110deg,#4A171D 0%,#5B1E24 60%,#6E2730 100%)',
        '--grad-top':'linear-gradient(100deg,#4A171D 0%,#5B1E24 100%)','--grad-scan':'linear-gradient(100deg,#4A171D,#5B1E24 60%,#6E2730)',
        '--grad-fin':'linear-gradient(100deg,#4A171D,#5B1E24 60%,#6E2730)','--scan-or':'#5B1E24','--tint':'#FAF5EB',
        '--grad-login':'radial-gradient(120% 70% at 85% 0%,#7A2E36 0%,transparent 55%),linear-gradient(170deg,#5B1E24 0%,#4A171D 55%,#3A1217 100%)',
        '--body':'"Google Sans Flex",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,system-ui,sans-serif',
        '--display':'"Google Sans Flex",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,system-ui,sans-serif'},
      dark:{'--maroon':'#E3A1A8','--band':'#3A1217','--gold':'#D2B27C','--acc':'#D2B27C','--acc-ink':'#2A0E12','--muted':'#BFAFA8',
        '--grad':'linear-gradient(135deg,#3A1217,#5B1E24,#6E2730)','--grad-hd':'linear-gradient(110deg,#3A1217 0%,#4A171D 60%,#5B1E24 100%)'},
      tableName:'Yamie',
      categories:{BGL:'Bangle',BRC:'Bracelet',CHN:'Chain',RST:'Designer Set',DIA:'Diamond Ornament',FIN:'Hooks & Findings',NLC:'Necklace',NSP:'Nosepins (18K)',FRG:'Ring',STD:'Stud',PND:'Pendant',LDJ:'CVD',MMP:'Platinum',EXT:'Loose Findings'},
      table:'yamie',
      rates:['22k','18k','14k','9k']
    },
    grand:{
      partner:{name:'Yamie',full:'Yamie Fine Jewellery',c1:'#7A2238',c2:'#491525',c3:'#2E0C17',gold:'#E5C79A',mark:'Y'},
      id:'grand',name:'Grand',full:'Grand Jewellers',erp:'Acme',wm:'GRAND',wsub:'JEWELLERS',app:'Grand Price Check',short:'Grand Price',
      site:'https://grand-price-check.netlify.app',
      look:'https://look.grandjewellers.com',
      manifest:'manifest-grand.webmanifest',icon:'icons/grand-192.png',appIcon:'icons/grand-192.png',touch:'icons/grand-180.png',
      labelLogo:'brand/grand/logo-black.png',ship:{name:'Grand Jewellers',lines:[],phone:'',email:'',gstin:'',ipCust:''},
      theme:'#8C0D24',
      light:{'--maroon':'#C41230','--band':'#8C0D24','--gold':'#B08A4E','--bg':'#FBF8F2','--sunk':'#F1EAE0','--fg':'#17130F'},
      dark:{'--maroon':'#E2475F','--band':'#5C0817','--gold':'#D9C39A'},
      tableName:'starting',
      categories:{BGL:'Bangle',BRS:'Birthstone Ring',BCL:'Bracelet',CHN:'Chain',DSS:'Designer Set',DIA:'Diamond Ornament',ACC:'Hooks & Findings',LKT:'Locket',JWL:'Navaratna Ring',NCL:'Necklace',NSP:'Nosepin',RNG:'Ring',STD:'Stud',TLY:'Thali',EXT:'Loose Findings'},
      table:'empty',
      rates:['22k','18k','14k','9k']   // purities shown by default (admins can change in Admin settings → Rates shown)
    }
  };
  let id=root.BRAND_ID;
  if(!id){
    try{const q=new URLSearchParams(location.search).get('brand');if(q&&BRANDS[q]){localStorage.setItem('ypc_brand',q);id=q}}catch(e){}
    if(!id&&/^grand/i.test(location.hostname))id='grand';
    if(!id){try{id=localStorage.getItem('ypc_brand')}catch(e){}}
  }
  const B=BRANDS[id]||BRANDS.yamie;
  root.BRAND=B;root.BRANDS=BRANDS;
  root.YAMIE_CATEGORIES=Object.assign({},B.categories);
  if(typeof document==='undefined')return;
  // Head: title, theme colour, manifest and icons
  document.title=B.app;
  const set=(sel,attr,val)=>{const el=document.querySelector(sel);if(el)el.setAttribute(attr,val)};
  set('meta[name=theme-color]','content',B.theme);
  set('link[rel=manifest]','href',B.manifest);
  set('link[rel=icon]','href',B.icon);
  set('link[rel=apple-touch-icon]','href',B.touch);
  set('meta[name=apple-mobile-web-app-title]','content',B.short);
  // Colours: override the default tokens (light, system dark, forced dark)
  const v=o=>Object.entries(o).map(([k,x])=>`${k}:${x}`).join(';');
  const css=`:root{${v(B.light)}}@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){${v(Object.assign({'--bg':'#171112','--sunk':'#2B2021','--fg':'#F2E8E2'},B.dark))}}}:root[data-theme="dark"]{${v(Object.assign({'--bg':'#171112','--sunk':'#2B2021','--fg':'#F2E8E2'},B.dark))}}`;
  const st=document.createElement('style');st.id='brandCss';st.textContent=css;document.head.appendChild(st);
  document.documentElement.dataset.brand=B.id;
  if(B.mark)document.documentElement.style.setProperty('--mark',`url("${B.mark}")`);
})(typeof window!=='undefined'?window:globalThis);

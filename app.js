
let state=load(),session=null,currentPage='dashboard',routeTab='all';
let importPreview=[];

function load(){
  try{
    const raw={};
    return {
      admin:raw.admin||null,
      employees:Array.isArray(raw.employees)?raw.employees:[],
      drivers:Array.isArray(raw.drivers)?raw.drivers:[],
      routes:Array.isArray(raw.routes)?raw.routes:[],
      events:Array.isArray(raw.events)?raw.events:[]
    };
  }catch(e){
    return {admin:null,employees:[],drivers:[],routes:[],events:[]};
  }
}
function save(){if(session&&session.role==='adm'){fetch('/api/state',{credentials:'include',method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(state)}).catch(()=>{})}}
function uid(){return Date.now().toString(36)+Math.random().toString(36).slice(2,7)}
function today(){
  const now=new Date();
  const y=now.getFullYear(),m=String(now.getMonth()+1).padStart(2,'0'),d=String(now.getDate()).padStart(2,'0');
  return `${y}-${m}-${d}`;
}
function dateBR(s){return s?new Date(s+'T12:00:00').toLocaleDateString('pt-BR'):'—'}
function esc(s=''){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function toast(msg){
  const r=document.getElementById('toastRoot');
  const el=document.createElement('div');
  el.className='toast';
  el.textContent=String(msg||'');
  r.appendChild(el);
  setTimeout(()=>el.remove(),3000);
}

function mapsStopUrl(address){
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address||'')}`;
}
function wazeStopUrl(address){
  return `https://waze.com/ul?q=${encodeURIComponent(address||'')}&navigate=yes`;
}
function mapsFullRouteUrl(route){
  const addrs=route.stops
    .map(s=>state.employees.find(x=>x.id===s.employeeId)?.address)
    .filter(a=>a&&a.trim());
  if(!addrs.length)return '';
  if(addrs.length===1)return mapsStopUrl(addrs[0]);
  const dest=encodeURIComponent(addrs[addrs.length-1]);
  const waypoints=addrs.slice(0,-1).map(encodeURIComponent).join('|');
  return `https://www.google.com/maps/dir/?api=1&destination=${dest}&waypoints=${waypoints}&travelmode=driving`;
}

function getDriverHashId(){
  const m=location.hash.match(/^#\/?motorista\/([a-z0-9_-]+)$/i);
  return m?m[1]:null;
}
function driverPageUrl(driverId){
  return `${location.origin}${location.pathname}#motorista/${driverId}`;
}
function copyDriverLink(driverId){
  const url=driverPageUrl(driverId);
  if(navigator.clipboard?.writeText){
    navigator.clipboard.writeText(url).then(()=>toast('Link exclusivo do motorista copiado!')).catch(()=>prompt('Copie o link exclusivo deste motorista:',url));
  }else{
    prompt('Copie o link exclusivo deste motorista:',url);
  }
}

function renderLoginMode(){
  const lockedId=getDriverHashId();
  const roleSelect=document.getElementById('loginRole');
  const roleField=document.getElementById('roleField');
  const box=document.getElementById('loginFields');
  const btn=document.getElementById('loginBtn');
  const hint=document.getElementById('loginHint');

  if(lockedId){
    roleSelect.value='driver';
    roleField.classList.add('hidden');
    const drv=state.drivers.find(x=>x.id===lockedId);
    box.innerHTML=`
      <div class="notice ${drv?'':'warn'}">${drv?`Acesso exclusivo: <b>${esc(drv.name)}</b>`:'Motorista não encontrado.'}</div>
      <div class="field"><label>Usuário</label><input id="loginUser" value="${drv?esc(drv.user):''}" placeholder="Digite seu usuário" autocomplete="username"></div>
      <div class="field"><label>Senha</label><input id="loginPass" type="password" placeholder="Digite sua senha" autocomplete="current-password"><button type="button" class="btn" style="margin-top:6px" onclick="togglePass(this)">👁️ Ver senha</button></div>
    `;
    btn.textContent='Entrar na minha área';
    hint.classList.remove('hidden');hint.innerHTML='Link exclusivo de motorista. <a href="#" onclick="location.hash=\'\';renderLoginMode();return false">Voltar ao acesso geral</a>';
    return;
  }

  roleField.classList.remove('hidden');
  const role=roleSelect.value;


  if(role==='adm'){
    const needPass=true;
    box.innerHTML=`
      <div class="field"><label>E-mail do Administrador</label><input id="loginUser" type="email" value="${esc(state.admin?.email||'paulodeustsch@gmail.com')}" placeholder="seuemail@dominio.com" autocomplete="username"></div>
      ${needPass?`<div class="field"><label>Senha</label><input id="loginPass" type="password" placeholder="Digite sua senha" autocomplete="current-password"><button type="button" class="btn" style="margin-top:6px" onclick="togglePass(this)">👁️ Ver senha</button></div>`:`<div class="notice warn">Nenhuma senha foi cadastrada ainda. Entre com seu e-mail e defina a senha em <b>Minha conta</b>.</div>`}
    `;
    btn.textContent='Entrar como Administrador';
    hint.textContent='';hint.classList.add('hidden');
    return;
  }

  box.innerHTML=`
    <div class="field"><label>Usuário</label><input id="loginUser" placeholder="Digite seu usuário" autocomplete="username"></div>
    <div class="field"><label>Senha</label><input id="loginPass" type="password" placeholder="Digite sua senha" autocomplete="current-password"><button type="button" class="btn" style="margin-top:6px" onclick="togglePass(this)">👁️ Ver senha</button></div>
  `;
  btn.textContent='Entrar como Motorista';
  hint.classList.remove('hidden');hint.textContent='Use o usuário e a senha cadastrados pelo administrador na aba Motoristas.';
}

function togglePass(btn){const i=document.getElementById('loginPass');if(!i)return;const show=i.type==='password';i.type=show?'text':'password';btn.textContent=show?'🙈 Ocultar':'👁️ Ver senha'}
async function login(){
  const lockedId=getDriverHashId();
  const role=lockedId?'driver':document.getElementById('loginRole').value;
  if(role==='adm'){
    const email=(document.getElementById('loginUser')?.value||'').trim().toLowerCase();
    const pass=document.getElementById('loginPass')?.value||'';
    try{
      const r=await fetch('/api/auth/login',{credentials:'include',method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password:pass})});
      if(!r.ok){toast('E-mail ou senha incorretos.');return}
      const me=await r.json();
      state.admin={name:me.name,email:me.email};
      openSession({role:'adm',user:me.name,email:me.email,driverId:null});
      go('dashboard');
    }catch(e){toast('Falha de conexão com o servidor.')}
    return;
  }
  const u=(document.getElementById('loginUser')?.value||'').trim();
  const pass=document.getElementById('loginPass')?.value||'';
  const d=state.drivers.find(x=>String(x.user||'').toLowerCase()===u.toLowerCase()&&x.password===pass);
  if(!d){toast('Usuário de motorista não encontrado ou senha incorreta.');return}
  if(lockedId && d.id!==lockedId){toast('Este link exclusivo pertence a outro motorista.');return}
  openSession({role:'driver',user:d.name,driverId:d.id});
  go('myroute');
}

async function openSession(s){
  session=s;
  try{const r=await fetch('/api/state',{credentials:'include'});if(r.status===401||r.status===403){toast('Sessão expirada. Faça login novamente.');logout();return}if(r.ok){const d=await r.json();if(d&&Object.keys(d).length){state={...state,...d};}}}catch(e){}
  document.getElementById('login').classList.add('hidden');
  document.getElementById('app').classList.remove('hidden');
  document.getElementById('navAdm').classList.toggle('hidden',s.role!=='adm');
  document.getElementById('navDriver').classList.toggle('hidden',s.role!=='driver');
  document.getElementById('roleBadge').textContent=s.role==='adm'?'ADMINISTRADOR':'MOTORISTA';
  document.getElementById('avatar').textContent=s.user.charAt(0).toUpperCase();
  document.getElementById('sideUser').textContent=s.user;
}

function logout(){
  fetch('/api/auth/logout',{credentials:'include',method:'POST'}).catch(()=>{});
  session=null;
  document.getElementById('app').classList.add('hidden');
  document.getElementById('login').classList.remove('hidden');
  renderLoginMode();
}
function toggleSidebar(){document.getElementById('sidebar').classList.toggle('open')}
document.querySelectorAll('.nav button').forEach(b=>b.addEventListener('click',()=>{go(b.dataset.page);document.getElementById('sidebar').classList.remove('open')}));
window.addEventListener('hashchange',()=>{if(!session)renderLoginMode()});

function go(p){
  if(!session)return;
  currentPage=p;
  document.querySelectorAll('.nav button').forEach(b=>b.classList.toggle('active',b.dataset.page===p));
  const labels={dashboard:'Visão geral',employees:'Funcionários',roster:'Escalas',routes:'Itinerários',drivers:'Motoristas',history:'Histórico',account:'Minha conta',myroute:'Meu itinerário',driverhistory:'Histórico'};
  document.getElementById('crumb').textContent=labels[p]||'Itinerário';
  render();
}

function isWorking(emp,day){
  const override=emp.overrides?.[day];
  if(override==='work'||override==='ft')return true;
  if(override==='off')return false;
  const a=new Date(emp.start+'T12:00:00'),b=new Date(day+'T12:00:00');
  const diff=Math.floor((b-a)/86400000);
  if(diff<0)return false;
  if(emp.shift==='5x2')return diff%7<5;
  return diff%2===0;
}
function statusLabel(s){return ({pending:'Pendente',received:'Recebido',done:'Concluído',absent:'Não estava no ponto',cancelled:'Cancelado'})[s]||s}
function render(){
  const v=document.getElementById('view');
  if(!v)return;
  const pages={dashboard:dashboardPage,employees:employeesPage,roster:rosterPage,routes:routesPage,drivers:driversPage,history:historyPage,account:accountPage,myroute:myroutePage,driverhistory:driverHistoryPage};
  v.innerHTML=(pages[currentPage]||dashboardPage)();
}
function head(k,t,s,action=''){return `<div class="pagehead"><div><div class="eyebrow">${k}</div><h1>${t}</h1><p class="sub">${s}</p></div>${action}</div>`}
function stat(label,n,ico){return `<div class="card stat"><div><div class="label">${label}</div><div class="num">${n}</div></div><div class="symbol">${ico}</div></div>`}

function dashboardPage(){
  const active=state.employees.filter(e=>e.active!==false).length;
  const todayRoutes=state.routes.filter(r=>r.date===today());
  const done=state.routes.reduce((n,r)=>n+r.stops.filter(s=>s.status==='done').length,0);
  const pending=state.routes.reduce((n,r)=>n+r.stops.filter(s=>s.status==='pending').length,0);
  return head('PAINEL DE CONTROLE','Bom dia, '+esc(session.user),'Acompanhe a operação de transporte e os embarques de hoje.',`<div class="actions"><button class="btn" onclick="openSyncRoute()">⇅ Sincronizar lista (copiar e colar)</button><button class="btn primary" onclick="openRoute()">＋ Criar itinerário</button></div>`)
    +`<div class="grid stats">${stat('Funcionários ativos',active,'♙')}${stat('Itinerários de hoje',todayRoutes.length,'⌁')}${stat('Embarques confirmados',done,'✓')}${stat('Aguardando embarque',pending,'◷')}</div>`
    +`<div class="grid layout2"><section class="card"><h3 class="sectiontitle">Itinerários recentes</h3>${recentRoutes(5)}</section><section class="card"><h3 class="sectiontitle">Acesso rápido</h3><div class="grid" style="grid-template-columns:1fr 1fr">${quick('♙','Cadastrar funcionário',"go('employees')")}${quick('▦','Ver escalas',"go('roster')")}${quick('⌁','Novo itinerário','openRoute()')}${quick('♧','Motoristas',"go('drivers')")}</div><div class="notice" style="margin-top:16px">As alterações ficam salvas no servidor.</div></section></div>`;
}
function quick(i,t,fn){return `<button class="btn" style="height:73px;white-space:normal;justify-content:flex-start" onclick="${fn}"><span style="font-size:19px;color:var(--blue)">${i}</span>${t}</button>`}
function recentRoutes(n){
  const a=[...state.routes].sort((x,y)=>(y.created||'').localeCompare(x.created||'')).slice(0,n);
  if(!a.length)return '<div class="empty"><b>Nenhum itinerário criado</b>Crie o primeiro itinerário para começar.</div>';
  return `<div class="tablewrap"><table><thead><tr><th>Data / Horário</th><th>Motorista</th><th>Paradas</th><th>Status</th></tr></thead><tbody>${a.map(r=>`<tr><td><b>${dateBR(r.date)}</b><br><span class="muted">${esc(r.time)}</span></td><td>${esc(driverName(r.driverId))}</td><td>${r.stops.length}</td><td><span class="pill ${r.received?'green':'amber'}">${r.received?'Recebido':'Aguardando'}</span></td></tr>`).join('')}</tbody></table></div>`;
}

function employeesPage(){
  return head('CADASTRO','Funcionários','Cadastre e gerencie os dados, endereços, referências e horários de embarque.',`<div class="actions"><button class="btn" onclick="openImportEmployees()">↑ Importar CSV / PDF / Texto</button><button class="btn primary" onclick="openEmployee()">＋ Novo funcionário</button></div>`)
    +`<div class="card"><div class="toolbar"><input id="empSearch" placeholder="Pesquisar por nome, endereço ou referência..." oninput="filterEmployees()" style="max-width:360px;padding:10px;border:1px solid var(--line);border-radius:8px"><span class="muted">${state.employees.length} cadastro(s)</span></div><div id="employeeTable">${employeeRows(state.employees)}</div></div>`;
}
function employeeRows(a){
  if(!a.length)return '<div class="empty"><b>Nenhum funcionário cadastrado</b>Use “Novo funcionário” ou “Importar CSV / PDF / Texto” para adicionar.</div>';
  return `<div class="tablewrap"><table><thead><tr><th>Funcionário</th><th>Endereço e referência</th><th>Telefone</th><th>Embarque</th><th>Escala</th><th>Status</th><th>Ações</th></tr></thead><tbody>${a.map(e=>`<tr><td class="person"><a href="#" onclick="openEmployee('${e.id}');return false" style="color:inherit;text-decoration:underline">${esc(e.name)}</a></td><td>${esc(e.address)}${e.reference?`<span class="ref-note">Obs.: ${esc(e.reference)}</span>`:''}</td><td>${esc(e.phone||'—')}</td><td>${esc(e.time)}</td><td>${e.shift}</td><td><span class="pill ${e.active===false?'red':'green'}">${e.active===false?'Inativo':'Ativo'}</span></td><td><div class="actions"><button class="btn small primary" onclick="openEmployee('${e.id}')">✏️ Editar</button><button class="btn small" onclick="toggleEmployee('${e.id}')">${e.active===false?'Ativar':'Inativar'}</button></div></td></tr>`).join('')}</tbody></table></div>`;
}
function filterEmployees(){const q=document.getElementById('empSearch').value.toLowerCase();document.getElementById('employeeTable').innerHTML=employeeRows(state.employees.filter(e=>(e.name+' '+e.address+' '+(e.reference||'')).toLowerCase().includes(q)))}
function openEmployee(id=''){
  const e=state.employees.find(x=>x.id===id)||{name:'',address:'',reference:'',phone:'',time:'06:00',shift:'5x2',start:today(),active:true};
  modal(id?'Editar funcionário':'Novo funcionário',`<form id="empForm" class="formgrid"><div class="field full"><label>Nome completo *</label><input name="name" required value="${esc(e.name)}"></div><div class="field full"><label>Endereço de embarque *</label><input name="address" required value="${esc(e.address)}" placeholder="Rua, número e bairro"></div><div class="field full"><label>Observação / Ponto de referência (opcional)</label><textarea name="reference" placeholder="Ex.: Próximo à padaria central, portão azul em frente ao ponto de ônibus...">${esc(e.reference||'')}</textarea></div><div class="field"><label>Telefone / WhatsApp</label><input name="phone" value="${esc(e.phone||'')}" placeholder="5511999999999"></div><div class="field"><label>Horário de embarque *</label><input name="time" required type="time" value="${esc(e.time)}"></div><div class="field"><label>Escala</label><select name="shift"><option ${e.shift==='5x2'?'selected':''}>5x2</option><option ${e.shift==='12x36'?'selected':''}>12x36</option></select></div><div class="field"><label>Primeiro dia trabalhado *</label><input name="start" type="date" required value="${esc(e.start)}"></div><div class="full notice">Use o campo de observação para ajudar o motorista em caso de dúvidas sobre onde fica o ponto de embarque.</div><div class="full" style="display:flex;justify-content:flex-end;gap:8px"><button type="button" class="btn" onclick="closeModal()">Cancelar</button><button class="btn primary">Salvar funcionário</button></div></form>`);
  document.getElementById('empForm').onsubmit=ev=>{
    ev.preventDefault();
    const d=Object.fromEntries(new FormData(ev.target));
    if(id){const target=state.employees.find(x=>x.id===id);Object.assign(target,d);}
    else state.employees.push({...d,id:uid(),active:true,overrides:{}});
    save();closeModal();render();toast('Cadastro salvo com sucesso.');
  };
}
function toggleEmployee(id){const e=state.employees.find(x=>x.id===id);if(!e)return;e.active=e.active===false;save();render();toast('Status atualizado.')}

/* ================= IMPORTAÇÃO PDF / TXT COM SEPARAÇÃO AUTOMÁTICA ================= */
function openImportEmployees(){
  importPreview=[];
  modal('Importar funcionários (CSV, PDF ou Texto)',`
    <div class="notice">Envie um arquivo <b>.csv</b>, <b>.pdf</b> ou <b>.txt</b>, ou cole o texto abaixo. O sistema identifica automaticamente <b>nome</b>, <b>endereço</b>, <b>referência/observação</b> e <b>telefone</b> para você revisar e confirmar o cadastro.</div>
    <div class="upload-box">
      <strong>Selecionar arquivo CSV, PDF ou TXT</strong>
      <input id="empImportFile" type="file" accept=".csv,.pdf,.txt,text/csv,text/plain,application/pdf" onchange="handleImportFile(event)">
      <div id="importFileStatus" class="muted" style="font-size:11px;margin-top:6px"></div>
    </div>
    <div class="field" style="margin-bottom:12px">
      <label>Ou cole o texto aqui (um cadastro por bloco ou separado por linha / ; / |)</label>
      <textarea id="importRawText" rows="5" placeholder="Ex.:&#10;1 Agatha Rua Seraphim Banietti 1080, condomínio Serra Azul&#10;2 João Silva | Av. Brasil 500 | 15999998888"></textarea>
    </div>
    <div class="formgrid" style="margin-bottom:12px">
      <div class="field"><label>Horário padrão de embarque</label><input id="importDefaultTime" type="time" value="06:00"></div>
      <div class="field"><label>Escala padrão</label><select id="importDefaultShift"><option value="5x2">5x2</option><option value="12x36">12x36</option></select></div>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
      <button type="button" class="btn primary" onclick="analyzeImportText()">Analisar texto e extrair dados</button>
      <button type="button" class="btn" onclick="document.getElementById('importRawText').value='';importPreview=[];renderImportPreview()">Limpar</button>
    </div>
    <div id="importPreviewArea"></div>
  `);
}

function loadPdfJs(){
  if(window.pdfjsLib)return Promise.resolve(window.pdfjsLib);
  return new Promise((resolve,reject)=>{
    const s=document.createElement('script');
    s.src='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
    s.onload=()=>{
      if(window.pdfjsLib){
        window.pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        resolve(window.pdfjsLib);
      }else reject(new Error('pdfjs não carregou'));
    };
    s.onerror=()=>reject(new Error('Sem conexão para carregar leitor de PDF'));
    document.head.appendChild(s);
  });
}

async function handleImportFile(ev){
  const file=ev.target.files?.[0];
  if(!file)return;
  const statusEl=document.getElementById('importFileStatus');
  if(statusEl)statusEl.textContent='Lendo arquivo '+file.name+'...';

  try{
    let text='';
    if(file.name.toLowerCase().endsWith('.pdf')||file.type==='application/pdf'){
      const pdfjs=await loadPdfJs();
      const buf=await file.arrayBuffer();
      const pdf=await pdfjs.getDocument({data:buf}).promise;
      const allLines=[];
      for(let p=1;p<=pdf.numPages;p++){
        const page=await pdf.getPage(p);
        const content=await page.getTextContent();
        const rows={};
        for(const item of content.items){
          if(!item.str||!item.str.trim())continue;
          const y=Math.round(item.transform[5]/5)*5;
          if(!rows[y])rows[y]=[];
          rows[y].push({x:item.transform[4],str:item.str});
        }
        const sortedYs=Object.keys(rows).map(Number).sort((a,b)=>b-a);
        for(const y of sortedYs){
          const line=rows[y].sort((a,b)=>a.x-b.x).map(i=>i.str).join('  ').replace(/\s{3,}/g,'  ').trim();
          if(line)allLines.push(line);
        }
      }
      text=allLines.join('\n');
    }else{
      text=await file.text();
    }
    const ta=document.getElementById('importRawText');
    if(ta)ta.value=text;
    if(statusEl)statusEl.textContent=`Arquivo "${file.name}" lido com sucesso. Extraindo registros...`;
    analyzeImportText();
    if(statusEl)statusEl.textContent=`Arquivo "${file.name}" processado: ${importPreview.length} registro(s) encontrado(s).`;
  }catch(err){
    console.error(err);
    if(statusEl)statusEl.textContent='Não foi possível ler o PDF automaticamente. Cole o texto abaixo e clique em Analisar.';
    toast('Erro ao ler PDF. Você pode colar o texto manualmente.');
  }
}

function cleanImportedLines(raw){
  return String(raw||'')
    .replace(/\r\n?/g,'\n')
    .split('\n')
    .map(l=>l.trim())
    .filter(l=>l&&!/^(funcionários e endereços|total:\s*\d+|n[°º]?\s*funcion[áa]rio|p[áa]gina\s*\d+)/i.test(l));
}

function parseEmployeesFromText(raw){
  const lines=cleanImportedLines(raw);
  const items=[];
  let current=null;
  const phoneRegex=/(?:\+?55\s*)?(?:\(?\d{2}\)?\s*)?9?\d{4}[-\s]?\d{4}/;
  const streetLookahead=/(?=(?:rua|r\.|av\.?|avenida|rod\.?|rodovia|estr\.?|estrada|al\.?|alameda|trav\.?|travessa|praça|pç\.?|cond\.?|condom[íi]nio|jardim|jd\.?|vila|vl\.?|bairro|b\.|n[°º]?|s\/n)\b)/i;

  for(const line of lines){
    // Caso 1: Linha delimitada por | ou ;
    if(line.includes('|')||line.includes(';')){
      if(current){items.push(current);current=null;}
      const sep=line.includes('|')?'|':';';
      const parts=line.split(sep).map(p=>p.trim()).filter(Boolean);
      const name=(parts[0]||'').replace(/^\d+[\s.\-–—)]+/,'').trim();
      let address=parts[1]||'';
      let rest=parts.slice(2).join(' · ');
      const pm=(address+' '+rest).match(phoneRegex);
      const phone=pm?pm[0].replace(/\D/g,''):'';
      if(pm){address=address.replace(pm[0],'').trim();rest=rest.replace(pm[0],'').trim();}
      if(name)items.push({name,address,reference:rest,phone,selected:true});
      continue;
    }

    // Caso 2: Linha iniciada por número (ex.: "1  Agatha  Rua Seraphim Banietti 1080,")
    const numMatch=line.match(/^(\d{1,3})[\s.\-–—)\t]+(.+)$/);
    if(numMatch){
      if(current)items.push(current);
      const body=numMatch[2].trim();
      let name='',rest='';
      const cols=body.split(/\t+|\s{2,}/).map(s=>s.trim()).filter(Boolean);
      if(cols.length>=2){
        name=cols[0];
        rest=cols.slice(1).join(' ');
      }else{
        const sIdx=body.search(streetLookahead);
        if(sIdx>0){
          name=body.slice(0,sIdx).trim();
          rest=body.slice(sIdx).trim();
        }else{
          name=body;
          rest='';
        }
      }
      const pm=rest.match(phoneRegex);
      const phone=pm?pm[0].replace(/\D/g,''):'';
      if(pm)rest=rest.replace(pm[0],'').trim();
      current={name,address:rest,reference:'',phone,selected:true};
      continue;
    }

    // Caso 3: Continuação de linha (ex.: "condomínio Serra Azul" ou telefone)
    if(current){
      const pm=line.match(phoneRegex);
      if(pm&&!current.phone){
        current.phone=pm[0].replace(/\D/g,'');
        const leftover=line.replace(pm[0],'').replace(/^[,\s\-]+|[,\s\-]+$/g,'').trim();
        if(leftover)current.reference=[current.reference,leftover].filter(Boolean).join(' · ');
      }else if(/^(cond\.?|condom[íi]nio|pr[óo]x\.?|pr[óo]ximo|em frente|ao lado|bloco|apto|ap\.?|ref\.?|refer[êe]ncia|obs\.?|fundos)/i.test(line)){
        current.reference=[current.reference,line].filter(Boolean).join(' · ');
      }else{
        current.address=[current.address,line].filter(Boolean).join(' ').replace(/,\s*,/g,',').trim();
      }
    }
  }
  if(current)items.push(current);

  // Separa automaticamente referência/condomínio caso esteja colado no endereço
  return items.map(it=>{
    let addr=it.address.replace(/,\s*$/,'').trim();
    let ref=it.reference.replace(/,\s*$/,'').trim();
    if(!ref){
      const refIdx=addr.search(/,?\s*(condom[íi]nio|cond\.?|pr[óo]ximo|em frente|ao lado|fundos|ref\.?:?)\b/i);
      if(refIdx>0){
        ref=addr.slice(refIdx).replace(/^,\s*/,'').trim();
        addr=addr.slice(0,refIdx).replace(/,\s*$/,'').trim();
      }
    }
    return {...it,address:addr,reference:ref};
  }).filter(it=>it.name);
}

function analyzeImportText(){
  try{
    const raw=document.getElementById('importRawText')?.value||'';
    if(!raw.trim()){
      importPreview=[];
      renderImportPreview();
      toast('Cole um texto ou selecione um arquivo PDF/TXT primeiro.');
      return;
    }
    importPreview=(/;/.test(raw)||/^[^,\n]+,[^,\n]+/m.test(raw))?parseEmployeesFromCsv(raw):[]; if(!importPreview.length)importPreview=parseEmployeesFromText(raw);
    renderImportPreview();
    if(importPreview.length){
      toast(`${importPreview.length} registro(s) extraído(s) com sucesso!`);
    }else{
      toast('Nenhum registro identificado. Confira o formato do texto.');
    }
  }catch(err){
    console.error(err);
    toast('Erro ao analisar o texto: '+err.message);
  }
}

function updatePreviewField(i,field,val){
  if(importPreview[i])importPreview[i][field]=val;
}

function toggleAllPreview(checked){
  importPreview.forEach(it=>it.selected=checked);
  renderImportPreview();
}

function renderImportPreview(){
  const area=document.getElementById('importPreviewArea');
  if(!area)return;
  if(!importPreview.length){
    area.innerHTML='<div class="empty" style="padding:14px">Nenhum registro na prévia ainda.</div>';
    return;
  }
  const allSelected=importPreview.every(x=>x.selected);
  const countSel=importPreview.filter(x=>x.selected).length;
  area.innerHTML=`
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:8px">
      <b>${importPreview.length} registro(s) encontrado(s). Revise antes de salvar.</b>
      <label style="font-size:12px;display:flex;align-items:center;gap:6px;cursor:pointer"><input type="checkbox" ${allSelected?'checked':''} onchange="toggleAllPreview(this.checked)"> Marcar todos</label>
    </div>
    <div class="tablewrap" style="max-height:290px">
      <table>
        <thead>
          <tr><th></th><th>Nome</th><th>Endereço</th><th>Obs. / Referência</th><th>Telefone</th></tr>
        </thead>
        <tbody>
          ${importPreview.map((it,i)=>`
            <tr>
              <td><input type="checkbox" ${it.selected?'checked':''} onchange="updatePreviewField(${i},'selected',this.checked)"></td>
              <td><input class="preview-input" value="${esc(it.name)}" oninput="updatePreviewField(${i},'name',this.value)"></td>
              <td><input class="preview-input" value="${esc(it.address)}" oninput="updatePreviewField(${i},'address',this.value)"></td>
              <td><input class="preview-input" value="${esc(it.reference)}" placeholder="Ex.: Próximo a..." oninput="updatePreviewField(${i},'reference',this.value)"></td>
              <td><input class="preview-input" style="min-width:105px" value="${esc(it.phone)}" placeholder="Opcional" oninput="updatePreviewField(${i},'phone',this.value)"></td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px">
      <button type="button" class="btn" onclick="closeModal()">Cancelar</button>
      <button type="button" class="btn primary" onclick="confirmImportEmployees()">Salvar ${countSel} funcionário(s)</button>
    </div>
  `;
}

function confirmImportEmployees(){
  const time=document.getElementById('importDefaultTime')?.value||'06:00';
  const shift=document.getElementById('importDefaultShift')?.value||'5x2';
  const toSave=importPreview.filter(it=>it.selected&&it.name.trim());
  if(!toSave.length){toast('Selecione pelo menos um funcionário válido.');return}
  for(const it of toSave){
    state.employees.push({
      id:uid(),
      name:it.name.trim(),
      address:it.address.trim(),
      reference:it.reference.trim(),
      phone:it.phone.trim(),
      time,
      shift,
      start:today(),
      active:true,
      overrides:{}
    });
  }
  save();
  closeModal();
  render();
  toast(`${toSave.length} funcionário(s) importado(s) com sucesso!`);
}

function rosterPage(){
  const month=today().slice(0,7);
  return head('PLANEJAMENTO','Escalas de trabalho','Consulte a escala projetada e registre FT, folgas e alterações manuais.')
    +`<div class="card"><div class="toolbar"><div class="field"><label>Mês de referência</label><input id="rosterMonth" type="month" value="${month}" onchange="renderRoster()"></div><div class="field" style="min-width:220px"><label>Funcionário</label><select id="rosterEmp" onchange="renderRoster()"><option value="all">Todos os funcionários</option>${state.employees.map(e=>`<option value="${e.id}">${esc(e.name)}</option>`).join('')}</select></div></div><div id="rosterContent">${rosterCalendar(month,'all')}</div><div class="footnote">Verde: trabalho · Cinza: folga · Amarelo: FT (folga trabalhada) ou alteração especial.</div></div>`;
}
function renderRoster(){const m=document.getElementById('rosterMonth').value,e=document.getElementById('rosterEmp').value;document.getElementById('rosterContent').innerHTML=rosterCalendar(m,e)}
function rosterCalendar(month,eid){
  if(!month)return '';
  const [y,m]=month.split('-').map(Number),days=new Date(y,m,0).getDate(),first=new Date(y,m-1,1).getDay();
  const emps=state.employees.filter(e=>eid==='all'||e.id===eid);
  if(!emps.length)return '<div class="empty">Cadastre funcionários para visualizar as escalas.</div>';
  return emps.map(e=>`<div style="margin:18px 0"><div class="employee-card"><div><b>${esc(e.name)}</b><div class="muted">Escala ${e.shift} · Início ${dateBR(e.start)}</div></div><button class="btn small" onclick="openOverride('${e.id}','${month}')">＋ Ajustar dia</button></div><div class="calendar" style="margin-top:10px"><div class="muted">Dom</div><div class="muted">Seg</div><div class="muted">Ter</div><div class="muted">Qua</div><div class="muted">Qui</div><div class="muted">Sex</div><div class="muted">Sáb</div>${Array(first).fill('<div></div>').join('')}${Array.from({length:days},(_,i)=>{const d=String(i+1).padStart(2,'0'),date=`${month}-${d}`,o=e.overrides?.[date],work=isWorking({...e,overrides:Object.fromEntries(Object.entries(e.overrides||{}).filter(([k])=>k!==date))},date),cls=o==='ft'?'ft':o==='work'?'ft':o==='off'?'off':work?'work':'off',label=o==='ft'?'FT':o==='work'?'Extra':o==='off'?'Folga':work?'Trabalho':'Folga';return `<button class="day ${cls}" onclick="quickOverride('${e.id}','${date}')"><b>${i+1}</b><small>${label}</small></button>`}).join('')}</div></div>`).join('');
}
function quickOverride(id,date){
  const e=state.employees.find(x=>x.id===id);if(!e)return;
  const cur=e.overrides?.[date]||'auto';
  const next=cur==='auto'?'ft':cur==='ft'?'off':cur==='off'?'work':'auto';
  e.overrides=e.overrides||{};
  if(next==='auto')delete e.overrides[date];else e.overrides[date]=next;
  save();renderRoster();toast('Dia atualizado: '+({auto:'Escala original',ft:'FT',off:'Folga',work:'Trabalho extra'}[next]));
}
function openOverride(id,month){
  const e=state.employees.find(x=>x.id===id);if(!e)return;
  const [y,m]=month.split('-').map(Number);
  const maxDay=new Date(y,m,0).getDate();
  const day=String(Math.min(new Date().getDate(),maxDay)).padStart(2,'0');
  modal('Ajustar escala',`<div class="formgrid"><div class="field full"><label>Funcionário</label><input disabled value="${esc(e.name)}"></div><div class="field"><label>Data</label><input id="ovDate" type="date" value="${month}-${day}"></div><div class="field"><label>Situação</label><select id="ovStatus"><option value="ft">FT — Folga trabalhada</option><option value="work">Trabalho extra</option><option value="off">Folga excepcional</option><option value="auto">Voltar à escala original</option></select></div><div class="full" style="display:flex;justify-content:flex-end"><button class="btn primary" onclick="saveOverride('${id}')">Salvar alteração</button></div></div>`);
}
function saveOverride(id){
  const e=state.employees.find(x=>x.id===id);if(!e)return;
  const d=document.getElementById('ovDate').value,s=document.getElementById('ovStatus').value;
  if(!d){toast('Selecione uma data válida.');return}
  e.overrides=e.overrides||{};
  if(s==='auto')delete e.overrides[d];else e.overrides[d]=s;
  save();closeModal();render();toast('Escala atualizada.');
}

function driversPage(){
  return head('EQUIPE','Motoristas','Cadastre usuários individuais e copie o link exclusivo da área de cada motorista.',`<button class="btn primary" onclick="openDriver()">＋ Novo motorista</button>`)
    +`<div class="card">${state.drivers.length?`<div class="tablewrap"><table><thead><tr><th>Motorista</th><th>Usuário</th><th>Telefone</th><th>Acesso</th><th>Ações</th></tr></thead><tbody>${state.drivers.map(d=>`<tr><td class="person">${esc(d.name)}</td><td>${esc(d.user)}</td><td>${esc(d.phone||'—')}</td><td><span class="pill green">Ativo</span></td><td><div class="actions"><button class="btn small" onclick="copyDriverLink('${d.id}')">Link exclusivo</button><button class="btn small" onclick="openDriver('${d.id}')">Editar</button><button class="btn small danger" onclick="deleteDriver('${d.id}')">Excluir</button></div></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty"><b>Nenhum motorista cadastrado</b>Cadastre motoristas para atribuir itinerários.</div>'}</div>`;
}
function openDriver(id=''){
  const d=state.drivers.find(x=>x.id===id)||{name:'',user:'',password:'',phone:''};
  modal(id?'Editar motorista':'Novo motorista',`<form id="driverForm" class="formgrid"><div class="field full"><label>Nome completo *</label><input name="name" required value="${esc(d.name)}"></div><div class="field"><label>Usuário de acesso *</label><input name="user" required value="${esc(d.user)}"></div><div class="field"><label>Senha *</label><input name="password" required value="${esc(d.password)}"></div><div class="field full"><label>Telefone / WhatsApp</label><input name="phone" value="${esc(d.phone||'')}" placeholder="5511999999999"></div><div class="full" style="display:flex;justify-content:flex-end;gap:8px"><button type="button" class="btn" onclick="closeModal()">Cancelar</button><button class="btn primary">Salvar motorista</button></div></form>`);
  document.getElementById('driverForm').onsubmit=async ev=>{
    ev.preventDefault();
    const v=Object.fromEntries(new FormData(ev.target));
    if(state.drivers.some(x=>String(x.user||'').toLowerCase()===v.user.toLowerCase()&&x.id!==id)){toast('Este usuário já está cadastrado.');return}
    let did=id;
    if(id){const target=state.drivers.find(x=>x.id===id);Object.assign(target,v);}
    else {did=uid();state.drivers.push({...v,id:did});}
    await fetch('/api/drivers/sync',{credentials:'include',method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:did,name:v.name,user:v.user,password:v.password})}).catch(()=>{});
    save();closeModal();render();toast('Motorista salvo.');
  };
}
function deleteDriver(id){
  const linked=state.routes.filter(r=>r.driverId===id).length;
  const msg=linked?`Este motorista possui ${linked} itinerário(s) vinculado(s). Deseja excluir mesmo assim?`:'Excluir este motorista?';
  if(!confirm(msg))return;
  state.drivers=state.drivers.filter(d=>d.id!==id);
  save();render();toast('Motorista excluído.');
}
function driverName(id){return state.drivers.find(d=>d.id===id)?.name||'Motorista removido'}

function routesPage(){
  const a=[...state.routes].sort((x,y)=>(y.date+y.time).localeCompare(x.date+x.time));
  return head('OPERAÇÃO','Itinerários','Monte as paradas, atribua um motorista e acompanhe as confirmações.',`<div class="actions"><button class="btn" onclick="openSyncRoute()">⇅ Sincronizar lista (copiar e colar)</button><button class="btn primary" onclick="openRoute()">＋ Criar itinerário</button></div>`)
    +`<div class="card"><div class="tabs"><button class="${routeTab==='all'?'active':''}" onclick="setRouteTab('all')">Todos</button><button class="${routeTab==='pending'?'active':''}" onclick="setRouteTab('pending')">Aguardando recebimento</button><button class="${routeTab==='received'?'active':''}" onclick="setRouteTab('received')">Recebidos</button></div><div id="routeList">${routeRows(filterRoutes(a),true)}</div></div>`;
}
function setRouteTab(t){routeTab=t;render()}
function filterRoutes(a){return routeTab==='pending'?a.filter(r=>!r.received):routeTab==='received'?a.filter(r=>r.received):a}
function routeRows(a,allowManage=false){
  if(!a.length)return '<div class="empty"><b>Nenhum itinerário encontrado</b>Crie um itinerário para distribuir as paradas.</div>';
  return `<div class="tablewrap"><table><thead><tr><th>Data / Horário</th><th>Motorista</th><th>Funcionários</th><th>Recebimento</th><th>Embarques</th><th>Ações</th></tr></thead><tbody>${a.map(r=>`<tr><td><b>${dateBR(r.date)}</b><br><span class="muted">${esc(r.time)}</span></td><td>${esc(driverName(r.driverId))}</td><td>${r.stops.length}</td><td><span class="pill ${r.received?'green':'amber'}">${r.received?'Confirmado':'Pendente'}</span></td><td>${r.stops.filter(s=>s.status==='done').length}/${r.stops.length}</td><td><div class="actions"><button class="btn small" onclick="viewRoute('${r.id}')">Abrir</button><button class="btn small" onclick="copyRoute('${r.id}')">Compartilhar</button>${allowManage&&session?.role==='adm'?`<button class="btn small" onclick="openRoute('${r.id}')">Editar</button><button class="btn small danger" onclick="deleteRoute('${r.id}')">Excluir</button>`:''}</div></td></tr>`).join('')}</tbody></table></div>`;
}
function openRoute(editId=''){
  if(!state.drivers.length){toast('Cadastre pelo menos um motorista antes.');go('drivers');return}
  const existing=editId?state.routes.find(x=>x.id===editId):null;
  const date=existing?.date||today();
  const activeEmps=state.employees.filter(e=>e.active!==false);
  const selectedIds=existing?existing.stops.map(s=>s.employeeId):[];
  modal(existing?'Editar itinerário':'Criar itinerário',`<form id="routeForm"><div class="formgrid"><div class="field"><label>Data *</label><input name="date" id="routeDate" type="date" required value="${esc(date)}"></div><div class="field"><label>Horário de referência *</label><input name="time" type="time" required value="${esc(existing?.time||'07:00')}"></div><div class="field"><label>Motorista responsável *</label><select name="driverId" required>${state.drivers.map(d=>`<option value="${d.id}" ${existing?.driverId===d.id?'selected':''}>${esc(d.name)}</option>`).join('')}</select></div><div class="field"><label>Observação</label><input name="note" value="${esc(existing?.note||'')}" placeholder="Ex.: Entrada GKS"></div></div><div class="notice" style="margin-top:15px">Selecione os funcionários que utilizarão o transporte. ${existing?'Alterações mantêm o status das paradas já existentes.':'Nenhum funcionário vem selecionado: marque quem vai nesse itinerário.'}</div><div id="routeEmployees">${routeEmployeeChecks(activeEmps,selectedIds)}</div><div class="field" style="margin-top:12px"><label>Ordem das paradas</label><select id="routeOrder"><option value="time">Horário de embarque (mais cedo primeiro)</option><option value="manual">Ordem alfabética</option></select></div><div style="display:flex;justify-content:flex-end;gap:8px;margin-top:18px"><button type="button" class="btn" onclick="closeModal()">Cancelar</button><button class="btn primary">${existing?'Salvar alterações':'Criar e enviar itinerário'}</button></div></form>`);
  document.getElementById('routeDate').onchange=()=>{
    const d=document.getElementById('routeDate').value;
    const ids=activeEmps.filter(e=>isWorking(e,d)).map(e=>e.id);
    document.getElementById('routeEmployees').innerHTML=routeEmployeeChecks(activeEmps,ids);
  };
  document.getElementById('routeForm').onsubmit=ev=>{
    ev.preventDefault();
    const f=Object.fromEntries(new FormData(ev.target));
    const ids=[...document.querySelectorAll('input[name="empIds"]:checked')].map(x=>x.value);
    if(!ids.length){toast('Selecione pelo menos um funcionário.');return}
    const order=document.getElementById('routeOrder').value;
    const stops=ids.map(id=>{
      const prev=existing?.stops.find(s=>s.employeeId===id);
      const e=state.employees.find(x=>x.id===id);
      return prev?{...prev,time:e?.time||prev.time}:{employeeId:id,time:e?.time||'07:00',status:'pending',confirmedAt:null};
    });
    if(order==='time')stops.sort((a,b)=>a.time.localeCompare(b.time));
    else stops.sort((a,b)=>employeeName(a.employeeId).localeCompare(employeeName(b.employeeId)));
    if(existing){
      Object.assign(existing,f,{stops,finished:stops.every(x=>x.status==='done'||x.status==='absent')});
      event(existing,'Itinerário atualizado por '+session.user);
      save();closeModal();render();toast('Itinerário atualizado.');
    }else{
      const r={...f,id:uid(),stops,received:false,created:new Date().toISOString(),events:[]};
      state.routes.push(r);
      event(r,'Itinerário criado e atribuído a '+driverName(r.driverId));
      save();closeModal();render();toast('Itinerário criado. O motorista verá na página exclusiva dele.');
    }
  };
}
function routeEmployeeChecks(a,selectedIds=[]){
  if(!a.length)return '<div class="empty">Não há funcionários ativos cadastrados.</div>';
  return `<div style="max-height:220px;overflow:auto;border:1px solid var(--line);border-radius:9px;padding:8px">${a.map(e=>`<label style="display:flex;gap:10px;padding:8px;border-bottom:1px solid #f0f2f6;align-items:center"><input type="checkbox" name="empIds" value="${e.id}" ${selectedIds.includes(e.id)?'checked':''}><span style="flex:1"><b>${esc(e.name)}</b><small class="muted" style="display:block">${esc(e.address)}${e.reference?' · Obs.: '+esc(e.reference):''}</small></span><b>${esc(e.time)}</b></label>`).join('')}</div>`;
}
function deleteRoute(id){
  if(!confirm('Excluir este itinerário?'))return;
  state.routes=state.routes.filter(r=>r.id!==id);
  save();render();toast('Itinerário excluído.');
}
function employeeName(id){return state.employees.find(e=>e.id===id)?.name||'Funcionário removido'}
function event(r,msg){r.events=r.events||[];r.events.push({at:new Date().toISOString(),message:msg})}

function viewRoute(id){
  const r=state.routes.find(x=>x.id===id);if(!r)return;
  const evs=[...(r.events||[])].reverse();
  const fullGps=mapsFullRouteUrl(r);
  modal('Detalhes do itinerário',`<div class="notice">${dateBR(r.date)} · ${esc(r.time)} · Motorista: ${esc(driverName(r.driverId))}</div>${fullGps?`<div style="margin-bottom:14px"><a class="btn gps small" target="_blank" rel="noopener" href="${fullGps}">🗺 Abrir rota completa no Google Maps ↗</a></div>`:''}<div class="timeline">${r.stops.map((s,i)=>{const e=state.employees.find(x=>x.id===s.employeeId)||{};return `<div class="stop ${s.status==='done'?'done':''}"><div class="stophead"><div><div class="stopname">${i+1}. ${esc(e.name||'Funcionário removido')}</div><div class="stopaddress">${esc(s.time)} · ${esc(e.address||'—')} · ${esc(e.phone||'')}</div>${e.reference?`<span class="ref-note">Obs./Ref.: ${esc(e.reference)}</span>`:''}</div><span class="pill ${s.status==='done'?'green':s.status==='absent'?'red':'amber'}">${statusLabel(s.status)}</span></div></div>`}).join('')}</div><div class="notice">Recebimento pelo motorista: <b>${r.received?'Confirmado em '+new Date(r.receivedAt).toLocaleString('pt-BR'):'Ainda não confirmado'}</b></div><div class="field" style="margin-bottom:14px"><label>Linha do tempo de auditoria</label><ul class="audit">${evs.length?evs.map(x=>`<li><b>${new Date(x.at).toLocaleString('pt-BR')}</b> — ${esc(x.message)}</li>`).join(''):'<li class="muted">Sem eventos registrados.</li>'}</ul></div><div style="display:flex;justify-content:flex-end;gap:8px"><button class="btn" onclick="closeModal()">Fechar</button><button class="btn primary" onclick="copyRoute('${r.id}')">Compartilhar</button></div>`);
}
function copyRoute(id){
  const r=state.routes.find(x=>x.id===id);if(!r)return;
  const msg=`ITINERÁRIO · ${dateBR(r.date)}\nHorário: ${r.time}\nMotorista: ${driverName(r.driverId)}\n\n`+r.stops.map((s,i)=>{const e=state.employees.find(x=>x.id===s.employeeId)||{};return `${i+1}. ${e.name||'Funcionário'} — ${s.time}\n${e.address||''}${e.reference?`\nObs./Ref.: ${e.reference}`:''}\n${e.phone||''}`}).join('\n\n');
  if(navigator.share){navigator.share({title:'Itinerário',text:msg}).then(()=>toast('Itinerário compartilhado.')).catch(()=>copyFallback(msg))}
  else copyFallback(msg);
}
function copyFallback(msg){
  if(navigator.clipboard?.writeText){navigator.clipboard.writeText(msg).then(()=>toast('Itinerário copiado.')).catch(()=>toast('Não foi possível copiar automaticamente.'))}
  else toast('Compartilhamento não disponível neste navegador.');
}

function accountPage(){
  const adm=state.admin||{name:'Administrador',email:'',password:''};
  return head('CONFIGURAÇÕES','Minha conta ADM','Gerencie seu e-mail de acesso e defina ou altere sua senha.')
    +`<div class="card" style="max-width:620px">
      ${!adm.password?`<div class="notice warn">Sua conta ainda não tem senha definida. Cadastre uma senha abaixo para proteger o acesso ao painel.</div>`:`<div class="notice success">Senha ativa cadastrada para <b>${esc(adm.email)}</b>.</div>`}
      <form onsubmit="saveAdminAccount(event)" class="formgrid">
        <div class="field full"><label>Nome do administrador *</label><input name="name" required value="${esc(adm.name)}"></div>
        <div class="field full"><label>E-mail de acesso *</label><input name="email" type="email" autocomplete="username" required value="${esc(adm.email)}"></div>
        <div class="field"><label>${adm.password?'Nova senha (deixe em branco para manter)':'Cadastrar senha *'}</label><input name="password" type="password" autocomplete="new-password" oninput="this.form.confirm.value=this.value" ${adm.password?'':'required'} minlength="4" placeholder="Mínimo 4 caracteres"></div>
        <div class="field"><label>Confirmar senha</label><input name="confirm" type="password" autocomplete="new-password" oninput="this.form.confirm.value=this.value" ${adm.password?'':'required'} minlength="4" placeholder="Repita a senha"></div>
        <div class="full" style="display:flex;justify-content:flex-end;gap:8px;margin-top:6px">
          <button type="submit" class="btn primary">Salvar dados de acesso</button>
        </div>
      </form>
    </div>`;
}
async function saveAdminAccount(ev){
  ev.preventDefault();
  const f=Object.fromEntries(new FormData(ev.target));
  const email=String(f.email||'').trim().toLowerCase();
  const name=String(f.name||'').trim()||'Administrador';
  const pass=String(f.password||'');
  const confirmPass=String(f.confirm||'');
  if(!email||!email.includes('@')){toast('Informe um e-mail válido.');return}
  if(pass||confirmPass){
    if(pass.length<4){toast('A senha deve ter pelo menos 4 caracteres.');return}
    if(pass!==confirmPass){toast('As senhas não coincidem.');return}
  }
  state.admin={
    ...(state.admin||{}),
    name,
    email,
    password:pass?pass:(state.admin?.password||''),
    updatedAt:new Date().toISOString()
  };
  if(pass){const r=await fetch('/api/auth/change-password',{credentials:'include',method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:pass})});if(!r.ok){toast('Erro ao atualizar a senha no servidor.');return}}
  save();
  session.user=name;
  session.email=email;
  document.getElementById('sideUser').textContent=name;
  document.getElementById('avatar').textContent=name.charAt(0).toUpperCase();
  render();
  toast(pass?'Senha atualizada com sucesso. Use a nova senha no próximo acesso.':'Dados de acesso salvos com sucesso.');
}

function myroutePage(){
  const a=state.routes.filter(r=>r.driverId===session.driverId).sort((x,y)=>(y.date+y.time).localeCompare(x.date+x.time));
  const todayPending=a.find(x=>x.date===today()&&!x.finished);
  const todayFinished=a.some(x=>x.date===today()&&x.finished);
  const r=todayPending||(!todayFinished?a[0]:null);
  if(!r){
    return head('ÁREA DO MOTORISTA','Meu itinerário','Aqui aparecerão os itinerários atribuídos ao seu usuário.')
      +`<div class="card empty"><b>${todayFinished?'Itinerários de hoje concluídos':'Nenhum itinerário atribuído'}</b>${todayFinished?'Todos os embarques de hoje foram registrados. Consulte o Histórico para revisar.':'Quando o ADM enviar uma rota, ela aparecerá nesta tela.'}</div>`;
  }
  const done=r.stops.filter(s=>s.status==='done').length,abs=r.stops.filter(s=>s.status==='absent').length;
  const fullGps=mapsFullRouteUrl(r);
  return head('ÁREA DO MOTORISTA','Meu itinerário',`${dateBR(r.date)} · Saída / referência ${esc(r.time)}`,fullGps?`<a class="btn gps" target="_blank" rel="noopener" href="${fullGps}">🗺 Rota completa no Maps ↗</a>`:'')
    +(!r.received?`<div class="notice warn">Você recebeu um novo itinerário. Confirme o recebimento para registrar que tomou conhecimento.</div>`:`<div class="notice success">Recebimento confirmado em ${new Date(r.receivedAt).toLocaleString('pt-BR')}.</div>`)
    +`<div class="grid stats">${stat('Paradas',r.stops.length,'⌁')}${stat('Embarcados',done,'✓')}${stat('Não encontrados',abs,'!')}${stat('Pendentes',r.stops.length-done-abs,'◷')}</div>`
    +`<div class="card"><div class="employee-card" style="margin-bottom:17px"><div><h3 class="sectiontitle" style="margin-bottom:3px">Sequência de embarque</h3><span class="muted">${esc(r.note||'Itinerário de transporte')}</span></div>${!r.received?`<button class="btn primary" onclick="receiveRoute('${r.id}')">✓ Confirmar recebimento</button>`:`<span class="pill green">Recebido</span>`}</div><div class="timeline">${r.stops.map((s,i)=>stopMarkup(r,s,i)).join('')}</div></div>`;
}
function stopMarkup(r,s,i){
  const e=state.employees.find(x=>x.id===s.employeeId)||{},done=s.status==='done',abs=s.status==='absent';
  const text=encodeURIComponent(`Olá, ${e.name||'tudo bem'}. Seu horário de embarque era às ${s.time}, mas você não está no ponto de embarque. Por favor, entre em contato.`);
  const phone=(e.phone||'').replace(/\D/g,'');
  const gMaps=e.address?mapsStopUrl(e.address):'';
  const waze=e.address?wazeStopUrl(e.address):'';
  return `<div class="stop ${done?'done':''}"><div class="stophead"><div><div class="muted" style="font-size:11px;font-weight:800">PARADA ${String(i+1).padStart(2,'0')} · ${esc(s.time)}</div><div class="stopname">${esc(e.name||'Funcionário removido')}</div><div class="stopaddress">⌖ ${esc(e.address||'Endereço não disponível')}</div>${e.reference?`<span class="ref-note">Obs./Ref.: ${esc(e.reference)}</span>`:''}<div class="stopaddress">☎ ${esc(e.phone||'Telefone não cadastrado')}</div></div><span class="pill ${done?'green':abs?'red':'amber'}">${statusLabel(s.status)}</span></div>${!done&&!abs?`<div class="stopactions"><button class="btn good small" onclick="setStop('${r.id}','${s.employeeId}','done')">✓ Confirmar no ponto</button><button class="btn danger small" onclick="setStop('${r.id}','${s.employeeId}','absent')">Não está no ponto</button>${gMaps?`<a class="btn gps small" target="_blank" rel="noopener" href="${gMaps}">Google Maps ↗</a>`:''}${waze?`<a class="btn small" target="_blank" rel="noopener" href="${waze}">Waze ↗</a>`:''}<a class="btn small" target="_blank" rel="noopener" href="https://wa.me/${phone}?text=${text}">WhatsApp ↗</a></div>`:`<div class="stopactions"><span class="muted" style="font-size:11px">Registrado ${s.updatedAt?'às '+new Date(s.updatedAt).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}):''}</span><button class="btn small" onclick="setStop('${r.id}','${s.employeeId}','pending')">Desfazer</button></div>`}</div>`;
}
function receiveRoute(id){const r=state.routes.find(x=>x.id===id);if(!r)return;r.received=true;r.receivedAt=new Date().toISOString();event(r,'Motorista confirmou recebimento');save();render();toast('Recebimento registrado.')}
function setStop(rid,eid,status){
  const r=state.routes.find(x=>x.id===rid),s=r?.stops.find(x=>x.employeeId===eid);if(!r||!s)return;
  s.status=status;s.updatedAt=new Date().toISOString();s.confirmedAt=status==='done'?s.updatedAt:null;
  event(r,employeeName(eid)+': '+statusLabel(status));
  r.finished=r.stops.every(x=>x.status==='done'||x.status==='absent');
  save();render();toast('Status da parada atualizado.');
}

function historyPage(){
  const a=[...state.routes].sort((x,y)=>(y.date+y.time).localeCompare(x.date+x.time));
  const actions=`<div class="actions"><button class="btn small" onclick="exportData()">Exportar JSON</button><button class="btn small" onclick="document.getElementById('importFile').click()">Importar JSON</button></div>`;
  return head('REGISTROS','Histórico de itinerários','Consulte rotas anteriores, recebimentos e ocorrências.',actions)+`<div class="card">${routeRows(a,true)}</div>`;
}
function driverHistoryPage(){
  const a=state.routes.filter(r=>r.driverId===session.driverId).sort((x,y)=>(y.date+y.time).localeCompare(x.date+x.time));
  return head('REGISTROS','Meu histórico','Itinerários atribuídos ao seu usuário.')+`<div class="card">${routeRows(a,false)}</div>`;
}
function exportData(){
  const blob=new Blob([JSON.stringify(state,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;a.download=`itinerario-backup-${today()}.json`;a.click();
  URL.revokeObjectURL(url);toast('Backup JSON exportado.');
}
function importData(ev){
  const file=ev.target.files?.[0];if(!file)return;
  const reader=new FileReader();
  reader.onload=()=>{
    try{
      const parsed=JSON.parse(reader.result);
      state={admin:parsed.admin||null,employees:parsed.employees||[],drivers:parsed.drivers||[],routes:parsed.routes||[],events:parsed.events||[]};
      save();render();toast('Backup importado com sucesso.');
    }catch(e){toast('Arquivo JSON inválido.');}
    ev.target.value='';
  };
  reader.readAsText(file);
}

function modal(title,body){document.getElementById('modalRoot').innerHTML=`<div class="modalback" onclick="if(event.target===this)closeModal()"><div class="modal"><div class="modalhead"><h2>${title}</h2><button class="x" onclick="closeModal()">×</button></div>${body}</div></div>`}
function closeModal(){document.getElementById('modalRoot').innerHTML=''}

Object.assign(window,{renderLoginMode,login,logout,toggleSidebar,go,openEmployee,filterEmployees,toggleEmployee,openImportEmployees,handleImportFile,analyzeImportText,updatePreviewField,toggleAllPreview,renderImportPreview,confirmImportEmployees,renderRoster,quickOverride,openOverride,saveOverride,openDriver,deleteDriver,copyDriverLink,openRoute,deleteRoute,setRouteTab,viewRoute,copyRoute,receiveRoute,setStop,exportData,importData,saveAdminAccount,closeModal});
renderLoginMode();

(async()=>{try{const r=await fetch('/api/auth/me',{credentials:'include'});if(r.ok){const me=await r.json();await openSession({role:me.role==='adm'?'adm':'driver',user:me.name,email:me.email,driverId:me.role==='adm'?null:me.id});go(me.role==='adm'?'dashboard':'myroute')}else{document.getElementById('login')?.classList.remove('hidden');renderLoginMode()}}catch(e){document.getElementById('login')?.classList.remove('hidden')}finally{document.getElementById('boot')?.remove()}})();

function parseEmployeesFromCsv(raw){
  const lines=String(raw||'').replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').split('\n').filter(l=>l.trim());
  if(!lines.length)return[];
  const sep=lines[0].includes(';')?';':',';
  const split=l=>{const out=[];let cur='',q=false;for(const ch of l){if(ch==='"')q=!q;else if(ch===sep&&!q){out.push(cur.trim());cur='';}else cur+=ch;}out.push(cur.trim());return out;};
  let head=split(lines[0]).map(h=>h.toLowerCase());
  const hasHead=head.some(h=>/nome|name|endere|address|telefone|horario|escala/.test(h));
  const idx={name:0,address:1,phone:2,time:3,shift:4,reference:5};
  if(hasHead){head.forEach((h,i)=>{if(/nome|name/.test(h))idx.name=i;else if(/endere|address/.test(h))idx.address=i;else if(/telefone|celular|whats/.test(h))idx.phone=i;else if(/horario|embarque/.test(h))idx.time=i;else if(/escala/.test(h))idx.shift=i;else if(/refer|observ/.test(h))idx.reference=i;});}
  return lines.slice(hasHead?1:0).map(l=>{const c=split(l);return{name:c[idx.name]||'',address:c[idx.address]||'',phone:(c[idx.phone]||'').replace(/\D/g,''),time:/^\d{1,2}:\d{2}$/.test(c[idx.time]||'')?c[idx.time]:'',shift:/12x36/.test(c[idx.shift]||'')?'12x36':'5x2',reference:c[idx.reference]||'',selected:true};}).filter(e=>e.name&&e.address);
}


function normName(x){return String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()}
function openSyncRoute(){
  modal('Sincronizar itinerário (copiar e colar)',`
    <div class="notice">Cole a lista do itinerário com horários. O sistema reconhece cada nome, sincroniza com os funcionários cadastrados e monta o itinerário na ordem dos horários.</div>
    <div class="field" style="margin-bottom:12px"><label>Lista do itinerário</label>
    <textarea id="syncRaw" rows="8" placeholder="Ex.:&#10;07:00 Agatha&#10;07:00 Angela&#10;09:00 Karina&#10;11:00 Silvana"></textarea></div>
    <div class="formgrid" style="margin-bottom:12px">
      <div class="field"><label>Data</label><input id="syncDate" type="date" value="${today()}"></div>
      <div class="field"><label>Motorista</label><select id="syncDriver">${state.drivers.map(d=>`<option value="${d.id}">${esc(d.name)}</option>`).join('')}</select></div>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
      <button type="button" class="btn primary" onclick="analyzeSyncRoute()">Analisar e sincronizar</button>
    </div>
    <div id="syncPreview"></div>`);
}
let syncStops=[];
function analyzeSyncRoute(){
  const raw=document.getElementById('syncRaw').value||'';
  syncStops=[];let curTime='';
  for(const line of raw.split('\n')){
    const t=line.trim();if(!t)continue;
    const tm=t.match(/(\d{1,2})[:h](\d{2})?/);
    if(tm)curTime=String(tm[1]).padStart(2,'0')+':'+(tm[2]||'00');
    const clean=t.replace(/\d{1,2}[:h]\d{0,2}/g,'').replace(/^[-–•\d.)\s]+/,'').trim();
    if(!clean)continue;
    for(const part of clean.split(/[,;]/)){
      const name=part.trim();if(!name)continue;
      const emp=state.employees.find(e=>normName(e.name)===normName(name))||state.employees.find(e=>normName(e.name).startsWith(normName(name))||normName(name).startsWith(normName(e.name)));
      syncStops.push({name,time:curTime||'07:00',employeeId:emp?emp.id:null,address:emp?emp.address:''});
    }
  }
  syncStops.sort((a,b)=>a.time.localeCompare(b.time));
  const ok=syncStops.filter(s=>s.employeeId).length;
  document.getElementById('syncPreview').innerHTML=syncStops.length?`
    <b>${syncStops.length} parada(s) · ${ok} sincronizada(s) com cadastro</b>
    <div class="timeline" style="margin:10px 0">${syncStops.map((s,i)=>`<div class="stop"><div class="stophead"><div><div class="stopname">${i+1}. ${esc(s.name)}</div><div class="stopaddress">${esc(s.time)} · ${s.employeeId?esc(s.address):'⚠ Não encontrado no cadastro'}</div></div><span class="pill ${s.employeeId?'green':'red'}">${s.employeeId?'Sincronizado':'Sem cadastro'}</span></div></div>`).join('')}</div>
    <div style="display:flex;justify-content:flex-end;gap:8px"><button class="btn" onclick="closeModal()">Cancelar</button>
    <button class="btn primary" onclick="confirmSyncRoute()">Criar itinerário sincronizado</button></div>`
    :'<div class="empty">Nenhum nome reconhecido. Confira a lista colada.</div>';
}
function confirmSyncRoute(){
  const stops=syncStops.filter(s=>s.employeeId);
  if(!stops.length){toast('Nenhum funcionário sincronizado.');return}
  const date=document.getElementById('syncDate').value||today();
  const driverId=document.getElementById('syncDriver').value;
  state.routes.push({id:uid(),date,time:stops[0].time,driverId,note:'Sincronizado por lista',received:false,finished:false,created:new Date().toISOString(),
    stops:stops.map(s=>({employeeId:s.employeeId,time:s.time,status:'pending'}))});
  save();closeModal();render();toast('Itinerário sincronizado criado com '+stops.length+' parada(s).');
}

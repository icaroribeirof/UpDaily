import { createApp, reactive, computed, onMounted } from 'vue';
import { UserMenu, WorkspaceDialog, navigation } from '../components/workspace.js';
import { ProfilePage } from './profile.js';
import { SettingsPage } from './settings.js';
import { Laugh, Smile, Meh, Frown, Annoyed, Trash2 } from 'lucide-vue-next';
const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
const dateKey = date => [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
const format = date => date.split('-').reverse().join('/');
const faces = [Laugh,Smile,Meh,Frown,Annoyed];
const periods = {daily:'hoje',weekly:'nesta semana',annual:'neste ano'};
const blankItem = () => ({name:'',title:'',frequency:'daily',target_count:1,priority:'medium',goal_type:'percentage',currency:'BRL',target_amount:'',initial_amount:''});
const goalValue = (goal, amount, percent) => {
  if (goal.goal_type === 'financial') return new Intl.NumberFormat('pt-BR',{style:'currency',currency:goal.currency}).format(amount);
  if (goal.goal_type === 'numeric') return formatQuantity(amount);
  return percent+'%';
};
const goalStep = goal => goal.goal_type==='financial' && goal.currency!=='JPY' ? 0.01 : 1;
const habitScale = 1_000_000;
const numericGoalMax = 9_999_999_999;
const groupedInteger = new Intl.NumberFormat('pt-BR');
function formatQuantity(value, group = true) {
  const [whole, fraction = ''] = String(value ?? 0).split('.');
  const digits = fraction.replace(/0+$/, '');
  return (group ? groupedInteger.format(Number(whole)) : whole) + (digits ? ','+digits : '');
}
const quantityInput = value => formatQuantity(value,false);
function normalizeQuantity(value, max, allowZero = false) {
  const decimal = String(value).trim().replace(',', '.');
  if (!/^[0-9]+(?:\.[0-9]{1,6})?$/.test(decimal)) {
    throw new Error('Informe uma quantidade com até seis casas decimais.');
  }
  if (Number(decimal)>max || (!allowZero && Number(decimal)===0)) {
    throw new Error(allowZero ? `Informe uma quantidade de 0 a ${max}.` : `Informe uma quantidade maior que zero e de até ${max}.`);
  }
  return decimal;
}
function normalizeNumericGoal(value, allowZero = false) {
  const input = String(value).trim();
  const ungrouped = /^[1-9][0-9]{0,2}(?:\.[0-9]{3})+,[0-9]{1,6}$/.test(input)
    ? input.replaceAll('.', '')
    : input;
  return normalizeQuantity(ungrouped,numericGoalMax,allowZero);
}

export function mountActivity(page) {
  let csrf = '';
  async function api(path, method='GET', body) {
    const response = await fetch('api/'+path, {
      method, cache:'no-store', headers:{...(body instanceof FormData ? {} : {'Content-Type':'application/json'}),'X-CSRF-Token':csrf},
      body:body === undefined || body instanceof FormData ? body : JSON.stringify(body),
    });
    const result = await response.json();
    if (!result.success) throw new Error(result.error.message);
    return result.data;
  }

  createApp({
    components:{UserMenu,WorkspaceDialog,ProfilePage,SettingsPage,Trash2},
    setup() {
      const isHabit = page==='habits';
      const domain = isHabit ? 'habitos' : 'metas';
      const state = reactive({
        busy:false,ready:false,error:'',notice:'',entries:[],emotions:[],items:[],history:[],activity:null,
        profile:null,preferences:null,confirmDelete:false,itemToDelete:null,checkinEdit:null,moodOpen:false,itemOpen:false,baseline:'',search:'',
        entry:null,editing:false,diaryPage:1,more:false,amounts:{},moodSaved:false,
        month:new Date(today+'T12:00:00'),selected:today,
        mood:{emotion_id:null,intensity:5,energy:5,stress:5,sleep_quality:5,context:''},
        item:blankItem(),currencies:[],
      });
      const monthLabel = computed(()=>state.month.toLocaleDateString('pt-BR',{month:'long',year:'numeric'}));
      const monthTotals = computed(()=>[
        ['Diário',state.activity?.diary.filter(row=>!Number(row.is_draft)).length ?? 0],
        ['Humor',state.activity?.moods.length ?? 0],
        ['Hábitos',state.activity?.habits.length ?? 0],
        ['Metas',state.activity?.goals.length ?? 0],
      ]);
      const chartMax = computed(()=>Math.max(1,...monthTotals.value.map(([,value])=>value)));
      const days = computed(()=>{
        const y=state.month.getFullYear(), m=state.month.getMonth();
        const blank=(new Date(y,m,1).getDay()+6)%7;
        return [...Array(blank).fill(null),...Array.from({length:new Date(y,m+1,0).getDate()},(_,i)=>dateKey(new Date(y,m,i+1)))];
      });
      function events(date) {
        const data=state.activity;
        return [
          ...(data?.diary.filter(row=>row.entry_date===date).map(row=>({text:row.title || 'Registro sem título',id:row.id,detail:Number(row.is_draft)?'Rascunho':row.note?'Nota '+row.note+'/10':''})) ?? []),
          ...(data?.moods.filter(row=>row.checkin_date===date).map(row=>({text:'Humor · '+row.label,color:row.color})) ?? []),
          ...(data?.habits.filter(row=>row.completed_on===date).map(row=>({text:row.name+' · '+formatQuantity(row.quantity)+' realizados'})) ?? []),
          ...(data?.goals.filter(row=>row.checked_on===date).map(row=>({text:row.title+' · '+goalValue(row,row.amount,row.progress)})) ?? []),
        ];
      }
      const historyFor = id => state.history.filter(row=>String(row.habit_id ?? row.goal_id)===String(id));
      function progress(item) {
        if (!isHabit) return item.progress;
        const start=new Date(today+'T12:00:00');
        if (item.frequency==='weekly') start.setDate(start.getDate()-(start.getDay()+6)%7);
        if (item.frequency==='annual') start.setMonth(0,1);
        return historyFor(item.id).filter(row=>row.completed_on>=dateKey(start) && row.completed_on<=today)
          .reduce((sum,row)=>sum+Math.round(Number(row.quantity)*habitScale),0)/habitScale;
      }
      async function run(task, notice='') {
        if (state.busy) return;
        Object.assign(state,{busy:true,error:'',notice:''});
        try { await task(); state.notice=notice; }
        catch (error) { state.error=error instanceof SyntaxError?'Resposta inválida do servidor.':error.message; }
        finally { state.busy=false; }
      }
      async function loadEntries() {
        const result=await api('diario/?page='+state.diaryPage);
        Object.assign(state,result);
      }
      async function loadMood() {
        const result=await api('humor/');
        state.emotions=result.emotions;
        if (result.checkin) {
          state.mood={...state.mood,...result.checkin,sleep_quality:result.checkin.sleep_quality ?? 5};
          state.moodSaved=true;
        }
      }
      async function loadItems() {
        const result=await api(domain+'/');
        state.items=result.items; state.history=result.history;
        state.currencies=result.currencies;
        state.amounts=Object.fromEntries(result.items.map(item=>{
          if (isHabit) return [item.id,quantityInput(historyFor(item.id).find(row=>row.completed_on===today)?.quantity ?? 1)];
          if (item.goal_type==='numeric') return [item.id,quantityInput(item.current_amount)];
          if (item.goal_type==='financial' && item.current_amount!=null) return [item.id,Number(item.current_amount).toFixed(2)];
          return [item.id,item.progress];
        }));
      }
      async function loadCalendar() {
        state.activity=await api('insights/?'+new URLSearchParams({from:days.value.find(Boolean),to:days.value.at(-1)}));
      }
      function openEntry(entry) {
        state.entry={...entry,emotion_id:entry.emotion_id ?? '',note:entry.note ?? 5,intensity:entry.intensity ?? 5};
        state.editing=false;
      }
      onMounted(()=>run(async()=>{
        const session=await api('auth/?action=session');
        csrf=session.csrf;
        if (!session.user) { location.assign('login.php'); return; }
        state.profile=session.user;
        state.preferences=session.user;
        const scheme=matchMedia('(prefers-color-scheme: dark)');
        const applyTheme=()=>{
          document.documentElement.dataset.theme=session.user.theme_mode==='dark' || (session.user.theme_mode==='system' && scheme.matches)?'dark':'';
          document.documentElement.style.setProperty('--accent',session.user.accent_color);
        };
        applyTheme();
        if (page!=='settings') scheme.addEventListener('change',applyTheme);
        const profile=await api('usuarios/'+(page==='profile'?'':'?action=summary'));
        state.profile=profile.profile;
        if (['dashboard','diary'].includes(page)) await Promise.all([loadEntries(),loadMood()]);
        if (['calendar','evolution','dashboard'].includes(page)) await loadCalendar();
        if (['habits','goals'].includes(page)) await loadItems();
        const id=new URLSearchParams(location.search).get('id');
        if (page==='diary' && id) openEntry((await api('diario/?id='+encodeURIComponent(id))).entry);
        if (page==='diary' && new URLSearchParams(location.search).has('new')) {
          const existing=state.entries.find(row=>row.entry_date===today);
          if (existing) { openEntry(existing); editEntry(); }
          else newEntry();
        }
        state.ready=true;
      }));
      const newEntry = () => {
        openEntry({entry_date:today,title:'',body:'',gratitude:'',learning:''});
        editEntry();
      };
      const editEntry = () => { state.baseline=JSON.stringify(state.entry); state.editing=true; };
      const closeEntry = () => { state.entry=JSON.parse(state.baseline); if (!state.entry.id) state.entry=null; state.editing=false; };
      const saveEntry = () => run(async()=>{
        const id=state.entry.id;
        const saved=await api(id?'diario/?id='+id:'diario/',id?'PUT':'POST',state.entry);
        openEntry((await api('diario/?id='+saved.id)).entry);
        await loadEntries();
      },'Registro salvo.');
      const deleteEntry = () => {
        return run(async()=>{
          await api('diario/?id='+state.entry.id,'DELETE');
          state.confirmDelete=false; state.entry=null; state.diaryPage=1; await loadEntries();
        },'Registro excluído.');
      };
      const paginate = step => run(async()=>{
        state.diaryPage+=step;
        try { await loadEntries(); } catch (error) { state.diaryPage-=step; throw error; }
      });
      const saveMood = () => run(async()=>{ await api('humor/','POST',state.mood); state.moodOpen=false; await loadMood(); },'Check-in salvo.');
      const createItem = () => run(async()=>{
        const id=state.item.id;
        const body={...state.item};
        if (isHabit) body.target_count=normalizeQuantity(body.target_count,1000000);
        if (body.goal_type==='numeric') {
          body.target_amount=normalizeNumericGoal(body.target_amount);
          if (!id && body.initial_amount.trim()) body.initial_amount=normalizeNumericGoal(body.initial_amount,true);
          else delete body.initial_amount;
        }
        await api(domain+'/'+(id?'?id='+id:''),id?'PUT':'POST',body);
        state.itemOpen=false; state.item=blankItem(); await loadItems();
      },state.item.id ? (isHabit?'Hábito atualizado.':'Meta atualizada.') : 'Item criado.');
      const editHabit = item => {
        state.item={...item};
        if (isHabit) state.item.target_count=quantityInput(item.target_count);
        if (item.goal_type==='numeric') state.item.target_amount=quantityInput(item.target_amount);
        if (item.goal_type==='financial' && item.target_amount!=null) state.item.target_amount=Number(item.target_amount).toFixed(2);
        state.baseline=JSON.stringify(state.item); state.itemOpen=true;
      };
      const cancelHabit = () => { state.itemOpen=false; state.item=blankItem(); };
      const openMood = () => { state.baseline=JSON.stringify(state.mood); state.moodOpen=true; };
      const closeMood = () => { state.mood=JSON.parse(state.baseline); state.moodOpen=false; };
      const editCheckin = row => {
        state.error='';
        state.checkinEdit={id:row.habit_id ?? row.goal_id,date:row.completed_on ?? row.checked_on,amount:quantityInput(row.quantity ?? row.amount)};
        state.baseline=JSON.stringify(state.checkinEdit);
      };
      const checkItem = (id,amount,date) => run(async()=>{
        if (isHabit) amount=normalizeQuantity(amount,99,amount===0);
        else if (state.items.find(item=>String(item.id)===String(id))?.goal_type==='numeric') amount=normalizeNumericGoal(amount,true);
        const body={id,amount,date};
        await api(domain+'/?action=checkin','POST',body);
        state.checkinEdit=null;
        await loadItems();
      },isHabit && amount===0?'Check-in removido.':'Check-in salvo.');
      const deleteItem = () => run(async()=>{
        const id=state.itemToDelete.id;
        await api(domain+'/?id='+encodeURIComponent(id),'DELETE');
        state.items=state.items.filter(item=>item.id!==id);
        state.history=state.history.filter(row=>String(row.habit_id ?? row.goal_id)!==String(id));
        delete state.amounts[id];
        state.itemToDelete=null;
      },isHabit?'Hábito excluído.':'Meta excluída.');
      const changeMonth = step => run(async()=>{
        const previous=state.month;
        state.month=new Date(previous.getFullYear(),previous.getMonth()+step,1);
        try { await loadCalendar(); state.selected=days.value.find(Boolean); }
        catch (error) { state.month=previous; throw error; }
      });
      const logout = () => run(async()=>{ location.assign((await api('auth/?action=logout','POST')).redirect); });
      return {page,navigation,state,isHabit,today,format,faces,days,monthLabel,events,historyFor,progress,
        newEntry,openEntry,saveEntry,deleteEntry,paginate,saveMood,createItem,checkItem,changeMonth,logout,
        editHabit,cancelHabit,periods,goalValue,goalStep,api,editEntry,closeEntry,openMood,closeMood,
        changed:value=>JSON.stringify(value)!==state.baseline,monthTotals,chartMax,deleteItem,editCheckin,formatQuantity,
        title:({profile:'Perfil',settings:'Configurações'})[page] ?? navigation.find(item=>item[0]===page)?.[2]};
    },
    template:`
<div class="shell">
  <aside class="side"><a class="brand" href="dashboard.php">updaily<span>.</span></a><nav class="nav" aria-label="Navegação principal">
    <a v-for="[key,url,label,icon] in navigation" :key="key" :href="url" :class="{active:key===page}" :aria-current="key===page?'page':null"><component :is="icon" :size="19"/><span>{{label}}</span></a>
  </nav></aside>
  <main class="content activity-content">
    <header class="top"><div><p v-if="page==='dashboard'" class="eyebrow">{{new Intl.DateTimeFormat('pt-BR',{dateStyle:'full'}).format(new Date())}}</p><h1>{{title}}</h1></div><UserMenu :profile="state.profile" @logout="logout"/></header>
    <p v-if="state.error" class="error" role="alert">{{state.error}}</p><p v-if="state.notice" class="toast" role="status">{{state.notice}}</p>
    <div v-if="!state.ready && !state.error" class="skeleton-stack" role="status" aria-label="Carregando"><div v-for="i in 3" :key="i"></div></div>
    <ProfilePage v-if="page==='profile'" :profile="state.profile" :request="api" @updated="state.profile=$event"/>
    <SettingsPage v-if="page==='settings' && state.preferences" :preferences="state.preferences" :request="api"/>
    <template v-if="page==='dashboard'">
      <div v-if="state.ready" class="welcome-band"><div><h2>Olá, {{state.profile?.full_name?.split(' ')[0]}}.</h2><p>Como você quer lembrar de hoje?</p></div><a class="button" href="diario.php?new=1">Escrever no diário</a></div>
      <div v-if="state.activity" class="grid">
        <article class="card"><h2>Registros no diário nesta semana</h2><div class="metric">{{state.activity.counts.entries}}</div></article>
        <article class="card"><h2>Check-ins de hábitos nesta semana</h2><div class="metric">{{state.activity.counts.completions}}</div></article>
        <article class="card"><h2>Metas concluídas</h2><div class="metric">{{state.activity.counts.goals_completed}}</div></article>
      </div>
      <section class="card dashboard-checkin" v-if="state.emotions.length">
        <h2>Como você está se sentindo hoje?</h2>
        <p v-if="state.moodSaved">{{state.emotions.find(item=>String(item.id)===String(state.mood.emotion_id))?.label}}</p>
        <button type="button" @click="openMood">{{state.moodSaved?'Editar check-in':'Registrar humor'}}</button>
        <WorkspaceDialog v-if="state.moodOpen" title="Check-in de humor" :dirty="changed(state.mood)" :busy="state.busy" @dismiss="closeMood">
        <template #default="{dismiss}">
        <form class="editor" @submit.prevent="saveMood">
          <fieldset class="mood-field"><legend>Termômetro de humor</legend>
            <div class="mood-scale"><label v-for="(emotion,index) in state.emotions" :key="emotion.id" :style="{'--mood-tone':emotion.color}">
              <input type="radio" name="mood" v-model="state.mood.emotion_id" :value="emotion.id" required>
              <span class="mood-choice"><component :is="faces[index]" :size="24" aria-hidden="true"/>{{emotion.label}}</span>
            </label></div>
          </fieldset>
          <details><summary>Intensidade, energia, estresse e sono</summary><div class="two">
            <label v-for="[key,label] in [['intensity','Intensidade'],['energy','Energia'],['stress','Estresse'],['sleep_quality','Qualidade do sono']]" class="field">{{label}} ({{state.mood[key]}}/10)<input type="range" min="1" max="10" v-model.number="state.mood[key]"></label>
          </div></details>
          <label>Contexto (opcional)<textarea v-model="state.mood.context" maxlength="5000"></textarea></label>
          <p v-if="state.error" class="error" role="alert">{{state.error}}</p>
          <div class="activity-actions"><button :disabled="state.busy || !state.emotions.some(e=>String(e.id)===String(state.mood.emotion_id))">{{state.busy?'Salvando…':'Salvar check-in'}}</button><button type="button" class="ghost" @click="dismiss">Cancelar</button></div>
        </form>
        </template></WorkspaceDialog>
      </section>
      <section class="card"><h2>Últimos registros</h2><div class="list"><a v-for="item in state.entries.slice(0,4)" :key="item.id" :href="'diario.php?id='+item.id">{{format(item.entry_date)}} · {{item.title || 'Sem título'}}</a></div><p v-if="!state.busy && !state.entries.length">Nenhum registro por enquanto.</p></section>
    </template>
    <div v-if="page==='diary'" class="grid">
      <section class="card wide">
        <h2>Leitura</h2>
        <WorkspaceDialog v-if="state.editing" :title="state.entry.id?'Editar registro':'Novo registro'" :busy="state.busy" :dirty="changed(state.entry)" wide @dismiss="closeEntry">
        <template #default="{dismiss}"><form class="editor" @submit.prevent="saveEntry">
          <label>Data<input type="date" required v-model="state.entry.entry_date"></label>
          <label>Título<input maxlength="180" v-model="state.entry.title"></label>
          <label>Registro<textarea maxlength="50000" v-model="state.entry.body"></textarea></label>
          <div class="two"><label>Emoção<select v-model="state.entry.emotion_id"><option value="">Sem emoção</option><option v-if="state.entry.emotion_id && !state.emotions.some(e=>String(e.id)===String(state.entry.emotion_id))" :value="state.entry.emotion_id">{{state.entry.emotion_label || 'Emoção anterior'}}</option><option v-for="emotion in state.emotions" :value="emotion.id">{{emotion.label}}</option></select></label>
          <label>Nota do dia<input type="number" min="1" max="10" required v-model.number="state.entry.note"></label></div>
          <label>Intensidade<input type="number" min="1" max="10" required v-model.number="state.entry.intensity"></label>
          <label>Gratidão<textarea maxlength="5000" v-model="state.entry.gratitude"></textarea></label>
          <label>Aprendizado<textarea maxlength="5000" v-model="state.entry.learning"></textarea></label>
          <p v-if="state.error" class="error" role="alert">{{state.error}}</p>
          <div class="activity-actions"><button :disabled="state.busy">{{state.busy?'Salvando…':'Salvar'}}</button><button type="button" class="ghost" :disabled="state.busy" @click="dismiss">Cancelar</button></div>
        </form>
        </template></WorkspaceDialog>
        <article v-if="state.entry?.id">
          <p class="muted">{{format(state.entry.entry_date)}}{{Number(state.entry.is_draft)?' · Rascunho':''}}</p><h3>{{state.entry.title || 'Sem título'}}</h3>
          <p class="entry-body">{{state.entry.body || 'Registro sem texto.'}}</p>
          <p>{{[state.entry.emotion_label,state.entry.note && 'Nota '+state.entry.note+'/10'].filter(Boolean).join(' · ')}}</p>
          <template v-for="[key,label] in [['gratitude','Gratidão'],['learning','Aprendizado'],['important_events','Acontecimentos'],['better_next_time','O que poderia ter sido melhor']]"><div v-if="state.entry[key]"><strong>{{label}}</strong><p class="entry-body">{{state.entry[key]}}</p></div></template>
          <div class="activity-actions"><button :disabled="state.busy" @click="editEntry">Editar</button><button class="ghost danger-text" :disabled="state.busy" @click="state.confirmDelete=true">Excluir</button></div>
        </article>
        <p v-else>Selecione um registro ou comece a escrever.</p>
        <WorkspaceDialog v-if="state.confirmDelete" title="Excluir registro?" description="O texto será removido permanentemente do diário." :busy="state.busy" @dismiss="state.confirmDelete=false">
          <template #default="{dismiss}"><p v-if="state.error" class="error" role="alert">{{state.error}}</p><div class="activity-actions"><button class="ghost" @click="dismiss">Cancelar</button><button class="danger-button" :disabled="state.busy" @click="deleteEntry">Excluir registro</button></div></template>
        </WorkspaceDialog>
      </section>
      <section class="card"><h2>Seus registros</h2><button :disabled="state.busy" @click="newEntry">Novo registro</button>
        <label class="field">Filtrar nesta página<input type="search" v-model="state.search" placeholder="Título ou texto"></label>
        <div class="list activity-list"><button v-for="item in state.entries.filter(row=>(row.title+' '+row.body).toLocaleLowerCase().includes(state.search.toLocaleLowerCase().trim()))" :key="item.id" class="ghost" :disabled="state.busy" @click="openEntry(item)">{{format(item.entry_date)}} · {{item.title || 'Sem título'}}</button></div>
        <p v-if="!state.busy && !state.entries.length">Nenhum registro encontrado.</p>
        <div class="activity-actions" v-if="state.diaryPage>1 || state.more"><button class="ghost" :disabled="state.busy || state.diaryPage===1" @click="paginate(-1)">Anterior</button><button class="ghost" :disabled="state.busy || !state.more" @click="paginate(1)">Próxima</button></div>
      </section>
    </div>
    <div v-if="page==='habits' || page==='goals'" class="grid">
      <section class="card"><h2>{{isHabit?'Seus hábitos':'Seus objetivos'}}</h2>
        <button type="button" @click="editHabit(state.item)">{{isHabit?'Novo hábito':'Nova meta'}}</button>
        <WorkspaceDialog v-if="state.itemOpen" :title="state.item.id?(isHabit?'Editar hábito':'Editar meta'):(isHabit?'Novo hábito':'Nova meta')" :busy="state.busy" :dirty="changed(state.item)" @dismiss="cancelHabit">
        <template #default="{dismiss}">
        <form class="editor" @submit.prevent="createItem">
          <template v-if="isHabit"><label>Nome<input id="item-name" required maxlength="100" v-model="state.item.name"></label>
            <label>Frequência<select v-model="state.item.frequency"><option value="daily">Diária</option><option value="weekly">Semanal</option><option value="annual">Anual</option></select></label>
            <label>Quantidade desejada no período<input type="text" inputmode="decimal" required v-model="state.item.target_count"></label>
          </template>
          <template v-else>
            <label>Título<input required maxlength="140" v-model="state.item.title"></label>
            <label>Prioridade<select v-model="state.item.priority"><option value="low">Baixa</option><option value="medium">Média</option><option value="high">Alta</option></select></label>
            <label>Tipo de meta<select v-model="state.item.goal_type" :disabled="Boolean(state.item.id)"><option value="percentage">Percentual</option><option value="numeric">Numérica</option><option value="financial">Financeira</option></select></label>
            <label v-if="state.item.goal_type==='financial'">Moeda<select v-model="state.item.currency" required :disabled="Boolean(state.item.id)"><option v-for="currency in state.currencies" :key="currency" :value="currency">{{currency}}</option></select></label>
            <template v-if="state.item.goal_type==='numeric'">
              <label>Valor-alvo<input type="text" inputmode="decimal" required v-model="state.item.target_amount"></label>
              <label v-if="!state.item.id">Valor inicial (opcional)<input type="text" inputmode="decimal" v-model="state.item.initial_amount"></label>
            </template>
            <label v-else-if="state.item.goal_type==='financial'">Valor-alvo<input type="number" required :min="goalStep(state.item)" :step="goalStep(state.item)" :disabled="Boolean(state.item.id)" v-model.number="state.item.target_amount"></label>
          </template>
          <p v-if="state.error" class="error" role="alert">{{state.error}}</p>
          <div class="activity-actions"><button :disabled="state.busy">{{state.busy?'Salvando…':state.item.id?'Salvar alterações':'Adicionar'}}</button><button type="button" class="ghost" :disabled="state.busy" @click="dismiss">Cancelar</button></div>
        </form>
        </template></WorkspaceDialog>
      </section>
      <section class="card wide"><h2>Acompanhamento</h2><p v-if="!state.busy && !state.items.length">Crie seu primeiro item para acompanhar o progresso.</p>
        <div class="list"><article class="row" v-for="item in state.items" :key="item.id">
          <h3>{{item.name || item.title}}</h3>
          <div class="activity-actions">
            <button class="ghost" type="button" :disabled="state.busy" @click="editHabit(item)">{{isHabit?'Editar hábito':'Editar meta'}}</button>
            <button class="ghost danger-text" type="button" :disabled="state.busy" @click="state.error=''; state.itemToDelete=item"><Trash2 v-if="isHabit" class="button-icon" :size="16" aria-hidden="true"/>{{isHabit?'Excluir hábito':'Excluir meta'}}</button>
          </div>
          <p v-if="isHabit">{{formatQuantity(progress(item))}} de {{formatQuantity(item.target_count)}} {{periods[item.frequency]}}</p>
          <p v-else>{{goalValue(item,item.current_amount,item.progress)}}<template v-if="item.target_amount"> de {{goalValue(item,item.target_amount,100)}} ({{item.progress}}%)</template> · {{item.status==='completed'?'Concluída':'Progresso atual'}}</p>
          <progress :aria-label="'Progresso de '+(item.name || item.title)" :max="isHabit?item.target_count:100" :value="progress(item)"></progress>
          <form class="editor" v-if="!Number(item.is_archived)" @submit.prevent="checkItem(item.id,state.amounts[item.id])">
            <label v-if="isHabit">Quantidade realizada hoje<input type="text" inputmode="decimal" required v-model="state.amounts[item.id]"></label>
            <label v-else-if="item.goal_type==='numeric'">Total acumulado<input type="text" inputmode="decimal" required v-model="state.amounts[item.id]"></label>
            <label v-else>{{item.goal_type==='financial'?'Total acumulado ('+item.currency+')':'Progresso de hoje (%)'}}<input type="number" required min="0" :max="item.goal_type==='percentage'?100:null" :step="goalStep(item)" v-model.number="state.amounts[item.id]"></label>
            <div class="activity-actions"><button :disabled="state.busy">Salvar check-in</button><button v-if="isHabit && historyFor(item.id).some(row=>row.completed_on===today)" class="ghost" type="button" :disabled="state.busy" @click="checkItem(item.id,0)">Desfazer hoje</button></div>
          </form>
          <details><summary>Histórico</summary><p v-if="!historyFor(item.id).length">Nenhum check-in ainda.</p><ul>
            <li v-for="row in historyFor(item.id)" :key="row.completed_on ?? row.checked_on">
              {{format(row.completed_on ?? row.checked_on)}} · {{isHabit?formatQuantity(row.quantity)+' realizados':goalValue(item,row.amount,row.progress)}}
              <button v-if="(isHabit && !Number(item.is_archived)) || item.goal_type==='numeric'" type="button" class="ghost" :disabled="state.busy" :aria-label="'Editar check-in de '+format(row.completed_on ?? row.checked_on)" @click="editCheckin(row)">Editar</button>
            </li>
          </ul></details>
        </article></div>
      </section>
      <WorkspaceDialog v-if="state.checkinEdit" title="Editar check-in" :description="format(state.checkinEdit.date)" :busy="state.busy" :dirty="changed(state.checkinEdit)" @dismiss="state.checkinEdit=null">
        <template #default="{dismiss}">
          <form class="editor" @submit.prevent="checkItem(state.checkinEdit.id,state.checkinEdit.amount,state.checkinEdit.date)">
            <label>{{isHabit?'Quantidade realizada':'Total acumulado'}}<input type="text" inputmode="decimal" required v-model="state.checkinEdit.amount"></label>
            <p v-if="state.error" class="error" role="alert">{{state.error}}</p>
            <div class="activity-actions"><button type="submit" :disabled="state.busy">Salvar alterações</button><button type="button" class="ghost" :disabled="state.busy" @click="dismiss">Cancelar</button></div>
          </form>
        </template>
      </WorkspaceDialog>
      <WorkspaceDialog v-if="state.itemToDelete" :title="isHabit?'Excluir hábito':'Excluir meta?'" :description="isHabit?'Tem certeza de que deseja excluir este hábito? Esta ação também removerá seu histórico de registros e não poderá ser desfeita.':null" :busy="state.busy" @dismiss="state.itemToDelete=null">
        <template #default="{dismiss}">
          <p v-if="!isHabit">A meta <strong>{{state.itemToDelete.title}}</strong> e seu histórico de check-ins serão excluídos permanentemente.</p>
          <p v-if="state.error" class="error" role="alert">{{state.error}}</p>
          <div class="activity-actions">
            <button type="button" class="ghost" :disabled="state.busy" @click="dismiss">Cancelar</button>
            <button type="button" class="danger-button" :disabled="state.busy" @click="deleteItem">{{state.busy?'Excluindo…':isHabit?'Excluir hábito':'Excluir meta'}}</button>
          </div>
        </template>
      </WorkspaceDialog>
    </div>
    <section v-if="page==='calendar' || page==='evolution'" class="card">
      <div class="activity-actions calendar-heading"><button class="ghost" aria-label="Mês anterior" :disabled="state.busy" @click="changeMonth(-1)">←</button><h2>{{monthLabel}}</h2><button class="ghost" aria-label="Próximo mês" :disabled="state.busy" @click="changeMonth(1)">→</button></div>
      <figure v-if="page==='evolution' && state.activity" class="month-chart">
        <figcaption>Atividades registradas no mês</figcaption>
        <div v-for="[label,total] in monthTotals" :key="label" class="chart-row"><span>{{label}}</span><span class="chart-track" aria-hidden="true"><span :style="{width:(total/chartMax*100)+'%'}"></span></span><strong>{{total}}</strong></div>
      </figure>
      <div class="calendar">
        <span v-for="weekday in ['Seg','Ter','Qua','Qui','Sex','Sáb','Dom']" :key="weekday" class="muted">{{weekday}}</span>
        <template v-for="(date,index) in days" :key="date ?? index">
          <span v-if="!date"></span>
          <button v-else class="day" :class="{'has-entry':events(date).length,'is-today':date===today}" :aria-current="date===today?'date':null" :aria-label="format(date)+(events(date).length?', com atividades':'')" :aria-pressed="state.selected===date" @click="state.selected=date">
            {{Number(date.slice(-2))}}<span v-if="events(date).some(event=>event.color)" class="mood-dot" :style="{background:events(date).find(event=>event.color).color}" aria-hidden="true"></span>
          </button>
        </template>
      </div>
      <Transition name="activity" mode="out-in"><div :key="state.selected" class="activity-list">
        <h3>{{format(state.selected)}}</h3><p v-if="!events(state.selected).length">Nenhuma atividade neste dia.</p>
        <ul v-else><li v-for="event in events(state.selected)"><a v-if="event.id" :href="'diario.php?id='+event.id">{{event.text}}</a><span v-else>{{event.text}}</span>{{event.detail?' · '+event.detail:''}}</li></ul>
      </div></Transition>
    </section>
  </main>
</div>`,
  }).mount('#app');
}

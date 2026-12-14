import { reactive, watch, onUnmounted } from 'vue';
import { WorkspaceDialog } from '../components/workspace.js';

export const SettingsPage = {
  components:{WorkspaceDialog},
  props:['preferences','request'],
  setup(props) {
    const state=reactive({theme_mode:props.preferences.theme_mode,accent_color:props.preferences.accent_color,
      palette:props.preferences.palette,busy:false,error:'',notice:'',confirm:false,password:'',
      credentials:{current_password:'',new_password:'',password_confirmation:''}});
    const palettes={ocean:'#386D7B',rose:'#9B6675',neutral:'#5D7185',olive:'#586643'};
    const scheme=matchMedia('(prefers-color-scheme: dark)');
    function preview() {
      document.documentElement.dataset.theme=state.theme_mode==='dark' || (state.theme_mode==='system' && scheme.matches)?'dark':'';
      document.documentElement.style.setProperty('--accent',state.accent_color);
    }
    watch(()=>[state.theme_mode,state.accent_color],preview,{immediate:true});
    scheme.addEventListener('change',preview);
    onUnmounted(()=>scheme.removeEventListener('change',preview));
    async function run(task,notice='') {
      if (state.busy) return;
      Object.assign(state,{busy:true,error:'',notice:''});
      try { await task(); state.notice=notice; }
      catch (error) { state.error=error.message; }
      finally { state.busy=false; }
    }
    const saveTheme=()=>run(()=>props.request('configuracoes/?action=preferences','PUT',{
      theme_mode:state.theme_mode,accent_color:state.accent_color,palette:state.palette,
    }),'Aparência salva.');
    const savePassword=()=>run(async()=>{
      await props.request('configuracoes/?action=password','PUT',state.credentials);
      for (const key in state.credentials) state.credentials[key]='';
    },'Senha atualizada.');
    const exportData=()=>run(async()=>{
      const data=await props.request('configuracoes/?action=export');
      const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
      Object.assign(document.createElement('a'),{href:url,download:'updaily-dados.json'}).click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    },'Exportação preparada.');
    const erase=()=>run(async()=>{
      await props.request('configuracoes/?action=account','DELETE',{password:state.password});
      location.assign('index.php');
    });
    function close() { state.confirm=false; state.password=''; state.error=''; }
    return {state,palettes,saveTheme,savePassword,exportData,erase,close};
  },
  template:`
  <div class="settings-layout">
    <p v-if="state.notice" class="toast" role="status">{{state.notice}}</p>
    <p v-if="state.error && !state.confirm" class="error" role="alert">{{state.error}}</p>
    <section class="card"><h2>Aparência</h2><form class="editor" @submit.prevent="saveTheme">
      <label>Modo<select v-model="state.theme_mode"><option value="system">Conforme o sistema</option><option value="light">Claro</option><option value="dark">Escuro</option></select></label>
      <div class="activity-actions"><button v-for="(color,key) in palettes" :key="key" type="button" class="ghost" :aria-pressed="state.palette===key" @click="state.accent_color=color;state.palette=key">{{{ocean:'Azul',rose:'Rosé',neutral:'Neutro',olive:'Oliva'}[key]}}</button></div>
      <label>Cor de destaque<input type="color" v-model="state.accent_color" @input="state.palette='custom'"></label>
      <div><button :disabled="state.busy">Salvar aparência</button></div>
    </form></section>
    <section class="card"><h2>Segurança</h2><form class="editor" @submit.prevent="savePassword">
      <label>Senha atual<input required type="password" autocomplete="current-password" v-model="state.credentials.current_password"></label>
      <div class="two"><label>Nova senha<input required minlength="10" type="password" autocomplete="new-password" v-model="state.credentials.new_password"></label><label>Confirmar nova senha<input required type="password" autocomplete="new-password" v-model="state.credentials.password_confirmation"></label></div>
      <div><button :disabled="state.busy">Atualizar senha</button></div>
    </form></section>
    <section class="card"><h2>Privacidade e conta</h2><div class="activity-actions"><button type="button" class="ghost" :disabled="state.busy" @click="exportData">Baixar exportação JSON</button><button type="button" class="ghost danger-text" :disabled="state.busy" @click="state.error='';state.confirm=true">Excluir minha conta</button></div></section>
    <WorkspaceDialog v-if="state.confirm" title="Excluir conta?" description="A exclusão é permanente. Digite sua senha para confirmar." :busy="state.busy" @dismiss="close">
      <template #default="{dismiss}"><form class="editor" @submit.prevent="erase"><label>Senha<input required type="password" autocomplete="current-password" v-model="state.password"></label><p v-if="state.error" class="error" role="alert">{{state.error}}</p><div class="activity-actions"><button class="danger-button" :disabled="state.busy">Excluir conta</button><button type="button" class="ghost" @click="dismiss">Cancelar</button></div></form></template>
    </WorkspaceDialog>
  </div>`,
};

import { computed, reactive, onUnmounted } from 'vue';
import { Globe, Instagram, Linkedin, ExternalLink, Pencil } from 'lucide-vue-next';
import { WorkspaceDialog, avatarUrl, initials } from '../components/workspace.js';

export const ProfilePage = {
  components:{WorkspaceDialog,Globe,Instagram,Linkedin,ExternalLink,Pencil},
  props:['profile','request'],
  emits:['updated'],
  setup(props,{emit}) {
    const form=reactive({open:false,busy:false,error:'',notice:'',draft:{},src:'',file:null,width:0,height:0,zoom:1,x:50,y:50,remove:false});
    const fields=['full_name','username','birth_date','biography','instagram','linkedin','website'];
    const crop=computed(()=>{
      const size=Math.floor(Math.min(form.width,form.height)/form.zoom);
      return {size,x:Math.round((form.width-size)*form.x/100),y:Math.round((form.height-size)*form.y/100)};
    });
    const imageStyle=computed(()=>{
      const {size,x,y}=crop.value;
      return size ? {width:form.width/size*100+'%',height:form.height/size*100+'%',left:-x/size*100+'%',top:-y/size*100+'%'} : {};
    });
    function resetPhoto() {
      if (form.src) URL.revokeObjectURL(form.src);
      Object.assign(form,{src:'',file:null,width:0,height:0,zoom:1,x:50,y:50});
    }
    function edit() {
      resetPhoto();
      Object.assign(form,{open:true,error:'',notice:'',remove:false,draft:Object.fromEntries(fields.map(key=>[key,props.profile[key] ?? '']))});
    }
    function selectPhoto(event) {
      const file=event.target.files[0];
      event.target.value='';
      if (!file) return;
      form.error='';
      if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size>5242880) { form.error='Escolha JPEG, PNG ou WebP de até 5 MB.'; return; }
      resetPhoto();
      form.src=URL.createObjectURL(file);
      form.file=file; form.remove=false;
    }
    const dirty=computed(()=>Boolean(form.file || form.remove || fields.some(key=>(props.profile[key] ?? '')!==form.draft[key])));
    function dismiss() { form.open=false; resetPhoto(); }
    async function save() {
      form.busy=true; form.error='';
      try {
        const body=new FormData();
        for (const key of fields) body.set(key,form.draft[key]);
        if (form.file) {
          if (!crop.value.size) throw new Error('Aguarde a prévia da foto.');
          body.set('avatar',form.file);
          for (const [key,value] of Object.entries(crop.value)) body.set(key,value);
        }
        if (form.remove) body.set('remove_avatar','1');
        await props.request('usuarios/','POST',body);
        emit('updated',(await props.request('usuarios/')).profile);
        dismiss(); form.notice='Perfil atualizado.';
      } catch (error) { form.error=error.message; }
      finally { form.busy=false; }
    }
    onUnmounted(resetPhoto);
    return {form,dirty,edit,dismiss,selectPhoto,save,resetPhoto,avatarUrl,initials,imageStyle};
  },
  template:`
    <template v-if="profile?.username">
      <div class="profile-cover">
        <div class="avatar avatar-large"><img v-if="Number(profile.has_avatar)" :src="avatarUrl(profile)" alt=""><span v-else>{{initials(profile.full_name)}}</span></div>
        <div><h2>{{profile.full_name}}</h2><p class="muted">@{{profile.username}}</p></div>
        <button type="button" class="ghost inline-icon" @click="edit"><Pencil :size="16"/>Editar perfil</button>
      </div>
      <p v-if="form.notice" class="toast" role="status">{{form.notice}}</p>
      <div class="profile-details">
        <section class="card"><h2>Sobre mim</h2><p class="entry-body">{{profile.biography || 'Adicione uma biografia no seu perfil.'}}</p>
          <div class="activity-actions profile-links">
            <a v-if="profile.instagram" :href="profile.instagram" target="_blank" rel="noopener noreferrer" title="Abrir Instagram em nova aba"><Instagram :size="17"/>Instagram <ExternalLink :size="13"/></a>
            <a v-if="profile.linkedin" :href="profile.linkedin" target="_blank" rel="noopener noreferrer" title="Abrir LinkedIn em nova aba"><Linkedin :size="17"/>LinkedIn <ExternalLink :size="13"/></a>
            <a v-if="profile.website" :href="profile.website" target="_blank" rel="noopener noreferrer" title="Abrir site em nova aba"><Globe :size="17"/>Site <ExternalLink :size="13"/></a>
          </div>
        </section>
        <section class="card"><h2>Minha trajetória</h2><dl class="profile-facts">
          <div><dt>Nascimento</dt><dd>{{profile.birth_date.split('-').reverse().join('/')}} · {{profile.age}} anos</dd></div>
          <div><dt>No UPDAILY desde</dt><dd>{{profile.created_at.slice(0,10).split('-').reverse().join('/')}}</dd></div>
          <div><dt>Registros no diário</dt><dd>{{profile.counts.entries}}</dd></div><div><dt>Hábitos acompanhados</dt><dd>{{profile.counts.habits}}</dd></div>
          <div><dt>Metas concluídas</dt><dd>{{profile.counts.goals}}</dd></div><div><dt>Pequenas vitórias</dt><dd>{{profile.counts.achievements}}</dd></div>
        </dl></section>
      </div>
      <WorkspaceDialog v-if="form.open" title="Editar perfil" description="Escolha como suas informações aparecem no seu espaço privado." :busy="form.busy" :dirty="dirty" wide @dismiss="dismiss">
        <template #default="{dismiss: cancel}">
        <form class="editor" @submit.prevent="save">
          <div class="photo-editor">
            <div v-if="form.src" class="crop-preview"><img :src="form.src" :style="imageStyle" alt="Prévia circular do recorte" @load="form.width=$event.target.naturalWidth; form.height=$event.target.naturalHeight"></div>
            <div v-else class="avatar avatar-large"><img v-if="Number(profile.has_avatar) && !form.remove" :src="avatarUrl(profile)" alt=""><span v-else>{{initials(form.draft.full_name)}}</span></div>
            <div class="editor"><label>Foto de perfil<input type="file" accept="image/jpeg,image/png,image/webp" @change="selectPhoto"></label>
              <button v-if="form.src || (Number(profile.has_avatar) && !form.remove)" type="button" class="ghost" @click="resetPhoto(); form.remove=true">Remover foto</button>
              <template v-if="form.src"><label>Zoom<input type="range" min="1" max="3" step=".05" v-model.number="form.zoom"></label><label>Enquadramento horizontal<input type="range" min="0" max="100" v-model.number="form.x"></label><label>Enquadramento vertical<input type="range" min="0" max="100" v-model.number="form.y"></label></template>
            </div>
          </div>
          <div class="two"><label>Nome completo<input required minlength="3" maxlength="120" v-model="form.draft.full_name"></label><label>Nome de usuário<input required minlength="3" maxlength="40" v-model="form.draft.username"></label></div>
          <label>Data de nascimento<input type="date" required v-model="form.draft.birth_date"></label>
          <label>Biografia<textarea maxlength="1000" v-model="form.draft.biography"></textarea></label>
          <label>Instagram<input maxlength="512" placeholder="@usuario ou URL HTTPS" v-model="form.draft.instagram"></label>
          <div class="two"><label>LinkedIn<input type="url" pattern="https://.+" maxlength="512" v-model="form.draft.linkedin"></label><label>Site pessoal<input type="url" pattern="https://.+" maxlength="512" v-model="form.draft.website"></label></div>
          <p v-if="form.error" class="error" role="alert">{{form.error}}</p>
          <div class="activity-actions"><button :disabled="form.busy">{{form.busy?'Salvando…':'Salvar alterações'}}</button><button type="button" class="ghost" :disabled="form.busy" @click="cancel">Cancelar</button></div>
        </form>
        </template>
      </WorkspaceDialog>
    </template>`,
};

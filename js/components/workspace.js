import { ref, onMounted, onUnmounted } from 'vue';
import { UserRound, Settings, LogOut, ChevronDown, X, LayoutDashboard, BookOpen, CalendarDays, Repeat2, Target, ChartNoAxesCombined } from 'lucide-vue-next';

export const navigation = [
  ['dashboard','dashboard.php','Meu espaço',LayoutDashboard],
  ['diary','diario.php','Diário',BookOpen],
  ['calendar','calendario.php','Calendário',CalendarDays],
  ['habits','habitos.php','Hábitos',Repeat2],
  ['goals','metas.php','Metas',Target],
  ['evolution','evolucao.php','Evolução',ChartNoAxesCombined],
];
export const avatarUrl = profile => 'api/usuarios/?action=avatar&v='+encodeURIComponent(profile.updated_at ?? '');
const nameParts = name => name?.trim().split(/\s+/) ?? [];
export const initials = name => name?.trim().split(/\s+/).filter(Boolean).filter((_,i,a)=>i===0 || i===a.length-1).map(word=>word[0]).join('').toUpperCase() || 'U';

export const UserMenu = {
  components:{UserRound,Settings,LogOut,ChevronDown},
  props:['profile'],
  emits:['logout'],
  setup() {
    const open=ref(false), root=ref(null), trigger=ref(null);
    const closeOutside=event=>{if (!root.value?.contains(event.target)) open.value=false;};
    function close() { open.value=false; trigger.value?.focus(); }
    onMounted(()=>document.addEventListener('pointerdown',closeOutside));
    onUnmounted(()=>document.removeEventListener('pointerdown',closeOutside));
    return {open,root,trigger,close,avatarUrl,initials,nameParts};
  },
  template:`
    <div ref="root" class="user-menu" @keydown.esc.stop="close" @focusout="open = $event.relatedTarget && root.contains($event.relatedTarget) ? open : false">
      <button ref="trigger" class="user-trigger" type="button" aria-label="Menu do usuário" :aria-expanded="open" aria-controls="user-options" @click="open=!open">
        <span class="avatar"><img v-if="Number(profile?.has_avatar)" :src="avatarUrl(profile)" alt=""><span v-else>{{initials(profile?.full_name)}}</span></span>
        <span class="user-name" :title="profile?.full_name"><span>{{nameParts(profile?.full_name)[0] || 'Minha conta'}}</span><span>{{nameParts(profile?.full_name).slice(1).join(' ')}}</span></span>
        <ChevronDown :size="16" />
      </button>
      <Transition name="activity"><div v-if="open" id="user-options" class="user-dropdown">
        <a href="perfil.php"><UserRound :size="17"/>Perfil</a>
        <a href="configuracoes.php"><Settings :size="17"/>Configurações</a>
        <button type="button" class="danger-text" @click="open=false; $emit('logout')"><LogOut :size="17"/>Sair</button>
      </div></Transition>
    </div>`,
};

export const WorkspaceDialog = {
  components:{X},
  props:{title:String,description:String,busy:Boolean,wide:Boolean,dirty:Boolean},
  emits:['dismiss'],
  setup(props,{emit}) {
    const dialog=ref(null), discard=ref(false);
    let previous;
    onMounted(()=>{
      previous=document.activeElement;
      dialog.value.showModal();
    });
    onUnmounted(()=>previous?.focus());
    function dismiss() {
      if (props.busy) return;
      if (props.dirty) { discard.value=true; return; }
      emit('dismiss');
    }
    return {dialog,discard,dismiss};
  },
  template:`
    <dialog ref="dialog" class="workspace-dialog" :class="{'dialog-wide':wide}" :aria-label="title" @cancel.prevent="dismiss" @click.self="dismiss">
      <div class="dialog-inner">
        <header class="dialog-header"><div><h2>{{title}}</h2><p v-if="description" class="muted">{{description}}</p></div><button type="button" class="ghost icon-button" aria-label="Fechar" :disabled="busy" @click="dismiss"><X :size="20"/></button></header>
        <div v-if="discard" class="discard-warning" role="alert"><p>Descartar as alterações desta edição?</p><div class="activity-actions"><button type="button" class="ghost" @click="discard=false">Continuar editando</button><button type="button" class="danger-button" @click="$emit('dismiss')">Descartar</button></div></div>
        <slot :dismiss="dismiss"></slot>
      </div>
    </dialog>`,
};

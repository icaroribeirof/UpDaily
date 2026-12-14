import { createApp, onMounted, ref } from 'vue';
import { mountActivity } from '../pages/activity.js';

const page = document.querySelector('#app').dataset.page;
if (!['login','register'].includes(page)) {
  mountActivity(page);
} else {
  createApp({
    setup() {
      const error = ref(''), busy = ref(true);
      const loginForm = ref({username:'',password:''});
      const registerForm = ref({full_name:'',username:'',sex:'undisclosed',birth_date:'',password:'',password_confirmation:''});
      let csrf;
      onMounted(async () => {
        try {
          const response = await fetch('api/auth/?action=session',{cache:'no-store'});
          const result = await response.json();
          if (!result.success || !result.data.csrf) throw new Error();
          csrf = result.data.csrf;
          busy.value = false;
        } catch {
          error.value = 'Não foi possível iniciar a sessão. Recarregue a página.';
        }
      });
      async function login(register=false) {
        if (busy.value) return;
        busy.value = true;
        error.value = '';
        try {
          const response = await fetch('api/auth/?action='+(register?'register':'login'), {
            method:'POST',
            headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},
            body:JSON.stringify(register?registerForm.value:loginForm.value),
          });
          const result = await response.json();
          if (!result.success) throw new Error(result.error.message);
          location.assign(result.data.redirect);
        } catch (exception) {
          error.value = exception instanceof SyntaxError ? 'Resposta inválida do servidor.' : exception.message;
          busy.value = false;
        }
      }
      return {page,error,busy,loginForm,registerForm,login};
    },
    template:`
<main v-if="page==='login'||page==='register'" class="auth"><p class="eyebrow">UPDAILY</p><h1>{{page==='login'?'Que bom ter você de volta.':'Seu espaço começa aqui.'}}</h1><p class="muted">Privado, seu e no seu ritmo.</p><form v-if="page==='login'" @submit.prevent="login()"><label class="field">Usuário<input v-model="loginForm.username" required></label><label class="field">Senha<input v-model="loginForm.password" type="password" required></label><button :disabled="busy">Entrar</button><p class="error">{{error}}</p><p>Não tem conta? <a href="cadastro.php">Criar agora</a></p></form><form v-else @submit.prevent="login(true)"><label class="field">Nome completo<input v-model="registerForm.full_name" required></label><label class="field">Nome de usuário<input v-model="registerForm.username" required></label><label class="field">Sexo<select v-model="registerForm.sex"><option value="male">Masculino</option><option value="female">Feminino</option><option value="undisclosed">Prefiro não informar</option></select></label><label class="field">Nascimento<input v-model="registerForm.birth_date" type="date" required></label><label class="field">Senha<input v-model="registerForm.password" type="password" required></label><label class="field">Confirmar senha<input v-model="registerForm.password_confirmation" type="password" required></label><button :disabled="busy">Criar meu espaço</button><p class="error">{{error}}</p></form></main>`,
  }).mount('#app');
}

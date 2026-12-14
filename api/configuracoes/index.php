<?php
require_once dirname(__DIR__).'/config/bootstrap.php';
$uid=requireAuth();$method=$_SERVER['REQUEST_METHOD'];$action=$_GET['action']??'';if($method!=='GET')csrf();
if($action==='preferences'&&$method==='GET'){$s=db()->prepare('SELECT theme_mode,palette,accent_color FROM user_preferences WHERE user_id=?');$s->execute([$uid]);ok(['preferences'=>$s->fetch()]);}
if($action==='preferences'&&$method==='PUT'){$d=input();$mode=in_array($d['theme_mode']??'', ['light','dark','system'],true)?$d['theme_mode']:'system';$color=$d['accent_color']??'#5D7185';if(!preg_match('/^#[0-9A-Fa-f]{6}$/',$color))fail('VALIDATION','Escolha uma cor válida.',422);db()->prepare('UPDATE user_preferences SET theme_mode=?,palette=?,accent_color=? WHERE user_id=?')->execute([$mode,clean($d['palette']??'custom',32),strtoupper($color),$uid]);ok(['saved'=>true]);}
if($action==='password'&&$method==='PUT'){$d=input();$s=db()->prepare('SELECT password_hash FROM users WHERE id=?');$s->execute([$uid]);if(!password_verify($d['current_password']??'',(string)$s->fetchColumn()))fail('INVALID_PASSWORD','A senha atual não confere.',422);$pass=$d['new_password']??'';if(strlen($pass)<10||!preg_match('/[A-Za-z]/',$pass)||!preg_match('/\d/',$pass))fail('VALIDATION','A nova senha precisa ter ao menos 10 caracteres, letras e números.',422);if($pass!==($d['password_confirmation']??''))fail('VALIDATION','A confirmação de senha não confere.',422);db()->prepare('UPDATE users SET password_hash=? WHERE id=?')->execute([password_hash($pass,PASSWORD_DEFAULT),$uid]);ok(['saved'=>true]);}
if ($action==='export' && $method==='GET') {
    header('Cache-Control: private, no-store');
    $tables=['diary_entries','mood_checkins','habits','goals','achievements','time_capsules','life_events'];
    $out=[];
    foreach ($tables as $table) {
        $query=db()->prepare("SELECT * FROM $table WHERE user_id=?");
        $query->execute([$uid]);
        $out[$table]=$query->fetchAll();
    }
    $query=db()->prepare('SELECT u.full_name,u.username,u.birth_date,u.created_at,p.biography,p.instagram,p.linkedin,p.website,p.avatar,p.updated_at FROM users u LEFT JOIN user_profiles p ON p.user_id=u.id WHERE u.id=?');
    $query->execute([$uid]);
    $profile=$query->fetch();
    if ($profile) {
        $profile['avatar']=$profile['avatar'] ? 'data:image/jpeg;base64,'.base64_encode($profile['avatar']) : null;
    }
    ok(['exported_at'=>gmdate('c'),'profile'=>$profile,'data'=>$out]);
}
if($action==='account'&&$method==='DELETE'){$d=input();$s=db()->prepare('SELECT password_hash FROM users WHERE id=?');$s->execute([$uid]);if(!password_verify($d['password']??'',(string)$s->fetchColumn()))fail('INVALID_PASSWORD','Digite sua senha para confirmar.',422);db()->prepare('DELETE FROM users WHERE id=?')->execute([$uid]);$_SESSION=[];session_destroy();ok(['deleted'=>true]);}fail('NOT_FOUND','Ação não encontrada.',404);

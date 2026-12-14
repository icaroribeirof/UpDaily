<?php
declare(strict_types=1);
function env(string $key, ?string $default=null): ?string { static $data=null; if($data===null){$data=[];$file=dirname(__DIR__,2).'/.env';if(is_file($file))foreach(file($file,FILE_IGNORE_NEW_LINES|FILE_SKIP_EMPTY_LINES) as $line){if(str_starts_with(trim($line),'#')||!str_contains($line,'='))continue;[$k,$v]=explode('=',$line,2);$data[trim($k)]=trim($v," \t\"'");}}return $data[$key]??getenv($key)?:$default; }
function db(): PDO { static $pdo=null;if($pdo)return $pdo;$pdo=new PDO('mysql:host='.env('UPDAILY_DB_HOST','127.0.0.1').';port='.env('UPDAILY_DB_PORT','3306').';dbname='.env('UPDAILY_DB_NAME','updaily').';charset=utf8mb4',env('UPDAILY_DB_USER','root'),env('UPDAILY_DB_PASS',''),[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION,PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);return $pdo; }
function startSession():void{if(session_status()===PHP_SESSION_NONE){session_name('updaily_session');session_set_cookie_params(['lifetime'=>(int)env('UPDAILY_SESSION_LIFETIME','1209600'),'path'=>'/','httponly'=>true,'secure'=>isset($_SERVER['HTTPS'])&&$_SERVER['HTTPS']!=='off','samesite'=>'Lax']);session_start();}}
function userId():?int{startSession();return isset($_SESSION['user_id'])?(int)$_SESSION['user_id']:null;}
function json(int $status,array $data=[]):never{http_response_code($status);header('Content-Type: application/json; charset=utf-8');echo json_encode($data,JSON_UNESCAPED_UNICODE);exit;}
function ok(array $data=[],array $meta=[]):never{json(200,['success'=>true,'data'=>$data,'meta'=>$meta]);}
function fail(string $code,string $message,int $status=400,array $fields=[]):never{json($status,['success'=>false,'error'=>['code'=>$code,'message'=>$message,'fields'=>$fields]]);}
function input():array{$raw=file_get_contents('php://input');$data=json_decode($raw?:'{}',true);return is_array($data)?$data:[];}
function requireAuth():int{$id=userId();if(!$id)fail('UNAUTHENTICATED','Faça login para continuar.',401);return $id;}
function csrf():void {
    if (!in_array($_SERVER['REQUEST_METHOD'],['POST','PUT','PATCH','DELETE'],true)) return;
    startSession();
    $token = $_SESSION['csrf'] ?? '';
    if ($token === '' || !hash_equals($token,$_SERVER['HTTP_X_CSRF_TOKEN'] ?? '')) {
        fail('INVALID_CSRF','Sua sessão expirou. Atualize a página.',419);
    }
}
function clean(string $value,int $max=5000):string{return trim(mb_substr(strip_tags($value),0,$max));}

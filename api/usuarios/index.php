<?php
declare(strict_types=1);
require_once dirname(__DIR__).'/config/bootstrap.php';

header('Cache-Control: private, no-store');
$id = requireAuth();
$method = $_SERVER['REQUEST_METHOD'];
if ($method !== 'GET') csrf();

function profileQuery(string $sql, array $params): PDOStatement {
    $query = db()->prepare($sql);
    $query->execute($params);
    return $query;
}

function profileText(array $data, string $key, int $limit): string {
    $value = $data[$key] ?? '';
    if (!is_string($value) || mb_strlen($value) > $limit) fail('VALIDATION', 'Revise o campo '.$key.'.', 422);
    return trim($value);
}

function profileLink(string $value, string $network): ?string {
    if ($value === '') return null;
    if ($network === 'instagram' && preg_match('/^@?([A-Za-z0-9._]{1,30})$/D', $value, $parts)) {
        return 'https://www.instagram.com/'.$parts[1].'/';
    }
    $url = filter_var($value, FILTER_VALIDATE_URL);
    $parts = $url ? parse_url($url) : [];
    $host = strtolower($parts['host'] ?? '');
    $valid = strtolower($parts['scheme'] ?? '') === 'https' && $host !== '' && !isset($parts['user']) && !isset($parts['pass']);
    if ($network === 'instagram') $valid = $valid && in_array($host,['instagram.com','www.instagram.com'],true) && preg_match('~^/[A-Za-z0-9._]{1,30}/?$~D',$parts['path'] ?? '');
    if ($network === 'linkedin') $valid = $valid && preg_match('/^(?:[a-z]{2,3}\.)?linkedin\.com$/D',$host) && preg_match('~^/in/[^/]+/?$~D',$parts['path'] ?? '');
    if (!$valid) fail('VALIDATION', 'Informe um endereço HTTPS válido para '.$network.'.',422);
    return $url;
}

function profileAvatar(array $data): ?string {
    $file = $_FILES['avatar'] ?? null;
    if (!$file || $file['error'] === UPLOAD_ERR_NO_FILE) return null;
    if ($file['error'] !== UPLOAD_ERR_OK || $file['size'] > 5242880 || !is_uploaded_file($file['tmp_name'])) {
        fail('IMAGE','Envie uma imagem de até 5 MB.',422);
    }
    $info = @getimagesize($file['tmp_name']);
    if (!$info || !in_array($info[2],[IMAGETYPE_JPEG,IMAGETYPE_PNG,IMAGETYPE_WEBP],true)
        || $info[0]*$info[1] > 16000000) fail('IMAGE','Use JPEG, PNG ou WebP com até 16 megapixels.',422);
    $crop = [];
    foreach (['x','y','size'] as $key) {
        $crop[$key] = filter_var($data[$key] ?? null,FILTER_VALIDATE_INT);
        if ($crop[$key] === false || $crop[$key] < 0) fail('IMAGE','Recorte inválido.',422);
    }
    ['x'=>$x,'y'=>$y,'size'=>$size] = $crop;
    if (!$size || $x+$size>$info[0] || $y+$size>$info[1]) fail('IMAGE','Recorte fora da imagem.',422);
    $source = @imagecreatefromstring(file_get_contents($file['tmp_name']));
    if (!$source) fail('IMAGE','Não foi possível ler a imagem.',422);
    $avatar = imagecreatetruecolor(320,320);
    imagefill($avatar,0,0,imagecolorallocate($avatar,238,239,230));
    imagecopyresampled($avatar,$source,0,0,$x,$y,320,320,$size,$size);
    ob_start();
    $saved = imagejpeg($avatar,null,86);
    $bytes = ob_get_clean();
    if (!$saved || !$bytes) fail('IMAGE','Não foi possível processar a foto.',422);
    return $bytes;
}

try {
    if ($method === 'GET' && ($_GET['action'] ?? '') === 'avatar') {
        $photo = profileQuery('SELECT avatar FROM user_profiles WHERE user_id=?',[$id])->fetchColumn();
        if (!$photo) fail('NOT_FOUND','Foto não encontrada.',404);
        header('Content-Type: image/jpeg');
        header('X-Content-Type-Options: nosniff');
        echo $photo;
        exit;
    }
    if ($method === 'GET') {
        $profile = profileQuery('SELECT u.full_name,u.username,u.birth_date,u.created_at,p.biography,p.instagram,p.linkedin,p.website,p.avatar IS NOT NULL AS has_avatar,p.updated_at FROM users u LEFT JOIN user_profiles p ON p.user_id=u.id WHERE u.id=?',[$id])->fetch();
        if (!$profile) fail('NOT_FOUND','Perfil não encontrado.',404);
        $profile['age'] = (new DateTimeImmutable($profile['birth_date']))->diff(new DateTimeImmutable('today'))->y;
        if (($_GET['action'] ?? '') === 'summary') ok(['profile'=>array_intersect_key($profile,array_flip(['full_name','has_avatar','updated_at']))]);
        $profile['counts'] = profileQuery("SELECT
          (SELECT COUNT(*) FROM diary_entries WHERE user_id=? AND is_draft=0) entries,
          (SELECT COUNT(*) FROM habits WHERE user_id=?) habits,
          (SELECT COUNT(*) FROM goals WHERE user_id=? AND status='completed') goals,
          (SELECT COUNT(*) FROM achievements WHERE user_id=?) achievements",[$id,$id,$id,$id])->fetch();
        ok(['profile'=>$profile]);
    }
    if ($method === 'POST') {
        $name = profileText($_POST,'full_name',120);
        $username = strtolower(profileText($_POST,'username',40));
        $birth = profileText($_POST,'birth_date',10);
        if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/D',$birth,$date) || (int)$date[1]<1000 || !checkdate((int)$date[2],(int)$date[3],(int)$date[1]) || $birth>date('Y-m-d')) fail('VALIDATION','Informe uma data de nascimento válida.',422);
        if (mb_strlen($name)<3 || !preg_match('/^[a-z0-9._-]{3,40}$/D',$username)) fail('VALIDATION','Revise o nome e o nome de usuário.',422);
        $bio = profileText($_POST,'biography',1000);
        $links = [];
        foreach (['instagram','linkedin','website'] as $network) $links[] = profileLink(profileText($_POST,$network,512),$network);
        $photo = profileAvatar($_POST);
        $replace = $photo !== null || ($_POST['remove_avatar'] ?? '') === '1';
        db()->beginTransaction();
        profileQuery('UPDATE users SET full_name=?,username=?,birth_date=? WHERE id=?',[$name,$username,$birth,$id]);
        profileQuery('INSERT INTO user_profiles (user_id,biography,instagram,linkedin,website,avatar) VALUES (?,?,?,?,?,?) ON DUPLICATE KEY UPDATE biography=?,instagram=?,linkedin=?,website=?,avatar=IF(?,?,avatar),updated_at=CURRENT_TIMESTAMP(6)',[$id,$bio,...$links,$photo,$bio,...$links,(int)$replace,$photo]);
        db()->commit();
        ok(['saved'=>true]);
    }
} catch (PDOException $error) {
    if (db()->inTransaction()) db()->rollBack();
    if (($error->errorInfo[1] ?? null) === 1062) fail('DUPLICATE','Esse nome de usuário já está em uso.',409);
    error_log('UPDAILY profile database error: '.$error->getCode());
    fail('DATABASE','Não foi possível acessar o perfil.',500);
}
fail('METHOD','Método indisponível.',405);

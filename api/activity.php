<?php

function activityQuery(string $sql, array $params): PDOStatement {
    $statement = db()->prepare($sql);
    $statement->execute($params);
    return $statement;
}

function activityDate(mixed $value): string {
    if (is_string($value) && preg_match('/^([1-9][0-9]{3})-(\d{2})-(\d{2})$/D', $value, $parts)
        && checkdate((int)$parts[2], (int)$parts[3], (int)$parts[1])) {
        return $value;
    }
    fail('VALIDATION', 'Informe uma data válida.', 422);
}

function activityNumber(mixed $value, int $min, int $max): int {
    $number = is_scalar($value) ? filter_var($value, FILTER_VALIDATE_INT) : false;
    if ($number === false || $number < $min || $number > $max) {
        fail('VALIDATION', "Informe um número entre $min e $max.", 422);
    }
    return $number;
}

function activityQuantity(mixed $value, int $max, bool $allowZero = false): string {
    $decimal = is_string($value) || is_int($value) || is_float($value)
        ? str_replace(',', '.', trim((string)$value))
        : '';
    if (is_float($value) && str_contains(strtolower($decimal), 'e') && $value > 0 && $value < 1) {
        $fixed = sprintf('%.6F', $value);
        if ((float)$fixed === $value) $decimal = $fixed;
    }
    if (!preg_match('/^[0-9]+(?:\.[0-9]{1,6})?$/D', $decimal)) {
        fail('VALIDATION', 'Informe uma quantidade com até seis casas decimais.', 422);
    }
    if ((float)$decimal > $max || (!$allowZero && (float)$decimal === 0.0)) {
        fail('VALIDATION', $allowZero ? "Informe uma quantidade de 0 a $max." : "Informe uma quantidade maior que zero e de até $max.", 422);
    }
    return $decimal;
}

const NUMERIC_GOAL_MAX = 9999999999;

function numericGoalQuantity(mixed $value, bool $allowZero = false): string {
    if (is_string($value) && preg_match('/^[1-9][0-9]{0,2}(?:\.[0-9]{3})+,[0-9]{1,6}$/D', trim($value))) {
        $value = str_replace('.', '', trim($value));
    }
    return activityQuantity($value, NUMERIC_GOAL_MAX, $allowZero);
}

function numericGoalUnits(string $decimal): int {
    [$whole,$fraction] = array_pad(explode('.', $decimal, 2),2,'');
    return (int)$whole * 1000000 + (int)str_pad($fraction,6,'0');
}

function numericGoalProgress(string $amount, string $target): int {
    return min(100, intdiv(numericGoalUnits($amount) * 100, numericGoalUnits($target)));
}

function activityText(mixed $value, int $limit): string {
    if (!is_string($value) || mb_strlen($value) > $limit) {
        fail('VALIDATION', "Revise o texto (limite de $limit caracteres).", 422);
    }
    return trim($value);
}

$today = (new DateTimeImmutable('today', new DateTimeZone('America/Sao_Paulo')))->format('Y-m-d');
$moodSlugs = "'very_happy','happy','neutral','sad','very_sad'";
$currencies = ['BRL','USD','EUR','GBP','CAD','AUD','CHF','ARS','MXN','JPY'];

function goalAmount(mixed $value, string $type, ?string $currency): int {
    $precision = $type === 'financial' && $currency !== 'JPY' ? 2 : 0;
    $pattern = $precision ? '/^[0-9]{1,10}(?:\.[0-9]{1,2})?$/D' : '/^[0-9]{1,10}$/D';
    if ((!is_string($value) && !is_int($value) && !is_float($value)) || !preg_match($pattern,(string)$value)) {
        fail('VALIDATION',$precision ? 'Informe um valor com até duas casas decimais.' : 'Informe um número inteiro válido.',422);
    }
    [$whole,$fraction] = array_pad(explode('.',(string)$value),2,'');
    return (int)$whole * 100 + (int)str_pad($fraction,2,'0');
}

function goalDecimal(int $units): string {
    return intdiv($units,100).'.'.str_pad((string)($units%100),2,'0',STR_PAD_LEFT);
}

try {
    if ($domain === 'insights' && $method === 'GET') {
        $first = activityDate($_GET['from'] ?? substr($today, 0, 8).'01');
        $last = activityDate($_GET['to'] ?? $today);
        if ($last < $first || (new DateTimeImmutable($first))->diff(new DateTimeImmutable($last))->days > 31) {
            fail('VALIDATION', 'Selecione um intervalo de até 32 dias.', 422);
        }
        $week = (new DateTimeImmutable($today))->modify('monday this week')->format('Y-m-d');
        $counts = activityQuery("SELECT
            (SELECT COUNT(*) FROM diary_entries WHERE user_id=? AND is_draft=0 AND entry_date BETWEEN ? AND ?) entries,
            (SELECT COUNT(*) FROM habit_completions c JOIN habits h ON h.id=c.habit_id WHERE h.user_id=? AND c.completed_on BETWEEN ? AND ?) completions,
            (SELECT COUNT(*) FROM goals WHERE user_id=? AND status='completed') goals_completed",
            [$uid,$week,$today,$uid,$week,$today,$uid])->fetch();
        ok(['counts'=>$counts,
            'diary'=>activityQuery('SELECT id,entry_date,title,note,is_draft FROM diary_entries WHERE user_id=? AND entry_date BETWEEN ? AND ? ORDER BY entry_date', [$uid,$first,$last])->fetchAll(),
            'moods'=>activityQuery('SELECT m.checkin_date,e.label,e.slug,e.color FROM mood_checkins m JOIN emotions e ON e.id=m.emotion_id WHERE m.user_id=? AND m.checkin_date BETWEEN ? AND ? ORDER BY m.checkin_date', [$uid,$first,$last])->fetchAll(),
            'habits'=>activityQuery('SELECT c.completed_on,c.quantity,h.name FROM habit_completions c JOIN habits h ON h.id=c.habit_id WHERE h.user_id=? AND c.completed_on BETWEEN ? AND ? ORDER BY c.completed_on', [$uid,$first,$last])->fetchAll(),
            'goals'=>activityQuery('SELECT c.checked_on,c.progress,c.amount,g.title,g.goal_type,g.currency FROM goal_checkins c JOIN goals g ON g.id=c.goal_id WHERE g.user_id=? AND c.checked_on BETWEEN ? AND ? ORDER BY c.checked_on', [$uid,$first,$last])->fetchAll()]);
    }

    if ($domain === 'diario') {
        $columns = 'SELECT d.*,e.label emotion_label FROM diary_entries d LEFT JOIN emotions e ON e.id=d.emotion_id';
        if ($method === 'GET') {
            if (isset($_GET['id'])) {
                $entry = activityQuery("$columns WHERE d.user_id=? AND d.id=?", [$uid,activityNumber($_GET['id'],1,PHP_INT_MAX)])->fetch();
                if (!$entry) fail('NOT_FOUND', 'Registro não encontrado.', 404);
                ok(['entry'=>$entry]);
            }
            $offset = (activityNumber($_GET['page'] ?? 1,1,1000000)-1)*20;
            $entries = activityQuery("$columns WHERE d.user_id=? ORDER BY d.entry_date DESC LIMIT 21 OFFSET $offset", [$uid])->fetchAll();
            ok(['entries'=>array_slice($entries,0,20),'more'=>count($entries)>20]);
        }
        if ($method === 'DELETE') {
            $deleted = activityQuery('DELETE FROM diary_entries WHERE user_id=? AND id=?', [$uid,activityNumber($_GET['id'] ?? null,1,PHP_INT_MAX)]);
            if (!$deleted->rowCount()) fail('NOT_FOUND', 'Registro não encontrado.', 404);
            ok(['deleted'=>true]);
        }
        if (in_array($method,['POST','PUT'],true)) {
            $date = activityDate($data['entry_date'] ?? $today);
            $body = activityText($data['body'] ?? '',50000);
            $emotion = ($data['emotion_id'] ?? '') === '' ? null : activityNumber($data['emotion_id'],1,255);
            if ($emotion !== null && !activityQuery('SELECT id FROM emotions WHERE id=?',[$emotion])->fetchColumn()) {
                fail('VALIDATION','Selecione uma emoção válida.',422);
            }
            $fields = [$date,activityText($data['title'] ?? '',180),$body,$emotion,
                activityNumber($data['intensity'] ?? 5,1,10),activityNumber($data['note'] ?? 5,1,10),
                activityText($data['gratitude'] ?? '',5000),activityText($data['learning'] ?? '',5000),(int)($body==='')];
            if ($method === 'PUT') {
                $id = activityNumber($_GET['id'] ?? null,1,PHP_INT_MAX);
                if (!activityQuery('SELECT id FROM diary_entries WHERE user_id=? AND id=?',[$uid,$id])->fetch()) fail('NOT_FOUND','Registro não encontrado.',404);
                activityQuery('UPDATE diary_entries SET entry_date=?,title=?,body=?,emotion_id=?,intensity=?,note=?,gratitude=?,learning=?,is_draft=? WHERE user_id=? AND id=?',[...$fields,$uid,$id]);
            } else {
                activityQuery('INSERT INTO diary_entries (entry_date,title,body,emotion_id,intensity,note,gratitude,learning,is_draft,user_id) VALUES (?,?,?,?,?,?,?,?,?,?)',[...$fields,$uid]);
                $id = db()->lastInsertId();
            }
            ok(['id'=>$id]);
        }
    }

    if ($domain === 'humor') {
        if ($method === 'GET') {
            $emotions = db()->query("SELECT * FROM emotions WHERE slug IN ($moodSlugs) ORDER BY FIELD(slug,$moodSlugs)")->fetchAll();
            $labels = ['very_happy'=>'Muito Feliz','happy'=>'Feliz','neutral'=>'Neutro','sad'=>'Triste','very_sad'=>'Muito Triste'];
            foreach ($emotions as &$emotion) $emotion['label'] = $labels[$emotion['slug']];
            unset($emotion);
            ok(['emotions'=>$emotions,
                'checkin'=>activityQuery('SELECT * FROM mood_checkins WHERE user_id=? AND checkin_date=?',[$uid,$today])->fetch()]);
        }
        if ($method === 'POST') {
            $emotion = activityNumber($data['emotion_id'] ?? null,1,255);
            if (!activityQuery("SELECT id FROM emotions WHERE id=? AND slug IN ($moodSlugs)",[$emotion])->fetchColumn()) fail('VALIDATION','Escolha um nível de humor.',422);
            $values = [$emotion,activityNumber($data['intensity'] ?? null,1,10),activityNumber($data['energy'] ?? null,1,10),
                activityNumber($data['stress'] ?? null,1,10),activityNumber($data['sleep_quality'] ?? null,1,10),activityText($data['context'] ?? '',5000)];
            activityQuery('INSERT INTO mood_checkins (user_id,checkin_date,emotion_id,intensity,energy,stress,sleep_quality,context) VALUES (?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE emotion_id=?,intensity=?,energy=?,stress=?,sleep_quality=?,context=?',[$uid,$today,...$values,...$values]);
            ok(['saved'=>true]);
        }
    }

    if (in_array($domain,['habitos','metas'],true)) {
        $habit = $domain === 'habitos';
        $table = $habit ? 'habits' : 'goals';
        if ($habit && $method === 'DELETE' && $action === '') {
            $id = activityNumber($_GET['id'] ?? null,1,PHP_INT_MAX);
            db()->beginTransaction();
            if (!activityQuery('SELECT id FROM habits WHERE id=? AND user_id=? FOR UPDATE',[$id,$uid])->fetch()) {
                db()->rollBack();
                fail('NOT_FOUND','Hábito não encontrado.',404);
            }
            // Legacy imports may lack foreign keys.
            activityQuery('DELETE FROM habit_completions WHERE habit_id=?',[$id]);
            activityQuery('DELETE FROM habit_goal_links WHERE habit_id=?',[$id]);
            activityQuery('DELETE FROM habits WHERE id=? AND user_id=?',[$id,$uid]);
            db()->commit();
            ok(['deleted'=>true]);
        }
        if (!$habit && $method === 'DELETE' && $action === '') {
            $id = activityNumber($_GET['id'] ?? null,1,PHP_INT_MAX);
            db()->beginTransaction();
            if (!activityQuery('SELECT id FROM goals WHERE id=? AND user_id=? FOR UPDATE',[$id,$uid])->fetch()) {
                db()->rollBack();
                fail('NOT_FOUND','Meta não encontrada.',404);
            }
            // Legacy MyISAM imports may lack cascades on these two tables.
            activityQuery('DELETE FROM habit_goal_links WHERE goal_id=?',[$id]);
            activityQuery('DELETE FROM goal_milestones WHERE goal_id=?',[$id]);
            activityQuery('DELETE FROM goals WHERE id=? AND user_id=?',[$id,$uid]);
            db()->commit();
            ok(['deleted'=>true]);
        }
        if ($method === 'GET') {
            $items = activityQuery("SELECT * FROM $table WHERE user_id=? ORDER BY id DESC",[$uid])->fetchAll();
            $history = $habit
                ? activityQuery('SELECT c.* FROM habit_completions c JOIN habits h ON h.id=c.habit_id WHERE h.user_id=? ORDER BY completed_on DESC',[$uid])
                : activityQuery('SELECT c.* FROM goal_checkins c JOIN goals g ON g.id=c.goal_id WHERE g.user_id=? ORDER BY checked_on DESC',[$uid]);
            ok(['items'=>$items,'history'=>$history->fetchAll(),'today'=>$today,'currencies'=>$currencies]);
        }
        if ($method === 'POST' && $action === 'checkin') {
            $id = activityNumber($data['id'] ?? null,1,PHP_INT_MAX);
            if ($habit) {
                $date = array_key_exists('date', $data) ? activityDate($data['date']) : $today;
                if ($date > $today) fail('VALIDATION','Selecione uma data até hoje.',422);
                $amount = activityQuantity($data['amount'] ?? null,99,$date === $today);
            }
            db()->beginTransaction();
            $item = activityQuery("SELECT * FROM $table WHERE id=? AND user_id=? FOR UPDATE",[$id,$uid])->fetch();
            if (!$item || ($habit && $item['is_archived'])) {
                db()->rollBack();
                fail('NOT_FOUND','Item não encontrado.',404);
            }
            if ($habit) {
                if ($today < $item['start_date']) {
                    db()->rollBack();
                    fail('VALIDATION','Este hábito ainda não começou.',422);
                }
                if ($date !== $today) {
                    if (!activityQuery('SELECT habit_id FROM habit_completions WHERE habit_id=? AND completed_on=?',[$id,$date])->fetch()) {
                        db()->rollBack();
                        fail('NOT_FOUND','Check-in não encontrado.',404);
                    }
                    activityQuery('UPDATE habit_completions SET quantity=? WHERE habit_id=? AND completed_on=?',[$amount,$id,$date]);
                } elseif ((float)$amount === 0.0) {
                    activityQuery('DELETE FROM habit_completions WHERE habit_id=? AND completed_on=?',[$id,$date]);
                } else {
                    activityQuery('INSERT INTO habit_completions (habit_id,completed_on,quantity) VALUES (?,?,?) ON DUPLICATE KEY UPDATE quantity=?',[$id,$date,$amount,$amount]);
                }
            } elseif ($item['goal_type'] === 'numeric') {
                $date = array_key_exists('date', $data) ? activityDate($data['date']) : $today;
                if ($date > $today) {
                    db()->rollBack();
                    fail('VALIDATION','Selecione uma data até hoje.',422);
                }
                $value = numericGoalQuantity($data['amount'] ?? null,true);
                $percent = numericGoalProgress($value,$item['target_amount']);
                if ($date !== $today) {
                    $latest = activityQuery('SELECT MAX(checked_on) FROM goal_checkins WHERE goal_id=?',[$id])->fetchColumn();
                    if (!activityQuery('SELECT goal_id FROM goal_checkins WHERE goal_id=? AND checked_on=?',[$id,$date])->fetch()) {
                        db()->rollBack();
                        fail('NOT_FOUND','Check-in não encontrado.',404);
                    }
                    activityQuery('UPDATE goal_checkins SET progress=?,amount=? WHERE goal_id=? AND checked_on=?',[$percent,$value,$id,$date]);
                } else {
                    $latest = $today;
                    activityQuery('INSERT INTO goal_checkins (goal_id,checked_on,progress,amount) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE progress=?,amount=?',[$id,$date,$percent,$value,$percent,$value]);
                }
                if ($date === $latest) {
                    activityQuery('UPDATE goals SET progress=?,status=?,current_amount=? WHERE id=? AND user_id=?',[$percent,$percent === 100 ? 'completed' : 'active',$value,$id,$uid]);
                }
            } else {
                $value = null;
                if ($item['goal_type'] === 'percentage') {
                    $percent = activityNumber($data['amount'] ?? null,0,100);
                } else {
                    $units = goalAmount($data['amount'] ?? null,$item['goal_type'],$item['currency']);
                    $target = goalAmount(rtrim(rtrim($item['target_amount'],'0'),'.'),$item['goal_type'],$item['currency']);
                    $value = goalDecimal($units);
                    $percent = min(100,intdiv($units*100,$target));
                }
                activityQuery('INSERT INTO goal_checkins (goal_id,checked_on,progress,amount) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE progress=?,amount=?',[$id,$today,$percent,$value,$percent,$value]);
                activityQuery('UPDATE goals SET progress=?,status=?,current_amount=? WHERE id=? AND user_id=?',[$percent,$percent === 100 ? 'completed' : 'active',$value,$id,$uid]);
            }
            db()->commit();
            ok(['saved'=>true]);
        }
        if ($action === '' && in_array($method,['POST','PUT'],true)) {
            $name = activityText($data[$habit ? 'name' : 'title'] ?? '',$habit ? 100 : 140);
            if ($name === '') fail('VALIDATION','Informe um nome.',422);
            if ($habit) {
                $frequency = $data['frequency'] ?? 'daily';
                if (!in_array($frequency,['daily','weekly','annual'],true)) fail('VALIDATION','Frequência inválida.',422);
                $target = activityQuantity(array_key_exists('target_count', $data) ? $data['target_count'] : 1,1000000);
                if ($method === 'PUT') {
                    $id = activityNumber($_GET['id'] ?? null,1,PHP_INT_MAX);
                    if (!activityQuery('SELECT id FROM habits WHERE id=? AND user_id=?',[$id,$uid])->fetch()) fail('NOT_FOUND','Hábito não encontrado.',404);
                    activityQuery('UPDATE habits SET name=?,frequency=?,target_count=? WHERE id=? AND user_id=?',[$name,$frequency,$target,$id,$uid]);
                    ok(['id'=>$id]);
                }
                activityQuery('INSERT INTO habits (user_id,name,frequency,target_count,start_date) VALUES (?,?,?,?,?)',[$uid,$name,$frequency,$target,$today]);
            } else {
                $priority = $data['priority'] ?? 'medium';
                if (!in_array($priority,['low','medium','high'],true)) fail('VALIDATION','Prioridade inválida.',422);
                if ($method === 'PUT') {
                    $id = activityNumber($_GET['id'] ?? null,1,PHP_INT_MAX);
                    db()->beginTransaction();
                    $item = activityQuery('SELECT goal_type,target_amount,current_amount,status FROM goals WHERE id=? AND user_id=? FOR UPDATE',[$id,$uid])->fetch();
                    if (!$item) {
                        db()->rollBack();
                        fail('NOT_FOUND','Meta não encontrada.',404);
                    }
                    if ($item['goal_type'] === 'numeric' && array_key_exists('target_amount',$data)) {
                        $target = numericGoalQuantity($data['target_amount']);
                        $progress = numericGoalProgress($item['current_amount'] ?? '0',$target);
                        $status = match ($item['status']) {
                            'paused', 'cancelled' => $item['status'],
                            default => $progress === 100 ? 'completed' : 'active',
                        };
                        activityQuery('UPDATE goals SET title=?,priority=?,target_amount=?,progress=?,status=? WHERE id=? AND user_id=?',[$name,$priority,$target,$progress,$status,$id,$uid]);
                        if (numericGoalUnits($target) !== numericGoalUnits($item['target_amount'])) {
                            activityQuery('UPDATE goal_checkins SET progress=LEAST(100,(CAST(amount*1000000 AS UNSIGNED)*100) DIV CAST(? AS UNSIGNED)) WHERE goal_id=? AND amount IS NOT NULL',[numericGoalUnits($target),$id]);
                        }
                    } else {
                        activityQuery('UPDATE goals SET title=?,priority=? WHERE id=? AND user_id=?',[$name,$priority,$id,$uid]);
                    }
                    db()->commit();
                    ok(['id'=>$id]);
                }
                $type = $data['goal_type'] ?? 'percentage';
                if (!in_array($type,['percentage','numeric','financial'],true)) fail('VALIDATION','Tipo de meta inválido.',422);
                $currency = $type === 'financial' ? ($data['currency'] ?? null) : null;
                if ($type === 'financial' && !in_array($currency,$currencies,true)) fail('VALIDATION','Selecione uma moeda válida.',422);
                if ($type === 'numeric') {
                    $target = numericGoalQuantity($data['target_amount'] ?? null);
                    $initial = array_key_exists('initial_amount',$data) ? numericGoalQuantity($data['initial_amount'],true) : '0';
                    $progress = numericGoalProgress($initial,$target);
                    db()->beginTransaction();
                    activityQuery('INSERT INTO goals (user_id,title,priority,goal_type,target_amount,current_amount,progress,status) VALUES (?,?,?,?,?,?,?,?)',[$uid,$name,$priority,$type,$target,$initial,$progress,$progress === 100 ? 'completed' : 'active']);
                    $id = db()->lastInsertId();
                    if (numericGoalUnits($initial) > 0) {
                        activityQuery('INSERT INTO goal_checkins (goal_id,checked_on,progress,amount) VALUES (?,?,?,?)',[$id,$today,$progress,$initial]);
                    }
                    db()->commit();
                    ok(['id'=>$id]);
                }
                $target = null;
                if ($type !== 'percentage') {
                    $units = goalAmount($data['target_amount'] ?? null,$type,$currency);
                    if ($units === 0) fail('VALIDATION','O valor-alvo precisa ser maior que zero.',422);
                    $target = goalDecimal($units);
                }
                activityQuery('INSERT INTO goals (user_id,title,priority,goal_type,currency,target_amount,current_amount) VALUES (?,?,?,?,?,?,?)',[$uid,$name,$priority,$type,$currency,$target,$target === null ? null : '0.00']);
            }
            ok(['id'=>db()->lastInsertId()]);
        }
    }
} catch (PDOException $exception) {
    if (db()->inTransaction()) db()->rollBack();
    if ($domain === 'diario' && ($exception->errorInfo[1] ?? null) === 1062) {
        fail('DUPLICATE_DATE','Já existe um registro para esta data. Abra o registro existente para editá-lo.',409);
    }
    error_log('UPDAILY activity database error: '.$exception->getCode());
    fail('DATABASE','Não foi possível acessar os dados. Verifique a instalação e tente novamente.',500);
}

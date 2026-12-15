<?php
/**
 * 広告用ページ（/nfc/・/hassou/・/coolcare/・/optim-lp/）のお問い合わせの受け口。2026-12-08（/coolcare/ と /optim-lp/＝種別 optim は 2026-12-15 に追加）
 *
 * - メールは WordPress の wp_mail で送る（WP Mail SMTP の認証つき SMTP・送信元 toiawase@saiteki-net.jp）
 *   ＝ /contact-from/ と同じ送り方。宛先は toiawase@saiteki-net.jp、お客様には受付の控えを返す
 * - 社内あての送信が成功したときだけ 200 {ok:true} を返す。失敗したら PHP の mail() で同じ内容を送り直し、
 *   それも失敗したら 500 を返す（画面は電話・メールの案内を出す）。「送れていないのに成功」と見せない
 * - 記録（_log/）には個人情報を書かない（時刻・ページ・受付番号・送信結果だけ）
 */

header('Content-Type: application/json; charset=utf-8');
header('X-Robots-Tag: noindex, nofollow');
header('Cache-Control: no-store');

function lp_out($code, $arr) { http_response_code($code); echo json_encode($arr, JSON_UNESCAPED_UNICODE); exit; }

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') lp_out(405, ['ok' => false, 'error' => 'method']);

// 自社のページからの送信だけ受ける
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$okOrigins = ['https://saiteki-net.jp', 'https://www.saiteki-net.jp'];
if ($origin !== '' && !in_array($origin, $okOrigins, true)) lp_out(403, ['ok' => false, 'error' => 'origin']);

$LPS = [
  'nfc'    => ['label' => 'NFCタグ物販', 'subject' => 'NFCタグ物販'],
  'hassou' => ['label' => '単発配送',     'subject' => '単発配送'],
  'coolcare' => ['label' => 'クールケア（熱中症対策）', 'subject' => 'クールケア'],
  'optim'  => ['label' => 'OPT!M（モバイルオーダー）', 'subject' => 'OPT!M'],
];

$s = function ($k, $max = 200) {
  $v = isset($_POST[$k]) ? (string)$_POST[$k] : '';
  $v = str_replace(["\r\n", "\r"], "\n", $v);
  $v = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $v);
  return mb_substr(trim($v), 0, $max);
};

$lp = $s('lp', 20);
if (!isset($LPS[$lp])) lp_out(400, ['ok' => false, 'error' => 'lp']);

// 迷惑送信よけ: 見えない欄に入力がある／開いてすぐの送信は、受けたふりをして送らない
$started = (int)$s('started', 20);
$elapsedMs = $started > 0 ? (int)(microtime(true) * 1000) - $started : 0;
if ($s('website') !== '' || ($started > 0 && $elapsedMs < 3000)) lp_out(200, ['ok' => true, 'id' => 'x']);

$company = $s('company', 120);
$name    = $s('name', 80);
$email   = $s('email', 200);
$tel     = $s('tel', 30);
$message = $s('message', 4000);
$agree   = $s('agree', 5);

$errors = [];
if ($company === '') $errors[] = 'company';
if ($name === '') $errors[] = 'name';
if (!filter_var($email, FILTER_VALIDATE_EMAIL) || preg_match('/[\r\n]/', $email)) $errors[] = 'email';
if (!preg_match('/^[0-9０-９\-－ー()（）+＋ ]{10,20}$/u', $tel)) $errors[] = 'tel';
if ($agree !== '1') $errors[] = 'agree';
if ($errors) lp_out(422, ['ok' => false, 'error' => 'invalid', 'fields' => $errors]);

// ページごとの追加の項目
$extra = [];
if ($lp === 'nfc') {
  $types = isset($_POST['event_type']) && is_array($_POST['event_type']) ? $_POST['event_type'] : [];
  $allowed = ['展覧会・博覧会', 'ライブ・公演', 'コラボカフェ・ポップアップ', 'スタンプラリー', 'その他'];
  $types = array_values(array_intersect($allowed, array_map('strval', $types)));
  $extra['イベントの種類'] = $types ? implode('、', $types) : '（未選択）';
  $extra['開催時期'] = $s('period', 100) ?: '（未記入）';
} elseif ($lp === 'coolcare') {
  $pick = function ($key, $allowed) {
    $v = isset($_POST[$key]) && is_array($_POST[$key]) ? $_POST[$key] : [];
    $v = array_values(array_intersect($allowed, array_map('strval', $v)));
    return $v ? implode('、', $v) : '（未選択）';
  };
  $extra['イベントの種類'] = $pick('event_type', ['野外フェス・音楽イベント', 'スポーツ大会・競技会', '地域の祭り・マルシェ', '企業・学校の屋外行事', 'その他']);
  $extra['関心のある内容'] = $pick('interest', ['アイスバッグ販売とアイスチャージサービス', 'クールポンチョ', 'クールテント', 'スタッフ向けの暑さ対策', 'まだ決めていない']);
  $extra['開催時期'] = $s('period', 100) ?: '（未記入）';
  $extra['来場者数の目安'] = $s('visitors', 100) ?: '（未記入）';
} elseif ($lp === 'optim') {
  $pickOptim = function ($key, $allowed) {
    $v = isset($_POST[$key]) && is_array($_POST[$key]) ? $_POST[$key] : [];
    $v = array_values(array_intersect($allowed, array_map('strval', $v)));
    return $v ? implode('、', $v) : '（未選択）';
  };
  $extra['イベントの種類'] = $pickOptim('event_type', ['ライブ・コンサート', '音楽フェス', '舞台・ミュージカル', 'アニメ・キャラクターの催し', 'スポーツの試合・大会', 'その他']);
  $extra['ご希望の形'] = $pickOptim('plan', ['物販の運営ごと任せたい', 'システムだけ借りたい', 'まだ決めていない']);
  $extra['開催時期'] = $s('period', 100) ?: '（未記入）';
  $extra['来場者数の目安'] = $s('visitors', 100) ?: '（未記入）';
} else {
  $extra['想定出荷個数'] = $s('qty', 100) ?: '（未記入）';
  $extra['発送したい時期'] = $s('period', 100) ?: '（未記入）';
  $extra['発送するもの'] = $s('item', 200) ?: '（未記入）';
}

// どこから来たか（広告の判定用。個人情報ではない）
$src = [];
foreach (['gclid', 'yclid', 'utm_source', 'utm_medium', 'utm_campaign', 'landing', 'referrer'] as $k) {
  $v = $s($k, 300);
  if ($v !== '') $src[] = $k . ': ' . $v;
}

$id = date('ymd-His') . '-' . substr(bin2hex(random_bytes(3)), 0, 4);

define('WP_USE_THEMES', false);
require __DIR__ . '/../wordpress/wp-load.php';

// 同じ接続元からの連続送信を抑える（10分に5回まで）
$ipKey = 'lp_rl_' . substr(hash('sha256', ($_SERVER['REMOTE_ADDR'] ?? '') . 'saiteki-lp'), 0, 20);
$cnt = (int)get_transient($ipKey);
if ($cnt >= 5) lp_out(429, ['ok' => false, 'error' => 'rate']);
set_transient($ipKey, $cnt + 1, 10 * MINUTE_IN_SECONDS);

$label = $LPS[$lp]['label'];
$lines = [];
$lines[] = "広告用ページ「{$label}」からお問い合わせがありました。";
$lines[] = '';
$lines[] = '受付番号: ' . $id;
$lines[] = '受付日時: ' . wp_date('Y年n月j日 H:i');
$lines[] = '';
$lines[] = '会社名: ' . $company;
$lines[] = 'ご担当者名: ' . $name;
$lines[] = 'メールアドレス: ' . $email;
$lines[] = '電話番号: ' . $tel;
foreach ($extra as $k => $v) $lines[] = $k . ': ' . $v;
$lines[] = '';
$lines[] = '【ご相談内容】';
$lines[] = $message !== '' ? $message : '（未記入）';
$lines[] = '';
$lines[] = '--- 流入元 ---';
$lines[] = $src ? implode("\n", $src) : '（記録なし）';
$body = implode("\n", $lines);

$subject = "【サイテキHP・{$LPS[$lp]['subject']}】お問い合わせ（{$company}）";
$to = 'toiawase@saiteki-net.jp';
$replyName = str_replace(['"', "\n", "\r"], '', $name);
$headers = ['Reply-To: "' . $replyName . '" <' . $email . '>'];

$mainOk = wp_mail($to, $subject, $body, $headers);
$fallbackOk = null;
if (!$mainOk) {
  // SMTP が落ちていたときの送り直し（サーバーの mail()）
  $encSubject = '=?UTF-8?B?' . base64_encode('【送り直し】' . $subject) . '?=';
  $fbHeaders = "From: toiawase@saiteki-net.jp\r\nReply-To: {$email}\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64";
  $fallbackOk = @mail($to, $encSubject, chunk_split(base64_encode("※ SMTP での送信に失敗したため、サーバーから送り直しています。\n\n" . $body)), $fbHeaders, '-ftoiawase@saiteki-net.jp');
}
$delivered = $mainOk || $fallbackOk;

// お客様への控え（社内に届いたときだけ）
$autoOk = null;
if ($delivered) {
  $ack = [];
  $ack[] = "{$company}\n{$name} 様";
  $ack[] = '';
  $ack[] = 'このたびは株式会社サイテキにお問い合わせいただき、ありがとうございます。';
  $ack[] = '以下の内容で受け付けました。内容を確認のうえ、担当者よりご連絡いたします。';
  $ack[] = '';
  $ack[] = '受付番号: ' . $id;
  foreach ($extra as $k => $v) $ack[] = $k . ': ' . $v;
  $ack[] = '';
  $ack[] = '【ご相談内容】';
  $ack[] = $message !== '' ? $message : '（未記入）';
  $ack[] = '';
  $ack[] = '※ このメールは送信専用ではありません。ご返信いただくと担当者に届きます。';
  $ack[] = '';
  $ack[] = '株式会社サイテキ';
  $ack[] = '〒104-0033 東京都中央区新川1-3-21';
  $ack[] = 'TEL 03-6868-5533 ／ toiawase@saiteki-net.jp';
  $ack[] = 'https://saiteki-net.jp/';
  $autoOk = wp_mail($email, '【株式会社サイテキ】お問い合わせを受け付けました', implode("\n", $ack));
}

// 記録（個人情報は書かない）
$logDir = __DIR__ . '/_log';
if (is_dir($logDir) && is_writable($logDir)) {
  $row = implode("\t", [date('c'), $lp, $id, 'main=' . ($mainOk ? 'ok' : 'fail'), 'fallback=' . ($fallbackOk === null ? '-' : ($fallbackOk ? 'ok' : 'fail')), 'ack=' . ($autoOk === null ? '-' : ($autoOk ? 'ok' : 'fail')), 'gclid=' . ($s('gclid') !== '' ? 'y' : 'n'), 'yclid=' . ($s('yclid') !== '' ? 'y' : 'n')]) . "\n";
  @file_put_contents($logDir . '/' . date('Y-m') . '.log', $row, FILE_APPEND | LOCK_EX);
}

if (!$delivered) lp_out(500, ['ok' => false, 'error' => 'mail']);
lp_out(200, ['ok' => true, 'id' => $id]);

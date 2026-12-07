<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');

const ALL_COLORS = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink'];

const COLOR_LABELS = [
    'red'    => 'Merah',
    'orange' => 'Oranye',
    'yellow' => 'Kuning',
    'green'  => 'Hijau',
    'teal'   => 'Toska',
    'blue'   => 'Biru',
    'purple' => 'Ungu',
    'pink'   => 'Pink',
];

const MAX_PLAYERS = 8;
const MAX_ACTIVE_ROOMS = 50;
const TURN_TIMEOUT_SECONDS = 20;
const MAX_HEARTS = 4;
const MAX_CHAT_MESSAGES = 10;
const CHAT_TTL_SECONDS = 120; // 2 menit umur data chat & file suara
const MAX_VOICE_BYTES = 393216; // 384 KB (~10 detik suara HP/laptop)
const ROOMS_DIR = __DIR__ . '/data/rooms';
const AVATARS_DIR = __DIR__ . '/data/avatars';
const VOICES_DIR = __DIR__ . '/data/voices';
const ROOM_TTL_SECONDS = 7200; // 2 jam

if (!is_dir(ROOMS_DIR)) {
    @mkdir(ROOMS_DIR, 0775, true);
}
if (!is_dir(AVATARS_DIR)) {
    @mkdir(AVATARS_DIR, 0775, true);
}
if (!is_dir(VOICES_DIR)) {
    @mkdir(VOICES_DIR, 0775, true);
}

function getBoardConfig(int $playerCount): array
{
    if ($playerCount === 2) {
        return [
            'boardType'       => 'classic',
            'armCount'        => 4,
            'colors'          => ['red', 'yellow'],
            'startOffsets'    => [0, 26],
            'ringLen'         => 52,
            'ringEndProgress' => 50,
            'goalProgress'    => 56,
            'safeIndices'     => [0, 8, 13, 21, 26, 34, 39, 47],
        ];
    }

    if ($playerCount === 4) {
        return [
            'boardType'       => 'classic',
            'armCount'        => 4,
            'colors'          => ['red', 'green', 'yellow', 'blue'],
            'startOffsets'    => [0, 13, 26, 39],
            'ringLen'         => 52,
            'ringEndProgress' => 50,
            'goalProgress'    => 56,
            'safeIndices'     => [0, 8, 13, 21, 26, 34, 39, 47],
        ];
    }

    // Dinamis segi-N untuk 3, 5, 6, 7, 8 pemain
    $n = max(3, min(8, $playerCount));
    $startOffsets = [];
    $safeIndices = [];
    for ($k = 0; $k < $n; $k++) {
        $startOffsets[] = $k * 9 + 6;
        $safeIndices[]  = $k * 9 + 1;
        $safeIndices[]  = $k * 9 + 6;
    }

    return [
        'boardType'       => 'polygon',
        'armCount'        => $n,
        'colors'          => array_slice(ALL_COLORS, 0, $n),
        'startOffsets'    => $startOffsets,
        'ringLen'         => $n * 9,
        'ringEndProgress' => $n * 9 - 2,
        'goalProgress'    => $n * 9 + 3,
        'safeIndices'     => $safeIndices,
    ];
}

function activeBoardConfig(array $room): array
{
    $count = max(2, count($room['players']));
    return getBoardConfig((int)($room['boardPlayers'] ?? $count));
}

function respond(array $payload, int $status = 200): void
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}

function respondError(string $message, int $status = 400): void
{
    respond(['ok' => false, 'error' => $message], $status);
}

function readInput(): array
{
    $raw = file_get_contents('php://input');
    if ($raw !== false && $raw !== '') {
        $decoded = json_decode($raw, true);
        if (is_array($decoded)) {
            return $decoded;
        }
    }
    return array_merge($_GET, $_POST);
}

function sanitizeCode(string $code): string
{
    $clean = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', trim($code)) ?? '');
    if (strlen($clean) < 4 || strlen($clean) > 6) {
        respondError('Kode room harus 4–6 huruf/angka.');
    }
    return $clean;
}

function sanitizeName(string $name): string
{
    $clean = trim(preg_replace('/\s+/', ' ', strip_tags($name)) ?? '');
    if ($clean === '') {
        return 'Pemain';
    }
    return function_exists('mb_substr') ? mb_substr($clean, 0, 16) : substr($clean, 0, 16);
}

function generateRoomCode(): string
{
    $chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    $len = strlen($chars);
    $code = '';
    for ($i = 0; $i < 4; $i++) {
        $code .= $chars[random_int(0, $len - 1)];
    }
    return $code;
}

function deleteRoomFiles(string $code): void
{
    @unlink(roomFilePath($code));
    foreach (glob(AVATARS_DIR . '/' . $code . '_*.*') ?: [] as $avFile) {
        @unlink($avFile);
    }
    foreach (glob(VOICES_DIR . '/' . $code . '_*.*') ?: [] as $vcFile) {
        @unlink($vcFile);
    }
}

function cleanupExpiredVoices(): void
{
    $voiceCutoff = time() - CHAT_TTL_SECONDS;
    foreach (glob(VOICES_DIR . '/*.*') ?: [] as $vcFile) {
        if (@filemtime($vcFile) < $voiceCutoff) {
            @unlink($vcFile);
        }
    }
}

function cleanupOldRooms(): void
{
    $files = glob(ROOMS_DIR . '/*.json');
    if ($files) {
        $cutoff = time() - ROOM_TTL_SECONDS;
        foreach ($files as $file) {
            if (@filemtime($file) < $cutoff) {
                deleteRoomFiles(basename($file, '.json'));
            }
        }
    }
    cleanupExpiredVoices();
}

function unlinkVoiceFromMessage(array $msg): void
{
    if (!empty($msg['voiceUrl']) && preg_match('/file=([A-Z0-9]+_\d+\.[a-z0-9]+)/', (string)$msg['voiceUrl'], $fm)) {
        @unlink(VOICES_DIR . '/' . basename($fm[1]));
    }
}

function pruneExpiredChat(array &$room): bool
{
    if (empty($room['chat']) || !is_array($room['chat'])) {
        return false;
    }
    $cutoff = time() - CHAT_TTL_SECONDS;
    $kept = [];
    $changed = false;
    foreach ($room['chat'] as $msg) {
        $ts = (int)($msg['ts'] ?? 0);
        if ($ts > 0 && $ts < $cutoff) {
            unlinkVoiceFromMessage($msg);
            $changed = true;
            continue;
        }
        $kept[] = $msg;
    }
    if (count($kept) > MAX_CHAT_MESSAGES) {
        $overflow = array_slice($kept, 0, count($kept) - MAX_CHAT_MESSAGES);
        foreach ($overflow as $oldMsg) {
            unlinkVoiceFromMessage($oldMsg);
        }
        $kept = array_slice($kept, -MAX_CHAT_MESSAGES);
        $changed = true;
    }
    if ($changed) {
        $room['chat'] = $kept;
    }
    return $changed;
}

function removeLobbyPlayer(array &$room, int $targetId): array
{
    $removed = $room['players'][$targetId];
    if (!empty($removed['avatarFile'])) {
        @unlink(AVATARS_DIR . '/' . basename((string)$removed['avatarFile']));
    }
    array_splice($room['players'], $targetId, 1);
    if ($targetId === $room['hostId']) {
        $newHost = 0;
        foreach ($room['players'] as $idx => $p) {
            if (empty($p['isBot'])) {
                $newHost = $idx;
                break;
            }
        }
        $room['hostId'] = $newHost;
    } elseif ($targetId < $room['hostId']) {
        $room['hostId']--;
    }
    foreach ($room['players'] as $idx => &$p) {
        $p['id'] = $idx;
        $p['color'] = ALL_COLORS[$idx];
    }
    unset($p);
    return $removed;
}

function sanitizeAvatarEmoji(string $emoji): string
{
    $allowed = ['😎', '🦊', '🐱', '🐸', '🐼', '👑', '🔥', '🚀', '⚽', '🤖', '🧑', '🎮'];
    return in_array($emoji, $allowed, true) ? $emoji : '😎';
}

function saveAvatarPhoto(string $code, int $playerId, ?string $dataUrl): ?string
{
    if (!$dataUrl || !preg_match('/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+\/=]+)$/', $dataUrl, $m)) {
        return null;
    }
    $raw = base64_decode($m[2], true);
    if ($raw === false || strlen($raw) < 32 || strlen($raw) > 30720) {
        return null;
    }
    $ext = ($m[1] === 'png') ? 'png' : (($m[1] === 'webp') ? 'webp' : 'jpg');
    $isJpg = substr($raw, 0, 3) === "\xFF\xD8\xFF";
    $isPng = substr($raw, 0, 4) === "\x89PNG";
    $isWebp = substr($raw, 0, 4) === 'RIFF' && substr($raw, 8, 4) === 'WEBP';
    if (!$isJpg && !$isPng && !$isWebp) {
        return null;
    }
    $filename = $code . '_' . $playerId . '.' . $ext;
    if (file_put_contents(AVATARS_DIR . '/' . $filename, $raw) === false) {
        return null;
    }
    return $filename;
}

function roomFilePath(string $code): string
{
    return ROOMS_DIR . '/' . $code . '.json';
}

function withRoom(string $code, callable $callback): array
{
    $path = roomFilePath($code);
    if (!is_file($path)) {
        respondError('Room tidak ditemukan.', 404);
    }

    $fp = fopen($path, 'c+');
    if (!$fp) {
        respondError('Gagal membuka room.', 500);
    }

    if (!flock($fp, LOCK_EX)) {
        fclose($fp);
        respondError('Server sibuk, coba lagi.', 503);
    }

    $contents = stream_get_contents($fp);
    $room = $contents ? json_decode($contents, true) : null;
    if (!is_array($room)) {
        flock($fp, LOCK_UN);
        fclose($fp);
        respondError('Data room rusak.', 500);
    }

    if (empty($room['tokenCount'])) {
        $room['tokenCount'] = 4;
    }

    $modified = false;
    $result = $callback($room, $modified);

    if ($modified) {
        $room['updatedAt'] = time();
        $room['version'] = ($room['version'] ?? 0) + 1;
        ftruncate($fp, 0);
        rewind($fp);
        fwrite($fp, json_encode($room, JSON_UNESCAPED_UNICODE));
        fflush($fp);
    }

    flock($fp, LOCK_UN);
    fclose($fp);

    return ['room' => $room, 'result' => $result];
}

function findPlayerIndexByToken(array $room, ?string $token): ?int
{
    if (!$token) {
        return null;
    }
    $hash = hash('sha256', $token);
    foreach ($room['players'] as $idx => $p) {
        if (!empty($p['tokenHash']) && hash_equals($p['tokenHash'], $hash)) {
            return $idx;
        }
    }
    return null;
}

function ringIndexFor(array $cfg, int $playerIdx, int $progress): int
{
    return ($cfg['startOffsets'][$playerIdx] + $progress) % $cfg['ringLen'];
}

function getValidTokens(array $player, int $dice, int $goalProgress): array
{
    $valid = [];
    foreach ($player['tokens'] as $idx => $prog) {
        if ($prog === -1) {
            if ($dice === 6) {
                $valid[] = $idx;
            }
        } elseif ($prog >= 0 && $prog < $goalProgress) {
            if ($prog + $dice <= $goalProgress) {
                $valid[] = $idx;
            }
        }
    }
    return $valid;
}

function scheduleBotIfNeeded(array &$room): void
{
    if ($room['phase'] !== 'playing') {
        $room['botNextAt'] = null;
        $room['turnDeadline'] = null;
        return;
    }
    $active = $room['players'][$room['turnIndex']] ?? null;
    if ($active && !empty($active['isBot'])) {
        $room['botNextAt'] = microtime(true) + 1.15;
        $room['turnDeadline'] = null;
    } else {
        $room['botNextAt'] = null;
        $room['turnDeadline'] = microtime(true) + TURN_TIMEOUT_SECONDS;
    }
}

function advanceTurn(array &$room): void
{
    $count = count($room['players']);
    $next = $room['turnIndex'];
    for ($step = 0; $step < $count; $step++) {
        $next = ($next + 1) % $count;
        if (!$room['players'][$next]['finished'] && empty($room['players'][$next]['isAfk'])) {
            $room['turnIndex'] = $next;
            break;
        }
    }
    $room['turnPhase'] = 'roll';
    $room['dice'] = null;
    $room['validTokens'] = [];
    $room['consecutiveSixes'] = 0;
    scheduleBotIfNeeded($room);
}

function calcPlayerStepsDone(array $player, int $goalProgress): int
{
    $done = 0;
    foreach ($player['tokens'] ?? [] as $p) {
        if ($p >= 0) {
            $done += min($goalProgress + 1, $p + 1);
        }
    }
    return $done;
}

function calcPlayerProgressPct(array $player, int $goalProgress): int
{
    $tokens = $player['tokens'] ?? [];
    $total = count($tokens) * ($goalProgress + 1);
    if ($total <= 0) {
        return 0;
    }
    return (int)round((calcPlayerStepsDone($player, $goalProgress) / $total) * 100);
}

function finishGameIfOneActiveRemains(array &$room, string $reasonEvent): bool
{
    $cfg = activeBoardConfig($room);
    $goalProg = $cfg['goalProgress'];
    $active = [];
    foreach ($room['players'] as $idx => $p) {
        if (!$p['finished'] && empty($p['isAfk'])) {
            $active[] = $idx;
        }
    }
    if (count($active) > 1) {
        return false;
    }
    if (count($active) === 1) {
        $lastIdx = $active[0];
        $room['players'][$lastIdx]['finished'] = true;
        $room['winners'][] = $room['players'][$lastIdx]['id'];
        $room['players'][$lastIdx]['rank'] = count($room['winners']);
    }

    // Urutkan pemain AFK/belum finis berdasarkan progres pion terjauh (%)
    $remainingIndices = [];
    foreach ($room['players'] as $idx => $p) {
        if (!$p['finished']) {
            $remainingIndices[] = $idx;
        }
    }
    usort($remainingIndices, function (int $a, int $b) use ($room, $goalProg): int {
        $stepsA = calcPlayerStepsDone($room['players'][$a], $goalProg);
        $stepsB = calcPlayerStepsDone($room['players'][$b], $goalProg);
        if ($stepsA !== $stepsB) {
            return $stepsB <=> $stepsA;
        }
        return $room['players'][$a]['id'] <=> $room['players'][$b]['id'];
    });
    foreach ($remainingIndices as $idx) {
        $room['players'][$idx]['finished'] = true;
        $room['winners'][] = $room['players'][$idx]['id'];
        $room['players'][$idx]['rank'] = count($room['winners']);
    }

    $room['phase'] = 'finished';
    $room['turnPhase'] = 'done';
    $room['validTokens'] = [];
    $room['botNextAt'] = null;
    $room['turnDeadline'] = null;
    $room['lastEvent'] = $reasonEvent;
    return true;
}

function performRoll(array &$room, int $playerIdx): void
{
    $cfg = activeBoardConfig($room);
    $player = $room['players'][$playerIdx];
    $dice = random_int(1, 6);
    $room['dice'] = $dice;
    $seq = (int)($room['lastRoll']['rollSeq'] ?? 0) + 1;

    if ($dice === 6) {
        $room['consecutiveSixes'] = ($room['consecutiveSixes'] ?? 0) + 1;
        if ($room['consecutiveSixes'] >= 3) {
            $room['lastRoll'] = [
                'rollSeq'  => $seq,
                'playerId' => $player['id'],
                'name'     => $player['name'],
                'color'    => $player['color'],
                'value'    => $dice,
                'noMove'   => true,
            ];
            $room['lastEvent'] = "{$player['name']} dapat 6 tiga kali berturut-turut — giliran hangus!";
            advanceTurn($room);
            return;
        }
    } else {
        $room['consecutiveSixes'] = 0;
    }

    $valid = getValidTokens($player, $dice, $cfg['goalProgress']);
    $room['lastRoll'] = [
        'rollSeq'  => $seq,
        'playerId' => $player['id'],
        'name'     => $player['name'],
        'color'    => $player['color'],
        'value'    => $dice,
        'noMove'   => empty($valid),
    ];

    if (empty($valid)) {
        $room['lastEvent'] = "{$player['name']} melempar {$dice} — tidak ada langkah.";
        advanceTurn($room);
        return;
    }

    $room['validTokens'] = $valid;
    $room['turnPhase'] = 'move';
    $room['lastEvent'] = "{$player['name']} melempar dadu {$dice}.";
    scheduleBotIfNeeded($room);
}

function performMove(array &$room, int $playerIdx, int $tokenIdx): void
{
    $cfg = activeBoardConfig($room);
    $player = &$room['players'][$playerIdx];
    $dice = (int)$room['dice'];
    $currentProg = $player['tokens'][$tokenIdx];

    $newProg = ($currentProg === -1) ? 0 : ($currentProg + $dice);
    $player['tokens'][$tokenIdx] = $newProg;

    $capturedNames = [];
    if ($newProg >= 0 && $newProg <= $cfg['ringEndProgress']) {
        $targetRing = ringIndexFor($cfg, $playerIdx, $newProg);
        if (!in_array($targetRing, $cfg['safeIndices'], true)) {
            foreach ($room['players'] as $otherIdx => &$other) {
                if ($otherIdx === $playerIdx) {
                    continue;
                }
                foreach ($other['tokens'] as $otIdx => $otherProg) {
                    if ($otherProg >= 0 && $otherProg <= $cfg['ringEndProgress']) {
                        if (ringIndexFor($cfg, $otherIdx, $otherProg) === $targetRing) {
                            $other['tokens'][$otIdx] = -1;
                            $capturedNames[] = $other['name'];
                        }
                    }
                }
            }
            unset($other);
        }
    }

    $reachedGoal = ($newProg === $cfg['goalProgress']);
    if ($reachedGoal) {
        $allDone = true;
        foreach ($player['tokens'] as $tp) {
            if ($tp !== $cfg['goalProgress']) {
                $allDone = false;
                break;
            }
        }
        if ($allDone) {
            $player['finished'] = true;
            $room['winners'][] = $player['id'];
            $player['rank'] = count($room['winners']);
        }
    }

    $playerName = $player['name'];
    $playerFinished = $player['finished'];
    unset($player);

    if (finishGameIfOneActiveRemains($room, "{$playerName} menyelesaikan permainan!")) {
        return;
    }

    if (!empty($capturedNames)) {
        $victim = $capturedNames[0];
        $room['lastEvent'] = "{$playerName} memakan pion {$victim}! Dapat lemparan bonus.";
    } elseif ($reachedGoal) {
        $room['lastEvent'] = "{$playerName} memasukkan pion ke rumah! Dapat lemparan bonus.";
    } elseif ($currentProg === -1) {
        $room['lastEvent'] = "{$playerName} mengeluarkan pion baru!";
    } else {
        $room['lastEvent'] = "{$playerName} melangkah {$dice} petak.";
    }

    $bonusTurn = (!$playerFinished) && ($dice === 6 || !empty($capturedNames) || $reachedGoal);
    if ($bonusTurn) {
        $room['turnPhase'] = 'roll';
        $room['dice'] = null;
        $room['validTokens'] = [];
        scheduleBotIfNeeded($room);
    } else {
        advanceTurn($room);
    }
}

function chooseBotToken(array $room, int $botIdx, array $validTokens, int $dice): int
{
    $cfg = activeBoardConfig($room);
    $bot = $room['players'][$botIdx];
    $bestToken = $validTokens[0];
    $bestScore = -9999;

    foreach ($validTokens as $tIdx) {
        $prog = $bot['tokens'][$tIdx];
        $nextProg = ($prog === -1) ? 0 : ($prog + $dice);
        $score = 0;

        if ($nextProg === $cfg['goalProgress']) {
            $score += 500;
        }
        if ($prog === -1) {
            $score += 220;
        }
        if ($prog <= $cfg['ringEndProgress'] && $nextProg > $cfg['ringEndProgress']) {
            $score += 180;
        }
        if ($nextProg >= 0 && $nextProg <= $cfg['ringEndProgress']) {
            $ring = ringIndexFor($cfg, $botIdx, $nextProg);
            if (in_array($ring, $cfg['safeIndices'], true)) {
                $score += 90;
            } else {
                foreach ($room['players'] as $oIdx => $other) {
                    if ($oIdx === $botIdx) {
                        continue;
                    }
                    foreach ($other['tokens'] as $oProg) {
                        if (
                            $oProg >= 0 &&
                            $oProg <= $cfg['ringEndProgress'] &&
                            ringIndexFor($cfg, $oIdx, $oProg) === $ring
                        ) {
                            $score += 420;
                        }
                    }
                }
            }
        }
        $score += max(0, $prog);

        if ($score > $bestScore) {
            $bestScore = $score;
            $bestToken = $tIdx;
        }
    }

    return $bestToken;
}

function maybeRunBotStep(array &$room): bool
{
    if ($room['phase'] !== 'playing') {
        return false;
    }
    $activeIdx = $room['turnIndex'];
    $active = $room['players'][$activeIdx] ?? null;
    if (!$active || empty($active['isBot'])) {
        return false;
    }
    $readyAt = (float)($room['botNextAt'] ?? 0);
    if (microtime(true) < $readyAt) {
        return false;
    }

    if ($room['turnPhase'] === 'roll') {
        performRoll($room, $activeIdx);
        return true;
    }

    if ($room['turnPhase'] === 'move' && !empty($room['validTokens'])) {
        $chosen = chooseBotToken($room, $activeIdx, $room['validTokens'], (int)$room['dice']);
        performMove($room, $activeIdx, $chosen);
        return true;
    }

    return false;
}

function maybeRunTurnTimeout(array &$room): bool
{
    if ($room['phase'] !== 'playing') {
        return false;
    }
    $activeIdx = $room['turnIndex'];
    $active = $room['players'][$activeIdx] ?? null;
    if (!$active || !empty($active['isBot'])) {
        return false;
    }
    $deadline = (float)($room['turnDeadline'] ?? 0);
    if ($deadline <= 0 || microtime(true) < $deadline) {
        return false;
    }

    if ($room['turnPhase'] === 'roll') {
        $hearts = max(0, (int)($room['players'][$activeIdx]['hearts'] ?? MAX_HEARTS) - 1);
        $room['players'][$activeIdx]['hearts'] = $hearts;

        performRoll($room, $activeIdx);
        $rolledVal = $room['lastRoll']['value'] ?? '?';

        if ($room['phase'] === 'playing' && $room['turnIndex'] === $activeIdx && $room['turnPhase'] === 'move' && !empty($room['validTokens'])) {
            $chosen = chooseBotToken($room, $activeIdx, $room['validTokens'], (int)$room['dice']);
            performMove($room, $activeIdx, $chosen);
        }

        if ($room['phase'] === 'finished') {
            return true;
        }

        if ($hearts <= 0) {
            $room['players'][$activeIdx]['isAfk'] = true;
            if (!finishGameIfOneActiveRemains($room, "{$active['name']} kehabisan ❤️ (AFK) — permainan selesai!")) {
                if ($room['turnIndex'] === $activeIdx) {
                    advanceTurn($room);
                }
                $room['lastEvent'] = "{$active['name']} -1 ❤️ (habis) → kocok {$rolledVal}, status AFK!";
            }
            return true;
        }

        $room['lastEvent'] = "{$active['name']} telat (-1 ❤️, sisa {$hearts}) → otomatis kocok {$rolledVal}!";
        return true;
    }

    if ($room['turnPhase'] === 'move' && !empty($room['validTokens'])) {
        $chosen = chooseBotToken($room, $activeIdx, $room['validTokens'], (int)$room['dice']);
        performMove($room, $activeIdx, $chosen);
        $room['lastEvent'] = "Waktu {$active['name']} habis — pion digerakkan otomatis.";
        return true;
    }

    return false;
}

function publicState(array $room, ?int $myPlayerId): array
{
    $cfg = activeBoardConfig($room);
    $players = [];
    foreach ($room['players'] as $idx => $p) {
        $avatarFile = $p['avatarFile'] ?? null;
        $players[] = [
            'id'          => $p['id'],
            'color'       => $p['color'],
            'label'       => COLOR_LABELS[$p['color']] ?? $p['color'],
            'name'        => $p['name'],
            'isBot'       => (bool)$p['isBot'],
            'avatarEmoji' => $p['avatarEmoji'] ?? (!empty($p['isBot']) ? '🤖' : '😎'),
            'avatarUrl'   => $avatarFile ? ('./api.php?action=avatar&file=' . rawurlencode($avatarFile)) : null,
            'tokens'      => $p['tokens'],
            'finished'    => (bool)$p['finished'],
            'isAfk'       => !empty($p['isAfk']),
            'hearts'      => isset($p['hearts']) ? (int)$p['hearts'] : MAX_HEARTS,
            'maxHearts'   => MAX_HEARTS,
            'progressPct' => calcPlayerProgressPct($p, $cfg['goalProgress']),
            'rank'        => $p['rank'],
            'startOffset' => $cfg['startOffsets'][$idx] ?? 0,
        ];
    }

    $remainingMs = null;
    if ($room['phase'] === 'playing' && !empty($room['turnDeadline'])) {
        $remainingMs = max(0, (int)round(((float)$room['turnDeadline'] - microtime(true)) * 1000));
    }

    return [
        'ok'              => true,
        'code'            => $room['code'],
        'boardType'       => $cfg['boardType'],
        'armCount'        => $cfg['armCount'],
        'maxPlayers'      => MAX_PLAYERS,
        'tokenCount'      => (int)$room['tokenCount'],
        'goalProgress'    => $cfg['goalProgress'],
        'phase'           => $room['phase'],
        'hostId'          => $room['hostId'],
        'myPlayerId'      => $myPlayerId,
        'turnIndex'       => $room['turnIndex'],
        'turnPhase'       => $room['turnPhase'],
        'turnTimeoutSec'  => TURN_TIMEOUT_SECONDS,
        'turnRemainingMs' => $remainingMs,
        'dice'            => $room['dice'],
        'lastRoll'     => $room['lastRoll'] ?? null,
        'validTokens'  => $room['validTokens'],
        'winners'         => $room['winners'],
        'lastEvent'       => $room['lastEvent'],
        'chat'            => $room['chat'] ?? [],
        'version'         => $room['version'],
        'players'         => $players,
    ];
}

$input = readInput();
$action = (string)($input['action'] ?? '');

if ($action === 'avatar') {
    $file = basename((string)($input['file'] ?? ''));
    if (!preg_match('/^[A-Z0-9]{4,6}_\d+\.(jpg|png|webp)$/', $file)) {
        http_response_code(404);
        exit;
    }
    $path = AVATARS_DIR . '/' . $file;
    if (!is_file($path)) {
        http_response_code(404);
        exit;
    }
    $ext = pathinfo($file, PATHINFO_EXTENSION);
    $mime = ($ext === 'png') ? 'image/png' : (($ext === 'webp') ? 'image/webp' : 'image/jpeg');
    header('Content-Type: ' . $mime);
    header('Cache-Control: public, max-age=21600');
    readfile($path);
    exit;
}

if ($action === 'voice') {
    $file = basename((string)($input['file'] ?? ''));
    if (!preg_match('/^[A-Z0-9]{4,6}_\d+\.(webm|ogg|mp4|m4a)$/', $file)) {
        http_response_code(404);
        exit;
    }
    $path = VOICES_DIR . '/' . $file;
    if (!is_file($path)) {
        http_response_code(404);
        exit;
    }
    $size = filesize($path);
    $ext = pathinfo($file, PATHINFO_EXTENSION);
    $mime = ($ext === 'ogg') ? 'audio/ogg' : (($ext === 'mp4' || $ext === 'm4a') ? 'audio/mp4' : 'audio/webm');

    header('Content-Type: ' . $mime);
    header('Accept-Ranges: bytes');
    header('Cache-Control: public, max-age=' . CHAT_TTL_SECONDS);

    // Dukungan HTTP Range wajib agar Safari iOS mau memutar audio
    if (!empty($_SERVER['HTTP_RANGE']) && preg_match('/bytes=(\d*)-(\d*)/', $_SERVER['HTTP_RANGE'], $rm)) {
        $start = ($rm[1] !== '') ? (int)$rm[1] : 0;
        $end = ($rm[2] !== '') ? min($size - 1, (int)$rm[2]) : ($size - 1);
        if ($start > $end || $start >= $size) {
            http_response_code(416);
            header("Content-Range: bytes */{$size}");
            exit;
        }
        $length = $end - $start + 1;
        http_response_code(206);
        header("Content-Range: bytes {$start}-{$end}/{$size}");
        header('Content-Length: ' . $length);
        $fp = fopen($path, 'rb');
        if ($fp) {
            fseek($fp, $start);
            echo fread($fp, $length);
            fclose($fp);
        }
        exit;
    }

    header('Content-Length: ' . $size);
    readfile($path);
    exit;
}

if ($action === 'create') {
    cleanupOldRooms();
    $existingRooms = glob(ROOMS_DIR . '/*.json');
    if ($existingRooms && count($existingRooms) >= MAX_ACTIVE_ROOMS) {
        respondError('Server sedang penuh (terlalu banyak room aktif). Coba beberapa saat lagi.', 429);
    }
    $name = sanitizeName((string)($input['name'] ?? 'Pemain 1'));
    $tokenCount = ((int)($input['tokenCount'] ?? 4) === 2) ? 2 : 4;
    $avatarEmoji = sanitizeAvatarEmoji((string)($input['avatarEmoji'] ?? '😎'));
    $avatarData = isset($input['avatarData']) ? (string)$input['avatarData'] : null;

    $token = bin2hex(random_bytes(16));
    $tokenHash = hash('sha256', $token);

    $code = '';
    $fp = false;
    for ($attempt = 0; $attempt < 15; $attempt++) {
        $candidate = generateRoomCode();
        $path = roomFilePath($candidate);
        $fp = @fopen($path, 'x');
        if ($fp !== false) {
            $code = $candidate;
            break;
        }
    }
    if (!$fp || $code === '') {
        respondError('Gagal membuat room baru.', 500);
    }

    $avatarFile = saveAvatarPhoto($code, 0, $avatarData);

    $room = [
        'code'             => $code,
        'tokenCount'       => $tokenCount,
        'boardPlayers'     => null,
        'phase'            => 'lobby',
        'hostId'           => 0,
        'turnIndex'        => 0,
        'turnPhase'        => 'roll',
        'dice'             => null,
        'lastRoll'         => null,
        'consecutiveSixes' => 0,
        'validTokens'      => [],
        'winners'          => [],
        'chat'             => [],
        'chatSeq'          => 0,
        'botNextAt'        => null,
        'lastEvent'        => "Room {$code} dibuat oleh {$name}. Undang 2–8 pemain!",
        'version'          => 1,
        'createdAt'        => time(),
        'updatedAt'        => time(),
        'players'          => [
            [
                'id'          => 0,
                'color'       => ALL_COLORS[0],
                'name'        => $name,
                'isBot'       => false,
                'avatarEmoji' => $avatarEmoji,
                'avatarFile'  => $avatarFile,
                'tokenHash'   => $tokenHash,
                'tokens'      => array_fill(0, $tokenCount, -1),
                'finished'    => false,
                'isAfk'       => false,
                'hearts'      => MAX_HEARTS,
                'rank'        => null,
            ],
        ],
    ];

    fwrite($fp, json_encode($room, JSON_UNESCAPED_UNICODE));
    fflush($fp);
    fclose($fp);

    $res = publicState($room, 0);
    $res['token'] = $token;
    respond($res);
}

$code = sanitizeCode((string)($input['code'] ?? ''));
$token = isset($input['token']) ? (string)$input['token'] : null;

switch ($action) {
    case 'join':
        $name = sanitizeName((string)($input['name'] ?? 'Pemain'));
        $avatarEmoji = sanitizeAvatarEmoji((string)($input['avatarEmoji'] ?? '😎'));
        $avatarData = isset($input['avatarData']) ? (string)$input['avatarData'] : null;
        $newToken = bin2hex(random_bytes(16));
        $out = withRoom($code, function (array &$room, bool &$modified) use ($name, $token, $newToken, $avatarEmoji, $avatarData, $code) {
            $existingIdx = findPlayerIndexByToken($room, $token);
            if ($existingIdx !== null) {
                return ['playerId' => $existingIdx, 'token' => $token];
            }
            if ($room['phase'] !== 'lobby') {
                respondError('Game sudah dimulai, tidak bisa bergabung.');
            }
            if (count($room['players']) >= MAX_PLAYERS) {
                respondError('Room sudah penuh (maksimal ' . MAX_PLAYERS . ' pemain).');
            }
            $id = count($room['players']);
            $avatarSeq = ($id * 10000) + random_int(100, 9999);
            $avatarFile = saveAvatarPhoto($code, $avatarSeq, $avatarData);
            $room['players'][] = [
                'id'          => $id,
                'color'       => ALL_COLORS[$id],
                'name'        => $name,
                'isBot'       => false,
                'avatarEmoji' => $avatarEmoji,
                'avatarFile'  => $avatarFile,
                'tokenHash'   => hash('sha256', $newToken),
                'tokens'      => array_fill(0, (int)$room['tokenCount'], -1),
                'finished'    => false,
                'isAfk'       => false,
                'hearts'      => MAX_HEARTS,
                'rank'        => null,
            ];
            $room['lastEvent'] = "{$name} bergabung ke room.";
            $modified = true;
            return ['playerId' => $id, 'token' => $newToken];
        });
        $res = publicState($out['room'], $out['result']['playerId']);
        $res['token'] = $out['result']['token'];
        respond($res);

    case 'add_bot':
        $out = withRoom($code, function (array &$room, bool &$modified) use ($token) {
            $me = findPlayerIndexByToken($room, $token);
            if ($me === null || $me !== $room['hostId']) {
                respondError('Hanya pembuat room yang bisa menambah Bot.', 403);
            }
            if ($room['phase'] !== 'lobby') {
                respondError('Tidak bisa menambah Bot setelah game mulai.');
            }
            if (count($room['players']) >= MAX_PLAYERS) {
                respondError('Room sudah penuh.');
            }
            $id = count($room['players']);
            $room['players'][] = [
                'id'          => $id,
                'color'       => ALL_COLORS[$id],
                'name'        => "Bot {$id}",
                'isBot'       => true,
                'avatarEmoji' => '🤖',
                'avatarFile'  => null,
                'tokenHash'   => null,
                'tokens'      => array_fill(0, (int)$room['tokenCount'], -1),
                'finished'    => false,
                'isAfk'       => false,
                'hearts'      => MAX_HEARTS,
                'rank'        => null,
            ];
            $room['lastEvent'] = "Bot {$id} ditambahkan.";
            $modified = true;
            return $me;
        });
        respond(publicState($out['room'], $out['result']));

    case 'remove_bot':
        $out = withRoom($code, function (array &$room, bool &$modified) use ($token) {
            $me = findPlayerIndexByToken($room, $token);
            if ($me === null || $me !== $room['hostId']) {
                respondError('Hanya pembuat room yang bisa menghapus Bot.', 403);
            }
            if ($room['phase'] !== 'lobby') {
                respondError('Tidak bisa menghapus Bot setelah game mulai.');
            }
            for ($i = count($room['players']) - 1; $i >= 0; $i--) {
                if (!empty($room['players'][$i]['isBot'])) {
                    array_splice($room['players'], $i, 1);
                    foreach ($room['players'] as $idx => &$p) {
                        $p['id'] = $idx;
                        $p['color'] = ALL_COLORS[$idx];
                    }
                    unset($p);
                    $room['lastEvent'] = 'Satu Bot dihapus dari room.';
                    $modified = true;
                    return $me;
                }
            }
            respondError('Tidak ada Bot untuk dihapus.');
        });
        respond(publicState($out['room'], $out['result']));

    case 'kick_player':
        $targetId = isset($input['targetId']) ? (int)$input['targetId'] : -1;
        $out = withRoom($code, function (array &$room, bool &$modified) use ($token, $targetId) {
            $me = findPlayerIndexByToken($room, $token);
            if ($me === null || $me !== $room['hostId']) {
                respondError('Hanya pembuat room yang bisa menghapus pemain.', 403);
            }
            if ($room['phase'] !== 'lobby') {
                respondError('Tidak bisa menghapus pemain setelah game dimulai.');
            }
            if ($targetId === $room['hostId'] || !isset($room['players'][$targetId])) {
                respondError('Pemain tidak valid untuk dihapus.');
            }
            $removed = removeLobbyPlayer($room, $targetId);
            $room['lastEvent'] = "{$removed['name']} dihapus dari room.";
            $modified = true;
            return findPlayerIndexByToken($room, $token);
        });
        respond(publicState($out['room'], $out['result']));

    case 'leave':
        $deleteRoom = false;
        withRoom($code, function (array &$room, bool &$modified) use ($token, &$deleteRoom) {
            $me = findPlayerIndexByToken($room, $token);
            if ($me === null || $room['phase'] !== 'lobby') {
                return null;
            }
            $removed = removeLobbyPlayer($room, $me);
            $hasHuman = false;
            foreach ($room['players'] as $p) {
                if (empty($p['isBot'])) {
                    $hasHuman = true;
                    break;
                }
            }
            if (!$hasHuman) {
                $deleteRoom = true;
                return null;
            }
            $room['lastEvent'] = "{$removed['name']} keluar dari room.";
            $modified = true;
            return null;
        });
        if ($deleteRoom) {
            deleteRoomFiles($code);
        }
        respond(['ok' => true]);

    case 'start':
        $out = withRoom($code, function (array &$room, bool &$modified) use ($token) {
            $me = findPlayerIndexByToken($room, $token);
            if ($me === null || $me !== $room['hostId']) {
                respondError('Hanya pembuat room yang bisa memulai game.', 403);
            }
            if ($room['phase'] !== 'lobby') {
                respondError('Game sudah dimulai.');
            }
            $count = count($room['players']);
            if ($count < 2) {
                respondError('Minimal 2 pemain (atau tambah Bot) untuk mulai.');
            }

            // Kunci warna & geometri papan sesuai jumlah pemain yang hadir
            $cfg = getBoardConfig($count);
            $room['boardPlayers'] = $count;
            foreach ($room['players'] as $idx => &$p) {
                $p['color'] = $cfg['colors'][$idx];
            }
            unset($p);

            $room['phase'] = 'playing';
            $room['turnIndex'] = 0;
            $room['turnPhase'] = 'roll';
            $room['dice'] = null;
            $room['lastRoll'] = null;
            $room['validTokens'] = [];
            $room['consecutiveSixes'] = 0;
            $room['lastEvent'] = "Permainan {$count} pemain dimulai! Giliran {$room['players'][0]['name']}.";
            scheduleBotIfNeeded($room);
            $modified = true;
            return $me;
        });
        respond(publicState($out['room'], $out['result']));

    case 'roll':
        $out = withRoom($code, function (array &$room, bool &$modified) use ($token) {
            $me = findPlayerIndexByToken($room, $token);
            if ($me === null) {
                respondError('Sesi pemain tidak valid.', 403);
            }
            if ($room['phase'] !== 'playing') {
                respondError('Game belum berjalan.');
            }
            if ($room['turnIndex'] !== $me || $room['turnPhase'] !== 'roll') {
                respondError('Belum giliran Anda melempar dadu.');
            }
            $room['players'][$me]['isAfk'] = false;
            performRoll($room, $me);
            $modified = true;
            return $me;
        });
        respond(publicState($out['room'], $out['result']));

    case 'move':
        $tokenIdx = isset($input['tokenIndex']) ? (int)$input['tokenIndex'] : -1;
        $out = withRoom($code, function (array &$room, bool &$modified) use ($token, $tokenIdx) {
            $me = findPlayerIndexByToken($room, $token);
            if ($me === null) {
                respondError('Sesi pemain tidak valid.', 403);
            }
            if ($room['phase'] !== 'playing') {
                respondError('Game belum berjalan.');
            }
            if ($room['turnIndex'] !== $me || $room['turnPhase'] !== 'move') {
                respondError('Belum giliran Anda melangkah.');
            }
            if (!in_array($tokenIdx, $room['validTokens'], true)) {
                respondError('Pion tersebut tidak valid untuk langkah ini.');
            }
            performMove($room, $me, $tokenIdx);
            $modified = true;
            return $me;
        });
        respond(publicState($out['room'], $out['result']));

    case 'rematch':
        $out = withRoom($code, function (array &$room, bool &$modified) use ($token) {
            $me = findPlayerIndexByToken($room, $token);
            if ($me === null || $me !== $room['hostId']) {
                respondError('Hanya pembuat room yang bisa mengulang permainan.', 403);
            }
            $tc = (int)$room['tokenCount'];
            foreach ($room['players'] as &$p) {
                $p['tokens'] = array_fill(0, $tc, -1);
                $p['finished'] = false;
                $p['isAfk'] = false;
                $p['hearts'] = MAX_HEARTS;
                $p['rank'] = null;
            }
            unset($p);
            $room['phase'] = 'playing';
            $room['turnIndex'] = 0;
            $room['turnPhase'] = 'roll';
            $room['dice'] = null;
            $room['lastRoll'] = null;
            $room['consecutiveSixes'] = 0;
            $room['validTokens'] = [];
            $room['winners'] = [];
            $room['lastEvent'] = "Permainan diulang! Giliran {$room['players'][0]['name']}.";
            scheduleBotIfNeeded($room);
            $modified = true;
            return $me;
        });
        respond(publicState($out['room'], $out['result']));

    case 'chat':
        $rawText = (string)($input['text'] ?? '');
        $cleanText = trim(preg_replace('/\s+/', ' ', strip_tags($rawText)) ?? '');
        if ($cleanText === '') {
            respondError('Pesan tidak boleh kosong.');
        }
        $cleanText = function_exists('mb_substr') ? mb_substr($cleanText, 0, 120) : substr($cleanText, 0, 120);

        $out = withRoom($code, function (array &$room, bool &$modified) use ($token, $cleanText) {
            $me = findPlayerIndexByToken($room, $token);
            if ($me === null) {
                respondError('Sesi pemain tidak valid.', 403);
            }
            $player = &$room['players'][$me];
            $now = microtime(true);
            $lastAt = (float)($player['lastChatAt'] ?? 0);
            if ($now - $lastAt < 0.7) {
                respondError('Terlalu cepat mengirim pesan.', 429);
            }
            $player['lastChatAt'] = $now;
            $seq = (int)($room['chatSeq'] ?? 0) + 1;
            $room['chatSeq'] = $seq;
            if (!isset($room['chat']) || !is_array($room['chat'])) {
                $room['chat'] = [];
            }
            $room['chat'][] = [
                'seq'      => $seq,
                'playerId' => $player['id'],
                'name'     => $player['name'],
                'color'    => $player['color'],
                'text'     => $cleanText,
                'ts'       => time(),
            ];
            pruneExpiredChat($room);
            $modified = true;
            return $me;
        });
        respond(publicState($out['room'], $out['result']));

    case 'voice_chat':
        if (empty($_FILES['audio'])) {
            respondError('Data audio tidak diterima server (ukuran mungkin melebihi batas upload server).');
        }
        if ($_FILES['audio']['error'] !== UPLOAD_ERR_OK) {
            respondError('Upload rekaman suara gagal (kode ' . (int)$_FILES['audio']['error'] . ').');
        }
        $fileInfo = $_FILES['audio'];
        if ($fileInfo['size'] < 64 || $fileInfo['size'] > MAX_VOICE_BYTES) {
            respondError('Ukuran rekaman suara terlalu besar (maks. 384 KB / 10 detik).');
        }
        cleanupExpiredVoices();
        if (!is_dir(VOICES_DIR)) {
            @mkdir(VOICES_DIR, 0775, true);
        }
        if (!is_dir(VOICES_DIR) || !is_writable(VOICES_DIR)) {
            respondError('Folder data/voices belum bisa ditulis oleh server.', 500);
        }
        $mimeRaw = strtolower((string)($input['mime'] ?? $fileInfo['type'] ?? ''));
        $ext = 'webm';
        if (strpos($mimeRaw, 'ogg') !== false) {
            $ext = 'ogg';
        } elseif (strpos($mimeRaw, 'mp4') !== false || strpos($mimeRaw, 'm4a') !== false || strpos($mimeRaw, 'aac') !== false) {
            $ext = 'mp4';
        }
        $duration = max(1, min(10, (int)($input['duration'] ?? 1)));
        $tmpName = $fileInfo['tmp_name'];

        $out = withRoom($code, function (array &$room, bool &$modified) use ($token, $tmpName, $ext, $duration, $code) {
            $me = findPlayerIndexByToken($room, $token);
            if ($me === null) {
                respondError('Sesi pemain tidak valid.', 403);
            }
            $player = &$room['players'][$me];
            $now = microtime(true);
            $lastAt = (float)($player['lastVoiceAt'] ?? 0);
            if ($now - $lastAt < 2.0) {
                respondError('Tunggu sebentar sebelum kirim suara lagi.', 429);
            }
            $player['lastVoiceAt'] = $now;

            $seq = (int)($room['chatSeq'] ?? 0) + 1;
            $room['chatSeq'] = $seq;
            $filename = $code . '_' . $seq . '.' . $ext;
            $dest = VOICES_DIR . '/' . $filename;

            $bytes = @file_get_contents($tmpName);
            if ($bytes === false || @file_put_contents($dest, $bytes) === false) {
                respondError('Gagal menyimpan rekaman suara.', 500);
            }

            if (!isset($room['chat']) || !is_array($room['chat'])) {
                $room['chat'] = [];
            }
            $room['chat'][] = [
                'seq'      => $seq,
                'playerId' => $player['id'],
                'name'     => $player['name'],
                'color'    => $player['color'],
                'text'     => '',
                'voiceUrl' => './api.php?action=voice&file=' . rawurlencode($filename),
                'duration' => $duration,
                'ts'       => time(),
            ];
            pruneExpiredChat($room);
            $modified = true;
            return $me;
        });
        respond(publicState($out['room'], $out['result']));

    case 'unafk':
        $out = withRoom($code, function (array &$room, bool &$modified) use ($token) {
            $me = findPlayerIndexByToken($room, $token);
            if ($me === null) {
                respondError('Sesi pemain tidak valid.', 403);
            }
            if ($room['phase'] !== 'playing') {
                respondError('Game belum berjalan.');
            }
            $hearts = (int)($room['players'][$me]['hearts'] ?? MAX_HEARTS);
            if ($hearts <= 0) {
                respondError('Nyawa hati Anda sudah habis.');
            }
            $room['players'][$me]['isAfk'] = false;
            $room['lastEvent'] = "{$room['players'][$me]['name']} kembali aktif!";
            $modified = true;
            return $me;
        });
        respond(publicState($out['room'], $out['result']));

    case 'state':
        if (random_int(1, 30) === 1) {
            cleanupExpiredVoices();
        }
        $out = withRoom($code, function (array &$room, bool &$modified) use ($token) {
            if (maybeRunBotStep($room) || maybeRunTurnTimeout($room)) {
                $modified = true;
            }
            if (pruneExpiredChat($room)) {
                $modified = true;
            }
            return findPlayerIndexByToken($room, $token);
        });
        respond(publicState($out['room'], $out['result']));

    default:
        respondError('Aksi tidak dikenali.');
}

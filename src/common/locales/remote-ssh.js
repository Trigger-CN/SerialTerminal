'use strict';

module.exports = {
  en: {
    sshManualPort: 'Manual SSH forwarding port (advanced)', sshManualHint: 'Only for an externally managed tunnel. Leave unchanged when using the automatic SSH section below.',
    sshTitle: 'SSH reverse tunnel', sshHint: 'Enable the API first. Connect to your server account; SSH allocates a free loopback port. Passwords and key passphrases are kept only in memory. No automatic reconnect.',
    sshHost: 'SSH server', sshPort: 'SSH port', sshUser: 'SSH username', sshTarget: 'CLI target alias (optional)', sshTargetHint: 'Letters, digits, - and _; blank uses the service ID. No manual forwarding port is needed.',
    sshAuth: 'Authentication', sshPasswordAuth: 'Password', sshKeyAuth: 'Private key', sshPassword: 'SSH password', sshKeyFile: 'SSH private key file', sshPassphrase: 'Key passphrase (if encrypted)', sshBrowse: 'Browse',
    sshConnect: 'Connect SSH', sshDisconnect: 'Disconnect SSH', sshIdle: 'Disconnected', sshConnecting: 'Connecting…', sshVerifying: 'Confirm server fingerprint…', sshForwarding: 'Allocating port…', sshConnected: 'Connected', sshDisconnecting: 'Disconnecting…', sshError: 'Connection failed', sshAllocatedPort: 'Allocated port on server',
    sshCommand: 'Run on this server as the SSH user', sshCopy: 'Copy setup command', sshCopied: 'Setup command copied (no API token included).',
    sshCommandHint: 'Requires ./st on the server. Paste into that account’s terminal, enter the API token at the hidden prompt, then check runs automatically. Closing this dialog keeps SSH connected; disabling the API or exiting the app disconnects it. Reconnect may allocate another port: copy the new command.',
    sshTrustTitle: 'Confirm SSH host identity', sshTrustMessage: 'First connection to {host}:{port}', sshTrustHint: 'Compare this SHA256 fingerprint with one obtained independently from the server administrator. Accept only after verification. The application pins it separately from OpenSSH known_hosts.', sshTrustReject: 'Cancel', sshTrustAccept: 'Verified, trust this host',
    sshTimeout: 'SSH connection timed out.', sshAuthFailed: 'SSH authentication failed. Check the password or private key.', sshConnectFailed: 'SSH connection failed. Check the server, port, credentials and network.', sshLost: 'SSH disconnected. Old setup commands are no longer valid.', sshForwardFailed: 'The server refused dynamic loopback forwarding. Check its SSH forwarding policy.', sshHostChanged: 'The pinned SSH host key changed. Connection blocked; verify with the administrator. Do not bypass this check.', sshHostRejected: 'SSH host identity was not approved.', sshHostStoreInvalid: 'Unable to validate or save the application SSH host-key store.'
  },
  'zh-CN': {
    sshManualPort: '手动 SSH 转发端口（高级）', sshManualHint: '仅外部手动隧道使用；使用下方自动 SSH 隧道时无需修改。',
    sshTitle: 'SSH 反向隧道', sshHint: '先启用 API，再连接自己的服务器账号；SSH 自动分配空闲回环端口。密码和私钥口令仅保留在内存中，不自动重连。',
    sshHost: 'SSH 服务器', sshPort: 'SSH 端口', sshUser: 'SSH 用户名', sshTarget: 'CLI 目标别名（可选）', sshTargetHint: '字母、数字、- 和 _；留空使用服务 ID，无需手动配置转发端口。',
    sshAuth: '认证方式', sshPasswordAuth: '密码', sshKeyAuth: '私钥', sshPassword: 'SSH 密码', sshKeyFile: 'SSH 私钥文件', sshPassphrase: '私钥口令（加密时填写）', sshBrowse: '浏览',
    sshConnect: '连接 SSH', sshDisconnect: '断开 SSH', sshIdle: '未连接', sshConnecting: '正在连接…', sshVerifying: '请确认服务器指纹…', sshForwarding: '正在分配端口…', sshConnected: '已连接', sshDisconnecting: '正在断开…', sshError: '连接失败', sshAllocatedPort: '服务器分配端口',
    sshCommand: '在该服务器的 SSH 用户终端执行', sshCopy: '复制配置命令', sshCopied: '已复制配置命令（不含 API 令牌）。',
    sshCommandHint: '服务器需已有 ./st。复制到该账号终端执行，按隐藏提示输入 API 令牌后自动检查。关闭此窗口不影响隧道；停用 API 或退出应用会断开。重连可能分配新端口，请重新复制命令。',
    sshTrustTitle: '确认 SSH 服务器身份', sshTrustMessage: '首次连接 {host}:{port}', sshTrustHint: '请与通过独立途径从服务器管理员取得的 SHA256 指纹核对，确认一致后再信任。应用单独保存指纹，不修改 OpenSSH known_hosts。', sshTrustReject: '取消', sshTrustAccept: '已核对，信任此服务器',
    sshTimeout: 'SSH 连接超时。', sshAuthFailed: 'SSH 认证失败，请检查密码或私钥。', sshConnectFailed: 'SSH 连接失败，请检查服务器、端口、凭据和网络。', sshLost: 'SSH 已断开，旧配置命令不再有效。', sshForwardFailed: '服务器拒绝动态回环转发，请检查 SSH 转发策略。', sshHostChanged: '已保存的 SSH 主机密钥发生变化，已阻止连接；请联系管理员核实，不要绕过检查。', sshHostRejected: '尚未批准 SSH 服务器身份。', sshHostStoreInvalid: '无法校验或保存应用的 SSH 主机指纹记录。'
  },
  'zh-TW': {
    sshManualPort: '手動 SSH 轉送連接埠（進階）', sshManualHint: '僅外部手動通道使用；使用下方自動 SSH 通道時無須修改。',
    sshTitle: 'SSH 反向通道', sshHint: '先啟用 API，再連線自己的伺服器帳號；SSH 自動分配可用回環連接埠。密碼和私鑰密語只保留於記憶體，不自動重連。',
    sshHost: 'SSH 伺服器', sshPort: 'SSH 連接埠', sshUser: 'SSH 使用者名稱', sshTarget: 'CLI 目標別名（選填）', sshTargetHint: '字母、數字、- 和 _；留空使用服務 ID，無須手動設定轉送連接埠。',
    sshAuth: '驗證方式', sshPasswordAuth: '密碼', sshKeyAuth: '私鑰', sshPassword: 'SSH 密碼', sshKeyFile: 'SSH 私鑰檔案', sshPassphrase: '私鑰密語（已加密時填寫）', sshBrowse: '瀏覽',
    sshConnect: '連線 SSH', sshDisconnect: '中斷 SSH', sshIdle: '未連線', sshConnecting: '正在連線…', sshVerifying: '請確認伺服器指紋…', sshForwarding: '正在分配連接埠…', sshConnected: '已連線', sshDisconnecting: '正在中斷…', sshError: '連線失敗', sshAllocatedPort: '伺服器分配連接埠',
    sshCommand: '在該伺服器的 SSH 使用者終端執行', sshCopy: '複製設定命令', sshCopied: '已複製設定命令（不含 API 權杖）。',
    sshCommandHint: '伺服器須已有 ./st。貼至該帳號終端執行，依隱藏提示輸入 API 權杖後自動檢查。關閉視窗不影響通道；停用 API 或結束應用會中斷。重新連線可能分配新連接埠，請重新複製命令。',
    sshTrustTitle: '確認 SSH 伺服器身分', sshTrustMessage: '首次連線 {host}:{port}', sshTrustHint: '請與透過獨立途徑從管理員取得的 SHA256 指紋核對，確認一致後再信任。應用獨立儲存指紋，不修改 OpenSSH known_hosts。', sshTrustReject: '取消', sshTrustAccept: '已核對，信任此伺服器',
    sshTimeout: 'SSH 連線逾時。', sshAuthFailed: 'SSH 驗證失敗，請檢查密碼或私鑰。', sshConnectFailed: 'SSH 連線失敗，請檢查伺服器、連接埠、憑證和網路。', sshLost: 'SSH 已中斷，舊設定命令不再有效。', sshForwardFailed: '伺服器拒絕動態回環轉送，請檢查 SSH 轉送原則。', sshHostChanged: '儲存的 SSH 主機金鑰已變更，已封鎖連線；請聯絡管理員核實，勿略過檢查。', sshHostRejected: '尚未核准 SSH 伺服器身分。', sshHostStoreInvalid: '無法驗證或儲存應用的 SSH 主機指紋記錄。'
  },
  ja: {
    sshManualPort: '手動 SSH 転送ポート（詳細）', sshManualHint: '外部で管理するトンネル専用です。下の自動 SSH 接続では変更不要です。',
    sshTitle: 'SSH リバーストンネル', sshHint: 'API を有効にしてサーバーの自分のアカウントへ接続します。空きループバックポートは自動割当です。パスワードと鍵のパスフレーズはメモリーのみ、自動再接続なし。',
    sshHost: 'SSH サーバー', sshPort: 'SSH ポート', sshUser: 'SSH ユーザー名', sshTarget: 'CLI ターゲット別名（任意）', sshTargetHint: '英数字、-、_ を使用。空欄はサービス ID。転送ポートの手動設定は不要です。',
    sshAuth: '認証方式', sshPasswordAuth: 'パスワード', sshKeyAuth: '秘密鍵', sshPassword: 'SSH パスワード', sshKeyFile: 'SSH 秘密鍵ファイル', sshPassphrase: '鍵のパスフレーズ（暗号化時）', sshBrowse: '参照',
    sshConnect: 'SSH 接続', sshDisconnect: 'SSH 切断', sshIdle: '未接続', sshConnecting: '接続中…', sshVerifying: 'サーバー指紋を確認…', sshForwarding: 'ポート割当中…', sshConnected: '接続済み', sshDisconnecting: '切断中…', sshError: '接続失敗', sshAllocatedPort: 'サーバー割当ポート',
    sshCommand: 'このサーバーの SSH ユーザー端末で実行', sshCopy: '設定コマンドをコピー', sshCopied: '設定コマンドをコピーしました（API トークンなし）。',
    sshCommandHint: 'サーバーに ./st が必要です。同じアカウントの端末へ貼り付け、非表示入力で API トークンを渡すと自動確認します。画面を閉じても接続は継続。API 停止またはアプリ終了で切断します。再接続時は新しいコマンドをコピーしてください。',
    sshTrustTitle: 'SSH サーバーの本人確認', sshTrustMessage: '{host}:{port} への初回接続', sshTrustHint: '管理者から別経路で入手した SHA256 指紋と照合してから信頼してください。指紋はアプリ独自に保存し、OpenSSH known_hosts は変更しません。', sshTrustReject: 'キャンセル', sshTrustAccept: '照合済み、このサーバーを信頼',
    sshTimeout: 'SSH 接続がタイムアウトしました。', sshAuthFailed: 'SSH 認証失敗。パスワードまたは秘密鍵を確認してください。', sshConnectFailed: 'SSH 接続失敗。サーバー、ポート、認証情報、ネットワークを確認してください。', sshLost: 'SSH が切断されました。古い設定コマンドは無効です。', sshForwardFailed: '動的ループバック転送が拒否されました。SSH 転送ポリシーを確認してください。', sshHostChanged: '保存済み SSH ホスト鍵が変更されています。接続を遮断しました。管理者に確認し、検査を回避しないでください。', sshHostRejected: 'SSH サーバーの本人確認が承認されていません。', sshHostStoreInvalid: 'アプリの SSH ホスト鍵記録を検証または保存できません。'
  },
  fr: {
    sshManualPort: 'Port de transfert SSH manuel (avancé)', sshManualHint: 'Pour un tunnel géré séparément uniquement. Inchangé avec le SSH automatique ci-dessous.',
    sshTitle: 'Tunnel SSH inverse', sshHint: 'Activez l’API puis connectez votre compte serveur. Le port de bouclage libre est attribué automatiquement. Mots de passe et phrases secrètes restent en mémoire. Pas de reconnexion automatique.',
    sshHost: 'Serveur SSH', sshPort: 'Port SSH', sshUser: 'Utilisateur SSH', sshTarget: 'Alias de cible CLI (facultatif)', sshTargetHint: 'Lettres, chiffres, - et _ ; vide : ID du service. Aucun port de transfert à choisir.',
    sshAuth: 'Authentification', sshPasswordAuth: 'Mot de passe', sshKeyAuth: 'Clé privée', sshPassword: 'Mot de passe SSH', sshKeyFile: 'Fichier de clé privée SSH', sshPassphrase: 'Phrase secrète (clé chiffrée)', sshBrowse: 'Parcourir',
    sshConnect: 'Connecter SSH', sshDisconnect: 'Déconnecter SSH', sshIdle: 'Déconnecté', sshConnecting: 'Connexion…', sshVerifying: 'Confirmez l’empreinte…', sshForwarding: 'Attribution du port…', sshConnected: 'Connecté', sshDisconnecting: 'Déconnexion…', sshError: 'Échec de connexion', sshAllocatedPort: 'Port attribué sur le serveur',
    sshCommand: 'À exécuter dans le terminal du compte SSH sur ce serveur', sshCopy: 'Copier la commande', sshCopied: 'Commande copiée (sans jeton API).',
    sshCommandHint: './st doit être installé sur le serveur. Collez dans le terminal du compte, saisissez le jeton API masqué ; la vérification suit. Fermer cette fenêtre conserve le tunnel ; arrêter l’API ou l’application le coupe. Après reconnexion, copiez la nouvelle commande.',
    sshTrustTitle: 'Vérifier l’identité SSH', sshTrustMessage: 'Première connexion à {host}:{port}', sshTrustHint: 'Comparez cette empreinte SHA256 à celle obtenue séparément auprès de l’administrateur. N’acceptez qu’après vérification. Le stockage de l’application est distinct du known_hosts OpenSSH.', sshTrustReject: 'Annuler', sshTrustAccept: 'Vérifié, faire confiance',
    sshTimeout: 'Délai de connexion SSH dépassé.', sshAuthFailed: 'Authentification SSH refusée. Vérifiez le mot de passe ou la clé.', sshConnectFailed: 'Connexion SSH impossible. Vérifiez serveur, port, identifiants et réseau.', sshLost: 'SSH déconnecté. Les anciennes commandes ne sont plus valides.', sshForwardFailed: 'Transfert dynamique de bouclage refusé. Vérifiez la politique SSH du serveur.', sshHostChanged: 'La clé SSH enregistrée a changé. Connexion bloquée ; consultez l’administrateur sans contourner ce contrôle.', sshHostRejected: 'Identité du serveur SSH non approuvée.', sshHostStoreInvalid: 'Impossible de vérifier ou enregistrer les empreintes SSH de l’application.'
  },
  de: {
    sshManualPort: 'Manueller SSH-Weiterleitungsport (erweitert)', sshManualHint: 'Nur für extern verwaltete Tunnel. Bei automatischem SSH unten unverändert lassen.',
    sshTitle: 'SSH-Rückwärtstunnel', sshHint: 'Zuerst API aktivieren, dann mit dem eigenen Serverkonto verbinden. Ein freier Loopback-Port wird automatisch zugewiesen. Passwörter und Schlüsselpassphrasen bleiben im Speicher. Keine automatische Neuverbindung.',
    sshHost: 'SSH-Server', sshPort: 'SSH-Port', sshUser: 'SSH-Benutzername', sshTarget: 'CLI-Zielalias (optional)', sshTargetHint: 'Buchstaben, Ziffern, - und _; leer: Dienst-ID. Kein Weiterleitungsport muss gewählt werden.',
    sshAuth: 'Authentifizierung', sshPasswordAuth: 'Passwort', sshKeyAuth: 'Privater Schlüssel', sshPassword: 'SSH-Passwort', sshKeyFile: 'Private SSH-Schlüsseldatei', sshPassphrase: 'Passphrase (bei verschlüsseltem Schlüssel)', sshBrowse: 'Durchsuchen',
    sshConnect: 'SSH verbinden', sshDisconnect: 'SSH trennen', sshIdle: 'Getrennt', sshConnecting: 'Verbindung…', sshVerifying: 'Serverfingerabdruck bestätigen…', sshForwarding: 'Port wird zugewiesen…', sshConnected: 'Verbunden', sshDisconnecting: 'Wird getrennt…', sshError: 'Verbindung fehlgeschlagen', sshAllocatedPort: 'Zugewiesener Serverport',
    sshCommand: 'Im Terminal des SSH-Benutzers auf diesem Server ausführen', sshCopy: 'Einrichtungsbefehl kopieren', sshCopied: 'Einrichtungsbefehl kopiert (ohne API-Token).',
    sshCommandHint: './st muss auf dem Server vorhanden sein. Im Terminal dieses Kontos einfügen, API-Token verdeckt eingeben; die Prüfung folgt automatisch. Schließen dieses Fensters hält den Tunnel offen. API-Stopp oder App-Ende trennt ihn. Nach Neuverbindung den neuen Befehl kopieren.',
    sshTrustTitle: 'SSH-Serveridentität bestätigen', sshTrustMessage: 'Erste Verbindung mit {host}:{port}', sshTrustHint: 'SHA256-Fingerabdruck mit einem unabhängig vom Administrator erhaltenen Wert vergleichen. Erst danach vertrauen. Die App speichert ihn getrennt von OpenSSH known_hosts.', sshTrustReject: 'Abbrechen', sshTrustAccept: 'Geprüft, diesem Server vertrauen',
    sshTimeout: 'Zeitüberschreitung bei SSH.', sshAuthFailed: 'SSH-Authentifizierung fehlgeschlagen. Passwort oder Schlüssel prüfen.', sshConnectFailed: 'SSH-Verbindung fehlgeschlagen. Server, Port, Zugangsdaten und Netzwerk prüfen.', sshLost: 'SSH getrennt. Alte Einrichtungsbefehle sind ungültig.', sshForwardFailed: 'Dynamische Loopback-Weiterleitung abgelehnt. SSH-Richtlinie des Servers prüfen.', sshHostChanged: 'Der gespeicherte SSH-Hostschlüssel hat sich geändert. Verbindung blockiert; Administrator fragen, Prüfung nicht umgehen.', sshHostRejected: 'SSH-Serveridentität nicht bestätigt.', sshHostStoreInvalid: 'SSH-Hostschlüsselspeicher der App kann nicht geprüft oder gespeichert werden.'
  },
  ru: {
    sshManualPort: 'Порт ручного SSH-туннеля (дополнительно)', sshManualHint: 'Только для внешнего туннеля. При автоматическом SSH ниже менять не нужно.',
    sshTitle: 'Обратный SSH-туннель', sshHint: 'Включите API и подключите свою учётную запись сервера. Свободный loopback-порт назначается автоматически. Пароли и фразы ключей хранятся только в памяти. Автопереподключения нет.',
    sshHost: 'SSH-сервер', sshPort: 'Порт SSH', sshUser: 'Имя пользователя SSH', sshTarget: 'Псевдоним цели CLI (необязательно)', sshTargetHint: 'Латиница, цифры, - и _; пусто — ID службы. Порт перенаправления выбирать не нужно.',
    sshAuth: 'Аутентификация', sshPasswordAuth: 'Пароль', sshKeyAuth: 'Закрытый ключ', sshPassword: 'Пароль SSH', sshKeyFile: 'Файл закрытого ключа SSH', sshPassphrase: 'Парольная фраза зашифрованного ключа', sshBrowse: 'Обзор',
    sshConnect: 'Подключить SSH', sshDisconnect: 'Отключить SSH', sshIdle: 'Отключено', sshConnecting: 'Подключение…', sshVerifying: 'Подтвердите отпечаток…', sshForwarding: 'Назначение порта…', sshConnected: 'Подключено', sshDisconnecting: 'Отключение…', sshError: 'Ошибка подключения', sshAllocatedPort: 'Назначенный порт сервера',
    sshCommand: 'Выполните в терминале SSH-пользователя на этом сервере', sshCopy: 'Копировать команду настройки', sshCopied: 'Команда скопирована (без API-токена).',
    sshCommandHint: 'На сервере нужен ./st. Вставьте в терминал своей учётной записи, введите API-токен скрыто; проверка запустится автоматически. Закрытие окна сохраняет туннель; остановка API или выход из приложения отключает его. После переподключения скопируйте новую команду.',
    sshTrustTitle: 'Подтверждение SSH-сервера', sshTrustMessage: 'Первое подключение к {host}:{port}', sshTrustHint: 'Сверьте SHA256-отпечаток с полученным от администратора по независимому каналу. Доверяйте только после проверки. Приложение хранит отпечаток отдельно от OpenSSH known_hosts.', sshTrustReject: 'Отмена', sshTrustAccept: 'Проверено, доверять серверу',
    sshTimeout: 'Время подключения SSH истекло.', sshAuthFailed: 'Ошибка аутентификации SSH. Проверьте пароль или ключ.', sshConnectFailed: 'Не удалось подключить SSH. Проверьте сервер, порт, учётные данные и сеть.', sshLost: 'SSH отключён. Старые команды настройки недействительны.', sshForwardFailed: 'Динамическое loopback-перенаправление запрещено. Проверьте политику SSH-сервера.', sshHostChanged: 'Сохранённый ключ SSH-сервера изменился. Подключение заблокировано; обратитесь к администратору, не обходите проверку.', sshHostRejected: 'Личность SSH-сервера не подтверждена.', sshHostStoreInvalid: 'Невозможно проверить или сохранить отпечатки SSH-серверов приложения.'
  }
};

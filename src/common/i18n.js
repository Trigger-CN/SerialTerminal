const translations = {
  'en': {
    appTitle: 'Serial Terminal',
    prefsTitle: 'Preferences',
    updateDialog: {
      releaseLabel: 'Release:',
      dateLabel: 'Date:',
      releaseNotesLabel: 'Release Notes:',
      releaseNotesUnavailable: 'Network error or release notes unavailable.',
      updateNow: 'Update Now',
      notNow: 'Not Now',
      skipThisVersion: 'Skip This Version',
      softwareUpdateTitle: 'Software Update',
      versionAvailable: 'Version {version} is available.',
      foundOnStartup: 'An update was found during startup.',
      newUpdateAvailable: 'A new update is available.',
      newVersionFallback: 'new version',
      installAndRestart: 'Install and Restart',
      later: 'Later',
      updateReadyTitle: 'Update Ready',
      versionDownloaded: 'Version {version} has been downloaded.',
      restartToInstall: 'Restart the application now to install the update.',
      manualDownloadHint: 'If the download fails or is slow, download it manually:',
      manualDownload: 'Download EXE',
      updateChannel: 'Update channel'
    },
    common: {
      none: 'None',
      loading: 'Loading...',
      noHistory: 'No history',
      emptyContent: 'Empty content'
    },
    main: {
      selectPort: 'Select Port',
      selectSerialPort: 'Select Serial Port',
      refreshPorts: 'Refresh Ports',
      baudRate: 'Baud Rate',
      customBaudRate: 'Baud Rate',
      backToList: 'Back to list',
      connect: 'Connect',
      disconnect: 'Disconnect',
      clearLog: 'Clear Log',
      clearTerminalOutput: 'Clear Terminal Output',
      openLogFolder: 'Open Log Folder',
      disconnected: 'Disconnected',
      connected: 'Connected',
      settingsTab: 'Settings',
      searchTab: 'Search',
      sendTab: 'Send',
      dataBits8: 'Data Bits: 8',
      dataBits7: 'Data Bits: 7',
      dataBits6: 'Data Bits: 6',
      dataBits5: 'Data Bits: 5',
      stopBits1: 'Stop Bits: 1',
      stopBits15: 'Stop Bits: 1.5',
      stopBits2: 'Stop Bits: 2',
      parityNone: 'Parity: None',
      parityEven: 'Parity: Even',
      parityOdd: 'Parity: Odd',
      parityMark: 'Parity: Mark',
      paritySpace: 'Parity: Space',
      encodingUtf8: 'Enc: UTF-8',
      encodingAscii: 'Enc: ASCII',
      encodingHex: 'Enc: Hex',
      encodingGbk: 'Enc: GBK',
      newlineCrlf: 'NL: CRLF / CRLF',
      newlineLf: 'NL: LF / LF',
      newlineCr: 'NL: CR / CR',
      receiveSettings: 'Receive',
      sendSettings: 'Send',
      showTime: 'Show Time',
      showLineNo: 'Show Line #',
      echoSentData: 'Show Sent Data',
      echoSentDataBoth: 'Text + HEX',
      echoSentDataFilter: 'In Filter Tabs',
      showSentOnly: 'Only show sent data',
      sentOnly: 'SENT',
      txLabel: 'TX',
      searchPlaceholder: 'Search...',
      searchResultEmpty: 'Enter text to search',
      searchResultZero: 'No results',
      searchResultCount: '{current} / {total}',
      prev: 'Prev',
      next: 'Next',
      regex: 'Regex',
      caseSensitive: 'Case Sensitive',
      wholeWord: 'Whole Word',
      autoSend: 'Auto Send',
      autoSendText: 'Text to auto send...',
      quickSendList: 'Quick Send List',
      label: 'Label',
      contentMultiLine: 'Content (multi-line)',
      addToList: '+ Add to List',
      globalSettings: 'Settings',
       sidebarQuickTools: 'Quick tools',
       quickSendShortcuts: 'Quick send shortcuts',
       quickSidebarSettings: 'Sidebar shortcut settings',
       addToSidebar: 'Add to collapsed sidebar',
       sidebarShortcutText: 'Shortcut text',
       sidebarShortcutColor: 'Background color',
      expandSidebar: 'Expand sidebar',
      collapseSidebar: 'Collapse sidebar',
      toggleInput: 'Input',
      toggleInputShow: 'Show input panel',
      toggleInputHide: 'Hide input panel',
      mainTerminal: 'Main Terminal',
      shell: 'Shell',
      shellTitle: 'Shell {index}',
      shellTextModeEnabled: 'Text mode enabled',
      newShellTab: 'New Shell Tab',
      newFilterTab: 'New Filter Tab',
      newCmdTab: 'New CMD Tab',
      newPowerShellTab: 'New PowerShell Tab',
      newBashTab: 'New Bash Tab',
      shellPanel: 'Shell Panel',
      closeShellPanel: 'Close Shell Panel',
      newShellSession: 'New Shell Session',
      activeShellSessions: 'Active Sessions',
      noActiveShellSessions: 'No active shell sessions',
      shellOptions: 'Shell Options',
      shellAutoCRLF: 'Auto CRLF on Enter',
      shellClearOnRestart: 'Clear on Restart',
      manageShellProfiles: 'Manage Profiles...',
      noShellProfiles: 'No shell profiles configured',
      defaultProfile: 'Default',
      splitHorizontal: 'Move to Right Split',
      splitVertical: 'Move to Bottom Split',
      moveToOtherPane: 'Move to Other Pane',
      closeSplit: 'Close Split',
      filter: 'Filter',
      closeTab: 'Close Tab',
      filterText: 'Filter text...',
      matchCase: 'Match Case',
      useRegex: 'Use Regular Expression',
      sendInputPlaceholder: 'Type data to send...',
      send: 'Send',
      addToQuickSend: 'Add to Quick Send',
      addQuickSendShort: '+Quick',
      contextCopy: 'Copy',
      contextCopyAll: 'Copy All',
      contextFindSelection: 'Find Selection',
      contextClearTerminal: 'Clear Terminal',
      contextPasteAndSend: 'Paste and Send',
      contextSendSelection: 'Send Selection',
      contextCreateFilterFromSelection: 'Create Filter Tab from Selection',
      contextUseSelectionAsFilter: 'Use Selection as Filter',
      contextAppendSelectionToFilter: 'Append Selection to Filter',
      contextLocateInMainTerminal: 'Locate in Main Terminal',
      contextToggleMatchCase: 'Match Case',
      contextToggleRegex: 'Regex',
      contextCloseFilterTab: 'Close Filter Tab',
      contextCloseShellTab: 'Close Shell Tab',
      contextRestartShell: 'Restart Shell',
      contextToggleShellTextMode: 'Text Mode (select text)',
      splitHorizontal: 'Move to Right Split',
      splitVertical: 'Move to Bottom Split',
      moveToOtherPane: 'Move to Other Pane',
      closeSplit: 'Close Split',
      quickSendDefaultLabel: 'New Command',
      sendOnEnterToggle: 'Send on Enter',
      appendCrLfToggle: 'Append CRLF',
      inputSettings: 'Input settings',
      autoSendToggle: 'Auto Send',
      shortcutSendToggle: 'Shortcut Send',
      lastSentNone: 'Last sent: None',
      lastSent: 'Last sent: {value}',
      sendHistory: 'Send History',
      shellStarting: 'Starting shell...',
      shellClosed: 'Shell tab closed',
      shellExited: 'Shell exited: {code}',
      shellStartFailed: 'Failed to start shell: {error}',
      connectedTo: '--- Connected to {path} at {baudRate} baud ({dataBits}N{stopBits}) ---',
      failedToConnect: 'Failed to connect: {error}',
      serialDisconnected: 'Serial port disconnected',
      serialPortInUse: 'Port {port} is already open in {group}. Disconnect it there first.',
      errorPrefix: '[ERROR] {error}',
      rx: 'RX',
      tx: 'TX',
    },
    prefs: {
      appearance: 'Appearance',
      terminal: 'Terminal',
      highlighting: 'Highlighting',
      logging: 'Logging',
      shellProfiles: 'Shell Profiles',
      shellProfilesDesc: 'Configure custom shell profiles for the shell sidebar. Similar to Windows Terminal profiles.',
      addShellProfile: '+ Add Shell Profile',
      shellProfileNamePlaceholder: 'Profile name (e.g. Git Bash)',
      shellProfileExecPlaceholder: 'Executable path (e.g. C:\\path\\to\\shell.exe)',
      shellProfileArgsPlaceholder: 'Arguments (e.g. -i -l)',
      selectShellExecutable: 'Select Shell Executable',
      setAsDefaultShellProfile: 'Set as default shell',
      about: 'About',
      appearanceSettings: 'Appearance Settings',
      language: 'Language',
      englishFontFamily: 'English Font Family',
      chineseFallbackFontFamily: 'Chinese/Fallback Font Family',
      fontSize: 'Font Size (px)',
      textColor: 'Text Color',
      backgroundColor: 'Background Color',
      timestampColor: 'Timestamp Color',
      lineNumberColor: 'Line Number Color',
      terminalSettings: 'Terminal Settings',
      scrollbackLimit: 'Scrollback Limit (lines)',
      scrollbackHelp: 'Maximum number of lines to keep in the terminal buffer. Higher values use more memory.',
      historyBufferSize: 'History Buffer Size (characters)',
      historyBufferHelp: 'Size of the history buffer for new windows (in characters). Approx 1MB = 1,000,000 chars.',
      mouseWheelScrollLines: 'Mouse Wheel Scroll Lines',
      mouseWheelScrollHelp: 'Number of lines to scroll per mouse wheel tick in the terminal display.',
      highlightColors: 'Highlight Colors',
      searchHighlightBackground: 'Search Highlight Background',
      searchHighlightForeground: 'Search Highlight Text',
      filterHighlightBackground: 'Filter Highlight Background',
      filterHighlightForeground: 'Filter Highlight Text',
      selectionHighlightBackground: 'Selection Highlight Background',
      selectionHighlightForeground: 'Selection Highlight Text',
      keywordHighlighting: 'Keyword Highlighting',
      addRule: '+ Add New Rule',
      resetHighlightDefaults: 'Reset Highlight Defaults',
      enableDisable: 'Enable/Disable',
      regexPlaceholder: 'Regex (e.g. error)',
      removeRule: 'Remove Rule',
      loggingSettings: 'Logging Settings',
      enableAutomaticLogging: 'Enable Automatic Logging',
      logSavePath: 'Log Save Path',
      browse: 'Browse...',
      fileNameFormat: 'File Name Format',
      fileNamePlaceholder: 'log_%Y-%m-%d_%H-%M-%S.txt',
      supportedTags: 'Supported tags: %Y, %m, %d, %H, %M, %S',
      saveAllTabsLogToFiles: 'Save logs from all tabs to files',
      stripAnsiInLog: 'Strip ANSI color codes from log files',
      tabLogTagsHelp: 'When enabled for all tabs, supports %tab for tab title.',
      logFileSuffix: 'Log File Suffix',
      logFileSuffixPlaceholder: '.txt',
      textEncoding: 'Text Encoding',
      aboutSerialTerminal: 'About SerialTerminal',
      version: 'Version',
      author: 'Author',
      github: 'GitHub',
      softwareUpdate: 'Software Update',
      currentVersionUpToDate: 'Current version is up to date.',
      checkForUpdates: 'Check for Updates',
      restartInstall: 'Restart & Install',
      resetDefaults: 'Reset Defaults',
      openConfigFolder: 'Open Config Folder',
      cancel: 'Cancel',
      saveApply: 'Save & Apply',
      systemFonts: 'System Fonts',
      confirmReset: 'Are you sure you want to reset all settings to defaults? This cannot be undone.',
      checkingForUpdates: 'Checking for updates...',
      updateAvailable: 'Update available: {version}. Downloading...',
      latestVersion: 'You are on the latest version.',
      updateFailedNetwork: 'Update failed (Network Error).',
      downloadFromGithub: 'Download manually from GitHub',
      error: 'Error: {message}',
      downloading: 'Downloading... {percent}%',
      updateDownloaded: 'Update downloaded ({version}). Ready to install.',
      updateSkipped: 'This version was skipped.', downloadOlderVersions: "Download Older Versions", releaseHistoryHint: "Downloads come from GitHub. Pick a version to download its installer.", releaseStateCurrent: "Current", releaseStateNewer: "Newer", releaseStateOlder: "Older", releaseHistoryEmpty: "No downloadable versions found.", releaseHistoryFailed: "Could not load the version list. Check your network connection and try again.", releaseHistoryRateLimited: "GitHub rate limit reached. Please try again later.", releasePublished: "Released", releaseSize: "Size", releaseAsset: "Installer", releaseConfirmTitle: "Download Installer", releaseConfirmMessage: "Download the installer for version {version}?", releaseOverwriteWarning: "Installing version {version} will replace the version you are running now. Your settings and logs are kept.", releaseConfirmDownload: "Download", releaseDownloading: "Downloading version {version}...", releaseDownloaded: "Version {version} was downloaded and the installer was opened. Saved to: {path}", releaseDownloadedNotOpened: "Version downloaded to {path}, but the installer could not be opened automatically. Please run it manually.", releaseDownloadCancelled: "Download cancelled.", releaseDownloadFailed: "Download failed: {message}",
      updateAvailableManual: 'Update available: {version}. Choose how to proceed in the app prompt.',
      updateInstallLater: 'The update is downloaded and can be installed later.'
    },
    languages: {
      en: 'English',
      zhCN: '简体中文',
      zhTW: '繁體中文',
      fr: 'Français',
      ru: 'Русский',
      de: 'Deutsch'
    }
  },
  'zh-CN': {
    appTitle: '串口终端',
    prefsTitle: '设置',
    updateDialog: {
      releaseLabel: '版本：',
      dateLabel: '日期：',
      releaseNotesLabel: '更新说明：',
      releaseNotesUnavailable: '网络异常或无法获取更新说明。',
      updateNow: '立即更新',
      notNow: '暂不更新',
      skipThisVersion: '跳过此版本',
      softwareUpdateTitle: '软件更新',
      versionAvailable: '发现新版本 {version}。',
      foundOnStartup: '启动时检测到新更新。',
      newUpdateAvailable: '检测到新更新。',
      newVersionFallback: '新版本',
      installAndRestart: '安装并重启',
      later: '稍后',
      updateReadyTitle: '更新已就绪',
      versionDownloaded: '版本 {version} 已下载完成。',
      restartToInstall: '现在重启应用以安装更新。',
      manualDownloadHint: '如果下载失败或速度过慢，可以手动下载：',
      manualDownload: '下载 EXE 安装包',
      updateChannel: '更新渠道'
    },
    common: {
      none: '暂无',
      loading: '加载中...',
      noHistory: '暂无历史',
      emptyContent: '空内容'
    },
    main: {
      shellTextModeEnabled: '已开启文本模式',
      contextToggleShellTextMode: '文本模式（选择终端文本）',
      contextCloseShellTab: '关闭 Shell 标签页',
      contextRestartShell: '重启 Shell',
      selectPort: '选择串口', selectSerialPort: '选择串口', refreshPorts: '刷新串口', baudRate: '波特率', customBaudRate: '波特率', backToList: '返回列表', connect: '连接', disconnect: '断开', clearLog: '清空日志', clearTerminalOutput: '清空终端输出', openLogFolder: '打开日志文件夹', disconnected: '未连接', connected: '已连接', settingsTab: '设置', searchTab: '搜索', sendTab: '发送', dataBits8: '数据位: 8', dataBits7: '数据位: 7', dataBits6: '数据位: 6', dataBits5: '数据位: 5', stopBits1: '停止位: 1', stopBits15: '停止位: 1.5', stopBits2: '停止位: 2', parityNone: '校验: 无', parityEven: '校验: 偶', parityOdd: '校验: 奇', parityMark: '校验: Mark', paritySpace: '校验: Space', encodingUtf8: '编码: UTF-8', encodingAscii: '编码: ASCII', encodingHex: '编码: Hex', encodingGbk: '编码: GBK', newlineCrlf: '换行: CRLF / CRLF', newlineLf: '换行: LF / LF', newlineCr: '换行: CR / CR', showTime: '显示时间', showLineNo: '显示行号', searchPlaceholder: '搜索...', searchResultEmpty: '输入内容后搜索', searchResultZero: '无结果', searchResultCount: '{current} / {total}', prev: '上一个', next: '下一个', regex: '正则', caseSensitive: '区分大小写', wholeWord: '整词匹配', autoSend: '自动发送', autoSendText: '自动发送文本...', quickSendList: '快捷发送列表', label: '标签', contentMultiLine: '内容（多行）', addToList: '+ 添加到列表', globalSettings: '设置', toggleInput: '输入框', toggleInputShow: '显示输入框', toggleInputHide: '隐藏输入框', mainTerminal: '主终端', shell: 'Shell', shellTitle: 'Shell {index}', newShellTab: '新建 Shell 标签页', newFilterTab: '新建过滤标签页', newCmdTab: '新建 CMD 标签页', newPowerShellTab: '新建 PowerShell 标签页', newBashTab: '新建 Bash 标签页', shellPanel: 'Shell 面板', closeShellPanel: '关闭 Shell 面板', newShellSession: '新建 Shell 会话', activeShellSessions: '活跃会话', noActiveShellSessions: '无活跃 Shell 会话', shellOptions: 'Shell 选项', shellAutoCRLF: '回车时自动添加 CRLF', shellClearOnRestart: '重启时清空', manageShellProfiles: '管理配置文件...', noShellProfiles: '未配置 Shell 配置文件', defaultProfile: '默认', splitHorizontal: '左右分屏', splitVertical: '上下分屏', moveToOtherPane: '移动到另一个分屏', closeSplit: '关闭分屏', filter: '过滤', closeTab: '关闭标签页', filterText: '过滤文本...', matchCase: '区分大小写', useRegex: '使用正则表达式', sendInputPlaceholder: '输入要发送的内容...', send: '发送', addToQuickSend: '加入快捷发送', addQuickSendShort: '+快捷', contextCopy: '复制', contextCopyAll: '复制全部', contextFindSelection: '查找选中内容', contextClearTerminal: '清空终端', contextPasteAndSend: '粘贴并发送', contextSendSelection: '发送选中内容', contextCreateFilterFromSelection: '用选中文本新建过滤标签页', contextUseSelectionAsFilter: '用选中文本作为过滤条件', contextAppendSelectionToFilter: '将选中文本追加到过滤条件', contextLocateInMainTerminal: '在主终端中定位', contextToggleMatchCase: '区分大小写', contextToggleRegex: '正则', contextCloseFilterTab: '关闭过滤标签页', quickSendDefaultLabel: '新指令', sendOnEnterToggle: '按回车发送', appendCrLfToggle: '末尾追加 CRLF', inputSettings: '输入框设置', autoSendToggle: '自动发送', shortcutSendToggle: '快捷键发送', lastSentNone: '上一条发送：暂无', lastSent: '上一条发送：{value}', shellStarting: '正在启动 Shell...', shellClosed: '已关闭 Shell 标签页', shellExited: 'Shell 已退出：{code}', shellStartFailed: '启动 Shell 失败：{error}', connectedTo: '--- 已连接到 {path}，波特率 {baudRate} ({dataBits}N{stopBits}) ---', failedToConnect: '连接失败：{error}', serialDisconnected: '串口已断开', serialPortInUse: '端口 {port} 已在 {group} 中打开，请先在该分组断开。', errorPrefix: '[错误] {error}', rx: '接收', tx: '发送'
    },
    prefs: {
      appearance: '外观', terminal: '终端', highlighting: '高亮', logging: '日志', shellProfiles: 'Shell 配置文件', shellProfilesDesc: '配置自定义 Shell 配置文件，类似 Windows Terminal 的配置文件。', addShellProfile: '+ 添加 Shell 配置', shellProfileNamePlaceholder: '配置名称（例如 Git Bash）', shellProfileExecPlaceholder: '可执行文件路径（例如 C:\\path\\to\\shell.exe）', shellProfileArgsPlaceholder: '启动参数（例如 -i -l）', selectShellExecutable: '选择 Shell 可执行文件', setAsDefaultShellProfile: '设为默认 Shell', about: '关于', appearanceSettings: '外观设置', language: '语言', englishFontFamily: '英文字体', chineseFallbackFontFamily: '中文/后备字体', fontSize: '字体大小 (px)', textColor: '文字颜色', backgroundColor: '背景颜色', timestampColor: '时间戳颜色', lineNumberColor: '行号颜色', terminalSettings: '终端设置', scrollbackLimit: '回滚行数限制', scrollbackHelp: '终端缓冲区保留的最大行数。值越大占用内存越多。', historyBufferSize: '历史缓冲区大小（字符）', historyBufferHelp: '新窗口的历史缓冲区大小（字符）。约 1MB = 1,000,000 字符。', mouseWheelScrollLines: '鼠标滚轮滚动行数', mouseWheelScrollHelp: '终端显示区域中鼠标滚轮每波动一次滚动的行数。', keywordHighlighting: '关键字高亮', addRule: '+ 添加新规则', enableDisable: '启用/禁用', regexPlaceholder: '正则（例如 error）', removeRule: '删除规则', loggingSettings: '日志设置', enableAutomaticLogging: '启用自动日志', logSavePath: '日志保存路径', browse: '浏览...', fileNameFormat: '文件名格式', fileNamePlaceholder: 'log_%Y-%m-%d_%H-%M-%S.txt', saveAllTabsLogToFiles: '将所有标签页的日志保存到文件', stripAnsiInLog: '从日志文件中移除 ANSI 颜色代码', tabLogTagsHelp: '启用所有标签页时，支持 %tab 用于标签页标题。', supportedTags: '支持标签：%Y, %m, %d, %H, %M, %S', textEncoding: '文本编码', aboutSerialTerminal: '关于 SerialTerminal', version: '版本', author: '作者', github: 'GitHub', softwareUpdate: '软件更新', currentVersionUpToDate: '当前版本已是最新。', checkForUpdates: '检查更新', restartInstall: '重启并安装', resetDefaults: '恢复默认', openConfigFolder: '打开配置目录', cancel: '取消', saveApply: '保存并应用', systemFonts: '系统字体', confirmReset: '确定要恢复所有默认设置吗？此操作无法撤销。', checkingForUpdates: '正在检查更新...', updateAvailable: '发现新版本：{version}，正在下载...', latestVersion: '当前已是最新版本。', updateFailedNetwork: '更新失败（网络错误）。', downloadFromGithub: '前往 GitHub 手动下载', error: '错误：{message}', downloading: '正在下载... {percent}%', updateDownloaded: '更新已下载（{version}），可立即安装。', updateSkipped: '该版本已跳过。', updateAvailableManual: '发现新版本：{version}。请在弹窗中选择处理方式。', updateInstallLater: '更新已下载，可稍后安装。', downloadOlderVersions: "下载历史版本", releaseHistoryHint: "安装包从 GitHub 下载。选择一个版本即可下载对应的安装程序。", releaseStateCurrent: "当前版", releaseStateNewer: "新版本", releaseStateOlder: "旧版本", releaseHistoryEmpty: "没有可下载的版本。", releaseHistoryFailed: "无法获取版本列表，请检查网络后重试。", releaseHistoryRateLimited: "GitHub 接口访问过于频繁，请稍后再试。", releasePublished: "发布于", releaseSize: "大小", releaseAsset: "安装包", releaseConfirmTitle: "下载安装包", releaseConfirmMessage: "确定要下载 {version} 版本的安装包吗？", releaseOverwriteWarning: "安装 {version} 版本会覆盖当前正在运行的版本。你的设置和日志会保留。", releaseConfirmDownload: "下载", releaseDownloading: "正在下载 {version}...", releaseDownloaded: "{version} 版本已下载并已打开安装程序。保存位置：{path}", releaseDownloadedNotOpened: "版本已下载到 {path}，但无法自动打开安装程序，请手动运行。", releaseDownloadCancelled: "已取消下载。", releaseDownloadFailed: "下载失败：{message}",
    },
    languages: { en: 'English', zhCN: '简体中文', zhTW: '繁體中文', fr: 'Français', ru: 'Русский', de: 'Deutsch' }
  },
  'zh-TW': {
    appTitle: '串口終端', prefsTitle: '設定', updateDialog: { releaseLabel: '版本：', dateLabel: '日期：', releaseNotesLabel: '更新說明：', releaseNotesUnavailable: '網路異常或無法取得更新說明。', updateNow: '立即更新', notNow: '暫不更新', skipThisVersion: '跳過此版本', softwareUpdateTitle: '軟體更新', versionAvailable: '發現新版本 {version}。', foundOnStartup: '啟動時檢測到新更新。', newUpdateAvailable: '檢測到新更新。', newVersionFallback: '新版本', installAndRestart: '安裝並重新啟動', later: '稍後', updateReadyTitle: '更新已就緒', versionDownloaded: '版本 {version} 已下載完成。', restartToInstall: '現在重新啟動應用以安裝更新。' }, common: { none: '暫無', loading: '載入中...', noHistory: '暫無歷史', emptyContent: '空內容' },
    main: { selectPort: '選擇串口', selectSerialPort: '選擇串口', refreshPorts: '重新整理串口', baudRate: '鮑率', customBaudRate: '鮑率', backToList: '返回列表', connect: '連接', disconnect: '中斷連接', clearLog: '清空日誌', clearTerminalOutput: '清空終端輸出', openLogFolder: '開啟日誌資料夾', disconnected: '未連接', connected: '已連接', settingsTab: '設定', searchTab: '搜尋', sendTab: '發送', dataBits8: '資料位: 8', dataBits7: '資料位: 7', dataBits6: '資料位: 6', dataBits5: '資料位: 5', stopBits1: '停止位: 1', stopBits15: '停止位: 1.5', stopBits2: '停止位: 2', parityNone: '校驗: 無', parityEven: '校驗: 偶', parityOdd: '校驗: 奇', parityMark: '校驗: Mark', paritySpace: '校驗: Space', encodingUtf8: '編碼: UTF-8', encodingAscii: '編碼: ASCII', encodingHex: '編碼: Hex', encodingGbk: '編碼: GBK', newlineCrlf: '換行: CRLF / CRLF', newlineLf: '換行: LF / LF', newlineCr: '換行: CR / CR', showTime: '顯示時間', showLineNo: '顯示行號', searchPlaceholder: '搜尋...', prev: '上一個', next: '下一個', regex: '正則', caseSensitive: '區分大小寫', wholeWord: '整詞匹配', autoSend: '自動發送', autoSendText: '自動發送文字...', quickSendList: '快速發送列表', label: '標籤', contentMultiLine: '內容（多行）', addToList: '+ 加入列表', globalSettings: '設定', toggleInput: '輸入框', toggleInputShow: '顯示輸入框', toggleInputHide: '隱藏輸入框', mainTerminal: '主終端', newFilterTab: '新增過濾分頁', filter: '過濾', closeTab: '關閉分頁', filterText: '過濾文字...', matchCase: '區分大小寫', useRegex: '使用正則表達式', sendInputPlaceholder: '輸入要發送的內容...', send: '發送', autoSendToggle: '自動發送', shortcutSendToggle: '快捷鍵發送', lastSentNone: '上一條發送：暫無', lastSent: '上一條發送：{value}', connectedTo: '--- 已連接到 {path}，鮑率 {baudRate} ({dataBits}N{stopBits}) ---', failedToConnect: '連接失敗：{error}', serialDisconnected: '串口已中斷', serialPortInUse: '連接埠 {port} 已在 {group} 中開啟，請先在該分組中斷。', errorPrefix: '[錯誤] {error}', rx: '接收', tx: '發送' },
    prefs: { appearance: '外觀', terminal: '終端', highlighting: '高亮', logging: '日誌', shellProfiles: 'Shell 設定檔', shellProfilesDesc: '設定自訂 Shell 設定檔，類似 Windows Terminal 的設定檔。', addShellProfile: '+ 新增 Shell 設定', shellProfileNamePlaceholder: '設定檔名稱（例如 Git Bash）', shellProfileExecPlaceholder: '執行檔路徑（例如 C:\\path\\to\\shell.exe）', shellProfileArgsPlaceholder: '啟動參數（例如 -i -l）', selectShellExecutable: '選擇 Shell 執行檔', setAsDefaultShellProfile: '設為預設 Shell', about: '關於', appearanceSettings: '外觀設定', language: '語言', englishFontFamily: '英文字型', chineseFallbackFontFamily: '中文/後備字型', fontSize: '字型大小 (px)', textColor: '文字顏色', backgroundColor: '背景顏色', timestampColor: '時間戳顏色', lineNumberColor: '行號顏色', terminalSettings: '終端設定', scrollbackLimit: '回滾行數限制', scrollbackHelp: '終端緩衝區保留的最大行數。值越大占用記憶體越多。', historyBufferSize: '歷史緩衝區大小（字元）', historyBufferHelp: '新視窗的歷史緩衝區大小（字元）。約 1MB = 1,000,000 字元。', mouseWheelScrollLines: '滑鼠滾輪滾動行數', mouseWheelScrollHelp: '終端顯示區域中滑鼠滾輪每次波動滾動的行數。', keywordHighlighting: '關鍵字高亮', addRule: '+ 新增規則', enableDisable: '啟用/停用', regexPlaceholder: '正則（例如 error）', removeRule: '刪除規則', loggingSettings: '日誌設定', enableAutomaticLogging: '啟用自動日誌', logSavePath: '日誌儲存路徑', browse: '瀏覽...', fileNameFormat: '檔名格式', fileNamePlaceholder: 'log_%Y-%m-%d_%H-%M-%S.txt', saveAllTabsLogToFiles: '將所有標籤頁的日誌保存到文件', stripAnsiInLog: '從日誌文件中移除 ANSI 顏色代碼', tabLogTagsHelp: '啟用所有標籤頁時，支持 %tab 用於標籤頁標題。', logFileSuffix: '日誌文件後綴', logFileSuffixPlaceholder: '.txt', supportedTags: '支援標籤：%Y, %m, %d, %H, %M, %S', textEncoding: '文字編碼', aboutSerialTerminal: '關於 SerialTerminal', version: '版本', author: '作者', github: 'GitHub', softwareUpdate: '軟體更新', currentVersionUpToDate: '目前版本已是最新。', checkForUpdates: '檢查更新', restartInstall: '重新啟動並安裝', resetDefaults: '恢復預設', openConfigFolder: '開啟設定資料夾', cancel: '取消', saveApply: '儲存並套用', systemFonts: '系統字型', confirmReset: '確定要恢復所有預設設定嗎？此操作無法復原。', checkingForUpdates: '正在檢查更新...', updateAvailable: '發現新版本：{version}，正在下載...', latestVersion: '目前已是最新版本。', updateFailedNetwork: '更新失敗（網路錯誤）。', downloadFromGithub: '前往 GitHub 手動下載', error: '錯誤：{message}', downloading: '正在下載... {percent}%', updateDownloaded: '更新已下載（{version}），可立即安裝。', downloadOlderVersions: "下載歷史版本", releaseHistoryHint: "安裝包從 GitHub 下載。選擇一個版本即可下載對應的安裝程式。", releaseStateCurrent: "目前版本", releaseStateNewer: "新版本", releaseStateOlder: "舊版本", releaseHistoryEmpty: "沒有可下載的版本。", releaseHistoryFailed: "無法取得版本清單，請檢查網路後重試。", releaseHistoryRateLimited: "GitHub 介面存取過於頻繁，請稍後再試。", releasePublished: "發佈於", releaseSize: "大小", releaseAsset: "安裝包", releaseConfirmTitle: "下載安裝包", releaseConfirmMessage: "確定要下載 {version} 版本的安裝包嗎？", releaseOverwriteWarning: "安裝 {version} 版本會覆蓋目前正在執行的版本。你的設定與日誌會保留。", releaseConfirmDownload: "下載", releaseDownloading: "正在下載 {version}...", releaseDownloaded: "{version} 版本已下載並已開啟安裝程式。儲存位置：{path}", releaseDownloadedNotOpened: "版本已下載到 {path}，但無法自動開啟安裝程式，請手動執行。", releaseDownloadCancelled: "已取消下載。", releaseDownloadFailed: "下載失敗：{message}" },
    languages: { en: 'English', zhCN: '简体中文', zhTW: '繁體中文', fr: 'Français', ru: 'Русский', de: 'Deutsch' }
  },
  'fr': {
    appTitle: 'Terminal Série', prefsTitle: 'Préférences', updateDialog: { releaseLabel: 'Version :', dateLabel: 'Date :', releaseNotesLabel: 'Notes de version :', releaseNotesUnavailable: 'Erreur réseau ou notes de version indisponibles.', updateNow: 'Mettre à jour', notNow: 'Plus tard', skipThisVersion: 'Ignorer cette version', softwareUpdateTitle: 'Mise à jour logicielle', versionAvailable: 'La version {version} est disponible.', foundOnStartup: 'Une mise à jour a été trouvée au démarrage.', newUpdateAvailable: 'Une nouvelle mise à jour est disponible.', newVersionFallback: 'nouvelle version', installAndRestart: 'Installer et redémarrer', later: 'Plus tard', updateReadyTitle: 'Mise à jour prête', versionDownloaded: 'La version {version} a été téléchargée.', restartToInstall: 'Redémarrez maintenant l’application pour installer la mise à jour.' }, common: { none: 'Aucun', loading: 'Chargement...', noHistory: 'Aucun historique', emptyContent: 'Contenu vide' },
    main: { selectPort: 'Sélectionner le port', selectSerialPort: 'Sélectionner le port série', refreshPorts: 'Actualiser les ports', baudRate: 'Débit en bauds', customBaudRate: 'Débit en bauds', backToList: 'Retour à la liste', connect: 'Connecter', disconnect: 'Déconnecter', clearLog: 'Effacer le journal', clearTerminalOutput: 'Effacer la sortie du terminal', openLogFolder: 'Ouvrir le dossier des journaux', disconnected: 'Déconnecté', connected: 'Connecté', settingsTab: 'Réglages', searchTab: 'Recherche', sendTab: 'Envoi', dataBits8: 'Bits de données : 8', dataBits7: 'Bits de données : 7', dataBits6: 'Bits de données : 6', dataBits5: 'Bits de données : 5', stopBits1: 'Bits d’arrêt : 1', stopBits15: 'Bits d’arrêt : 1,5', stopBits2: 'Bits d’arrêt : 2', parityNone: 'Parité : Aucune', parityEven: 'Parité : Paire', parityOdd: 'Parité : Impaire', parityMark: 'Parité : Mark', paritySpace: 'Parité : Space', encodingUtf8: 'Encodage : UTF-8', encodingAscii: 'Encodage : ASCII', encodingHex: 'Encodage : Hex', encodingGbk: 'Encodage : GBK', newlineCrlf: 'Fin de ligne : CRLF / CRLF', newlineLf: 'Fin de ligne : LF / LF', newlineCr: 'Fin de ligne : CR / CR', showTime: 'Afficher l’heure', showLineNo: 'Afficher le n° de ligne', searchPlaceholder: 'Rechercher...', prev: 'Préc.', next: 'Suiv.', regex: 'Regex', caseSensitive: 'Respecter la casse', wholeWord: 'Mot entier', autoSend: 'Envoi auto', autoSendText: 'Texte à envoyer automatiquement...', quickSendList: 'Liste d’envoi rapide', label: 'Étiquette', contentMultiLine: 'Contenu (multiligne)', addToList: '+ Ajouter à la liste', globalSettings: 'Réglages', toggleInput: 'Saisie', toggleInputShow: 'Afficher la zone de saisie', toggleInputHide: 'Masquer la zone de saisie', mainTerminal: 'Terminal principal', newFilterTab: 'Nouvel onglet de filtre', filter: 'Filtre', closeTab: 'Fermer l’onglet', filterText: 'Texte du filtre...', matchCase: 'Respecter la casse', useRegex: 'Utiliser une expression régulière', sendInputPlaceholder: 'Saisir les données à envoyer...', send: 'Envoyer', autoSendToggle: 'Envoi auto', shortcutSendToggle: 'Envoi clavier', lastSentNone: 'Dernier envoi : Aucun', lastSent: 'Dernier envoi : {value}', connectedTo: '--- Connecté à {path} à {baudRate} bauds ({dataBits}N{stopBits}) ---', failedToConnect: 'Échec de connexion : {error}', serialDisconnected: 'Port série déconnecté', serialPortInUse: 'Le port {port} est déjà ouvert dans {group}. Déconnectez-le d’abord là-bas.', errorPrefix: '[ERREUR] {error}', rx: 'RX', tx: 'TX' },
    prefs: { appearance: 'Apparence', terminal: 'Terminal', highlighting: 'Surlignage', logging: 'Journalisation', about: 'À propos', appearanceSettings: 'Paramètres d’apparence', language: 'Langue', englishFontFamily: 'Police anglaise', chineseFallbackFontFamily: 'Police chinoise/de secours', fontSize: 'Taille de police (px)', textColor: 'Couleur du texte', backgroundColor: 'Couleur d’arrière-plan', timestampColor: 'Couleur de l’horodatage', lineNumberColor: 'Couleur du numéro de ligne', terminalSettings: 'Paramètres du terminal', scrollbackLimit: 'Limite de défilement (lignes)', scrollbackHelp: 'Nombre maximal de lignes conservées dans le tampon du terminal. Une valeur plus élevée consomme plus de mémoire.', historyBufferSize: 'Taille du tampon d’historique (caractères)', historyBufferHelp: 'Taille du tampon d’historique pour les nouvelles fenêtres (en caractères). Environ 1 Mo = 1 000 000 caractères.', mouseWheelScrollLines: 'Lignes de défilement à la molette', mouseWheelScrollHelp: 'Nombre de lignes à faire défiler par cran de molette dans l\'affichage du terminal.', keywordHighlighting: 'Surlignage des mots-clés', addRule: '+ Ajouter une règle', enableDisable: 'Activer/Désactiver', regexPlaceholder: 'Regex (ex. error)', removeRule: 'Supprimer la règle', loggingSettings: 'Paramètres de journalisation', enableAutomaticLogging: 'Activer la journalisation automatique', logSavePath: 'Chemin d’enregistrement du journal', browse: 'Parcourir...', fileNameFormat: 'Format du nom de fichier', fileNamePlaceholder: 'log_%Y-%m-%d_%H-%M-%S.txt', saveAllTabsLogToFiles: 'Enregistrer les journaux de tous les onglets dans des fichiers', stripAnsiInLog: 'Supprimer les codes couleur ANSI des fichiers journaux', tabLogTagsHelp: 'Lorsque activé pour tous les onglets, prend en charge %tab pour le titre de l’onglet.', logFileSuffix: 'Suffixe du fichier journal', logFileSuffixPlaceholder: '.txt', supportedTags: 'Balises prises en charge : %Y, %m, %d, %H, %M, %S', textEncoding: 'Encodage du texte', aboutSerialTerminal: 'À propos de SerialTerminal', version: 'Version', author: 'Auteur', github: 'GitHub', softwareUpdate: 'Mise à jour logicielle', currentVersionUpToDate: 'La version actuelle est à jour.', checkForUpdates: 'Vérifier les mises à jour', restartInstall: 'Redémarrer et installer', resetDefaults: 'Réinitialiser', openConfigFolder: 'Ouvrir le dossier de configuration', cancel: 'Annuler', saveApply: 'Enregistrer et appliquer', systemFonts: 'Polices système', confirmReset: 'Voulez-vous vraiment réinitialiser tous les paramètres ? Cette action est irréversible.', checkingForUpdates: 'Vérification des mises à jour...', updateAvailable: 'Mise à jour disponible : {version}. Téléchargement...', latestVersion: 'Vous disposez déjà de la dernière version.', updateFailedNetwork: 'Échec de la mise à jour (erreur réseau).', downloadFromGithub: 'Télécharger manuellement depuis GitHub', error: 'Erreur : {message}', downloading: 'Téléchargement... {percent}%', updateDownloaded: 'Mise à jour téléchargée ({version}). Prête à être installée.' },
    languages: { en: 'English', zhCN: '简体中文', zhTW: '繁體中文', fr: 'Français', ru: 'Русский', de: 'Deutsch' }
  },
  'ru': {
    appTitle: 'Последовательный терминал', prefsTitle: 'Настройки', updateDialog: { releaseLabel: 'Версия:', dateLabel: 'Дата:', releaseNotesLabel: 'Описание обновления:', releaseNotesUnavailable: 'Ошибка сети или не удалось получить описание обновления.', updateNow: 'Обновить', notNow: 'Позже', skipThisVersion: 'Пропустить эту версию', softwareUpdateTitle: 'Обновление программы', versionAvailable: 'Доступна версия {version}.', foundOnStartup: 'Обновление найдено при запуске.', newUpdateAvailable: 'Доступно новое обновление.', newVersionFallback: 'новая версия', installAndRestart: 'Установить и перезапустить', later: 'Позже', updateReadyTitle: 'Обновление готово', versionDownloaded: 'Версия {version} загружена.', restartToInstall: 'Перезапустите приложение сейчас, чтобы установить обновление.' }, common: { none: 'Нет', loading: 'Загрузка...', noHistory: 'История пуста', emptyContent: 'Пусто' },
    main: { selectPort: 'Выбрать порт', selectSerialPort: 'Выбрать последовательный порт', refreshPorts: 'Обновить порты', baudRate: 'Скорость', customBaudRate: 'Скорость', backToList: 'Назад к списку', connect: 'Подключить', disconnect: 'Отключить', clearLog: 'Очистить журнал', clearTerminalOutput: 'Очистить терминал', openLogFolder: 'Открыть папку журналов', disconnected: 'Отключено', connected: 'Подключено', settingsTab: 'Настройки', searchTab: 'Поиск', sendTab: 'Отправка', dataBits8: 'Биты данных: 8', dataBits7: 'Биты данных: 7', dataBits6: 'Биты данных: 6', dataBits5: 'Биты данных: 5', stopBits1: 'Стоп-биты: 1', stopBits15: 'Стоп-биты: 1.5', stopBits2: 'Стоп-биты: 2', parityNone: 'Чётность: Нет', parityEven: 'Чётность: Чётная', parityOdd: 'Чётность: Нечётная', parityMark: 'Чётность: Mark', paritySpace: 'Чётность: Space', encodingUtf8: 'Кодировка: UTF-8', encodingAscii: 'Кодировка: ASCII', encodingHex: 'Кодировка: Hex', encodingGbk: 'Кодировка: GBK', newlineCrlf: 'Новая строка: CRLF / CRLF', newlineLf: 'Новая строка: LF / LF', newlineCr: 'Новая строка: CR / CR', showTime: 'Показывать время', showLineNo: 'Показывать № строки', searchPlaceholder: 'Поиск...', prev: 'Назад', next: 'Вперёд', regex: 'Regex', caseSensitive: 'Учитывать регистр', wholeWord: 'Только слово', autoSend: 'Автоотправка', autoSendText: 'Текст для автоотправки...', quickSendList: 'Быстрая отправка', label: 'Метка', contentMultiLine: 'Содержимое (много строк)', addToList: '+ Добавить в список', globalSettings: 'Настройки', toggleInput: 'Ввод', toggleInputShow: 'Показать поле ввода', toggleInputHide: 'Скрыть поле ввода', mainTerminal: 'Основной терминал', newFilterTab: 'Новая вкладка фильтра', filter: 'Фильтр', closeTab: 'Закрыть вкладку', filterText: 'Текст фильтра...', matchCase: 'Учитывать регистр', useRegex: 'Использовать регулярное выражение', sendInputPlaceholder: 'Введите данные для отправки...', send: 'Отправить', autoSendToggle: 'Автоотправка', shortcutSendToggle: 'Отправка с клавиатуры', lastSentNone: 'Последняя отправка: Нет', lastSent: 'Последняя отправка: {value}', connectedTo: '--- Подключено к {path} на скорости {baudRate} ({dataBits}N{stopBits}) ---', failedToConnect: 'Ошибка подключения: {error}', serialDisconnected: 'Последовательный порт отключён', serialPortInUse: 'Порт {port} уже открыт в {group}. Сначала отключите его там.', errorPrefix: '[ОШИБКА] {error}', rx: 'RX', tx: 'TX' },
    prefs: { appearance: 'Внешний вид', terminal: 'Терминал', highlighting: 'Подсветка', logging: 'Логирование', about: 'О программе', appearanceSettings: 'Настройки внешнего вида', language: 'Язык', englishFontFamily: 'Шрифт для английского', chineseFallbackFontFamily: 'Китайский/резервный шрифт', fontSize: 'Размер шрифта (px)', textColor: 'Цвет текста', backgroundColor: 'Цвет фона', timestampColor: 'Цвет времени', lineNumberColor: 'Цвет номера строки', terminalSettings: 'Настройки терминала', scrollbackLimit: 'Лимит прокрутки (строки)', scrollbackHelp: 'Максимальное число строк в буфере терминала. Большее значение использует больше памяти.', historyBufferSize: 'Размер буфера истории (символы)', historyBufferHelp: 'Размер буфера истории для новых окон (в символах). Примерно 1 МБ = 1 000 000 символов.', mouseWheelScrollLines: 'Строк прокрутки колесом', mouseWheelScrollHelp: 'Количество строк прокрутки на один шаг колеса мыши в окне терминала.', keywordHighlighting: 'Подсветка ключевых слов', addRule: '+ Добавить правило', enableDisable: 'Вкл./Выкл.', regexPlaceholder: 'Regex (например, error)', removeRule: 'Удалить правило', loggingSettings: 'Настройки логирования', enableAutomaticLogging: 'Включить автоматическое логирование', logSavePath: 'Путь сохранения журнала', browse: 'Обзор...', fileNameFormat: 'Формат имени файла', fileNamePlaceholder: 'log_%Y-%m-%d_%H-%M-%S.txt', saveAllTabsLogToFiles: 'Сохранять журналы всех вкладок в файлы', stripAnsiInLog: 'Удалить ANSI коды цвета из файлов журнала', tabLogTagsHelp: 'При включении для всех вкладок поддерживает %tab для названия вкладки.', logFileSuffix: 'Суффикс файла журнала', logFileSuffixPlaceholder: '.txt', supportedTags: 'Поддерживаемые теги: %Y, %m, %d, %H, %M, %S', textEncoding: 'Кодировка текста', aboutSerialTerminal: 'О SerialTerminal', version: 'Версия', author: 'Автор', github: 'GitHub', softwareUpdate: 'Обновление программы', currentVersionUpToDate: 'Установлена последняя версия.', checkForUpdates: 'Проверить обновления', restartInstall: 'Перезапустить и установить', resetDefaults: 'Сбросить по умолчанию', openConfigFolder: 'Открыть папку конфигурации', cancel: 'Отмена', saveApply: 'Сохранить и применить', systemFonts: 'Системные шрифты', confirmReset: 'Вы уверены, что хотите сбросить все настройки? Это действие нельзя отменить.', checkingForUpdates: 'Проверка обновлений...', updateAvailable: 'Доступно обновление: {version}. Загрузка...', latestVersion: 'У вас установлена последняя версия.', updateFailedNetwork: 'Не удалось обновить (ошибка сети).', downloadFromGithub: 'Скачать вручную с GitHub', error: 'Ошибка: {message}', downloading: 'Загрузка... {percent}%', updateDownloaded: 'Обновление загружено ({version}). Готово к установке.' },
    languages: { en: 'English', zhCN: '简体中文', zhTW: '繁體中文', fr: 'Français', ru: 'Русский', de: 'Deutsch' }
  },
  'de': {
    appTitle: 'Serielles Terminal', prefsTitle: 'Einstellungen', updateDialog: { releaseLabel: 'Version:', dateLabel: 'Datum:', releaseNotesLabel: 'Versionshinweise:', releaseNotesUnavailable: 'Netzwerkfehler oder Versionshinweise nicht verfügbar.', updateNow: 'Jetzt aktualisieren', notNow: 'Später', skipThisVersion: 'Diese Version überspringen', softwareUpdateTitle: 'Software-Update', versionAvailable: 'Version {version} ist verfügbar.', foundOnStartup: 'Beim Start wurde ein Update gefunden.', newUpdateAvailable: 'Ein neues Update ist verfügbar.', newVersionFallback: 'neue Version', installAndRestart: 'Installieren und neu starten', later: 'Später', updateReadyTitle: 'Update bereit', versionDownloaded: 'Version {version} wurde heruntergeladen.', restartToInstall: 'Starten Sie die Anwendung jetzt neu, um das Update zu installieren.' }, common: { none: 'Keine', loading: 'Wird geladen...', noHistory: 'Kein Verlauf', emptyContent: 'Leer' },
    main: { selectPort: 'Port auswählen', selectSerialPort: 'Seriellen Port auswählen', refreshPorts: 'Ports aktualisieren', baudRate: 'Baudrate', customBaudRate: 'Baudrate', backToList: 'Zurück zur Liste', connect: 'Verbinden', disconnect: 'Trennen', clearLog: 'Protokoll löschen', clearTerminalOutput: 'Terminalausgabe löschen', openLogFolder: 'Protokollordner öffnen', disconnected: 'Getrennt', connected: 'Verbunden', settingsTab: 'Einstellungen', searchTab: 'Suche', sendTab: 'Senden', dataBits8: 'Datenbits: 8', dataBits7: 'Datenbits: 7', dataBits6: 'Datenbits: 6', dataBits5: 'Datenbits: 5', stopBits1: 'Stoppbits: 1', stopBits15: 'Stoppbits: 1,5', stopBits2: 'Stoppbits: 2', parityNone: 'Parität: Keine', parityEven: 'Parität: Gerade', parityOdd: 'Parität: Ungerade', parityMark: 'Parität: Mark', paritySpace: 'Parität: Space', encodingUtf8: 'Kodierung: UTF-8', encodingAscii: 'Kodierung: ASCII', encodingHex: 'Kodierung: Hex', encodingGbk: 'Kodierung: GBK', newlineCrlf: 'Zeilenende: CRLF / CRLF', newlineLf: 'Zeilenende: LF / LF', newlineCr: 'Zeilenende: CR / CR', showTime: 'Zeit anzeigen', showLineNo: 'Zeilennr. anzeigen', searchPlaceholder: 'Suchen...', prev: 'Zurück', next: 'Weiter', regex: 'Regex', caseSensitive: 'Groß-/Kleinschreibung', wholeWord: 'Ganzes Wort', autoSend: 'Automatisch senden', autoSendText: 'Automatisch zu sendender Text...', quickSendList: 'Schnellsendeliste', label: 'Bezeichnung', contentMultiLine: 'Inhalt (mehrzeilig)', addToList: '+ Zur Liste hinzufügen', globalSettings: 'Einstellungen', toggleInput: 'Eingabe', toggleInputShow: 'Eingabefeld anzeigen', toggleInputHide: 'Eingabefeld ausblenden', mainTerminal: 'Hauptterminal', newFilterTab: 'Neuer Filter-Tab', filter: 'Filter', closeTab: 'Tab schließen', filterText: 'Filtertext...', matchCase: 'Groß-/Kleinschreibung', useRegex: 'Regulären Ausdruck verwenden', sendInputPlaceholder: 'Zu sendende Daten eingeben...', send: 'Senden', autoSendToggle: 'Automatisch senden', shortcutSendToggle: 'Tastatur senden', lastSentNone: 'Zuletzt gesendet: Keine', lastSent: 'Zuletzt gesendet: {value}', connectedTo: '--- Verbunden mit {path} bei {baudRate} Baud ({dataBits}N{stopBits}) ---', failedToConnect: 'Verbindung fehlgeschlagen: {error}', serialDisconnected: 'Serieller Port getrennt', serialPortInUse: 'Port {port} ist bereits in {group} geöffnet. Trennen Sie ihn dort zuerst.', errorPrefix: '[FEHLER] {error}', rx: 'RX', tx: 'TX' },
    prefs: { appearance: 'Darstellung', terminal: 'Terminal', highlighting: 'Hervorhebung', logging: 'Protokollierung', about: 'Info', appearanceSettings: 'Darstellungseinstellungen', language: 'Sprache', englishFontFamily: 'Englische Schriftart', chineseFallbackFontFamily: 'Chinesische/Ersatz-Schriftart', fontSize: 'Schriftgröße (px)', textColor: 'Textfarbe', backgroundColor: 'Hintergrundfarbe', timestampColor: 'Zeitstempelfarbe', lineNumberColor: 'Farbe der Zeilennummer', terminalSettings: 'Terminaleinstellungen', scrollbackLimit: 'Scrollback-Limit (Zeilen)', scrollbackHelp: 'Maximale Anzahl an Zeilen im Terminalpuffer. Höhere Werte benötigen mehr Speicher.', historyBufferSize: 'Größe des Verlaufsbuffers (Zeichen)', historyBufferHelp: 'Größe des Verlaufsbuffers für neue Fenster (in Zeichen). Ca. 1 MB = 1.000.000 Zeichen.', mouseWheelScrollLines: 'Mausrad-Scrollzeilen', mouseWheelScrollHelp: 'Anzahl der Zeilen, die pro Mausrad-Schritt in der Terminalanzeige gescrollt werden.', keywordHighlighting: 'Schlüsselwort-Hervorhebung', addRule: '+ Neue Regel hinzufügen', enableDisable: 'Aktivieren/Deaktivieren', regexPlaceholder: 'Regex (z. B. error)', removeRule: 'Regel entfernen', loggingSettings: 'Protokolleinstellungen', enableAutomaticLogging: 'Automatische Protokollierung aktivieren', logSavePath: 'Speicherpfad für Protokolle', browse: 'Durchsuchen...', fileNameFormat: 'Dateinamensformat', fileNamePlaceholder: 'log_%Y-%m-%d_%H-%M-%S.txt', saveAllTabsLogToFiles: 'Protokolle aller Tabs in Dateien speichern', stripAnsiInLog: 'ANSI-Farbcodes aus Protokolldateien entfernen', tabLogTagsHelp: 'Wenn für alle Tabs aktiviert, unterstützt %tab für den Tab-Titel.', logFileSuffix: 'Protokolldatei-Suffix', logFileSuffixPlaceholder: '.txt', supportedTags: 'Unterstützte Platzhalter: %Y, %m, %d, %H, %M, %S', textEncoding: 'Textkodierung', aboutSerialTerminal: 'Über SerialTerminal', version: 'Version', author: 'Autor', github: 'GitHub', softwareUpdate: 'Software-Update', currentVersionUpToDate: 'Die aktuelle Version ist auf dem neuesten Stand.', checkForUpdates: 'Nach Updates suchen', restartInstall: 'Neustarten & installieren', resetDefaults: 'Standardwerte wiederherstellen', openConfigFolder: 'Konfigurationsordner öffnen', cancel: 'Abbrechen', saveApply: 'Speichern & anwenden', systemFonts: 'Systemschriftarten', confirmReset: 'Möchten Sie wirklich alle Einstellungen zurücksetzen? Dies kann nicht rückgängig gemacht werden.', checkingForUpdates: 'Suche nach Updates...', updateAvailable: 'Update verfügbar: {version}. Wird heruntergeladen...', latestVersion: 'Sie verwenden die neueste Version.', updateFailedNetwork: 'Update fehlgeschlagen (Netzwerkfehler).', downloadFromGithub: 'Manuell von GitHub herunterladen', error: 'Fehler: {message}', downloading: 'Wird heruntergeladen... {percent}%', updateDownloaded: 'Update heruntergeladen ({version}). Bereit zur Installation.' },
    languages: { en: 'English', zhCN: '简体中文', zhTW: '繁體中文', fr: 'Français', ru: 'Русский', de: 'Deutsch' }
  }
};

const hexTranslations = {
  en: {
    main: {
      serialDataModes: 'Serial receive settings', receiveShort: 'RX', receiveDisplayMode: 'Receive display mode', textMode: 'Text', hexMode: 'Hex', receiveEncoding: 'Receive encoding', sendShort: 'TX', sendMode: 'Send mode', sendEncoding: 'Text encoding', sharedSendProfile: 'Send Profile', sharedAppend: 'Append CRLF / 0D 0A', sharedSendProfileHint: 'Used by message send actions', autoSendMode: 'Auto send mode', quickSendMode: 'Quick send mode', inputMode: 'Input mode', appendCrlf: 'Append CRLF', append0d0a: 'Append 0D 0A', ready: 'Ready', filterPaused: 'paused', contextClearAndResetHex: 'Clear and Reset Hex Offset', terminalCleared: 'Terminal cleared', hexOffsetReset: 'Terminal cleared and Hex offset reset', hexValidBytes: 'Valid Hex, {count} bytes', textCountBytes: '{chars} characters, {count} bytes', serialNotOpen: 'Serial port is not connected', bytesSent: 'Sent {count} bytes', serialWriteFailed: 'Write failed: {error}', hexUseInput: 'Hex mode: use the bottom input', autoSendWaiting: 'Waiting for serial connection', autoSendStopped: 'Auto send stopped: {error}', logWriteFailed: 'Log write failed ({kind}): {error}{paused}', logWritePaused: ' Logging paused to protect memory.', searchTarget: 'Target: {target}', searchRegexInvalid: 'Invalid regex: {error}', updateItem: 'Update Item', addQuickSend: 'Add Quick Send', editQuickSend: 'Edit Quick Send', content: 'Content', quickSendAutoTrigger: 'Auto Trigger', quickTriggerSettings: 'Auto trigger settings', quickTriggerText: 'Match text', quickTriggerTextPlaceholder: 'READY', quickTriggerTextRequired: 'Auto trigger needs match text', quickTriggerRegexInvalid: 'Auto-trigger regex is invalid: {error}', quickTriggerSent: 'Auto-trigger sent: {label}', quickTriggerFailed: 'Auto-trigger failed: {error}', cancel: 'Cancel', close: 'Close',
      hexError: { INVALID_INPUT_TYPE: 'Hex input must be text', EMPTY_INPUT: 'Hex input is empty', INVALID_HEX_TOKEN: 'Invalid Hex token', INVALID_HEX_CHAR: 'Invalid Hex character', ODD_HEX_DIGITS: 'Hex input contains an incomplete byte', PAYLOAD_TOO_LARGE: 'Payload is too large', INVALID_REQUEST: 'Invalid send request', INVALID_MODE: 'Invalid send mode', INVALID_CONTENT: 'Invalid send content', UNSUPPORTED_ENCODING: 'Unsupported text encoding' }
    },
    prefs: { hexDisplaySettings: 'Hex Display Settings', hexBytesPerLine: 'Bytes per Line', hexShowOffset: 'Show Offset', hexShowAscii: 'Show ASCII Preview', hexUppercase: 'Use Uppercase Hex', hexIdleFlushMs: 'Idle Flush Time (ms)', hexIdleFlushHelp: 'Flush an incomplete Hex line after this idle time. Use 0 to flush immediately.', logAutoFlushSize: 'Log Cache Flush Size (MB)', logAutoFlushHelp: 'Text, tab, and raw logs are flushed to disk when this cache size is reached.', logIncludeTimestamp: 'Save timestamps in text logs', logIncludeLineNumbers: 'Save line numbers in text logs', logPrefixHelp: 'These prefixes affect text log files only. Raw .bin logs remain unchanged.', rawBinaryLogging: 'Raw RX Binary Logging', saveRawSerialToFile: 'Save Raw Serial Data', rawLogRxOnlyHelp: 'Raw binary logs contain RX bytes only and are saved as .bin files.', rawLogFileNameFormat: 'Raw File Name Format', rawLogFileNamePlaceholder: 'raw_%Y-%m-%d_%H-%M-%S.bin', qqGroup: 'QQ Group', qqGroupFeedback: 'Scan the QR code to join the QQ group. Feedback and feature requests are welcome.', qqGroupQrAlt: 'QQ group QR code', resetHighlightDefaults: 'Reset Highlight Defaults', mainInputHistoryLimit: 'Send History Limit', mainInputHistoryHelp: 'Number of recent bottom-input sends kept in the history menu. Use 0 to disable saving history.' }
  },
  'zh-CN': {
    main: {
      serialDataModes: '串口接收设置', receiveShort: '接收', receiveDisplayMode: '接收显示模式', textMode: '文本', hexMode: '十六进制', receiveEncoding: '接收编码', sendShort: '发送', sendMode: '发送模式', sendEncoding: '文本编码', sharedSendProfile: '统一发送设置', sharedAppend: '追加 CRLF / 0D 0A', sharedSendProfileHint: '用于整段消息发送', autoSendMode: '自动发送模式', quickSendMode: '快捷发送模式', inputMode: '输入模式', appendCrlf: '追加 CRLF', append0d0a: '追加 0D 0A', ready: '就绪', filterPaused: '已暂停', contextClearAndResetHex: '清空并重置 Hex 偏移', terminalCleared: '终端已清空', hexOffsetReset: '终端已清空并重置 Hex 偏移', hexValidBytes: 'Hex 格式有效，{count} 字节', textCountBytes: '{chars} 个字符，{count} 字节', serialNotOpen: '串口未连接', bytesSent: '已发送 {count} 字节', serialWriteFailed: '写入失败：{error}', hexUseInput: 'Hex 模式：请使用底部输入框', autoSendWaiting: '等待串口连接', autoSendStopped: '自动发送已停止：{error}', logWriteFailed: '日志写入失败（{kind}）：{error}{paused}', logWritePaused: ' 已暂停日志缓存以保护内存。', searchTarget: '目标：{target}', searchRegexInvalid: '正则表达式无效：{error}', updateItem: '更新项目', addQuickSend: '添加快捷发送', editQuickSend: '编辑快捷发送', content: '内容', quickSendAutoTrigger: '自动触发', quickTriggerSettings: '自动触发设置', quickTriggerText: '匹配文本', quickTriggerTextPlaceholder: 'READY', quickTriggerTextRequired: '自动触发需要匹配文本', quickTriggerRegexInvalid: '自动触发正则无效：{error}', quickTriggerSent: '已自动触发：{label}', quickTriggerFailed: '自动触发失败：{error}', cancel: '取消', close: '关闭',
      hexError: { INVALID_INPUT_TYPE: 'Hex 输入必须是文本', EMPTY_INPUT: 'Hex 输入为空', INVALID_HEX_TOKEN: '无效的 Hex token', INVALID_HEX_CHAR: '非法 Hex 字符', ODD_HEX_DIGITS: 'Hex 输入包含不完整字节', PAYLOAD_TOO_LARGE: '单次发送数据过大', INVALID_REQUEST: '发送请求无效', INVALID_MODE: '发送模式无效', INVALID_CONTENT: '发送内容无效', UNSUPPORTED_ENCODING: '不支持的文本编码' }
    },
    prefs: { hexDisplaySettings: 'Hex 显示设置', hexBytesPerLine: '每行字节数', hexShowOffset: '显示偏移', hexShowAscii: '显示 ASCII 预览', hexUppercase: '使用大写 Hex', hexIdleFlushMs: '空闲刷新时间（毫秒）', hexIdleFlushHelp: '空闲达到此时间后输出不足一行的 Hex 数据，设为 0 时立即输出。', logAutoFlushSize: '日志缓存刷盘大小（MB）', logAutoFlushHelp: '文本、标签页和 Raw 日志达到此缓存大小后写入磁盘。', logIncludeTimestamp: '文本日志保存时间戳', logIncludeLineNumbers: '文本日志保存行号', logPrefixHelp: '这些前缀只影响文本日志文件，Raw .bin 日志保持不变。', rawBinaryLogging: 'RX 原始二进制日志', saveRawSerialToFile: '保存原始串口数据', rawLogRxOnlyHelp: '原始二进制日志只包含 RX 字节，并保存为 .bin 文件。', rawLogFileNameFormat: '原始日志文件名格式', rawLogFileNamePlaceholder: 'raw_%Y-%m-%d_%H-%M-%S.bin', qqGroup: 'QQ 群', qqGroupFeedback: '扫码加入 QQ 群，欢迎问题反馈和提需求。', qqGroupQrAlt: 'QQ 群二维码', resetHighlightDefaults: '恢复默认高亮', mainInputHistoryLimit: '发送历史保存数量', mainInputHistoryHelp: '底部输入框发送历史菜单保留的最近发送条数。设为 0 可禁用历史保存。' }
  },
  'zh-TW': {
    main: {
      serialDataModes: '串口接收設定', receiveShort: '接收', receiveDisplayMode: '接收顯示模式', textMode: '文字', hexMode: '十六進位', receiveEncoding: '接收編碼', sendShort: '傳送', sendMode: '傳送模式', sendEncoding: '文字編碼', sharedSendProfile: '統一傳送設定', sharedAppend: '附加 CRLF / 0D 0A', sharedSendProfileHint: '用於整段訊息傳送', autoSendMode: '自動傳送模式', quickSendMode: '快速傳送模式', inputMode: '輸入模式', appendCrlf: '附加 CRLF', append0d0a: '附加 0D 0A', ready: '就緒', filterPaused: '已暫停', contextClearAndResetHex: '清空並重設 Hex 偏移', terminalCleared: '終端已清空', hexOffsetReset: '終端已清空並重設 Hex 偏移', hexValidBytes: 'Hex 格式有效，{count} 位元組', textCountBytes: '{chars} 個字元，{count} 位元組', serialNotOpen: '串口未連接', bytesSent: '已傳送 {count} 位元組', serialWriteFailed: '寫入失敗：{error}', hexUseInput: 'Hex 模式：請使用底部輸入框', autoSendWaiting: '等待串口連接', autoSendStopped: '自動傳送已停止：{error}', logWriteFailed: '日誌寫入失敗（{kind}）：{error}{paused}', logWritePaused: ' 已暫停日誌快取以保護記憶體。', searchTarget: '目標：{target}', searchRegexInvalid: '正則表示式無效：{error}', updateItem: '更新項目', addQuickSend: '新增快速傳送', editQuickSend: '編輯快速傳送', content: '內容', quickSendAutoTrigger: '自動觸發', quickTriggerSettings: '自動觸發設定', quickTriggerText: '匹配文字', quickTriggerTextPlaceholder: 'READY', quickTriggerTextRequired: '自動觸發需要匹配文字', quickTriggerRegexInvalid: '自動觸發正則無效：{error}', quickTriggerSent: '已自動觸發：{label}', quickTriggerFailed: '自動觸發失敗：{error}', cancel: '取消', close: '關閉',
      hexError: { INVALID_INPUT_TYPE: 'Hex 輸入必須是文字', EMPTY_INPUT: 'Hex 輸入為空', INVALID_HEX_TOKEN: '無效的 Hex token', INVALID_HEX_CHAR: '無效的 Hex 字元', ODD_HEX_DIGITS: 'Hex 輸入包含不完整位元組', PAYLOAD_TOO_LARGE: '單次傳送資料過大', INVALID_REQUEST: '傳送要求無效', INVALID_MODE: '傳送模式無效', INVALID_CONTENT: '傳送內容無效', UNSUPPORTED_ENCODING: '不支援的文字編碼' }
    },
    prefs: { hexDisplaySettings: 'Hex 顯示設定', hexBytesPerLine: '每行位元組數', hexShowOffset: '顯示偏移', hexShowAscii: '顯示 ASCII 預覽', hexUppercase: '使用大寫 Hex', hexIdleFlushMs: '閒置刷新時間（毫秒）', hexIdleFlushHelp: '閒置達到此時間後輸出不足一行的 Hex 資料，設為 0 時立即輸出。', logAutoFlushSize: '日誌快取刷盤大小（MB）', logAutoFlushHelp: '文字、標籤頁和 Raw 日誌達到此快取大小後寫入磁碟。', logIncludeTimestamp: '文字日誌儲存時間戳', logIncludeLineNumbers: '文字日誌儲存行號', logPrefixHelp: '這些前綴只影響文字日誌檔案，Raw .bin 日誌保持不變。', rawBinaryLogging: 'RX 原始二進位日誌', saveRawSerialToFile: '儲存原始串口資料', rawLogRxOnlyHelp: '原始二進位日誌只包含 RX 位元組，並儲存為 .bin 檔案。', rawLogFileNameFormat: '原始日誌檔名格式', rawLogFileNamePlaceholder: 'raw_%Y-%m-%d_%H-%M-%S.bin', qqGroup: 'QQ 群', qqGroupFeedback: '掃碼加入 QQ 群，歡迎問題回報和需求建議。', qqGroupQrAlt: 'QQ 群 QR Code', resetHighlightDefaults: '恢復預設高亮', mainInputHistoryLimit: '傳送歷史儲存數量', mainInputHistoryHelp: '底部輸入框傳送歷史選單保留的最近傳送筆數。設為 0 可停用歷史儲存。' }
  },
  fr: {
    main: {
      serialDataModes: 'Réglages de réception série', receiveShort: 'RX', receiveDisplayMode: 'Mode d’affichage reçu', textMode: 'Texte', hexMode: 'Hex', receiveEncoding: 'Encodage de réception', sendShort: 'TX', sendMode: 'Mode d’envoi', sendEncoding: 'Encodage texte', sharedSendProfile: 'Profil d’envoi', sharedAppend: 'Ajouter CRLF / 0D 0A', sharedSendProfileHint: 'Utilisé pour les envois de messages', autoSendMode: 'Mode d’envoi automatique', quickSendMode: 'Mode d’envoi rapide', inputMode: 'Mode de saisie', appendCrlf: 'Ajouter CRLF', append0d0a: 'Ajouter 0D 0A', ready: 'Prêt', filterPaused: 'en pause', contextClearAndResetHex: 'Effacer et réinitialiser le décalage Hex', terminalCleared: 'Terminal effacé', hexOffsetReset: 'Terminal effacé et décalage Hex réinitialisé', hexValidBytes: 'Hex valide, {count} octets', textCountBytes: '{chars} caractères, {count} octets', serialNotOpen: 'Le port série n’est pas connecté', bytesSent: '{count} octets envoyés', serialWriteFailed: 'Échec de l’écriture : {error}', hexUseInput: 'Mode Hex : utilisez la zone de saisie inférieure', autoSendWaiting: 'En attente de la connexion série', autoSendStopped: 'Envoi automatique arrêté : {error}', logWriteFailed: 'Échec d’écriture du journal ({kind}) : {error}{paused}', logWritePaused: ' Journalisation mise en pause pour protéger la mémoire.', searchTarget: 'Cible : {target}', searchRegexInvalid: 'Regex invalide : {error}', updateItem: 'Mettre à jour', addQuickSend: 'Ajouter un envoi rapide', editQuickSend: 'Modifier l’envoi rapide', content: 'Contenu', quickSendAutoTrigger: 'Déclenchement auto', quickTriggerSettings: 'Paramètres de déclenchement', quickTriggerText: 'Texte à détecter', quickTriggerTextPlaceholder: 'READY', quickTriggerTextRequired: 'Le déclenchement auto nécessite un texte', quickTriggerRegexInvalid: 'Regex de déclenchement invalide : {error}', quickTriggerSent: 'Déclenchement auto envoyé : {label}', quickTriggerFailed: 'Échec du déclenchement auto : {error}', cancel: 'Annuler', close: 'Fermer',
      hexError: { INVALID_INPUT_TYPE: 'L’entrée Hex doit être du texte', EMPTY_INPUT: 'L’entrée Hex est vide', INVALID_HEX_TOKEN: 'Jeton Hex non valide', INVALID_HEX_CHAR: 'Caractère Hex non valide', ODD_HEX_DIGITS: 'L’entrée Hex contient un octet incomplet', PAYLOAD_TOO_LARGE: 'Données à envoyer trop volumineuses', INVALID_REQUEST: 'Requête d’envoi non valide', INVALID_MODE: 'Mode d’envoi non valide', INVALID_CONTENT: 'Contenu à envoyer non valide', UNSUPPORTED_ENCODING: 'Encodage de texte non pris en charge' }
    },
    prefs: { hexDisplaySettings: 'Paramètres d’affichage Hex', hexBytesPerLine: 'Octets par ligne', hexShowOffset: 'Afficher le décalage', hexShowAscii: 'Afficher l’aperçu ASCII', hexUppercase: 'Hex en majuscules', hexIdleFlushMs: 'Délai de vidage inactif (ms)', hexIdleFlushHelp: 'Affiche une ligne Hex incomplète après ce délai d’inactivité. Utilisez 0 pour un affichage immédiat.', logAutoFlushSize: 'Taille du cache journal (Mo)', logAutoFlushHelp: 'Les journaux texte, d’onglets et Raw sont écrits sur disque lorsque ce cache est atteint.', logIncludeTimestamp: 'Enregistrer les horodatages dans les journaux texte', logIncludeLineNumbers: 'Enregistrer les numéros de ligne dans les journaux texte', logPrefixHelp: 'Ces préfixes affectent uniquement les journaux texte. Les journaux Raw .bin restent inchangés.', rawBinaryLogging: 'Journal binaire RX brut', saveRawSerialToFile: 'Enregistrer les données série brutes', rawLogRxOnlyHelp: 'Les journaux binaires bruts contiennent uniquement les octets RX et sont enregistrés en .bin.', rawLogFileNameFormat: 'Format du nom de fichier brut', rawLogFileNamePlaceholder: 'raw_%Y-%m-%d_%H-%M-%S.bin', qqGroup: 'Groupe QQ', qqGroupFeedback: 'Scannez le QR code pour rejoindre le groupe QQ. Les retours et demandes de fonctionnalités sont les bienvenus.', qqGroupQrAlt: 'QR code du groupe QQ', resetHighlightDefaults: 'Réinitialiser les surlignages', mainInputHistoryLimit: 'Limite de l’historique d’envoi', mainInputHistoryHelp: 'Nombre d’envois récents de la zone inférieure conservés dans le menu d’historique. 0 désactive l’enregistrement.' }
  },
  ru: {
    main: {
      serialDataModes: 'Настройки приёма', receiveShort: 'RX', receiveDisplayMode: 'Режим отображения приёма', textMode: 'Текст', hexMode: 'Hex', receiveEncoding: 'Кодировка приёма', sendShort: 'TX', sendMode: 'Режим отправки', sendEncoding: 'Кодировка текста', sharedSendProfile: 'Профиль отправки', sharedAppend: 'Добавить CRLF / 0D 0A', sharedSendProfileHint: 'Используется для отправки сообщений', autoSendMode: 'Режим автоотправки', quickSendMode: 'Режим быстрой отправки', inputMode: 'Режим ввода', appendCrlf: 'Добавить CRLF', append0d0a: 'Добавить 0D 0A', ready: 'Готово', filterPaused: 'приостановлен', contextClearAndResetHex: 'Очистить и сбросить смещение Hex', terminalCleared: 'Терминал очищен', hexOffsetReset: 'Терминал очищен, смещение Hex сброшен', hexValidBytes: 'Корректный Hex, байт: {count}', textCountBytes: 'Символов: {chars}, байт: {count}', serialNotOpen: 'Последовательный порт не подключён', bytesSent: 'Отправлено байт: {count}', serialWriteFailed: 'Ошибка записи: {error}', hexUseInput: 'Режим Hex: используйте нижнее поле ввода', autoSendWaiting: 'Ожидание подключения последовательного порта', autoSendStopped: 'Автоотправка остановлена: {error}', logWriteFailed: 'Ошибка записи журнала ({kind}): {error}{paused}', logWritePaused: ' Журналирование приостановлено для защиты памяти.', searchTarget: 'Цель: {target}', searchRegexInvalid: 'Недопустимый Regex: {error}', updateItem: 'Обновить', addQuickSend: 'Добавить быструю отправку', editQuickSend: 'Изменить быструю отправку', content: 'Содержимое', quickSendAutoTrigger: 'Автозапуск', quickTriggerSettings: 'Настройки автозапуска', quickTriggerText: 'Текст совпадения', quickTriggerTextPlaceholder: 'READY', quickTriggerTextRequired: 'Для автозапуска нужен текст совпадения', quickTriggerRegexInvalid: 'Недопустимый Regex автозапуска: {error}', quickTriggerSent: 'Автозапуск отправлен: {label}', quickTriggerFailed: 'Ошибка автозапуска: {error}', cancel: 'Отмена', close: 'Закрыть',
      hexError: { INVALID_INPUT_TYPE: 'Ввод Hex должен быть текстом', EMPTY_INPUT: 'Ввод Hex пуст', INVALID_HEX_TOKEN: 'Недопустимый токен Hex', INVALID_HEX_CHAR: 'Недопустимый символ Hex', ODD_HEX_DIGITS: 'Ввод Hex содержит неполный байт', PAYLOAD_TOO_LARGE: 'Слишком большой объём данных', INVALID_REQUEST: 'Недопустимый запрос отправки', INVALID_MODE: 'Недопустимый режим отправки', INVALID_CONTENT: 'Недопустимое содержимое', UNSUPPORTED_ENCODING: 'Неподдерживаемая кодировка текста' }
    },
    prefs: { hexDisplaySettings: 'Настройки отображения Hex', hexBytesPerLine: 'Байт в строке', hexShowOffset: 'Показывать смещение', hexShowAscii: 'Показывать ASCII', hexUppercase: 'Hex в верхнем регистре', hexIdleFlushMs: 'Задержка вывода (мс)', hexIdleFlushHelp: 'Выводить неполную строку Hex после этого периода бездействия. Значение 0 выводит сразу.', logAutoFlushSize: 'Размер кэша журнала (МБ)', logAutoFlushHelp: 'Текстовые, вкладочные и Raw журналы записываются на диск при достижении этого размера кэша.', logIncludeTimestamp: 'Сохранять время в текстовых журналах', logIncludeLineNumbers: 'Сохранять номера строк в текстовых журналах', logPrefixHelp: 'Эти префиксы влияют только на текстовые журналы. Raw .bin журналы не изменяются.', rawBinaryLogging: 'Необработанный двоичный журнал RX', saveRawSerialToFile: 'Сохранять необработанные данные порта', rawLogRxOnlyHelp: 'Двоичные журналы содержат только байты RX и сохраняются в файлах .bin.', rawLogFileNameFormat: 'Формат имени двоичного файла', rawLogFileNamePlaceholder: 'raw_%Y-%m-%d_%H-%M-%S.bin', qqGroup: 'Группа QQ', qqGroupFeedback: 'Отсканируйте QR-код, чтобы присоединиться к группе QQ. Приветствуются отзывы и запросы функций.', qqGroupQrAlt: 'QR-код группы QQ', resetHighlightDefaults: 'Сбросить подсветку', mainInputHistoryLimit: 'Лимит истории отправки', mainInputHistoryHelp: 'Количество последних отправок из нижнего поля, сохраняемых в меню истории. 0 отключает сохранение.' }
  },
  de: {
    main: {
      serialDataModes: 'Serielle Empfangseinstellungen', receiveShort: 'RX', receiveDisplayMode: 'Empfangsanzeige', textMode: 'Text', hexMode: 'Hex', receiveEncoding: 'Empfangskodierung', sendShort: 'TX', sendMode: 'Sendemodus', sendEncoding: 'Textkodierung', sharedSendProfile: 'Sendeprofil', sharedAppend: 'CRLF / 0D 0A anhängen', sharedSendProfileHint: 'Gilt für nachrichtenbasierte Sendeaktionen', autoSendMode: 'Modus für automatisches Senden', quickSendMode: 'Schnellsendemodus', inputMode: 'Eingabemodus', appendCrlf: 'CRLF anhängen', append0d0a: '0D 0A anhängen', ready: 'Bereit', filterPaused: 'pausiert', contextClearAndResetHex: 'Leeren und Hex-Offset zurücksetzen', terminalCleared: 'Terminal geleert', hexOffsetReset: 'Terminal geleert und Hex-Offset zurückgesetzt', hexValidBytes: 'Gültiges Hex, {count} Bytes', textCountBytes: '{chars} Zeichen, {count} Bytes', serialNotOpen: 'Serieller Port ist nicht verbunden', bytesSent: '{count} Bytes gesendet', serialWriteFailed: 'Schreibfehler: {error}', hexUseInput: 'Hex-Modus: unteres Eingabefeld verwenden', autoSendWaiting: 'Warten auf serielle Verbindung', autoSendStopped: 'Automatisches Senden beendet: {error}', logWriteFailed: 'Protokollschreibfehler ({kind}): {error}{paused}', logWritePaused: ' Protokollierung zum Speicherschutz pausiert.', searchTarget: 'Ziel: {target}', searchRegexInvalid: 'Ungültiger Regex: {error}', updateItem: 'Eintrag aktualisieren', addQuickSend: 'Schnellsenden hinzufügen', editQuickSend: 'Schnellsenden bearbeiten', content: 'Inhalt', quickSendAutoTrigger: 'Autoauslöser', quickTriggerSettings: 'Autoauslöser-Einstellungen', quickTriggerText: 'Suchtext', quickTriggerTextPlaceholder: 'READY', quickTriggerTextRequired: 'Autoauslöser benötigt Suchtext', quickTriggerRegexInvalid: 'Ungültiger Autoauslöser-Regex: {error}', quickTriggerSent: 'Autoauslöser gesendet: {label}', quickTriggerFailed: 'Autoauslöser fehlgeschlagen: {error}', cancel: 'Abbrechen', close: 'Schließen',
      hexError: { INVALID_INPUT_TYPE: 'Hex-Eingabe muss Text sein', EMPTY_INPUT: 'Hex-Eingabe ist leer', INVALID_HEX_TOKEN: 'Ungültiges Hex-Token', INVALID_HEX_CHAR: 'Ungültiges Hex-Zeichen', ODD_HEX_DIGITS: 'Hex-Eingabe enthält ein unvollständiges Byte', PAYLOAD_TOO_LARGE: 'Zu viele zu sendende Daten', INVALID_REQUEST: 'Ungültige Sendeanfrage', INVALID_MODE: 'Ungültiger Sendemodus', INVALID_CONTENT: 'Ungültiger Sendeinhalt', UNSUPPORTED_ENCODING: 'Nicht unterstützte Textkodierung' }
    },
    prefs: { hexDisplaySettings: 'Hex-Anzeigeeinstellungen', hexBytesPerLine: 'Bytes pro Zeile', hexShowOffset: 'Offset anzeigen', hexShowAscii: 'ASCII-Vorschau anzeigen', hexUppercase: 'Hex in Großbuchstaben', hexIdleFlushMs: 'Leerlauf-Ausgabezeit (ms)', hexIdleFlushHelp: 'Eine unvollständige Hex-Zeile nach dieser Leerlaufzeit ausgeben. 0 gibt sofort aus.', logAutoFlushSize: 'Log-Cache-Größe (MB)', logAutoFlushHelp: 'Text-, Tab- und Raw-Protokolle werden beim Erreichen dieser Cache-Größe auf die Festplatte geschrieben.', logIncludeTimestamp: 'Zeitstempel in Textprotokollen speichern', logIncludeLineNumbers: 'Zeilennummern in Textprotokollen speichern', logPrefixHelp: 'Diese Präfixe betreffen nur Textprotokolle. Raw-.bin-Protokolle bleiben unverändert.', rawBinaryLogging: 'Unverarbeitetes RX-Binärprotokoll', saveRawSerialToFile: 'Unverarbeitete serielle Daten speichern', rawLogRxOnlyHelp: 'Binärprotokolle enthalten nur RX-Bytes und werden als .bin-Dateien gespeichert.', rawLogFileNameFormat: 'Format des Binärdateinamens', rawLogFileNamePlaceholder: 'raw_%Y-%m-%d_%H-%M-%S.bin', qqGroup: 'QQ-Gruppe', qqGroupFeedback: 'Scannen Sie den QR-Code, um der QQ-Gruppe beizutreten. Feedback und Funktionswünsche sind willkommen.', qqGroupQrAlt: 'QR-Code der QQ-Gruppe', resetHighlightDefaults: 'Hervorhebung zurücksetzen', mainInputHistoryLimit: 'Sendungsverlauf-Limit', mainInputHistoryHelp: 'Anzahl der letzten Sendungen aus dem unteren Eingabefeld im Verlaufsmenü. 0 deaktiviert das Speichern.' }
  }
};

for (const [language, sections] of Object.entries(hexTranslations)) {
  Object.assign(translations[language].main, sections.main);
  Object.assign(translations[language].prefs, sections.prefs);
}

const quickSendGroupTranslations = {
  en: { quickSendGroup: 'Group', quickSendGroupName: 'Group name', quickSendUngrouped: 'Ungrouped', quickSendCreateGroup: '+ New Group', quickSendNewGroupName: 'Enter a group name', quickSendGroupDefault: 'New Group', quickSendGroupNameRequired: 'Enter a group name', addQuickSendGroup: 'Add group', createQuickSendGroup: 'Create Group', renameQuickSendGroup: 'Rename group', saveGroupChanges: 'Save Changes', deleteQuickSendGroup: 'Delete group', quickSendDeleteGroupMessage: 'Delete "{name}" and its {count} commands? This cannot be undone.', quickSendGroupDeleted: 'Deleted group: {name}', dragToReorder: 'Drag to reorder', delete: 'Delete', edit: 'Edit', removeQuickSendSidebar: 'Remove from sidebar', removeQuickSendSidebarLabel: 'Remove sidebar shortcut: {label}', deleteQuickSend: 'Delete quick command', deleteQuickSendLabel: 'Delete quick command: {label}', quickSendSidebarRemoved: 'Removed sidebar shortcut: {label}', quickSendDeleted: 'Deleted quick command: {label}', editingQuickSend: 'Editing quick command: {label}' },
  'zh-CN': { quickSendGroup: '分组', quickSendGroupName: '分组名称', quickSendUngrouped: '未分组', quickSendCreateGroup: '+ 新建分组', quickSendNewGroupName: '请输入分组名称', quickSendGroupDefault: '新分组', quickSendGroupNameRequired: '请输入分组名称', addQuickSendGroup: '新建分组', createQuickSendGroup: '创建分组', renameQuickSendGroup: '重命名分组', saveGroupChanges: '保存修改', deleteQuickSendGroup: '删除分组', quickSendDeleteGroupMessage: '确定删除“{name}”及其中的 {count} 条指令吗？此操作无法撤销。', quickSendGroupDeleted: '已删除分组：{name}', dragToReorder: '拖动排序', delete: '删除', edit: '编辑', removeQuickSendSidebar: '从侧边栏移除', removeQuickSendSidebarLabel: '从侧边栏移除快捷方式：{label}', deleteQuickSend: '删除快捷指令', deleteQuickSendLabel: '删除快捷指令：{label}', quickSendSidebarRemoved: '已从侧边栏移除快捷方式：{label}', quickSendDeleted: '已删除快捷指令：{label}', editingQuickSend: '正在编辑快捷指令：{label}' },
  'zh-TW': { quickSendGroup: '分組', quickSendUngrouped: '未分組', quickSendCreateGroup: '+ 新增分組', quickSendNewGroupName: '新分組名稱', quickSendGroupDefault: '新分組', quickSendGroupNameRequired: '請輸入分組名稱', addQuickSendGroup: '新增分組', renameQuickSendGroup: '重新命名分組', deleteQuickSendGroup: '刪除分組', quickSendDeleteGroupMessage: '確定刪除「{name}」及其中的 {count} 條指令嗎？此操作無法復原。', quickSendGroupDeleted: '已刪除分組：{name}', dragToReorder: '拖動排序', delete: '刪除', edit: '編輯', removeQuickSendSidebar: '從側邊欄移除', deleteQuickSend: '刪除快速指令' },
  fr: { quickSendGroup: 'Groupe', quickSendUngrouped: 'Non groupe', quickSendCreateGroup: '+ Nouveau groupe', quickSendNewGroupName: 'Nom du nouveau groupe', quickSendGroupDefault: 'Nouveau groupe', quickSendGroupNameRequired: 'Saisissez un nom de groupe', addQuickSendGroup: 'Ajouter un groupe', renameQuickSendGroup: 'Renommer le groupe', deleteQuickSendGroup: 'Supprimer le groupe', quickSendDeleteGroupMessage: 'Supprimer « {name} » et ses {count} commandes ? Cette action est irreversible.', quickSendGroupDeleted: 'Groupe supprime : {name}', dragToReorder: 'Faire glisser pour reordonner', delete: 'Supprimer', edit: 'Modifier', removeQuickSendSidebar: 'Retirer de la barre laterale', deleteQuickSend: 'Supprimer la commande rapide' },
  ru: { quickSendGroup: 'Группа', quickSendUngrouped: 'Без группы', quickSendCreateGroup: '+ Новая группа', quickSendNewGroupName: 'Название новой группы', quickSendGroupDefault: 'Новая группа', quickSendGroupNameRequired: 'Введите название группы', addQuickSendGroup: 'Добавить группу', renameQuickSendGroup: 'Переименовать группу', deleteQuickSendGroup: 'Удалить группу', quickSendDeleteGroupMessage: 'Удалить «{name}» и команды ({count})? Это действие нельзя отменить.', quickSendGroupDeleted: 'Группа удалена: {name}', dragToReorder: 'Перетащите для сортировки', delete: 'Удалить', edit: 'Изменить', removeQuickSendSidebar: 'Убрать с боковой панели', deleteQuickSend: 'Удалить быструю команду' },
  de: { quickSendGroup: 'Gruppe', quickSendUngrouped: 'Nicht gruppiert', quickSendCreateGroup: '+ Neue Gruppe', quickSendNewGroupName: 'Name der neuen Gruppe', quickSendGroupDefault: 'Neue Gruppe', quickSendGroupNameRequired: 'Gruppennamen eingeben', addQuickSendGroup: 'Gruppe hinzufugen', renameQuickSendGroup: 'Gruppe umbenennen', deleteQuickSendGroup: 'Gruppe loschen', quickSendDeleteGroupMessage: '„{name}“ und die {count} Befehle loschen? Dies kann nicht ruckgangig gemacht werden.', quickSendGroupDeleted: 'Gruppe geloscht: {name}', dragToReorder: 'Zum Sortieren ziehen', delete: 'Loschen', edit: 'Bearbeiten', removeQuickSendSidebar: 'Aus Seitenleiste entfernen', deleteQuickSend: 'Schnellbefehl loschen' }
};

const clearAllLogTranslations = {
  en: 'Clear All Log Tabs',
  'zh-CN': '一键清空所有 Log 标签页',
  'zh-TW': '一鍵清空所有 Log 標籤頁',
  fr: 'Effacer tous les onglets de journal',
  ru: 'Очистить все вкладки журналов',
  de: 'Alle Protokoll-Tabs leeren'
};

const scrollToBottomPreferenceTranslations = {
  en: { scrollToBottomOnSend: 'Auto-scroll to bottom after sending text', scrollToBottomOnSendHelp: 'When enabled, the main terminal scrolls to the newest output after each text send.' },
  'zh-CN': { scrollToBottomOnSend: '发送文本后自动滚动到底部', scrollToBottomOnSendHelp: '开启后，每次发送文本内容后主终端会自动滚动到最新输出。' },
  'zh-TW': { scrollToBottomOnSend: '傳送文字後自動滾動到底部', scrollToBottomOnSendHelp: '開啟後，每次傳送文字內容後主終端會自動滾動到最新輸出。' },
  fr: { scrollToBottomOnSend: 'Défilement automatique vers le bas après l’envoi de texte', scrollToBottomOnSendHelp: 'Si activé, le terminal principal défile vers la sortie la plus récente après chaque envoi de texte.' },
  ru: { scrollToBottomOnSend: 'Автопрокрутка вниз после отправки текста', scrollToBottomOnSendHelp: 'Если включено, основной терминал прокручивается к последнему выводу после каждой отправки текста.' },
  de: { scrollToBottomOnSend: 'Nach dem Senden von Text automatisch nach unten scrollen', scrollToBottomOnSendHelp: 'Wenn aktiviert, scrollt das Hauptterminal nach jedem Textversand zur neuesten Ausgabe.' }
};

for (const [language, values] of Object.entries(scrollToBottomPreferenceTranslations)) {
  Object.assign(translations[language].prefs, values);
}

const logScopePreferenceTranslations = {
  en: { clearAllLogsIncludesShell: 'Include Shell tabs when clearing all Log tabs', clearAllLogsIncludesShellHelp: 'When off, Clear All Log Tabs only clears the main serial terminal and filter terminals.', displayPrefScopeSettings: 'Display Preference Scope', displayPrefsPerGroup: 'Keep display preferences per serial group', displayPrefsPerGroupHelp: 'Off (default): timestamp, line number and sent-data echo settings are shared by all serial groups. On: each serial group keeps its own copy and switching groups also switches the sidebar checkboxes.', saveAllTabsLogToFiles: 'Save serial Log tabs to separate files', saveShellTabsLogToFiles: 'Save Shell tab logs automatically', saveShellTabsLogToFilesHelp: 'Requires separate serial Log tab files. When off, Shell output is not saved automatically.' },
  'zh-CN': { clearAllLogsIncludesShell: '清空所有 Log 标签页时包含 Shell', clearAllLogsIncludesShellHelp: '关闭时，一键清空只清理主串口终端和过滤终端。', displayPrefScopeSettings: '显示偏好作用域', displayPrefsPerGroup: '每个串口分组各存一份显示偏好', displayPrefsPerGroupHelp: '关闭（默认）：时间戳、行号、发送回显等设置由所有串口分组共享。开启：每个串口分组各存一份，切换分组时左边栏的勾选状态也会跟着切换。', saveAllTabsLogToFiles: '将串口 Log 标签页分别保存到文件', saveShellTabsLogToFiles: '自动保存 Shell 标签页日志', saveShellTabsLogToFilesHelp: '需要先开启串口 Log 标签页独立保存；关闭时不会自动保存 Shell 输出。' },
  'zh-TW': { clearAllLogsIncludesShell: '清空所有 Log 標籤頁時包含 Shell', clearAllLogsIncludesShellHelp: '關閉時，一鍵清空只會清理主串口終端和過濾終端。', displayPrefScopeSettings: '顯示偏好作用域', displayPrefsPerGroup: '每個串口分組各存一份顯示偏好', displayPrefsPerGroupHelp: '關閉（預設）：時間戳、行號、傳送回顯等設定由所有串口分組共享。開啟：每個串口分組各存一份，切換分組時左側欄的勾選狀態也會跟著切換。', saveAllTabsLogToFiles: '將串口 Log 標籤頁分別儲存到檔案', saveShellTabsLogToFiles: '自動儲存 Shell 標籤頁日誌', saveShellTabsLogToFilesHelp: '需要先開啟串口 Log 標籤頁獨立儲存；關閉時不會自動儲存 Shell 輸出。' },
  fr: { clearAllLogsIncludesShell: 'Inclure les onglets Shell lors de l’effacement de tous les journaux', clearAllLogsIncludesShellHelp: 'Si désactivé, seuls le terminal série principal et les filtres sont effacés.', displayPrefScopeSettings: 'Portée des préférences d’affichage', displayPrefsPerGroup: 'Conserver les préférences d’affichage par groupe série', displayPrefsPerGroupHelp: 'Désactivé (par défaut) : l’horodatage, les numéros de ligne et l’écho des données envoyées sont partagés par tous les groupes série. Activé : chaque groupe série conserve sa propre copie et les cases de la barre latérale suivent le groupe sélectionné.', saveAllTabsLogToFiles: 'Enregistrer les journaux série dans des fichiers séparés', saveShellTabsLogToFiles: 'Enregistrer automatiquement les journaux Shell', saveShellTabsLogToFilesHelp: 'Nécessite des fichiers séparés pour les journaux série. Si désactivé, la sortie Shell n’est pas enregistrée automatiquement.' },
  ru: { clearAllLogsIncludesShell: 'Включать вкладки Shell при очистке всех журналов', clearAllLogsIncludesShellHelp: 'Если выключено, очищаются только основной последовательный терминал и фильтры.', displayPrefScopeSettings: 'Область настроек отображения', displayPrefsPerGroup: 'Хранить настройки отображения отдельно для каждой группы', displayPrefsPerGroupHelp: 'Выключено (по умолчанию): отметка времени, номера строк и эхо отправленных данных общие для всех последовательных групп. Включено: у каждой группы своя копия, и флажки на боковой панели переключаются вместе с группой.', saveAllTabsLogToFiles: 'Сохранять последовательные журналы в отдельные файлы', saveShellTabsLogToFiles: 'Автоматически сохранять журналы Shell', saveShellTabsLogToFilesHelp: 'Требует отдельных файлов последовательных журналов. Если выключено, вывод Shell не сохраняется автоматически.' },
  de: { clearAllLogsIncludesShell: 'Shell-Tabs beim Leeren aller Log-Tabs einbeziehen', clearAllLogsIncludesShellHelp: 'Wenn deaktiviert, werden nur das serielle Hauptterminal und Filterterminals geleert.', displayPrefScopeSettings: 'Geltungsbereich der Anzeigeeinstellungen', displayPrefsPerGroup: 'Anzeigeeinstellungen pro serieller Gruppe speichern', displayPrefsPerGroupHelp: 'Aus (Standard): Zeitstempel, Zeilennummern und Sende-Echo gelten für alle seriellen Gruppen gemeinsam. An: jede serielle Gruppe speichert eine eigene Kopie, und die Kontrollkästchen in der Seitenleiste wechseln mit der Gruppe.', saveAllTabsLogToFiles: 'Serielle Log-Tabs in getrennten Dateien speichern', saveShellTabsLogToFiles: 'Shell-Tab-Protokolle automatisch speichern', saveShellTabsLogToFilesHelp: 'Erfordert getrennte Dateien für serielle Log-Tabs. Wenn deaktiviert, wird die Shell-Ausgabe nicht automatisch gespeichert.' }
};

const sentEchoPrefsTranslations = {
  en: { echoSentData: 'Show sent data in the Log terminal', echoSentDataHelp: 'Displays each sent payload with its timestamp, byte count and a highlighted background line.', echoSentDataBothFormats: 'Show both text and HEX for sent data', echoSentDataBothFormatsHelp: 'When off, each entry uses the mode it was sent in.', echoSentDataInFilterTabs: 'Also show sent data in filter tabs' },
  'zh-CN': { echoSentData: '在 Log 终端显示发送内容', echoSentDataHelp: '每条发送记录显示时间戳、字节数，并用整行背景色标记。', echoSentDataBothFormats: '同时显示发送内容的文本和 HEX', echoSentDataBothFormatsHelp: '关闭时按发送时的模式显示。', echoSentDataInFilterTabs: '过滤标签页也显示发送内容' },
  'zh-TW': { echoSentData: '在 Log 終端顯示傳送內容', echoSentDataHelp: '每筆傳送記錄顯示時間戳、位元組數，並以整行背景色標記。', echoSentDataBothFormats: '同時顯示傳送內容的文字與 HEX', echoSentDataBothFormatsHelp: '關閉時依傳送時的模式顯示。', echoSentDataInFilterTabs: '過濾分頁也顯示傳送內容' },
  fr: { echoSentData: 'Afficher les données envoyées dans le terminal Log', echoSentDataHelp: 'Chaque envoi affiche son horodatage, son nombre d’octets et une ligne surlignée.', echoSentDataBothFormats: 'Afficher le texte et le HEX des envois', echoSentDataBothFormatsHelp: 'Si désactivé, chaque entrée utilise le mode d’envoi.', echoSentDataInFilterTabs: 'Afficher aussi les envois dans les onglets de filtre' },
  ru: { echoSentData: 'Показывать отправленные данные в терминале Log', echoSentDataHelp: 'Каждая отправка отображается с отметкой времени, числом байт и подсветкой строки.', echoSentDataBothFormats: 'Показывать текст и HEX для отправленных данных', echoSentDataBothFormatsHelp: 'Если выключено, используется режим отправки.', echoSentDataInFilterTabs: 'Показывать отправленные данные и во вкладках фильтра' },
  de: { echoSentData: 'Gesendete Daten im Log-Terminal anzeigen', echoSentDataHelp: 'Jede Sendung zeigt Zeitstempel, Byteanzahl und eine hervorgehobene Zeile.', echoSentDataBothFormats: 'Text und HEX für gesendete Daten anzeigen', echoSentDataBothFormatsHelp: 'Wenn deaktiviert, wird der Sendemodus verwendet.', echoSentDataInFilterTabs: 'Gesendete Daten auch in Filter-Tabs anzeigen' }
};

for (const [language, values] of Object.entries(sentEchoPrefsTranslations)) {
  translations[language].prefs = { ...translations[language].prefs, ...values };
}

const shellQuickCommandTranslations = {
  en: { shellQuickCommands: 'Shell Quick Commands', noShellQuickCommands: 'No Shell quick commands', addShellQuickCommand: 'Add Shell Quick Command', editShellQuickCommand: 'Edit Shell Quick Command', deleteShellQuickCommand: 'Delete Shell Quick Command', shellCommand: 'Command', shellQuickCommandAppendEnter: 'Execute immediately (append Enter)', shellCommandRequired: 'Enter a Shell command', shellQuickCommandNeedsShell: 'Activate a Shell tab first', shellQuickCommandNotReady: 'The active Shell is not ready', shellQuickCommandSent: 'Sent Shell command: {label}' },
  'zh-CN': { shellQuickCommands: 'Shell 快捷指令', noShellQuickCommands: '暂无 Shell 快捷指令', addShellQuickCommand: '添加 Shell 快捷指令', editShellQuickCommand: '编辑 Shell 快捷指令', deleteShellQuickCommand: '删除 Shell 快捷指令', shellCommand: '命令', shellQuickCommandAppendEnter: '立即执行（追加 Enter）', shellCommandRequired: '请输入 Shell 命令', shellQuickCommandNeedsShell: '请先激活一个 Shell 标签页', shellQuickCommandNotReady: '当前 Shell 尚未就绪', shellQuickCommandSent: '已发送 Shell 指令：{label}' },
  'zh-TW': { shellQuickCommands: 'Shell 快捷指令', noShellQuickCommands: '暫無 Shell 快捷指令', addShellQuickCommand: '新增 Shell 快捷指令', editShellQuickCommand: '編輯 Shell 快捷指令', deleteShellQuickCommand: '刪除 Shell 快捷指令', shellCommand: '命令', shellQuickCommandAppendEnter: '立即執行（附加 Enter）', shellCommandRequired: '請輸入 Shell 命令', shellQuickCommandNeedsShell: '請先啟用一個 Shell 標籤頁', shellQuickCommandNotReady: '目前 Shell 尚未就緒', shellQuickCommandSent: '已傳送 Shell 指令：{label}' },
  fr: { shellQuickCommands: 'Commandes Shell rapides', noShellQuickCommands: 'Aucune commande Shell rapide', addShellQuickCommand: 'Ajouter une commande Shell rapide', editShellQuickCommand: 'Modifier la commande Shell rapide', deleteShellQuickCommand: 'Supprimer la commande Shell rapide', shellCommand: 'Commande', shellQuickCommandAppendEnter: 'Exécuter immédiatement (ajouter Entrée)', shellCommandRequired: 'Saisissez une commande Shell', shellQuickCommandNeedsShell: 'Activez d’abord un onglet Shell', shellQuickCommandNotReady: 'Le Shell actif n’est pas prêt', shellQuickCommandSent: 'Commande Shell envoyée : {label}' },
  ru: { shellQuickCommands: 'Быстрые команды Shell', noShellQuickCommands: 'Нет быстрых команд Shell', addShellQuickCommand: 'Добавить быструю команду Shell', editShellQuickCommand: 'Изменить быструю команду Shell', deleteShellQuickCommand: 'Удалить быструю команду Shell', shellCommand: 'Команда', shellQuickCommandAppendEnter: 'Выполнить сразу (добавить Enter)', shellCommandRequired: 'Введите команду Shell', shellQuickCommandNeedsShell: 'Сначала активируйте вкладку Shell', shellQuickCommandNotReady: 'Активный Shell ещё не готов', shellQuickCommandSent: 'Команда Shell отправлена: {label}' },
  de: { shellQuickCommands: 'Shell-Schnellbefehle', noShellQuickCommands: 'Keine Shell-Schnellbefehle', addShellQuickCommand: 'Shell-Schnellbefehl hinzufügen', editShellQuickCommand: 'Shell-Schnellbefehl bearbeiten', deleteShellQuickCommand: 'Shell-Schnellbefehl löschen', shellCommand: 'Befehl', shellQuickCommandAppendEnter: 'Sofort ausführen (Enter anhängen)', shellCommandRequired: 'Shell-Befehl eingeben', shellQuickCommandNeedsShell: 'Zuerst einen Shell-Tab aktivieren', shellQuickCommandNotReady: 'Die aktive Shell ist noch nicht bereit', shellQuickCommandSent: 'Shell-Befehl gesendet: {label}' }
};

const quickAutoTriggerMasterTranslations = {
  en: 'Enable all auto triggers',
  'zh-CN': '启用全部自动触发',
  'zh-TW': '啟用全部自動觸發',
  fr: 'Activer tous les déclenchements automatiques',
  ru: 'Включить все автозапуски',
  de: 'Alle Autoauslöser aktivieren'
};

const fontWeightTranslations = {
  en: 'Font Weight',
  'zh-CN': '字体字重',
  'zh-TW': '字型字重',
  fr: 'Graisse de la police',
  ru: 'Толщина шрифта',
  de: 'Schriftstärke'
};

const terminalWallpaperTranslations = {
  en: { terminalWallpaper: 'Terminal Wallpaper', selectTerminalWallpaper: 'Select Terminal Wallpaper', noTerminalWallpaper: 'No wallpaper selected', clearTerminalWallpaper: 'Clear', wallpaperDarkOverlay: 'Dark Overlay' },
  'zh-CN': { terminalWallpaper: '终端壁纸', selectTerminalWallpaper: '选择终端壁纸', noTerminalWallpaper: '未选择壁纸', clearTerminalWallpaper: '清除', wallpaperDarkOverlay: '暗色遮罩' },
  'zh-TW': { terminalWallpaper: '終端桌布', selectTerminalWallpaper: '選擇終端桌布', noTerminalWallpaper: '未選擇桌布', clearTerminalWallpaper: '清除', wallpaperDarkOverlay: '深色遮罩' },
  fr: { terminalWallpaper: 'Fond d’écran du terminal', selectTerminalWallpaper: 'Choisir le fond d’écran du terminal', noTerminalWallpaper: 'Aucun fond d’écran sélectionné', clearTerminalWallpaper: 'Effacer', wallpaperDarkOverlay: 'Voile sombre' },
  ru: { terminalWallpaper: 'Фоновое изображение терминала', selectTerminalWallpaper: 'Выбрать фоновое изображение терминала', noTerminalWallpaper: 'Фоновое изображение не выбрано', clearTerminalWallpaper: 'Очистить', wallpaperDarkOverlay: 'Тёмное затемнение' },
  de: { terminalWallpaper: 'Terminal-Hintergrundbild', selectTerminalWallpaper: 'Terminal-Hintergrundbild auswählen', noTerminalWallpaper: 'Kein Hintergrundbild ausgewählt', clearTerminalWallpaper: 'Löschen', wallpaperDarkOverlay: 'Dunkle Überlagerung' }
};

for (const [language, value] of Object.entries(fontWeightTranslations)) {
  translations[language].prefs.fontWeight = value;
}

for (const [language, values] of Object.entries(terminalWallpaperTranslations)) {
  Object.assign(translations[language].prefs, values);
}

for (const [language, values] of Object.entries(quickSendGroupTranslations)) {
  Object.assign(translations[language].main, values);
}

for (const [language, values] of Object.entries(shellQuickCommandTranslations)) {
  Object.assign(translations[language].main, values);
}

for (const [language, value] of Object.entries(quickAutoTriggerMasterTranslations)) {
  translations[language].main.quickAutoTriggerMaster = value;
}

for (const [language, values] of Object.entries(logScopePreferenceTranslations)) {
  Object.assign(translations[language].prefs, values);
}

for (const [language, value] of Object.entries(clearAllLogTranslations)) {
  translations[language].main.clearAllLogs = value;
}

Object.assign(translations['zh-CN'].main, {
  sendHistory: '发送历史', sidebarQuickTools: '快捷工具', expandSidebar: '展开侧边栏', collapseSidebar: '收起侧边栏',
  quickSendShortcuts: '快捷发送按钮', quickSidebarSettings: '侧边栏快捷方式设置', addToSidebar: '加入收起侧边栏', sidebarShortcutText: '快捷按钮文本', sidebarShortcutColor: '背景色',
  saveCurrentTab: '保存当前标签页', currentTabSaved: '当前标签页已保存：{path}', currentTabSaveFailed: '保存当前标签页失败：{error}'
});
Object.assign(translations.en.main, {
  saveCurrentTab: 'Save Current Tab', currentTabSaved: 'Current tab saved: {path}', currentTabSaveFailed: 'Failed to save current tab: {error}',
  welcomeGuide: "Thank you for using Trigger's SerialTerminal v{version}\n1. Log filters: Use the filter button at the top left to create a filtered view that only shows logs containing specified text, with regular expression support.\n2. Log saving: Open Settings at the bottom right to enable log saving and choose the path and file name.\n3. Context menu: Right-click the log window for quick copy, paste, search, and split-screen actions.\n4. Quick commands: Add quick-send commands from the left sidebar and trigger automatic sending when matching log text appears.\n5. Wide-screen mode: Collapse the left and right sidebars to display logs at maximum width.\n6. Terminal window: Use the new terminal button at the top left to open a system terminal.\n7. Multiple serial groups: Click Add Serial Port to create a group with its own port and settings, so several ports run in parallel.\nExplore the application to discover more features~",
  welcomeClearHint: 'Click the Clear Log button on the left to clear this guide.'
});
Object.assign(translations['zh-CN'].main, {
  welcomeGuide: "感谢使用 Trigger's SerialTerminal v{version}\n1. Log 过滤：左上角的过滤按钮可以新建过滤窗口，只显示包含指定文本的 Log，支持正则表达式。\n2. Log 保存：右下角设置中可以打开 Log 保存，并指定保存路径和文件名。\n3. 右键菜单：Log 窗口中可以右键打开右键菜单，快速复制粘贴、搜索、分屏。\n4. 快捷指令：左边栏有加入快捷发送指令功能，并支持由匹配 Log 触发自动发送。\n5. 宽屏模式：左右边栏可以收起，以最大宽度展示 Log。\n6. 终端窗口：左上角有新建终端按钮，可以打开系统终端。\n7. 多串口分组：点击“添加串口”即可新建分组，每个分组独立配置端口与参数，可并行收发。\n其他更多功能，请自行探索~",
  welcomeClearHint: '可点击左侧“清空 Log”按钮清除此提示。'
});
Object.assign(translations['zh-CN'].main, { renameTab: '重命名标签页', tabName: '标签页名称', save: '保存' });
Object.assign(translations['zh-CN'].main, {
  renameTabMenu: '重命名…',
  followPortName: '跟随串口端口名称',
  followPortNameHint: '标签名将跟随所选串口端口'
});
Object.assign(translations.en.main, { renameTab: 'Rename Tab', tabName: 'Tab Name', save: 'Save' });
Object.assign(translations.en.main, {
  renameTabMenu: 'Rename…',
  followPortName: 'Follow serial port name',
  followPortNameHint: 'Tab name will follow the selected serial port'
});
Object.assign(translations.en.main, {
  chart: 'Chart', newChartTab: 'New Chart Tab', chartSettings: 'Chart Settings', chartParserMode: 'Parser',
  chartAutoKeyValue: 'Automatic key-value', chartTemplate: 'Format template', chartRegex: 'Regular expression',
  addSerialPort: 'Add Serial Port',
  chartLineMarker: 'Line marker', chartSeparator: 'Key/value separator', chartSeparatorAuto: 'Both (= and :)', chartSampleLine: 'Sample log line',
  chartFields: 'Discovered fields', chartFieldHint: 'Select numeric series to draw', chartNoFields: 'No numeric fields found',
  chartSelectField: 'Select at least one series', chartPaused: 'Paused', chartWaiting: 'Waiting for matching serial data',
  chartSamples: 'samples', chartDropped: 'dropped', chartSummaryHistory: 'Downsampled history', chartParsingSample: 'Parsing sample...',
  chartYAxisMode: 'Y-axis range', chartYAxisAuto: 'Automatic', chartYAxisFixed: 'Fixed', chartYAxisMin: 'Y minimum', chartYAxisMax: 'Y maximum', chartYAxisMargin: 'Y margin (%)', chartYAxisIncludeZero: 'Include zero in automatic range',
  chartWindowDuration: 'Live window (seconds)', chartMaxPoints: 'Maximum raw points', chartMaxDuration: 'Raw retention (minutes)', chartPrecision: 'Precision',
  chartExportWindow: 'Current window', chartExportAll: 'All retained raw data', chartExportWindowCount: '{count} raw points in the current window.', chartExportSummaryWarning: ' This window also contains downsampled history, which is not exported.', chartExportNoWindowData: 'The current window contains no retained raw points. Exact export is unavailable.', chartStatsEstimated: 'Estimated from downsampled history',
  chartSampleInvalid: 'The current sample does not match every selected field.',
  chartParsingSettings: 'Data parsing', chartParsingSettingsHint: 'Define how serial log lines become data points', chartDisplaySettings: 'Display and range', chartDisplaySettingsHint: 'Control the live viewport and vertical scale', chartRetentionSettings: 'Raw data retention', chartRetentionSettingsHint: 'The first limit reached removes the oldest raw points',
  chartFieldKey: 'Field', chartFieldLabel: 'Label', chartFieldColor: 'Color', chartFieldSample: 'Sample', chartFieldSourceUnit: 'Source unit', chartFieldDisplayUnit: 'Display unit', chartFieldVisible: 'Draw series', chartSelectAll: 'Select all', chartFieldsSelected: '{count} / {max} selected', chartFieldsFound: '{count} numeric fields found',
  chartTooManyFields: 'Select no more than {max} series.', chartInvalidUnit: 'Source and display units must use compatible time units.', chartInvalidYAxis: 'Y minimum must be a number smaller than Y maximum.',
  chartClear: 'Clear chart', chartPause: 'Pause', chartResume: 'Resume', chartLive: 'Return to live', chartClose: 'Close chart tab',
  chartLockLive: 'Lock live view', chartUnlockLive: 'Unlock live view',
  chartExport: 'Export CSV', chartExported: 'Chart data exported', chartNoExportData: 'No raw chart data to export',
  chartParsingGuideButton: 'Input guide', chartParsingGuideTitle: 'Log parsing input guide', chartParsingGuideIntro: 'Enter one complete log line as the sample. The optional line marker filters unrelated lines before parsing.',
  chartParsingGuideKeyValueTitle: 'Automatic key-value', chartParsingGuideKeyValueText: 'Use this mode when values are written as name=value or name:value. Select the matching separator, or let the parser recognize both.',
  chartParsingGuideTemplateTitle: 'Format template', chartParsingGuideTemplateText: 'Copy the fixed part of the log and replace each changing value with a named placeholder. Spaces in the template accept variable log whitespace.', chartParsingGuideTemplateTypes: 'A placeholder without a type reads an automatic number. Optional types include int, hex, text, and the us, ms, or s units.',
  chartParsingGuideRegexTitle: 'Regular expression', chartParsingGuideRegexText: 'Use JavaScript regular-expression syntax and named capture groups. Each numeric named group becomes a field.', chartParsingGuideRegexNote: 'Named groups use the form (?<field>...). Unnamed capture groups are ignored.',
  chartParsingGuideLogLabel: 'Log example', chartParsingGuideInputLabel: 'Parser input', chartParsingGuideResultLabel: 'Fields found'
});
Object.assign(translations['zh-CN'].main, {
  chart: '图表', newChartTab: '新建图表标签页', chartSettings: '图表设置', chartParserMode: '解析方式',
  chartAutoKeyValue: '自动键值', chartTemplate: '格式模板', chartRegex: '正则表达式',
  chartLineMarker: '行标记', chartSeparator: '键值分隔符', chartSeparatorAuto: '同时识别 = 和 :', chartSampleLine: '样例日志',
  addSerialPort: '添加串口',
  chartFields: '发现的字段', chartFieldHint: '勾选需要绘制的数值系列', chartNoFields: '未发现数值字段',
  chartSelectField: '请至少选择一个数据系列', chartPaused: '已暂停', chartWaiting: '等待匹配的串口数据',
  chartSamples: '个样本', chartDropped: '条已丢弃', chartSummaryHistory: '降采样历史', chartParsingSample: '正在解析样例...',
  chartYAxisMode: 'Y 轴范围', chartYAxisAuto: '自动', chartYAxisFixed: '固定', chartYAxisMin: 'Y 轴最小值', chartYAxisMax: 'Y 轴最大值', chartYAxisMargin: 'Y 轴边距（%）', chartYAxisIncludeZero: '自动范围包含零点',
  chartWindowDuration: '实时窗口（秒）', chartMaxPoints: '最大原始点数', chartMaxDuration: '原始保留时长（分钟）', chartPrecision: '精度',
  chartExportWindow: '导出当前窗口', chartExportAll: '导出全部原始数据', chartExportWindowCount: '当前窗口包含 {count} 个原始点。', chartExportSummaryWarning: ' 当前窗口还包含降采样历史，该部分不会导出。', chartExportNoWindowData: '当前窗口没有保留的原始点，无法精确导出。', chartStatsEstimated: '基于降采样历史估算',
  chartSampleInvalid: '当前样例未能匹配所有已选字段。',
  chartParsingSettings: '数据解析', chartParsingSettingsHint: '定义如何将串口日志转换为数据点', chartDisplaySettings: '显示与范围', chartDisplaySettingsHint: '控制实时窗口和纵轴范围', chartRetentionSettings: '原始数据保留', chartRetentionSettingsHint: '任一限制达到后，将淘汰最旧的原始点',
  chartFieldKey: '字段', chartFieldLabel: '显示名称', chartFieldColor: '颜色', chartFieldSample: '样例值', chartFieldSourceUnit: '源单位', chartFieldDisplayUnit: '显示单位', chartFieldVisible: '绘制系列', chartSelectAll: '全选', chartFieldsSelected: '已选 {count} / {max}', chartFieldsFound: '发现 {count} 个数值字段',
  chartTooManyFields: '最多选择 {max} 个数据系列。', chartInvalidUnit: '源单位和显示单位必须是兼容的时间单位。', chartInvalidYAxis: 'Y 轴最小值必须是小于最大值的数字。',
  chartClear: '清空图表', chartPause: '暂停', chartResume: '继续', chartLive: '回到实时', chartClose: '关闭图表页',
  chartLockLive: '锁定实时', chartUnlockLive: '取消锁定实时',
  chartExport: '导出 CSV', chartExported: '图表数据已导出', chartNoExportData: '没有可导出的原始图表数据',
  chartParsingGuideButton: '输入指导', chartParsingGuideTitle: 'Log 解析输入指导', chartParsingGuideIntro: '请在“样例日志”中输入一条完整日志。可选的“行标记”会在解析前过滤无关日志。',
  chartParsingGuideKeyValueTitle: '自动键值', chartParsingGuideKeyValueText: '适用于以 name=value 或 name:value 形式输出数值的日志。请选择对应分隔符，也可以同时识别两种分隔符。',
  chartParsingGuideTemplateTitle: '格式模板', chartParsingGuideTemplateText: '复制日志中的固定内容，再将每个变化的数值替换为具名占位符。模板中的空格可匹配日志中数量不同的空白字符。', chartParsingGuideTemplateTypes: '不指定类型的占位符会自动读取数值。可选类型包括 int、hex、text，以及 us、ms、s 单位。',
  chartParsingGuideRegexTitle: '正则表达式', chartParsingGuideRegexText: '使用 JavaScript 正则语法和具名捕获组。每个包含数值的具名捕获组都会成为一个字段。', chartParsingGuideRegexNote: '具名捕获组格式为 (?<field>...)，未命名的捕获组会被忽略。',
  chartParsingGuideLogLabel: '日志示例', chartParsingGuideInputLabel: '解析输入', chartParsingGuideResultLabel: '发现字段'
});
Object.assign(translations['zh-TW'].main, { sendHistory: '傳送歷史' });
Object.assign(translations.fr.main, { sendHistory: 'Historique d’envoi' });
Object.assign(translations.ru.main, { sendHistory: 'История отправки' });
Object.assign(translations.de.main, { sendHistory: 'Sendungsverlauf' });
Object.assign(translations.en.main, { quickSendDisconnectedToast: 'Hold on, did you forget to open the serial port?' });
Object.assign(translations['zh-CN'].main, { quickSendDisconnectedToast: '且慢，你是不是忘记打开串口了？' });
Object.assign(translations['zh-TW'].main, { quickSendDisconnectedToast: '且慢，你是不是忘記開啟串口了？' });
Object.assign(translations.fr.main, { quickSendDisconnectedToast: 'Un instant, avez-vous oublié d’ouvrir le port série ?' });
Object.assign(translations.ru.main, { quickSendDisconnectedToast: 'Постойте, вы не забыли открыть последовательный порт?' });
Object.assign(translations.de.main, { quickSendDisconnectedToast: 'Moment, haben Sie vergessen, den seriellen Port zu öffnen?' });

Object.assign(translations.en.main, {
  updateToastTitle: 'New version available',
  updateToastMessage: 'Version {version} is available. Update it from Settings > About.',
  closeUpdateToast: 'Close update notification'
});
Object.assign(translations['zh-CN'].main, {
  updateToastTitle: '发现新版本',
  updateToastMessage: '新版本 {version} 已发布，请前往“设置 > 关于”进行更新。',
  closeUpdateToast: '关闭更新通知'
});

// addSerialPort 是分组栏与 pane 标签行共用的多串口入口，五种语言必须齐备：
// test/i18n.test.js 以英文为 schema 要求所有语言覆盖同一套键。
Object.assign(translations['zh-TW'].main, { addSerialPort: '新增串口' });
Object.assign(translations.fr.main, { addSerialPort: 'Ajouter un port série' });
Object.assign(translations.ru.main, { addSerialPort: 'Добавить последовательный порт' });
Object.assign(translations.de.main, { addSerialPort: 'Seriellen Port hinzufügen' });

// 分组标签右键菜单中的分组级分屏项。它们与 splitHorizontal / splitVertical
// 不是同一批键：后者是「把标签搬到另一个 pane」（组内分屏），这里是「哪些分组并排」。
// 文案必须能区分，否则用户在两个同名菜单项之间无法判断。
Object.assign(translations.en.main, {
  groupSplitHorizontal: 'Split Groups Left/Right',
  groupSplitVertical: 'Split Groups Top/Bottom',
  groupSplitClose: 'Close Group Split'
});
Object.assign(translations['zh-CN'].main, {
  groupSplitHorizontal: '左右分屏（分组）',
  groupSplitVertical: '上下分屏（分组）',
  groupSplitClose: '关闭分组分屏'
});
Object.assign(translations['zh-TW'].main, {
  groupSplitHorizontal: '左右分屏（分組）',
  groupSplitVertical: '上下分屏（分組）',
  groupSplitClose: '關閉分組分屏'
});
Object.assign(translations.fr.main, {
  groupSplitHorizontal: 'Diviser les groupes à gauche/droite',
  groupSplitVertical: 'Diviser les groupes en haut/bas',
  groupSplitClose: 'Fermer la division des groupes'
});
Object.assign(translations.ru.main, {
  groupSplitHorizontal: 'Разделить группы слева/справа',
  groupSplitVertical: 'Разделить группы сверху/снизу',
  groupSplitClose: 'Закрыть разделение групп'
});
Object.assign(translations.de.main, {
  groupSplitHorizontal: 'Gruppen links/rechts teilen',
  groupSplitVertical: 'Gruppen oben/unten teilen',
  groupSplitClose: 'Gruppenteilung schließen'
});
// 侧栏顶部「当前控制的分组」标识。同样必须六种语言齐备。
Object.assign(translations.en.main, { controllingGroup: 'CONTROLLING' });
Object.assign(translations['zh-CN'].main, { controllingGroup: '当前控制' });
Object.assign(translations['zh-TW'].main, { controllingGroup: '目前控制' });
Object.assign(translations.fr.main, { controllingGroup: 'CONTRÔLE' });
Object.assign(translations.ru.main, { controllingGroup: 'УПРАВЛЕНИЕ' });
Object.assign(translations.de.main, { controllingGroup: 'AKTIV' });
// 标签右键菜单里的「独立成列 / 归入分组列」。这是 `ownColumn` 唯一的显式入口：
// 拖拽只能把 Shell 停到某列的列首行（用户裁决），想让它自占一列只能走这里。
// test/i18n.test.js 要求六种语言键集完全一致，必须齐备。
Object.assign(translations.en.main, { detachToOwnColumn: 'Detach to Own Column', joinGroupColumn: 'Move into Group Column' });
Object.assign(translations['zh-CN'].main, { detachToOwnColumn: '独立成列', joinGroupColumn: '归入分组列' });
Object.assign(translations['zh-TW'].main, { detachToOwnColumn: '獨立成列', joinGroupColumn: '歸入分組列' });
Object.assign(translations.fr.main, { detachToOwnColumn: 'Détacher dans sa propre colonne', joinGroupColumn: 'Replacer dans la colonne du groupe' });
Object.assign(translations.ru.main, { detachToOwnColumn: 'Вынести в отдельный столбец', joinGroupColumn: 'Вернуть в столбец группы' });
Object.assign(translations.de.main, { detachToOwnColumn: 'In eigene Spalte lösen', joinGroupColumn: 'In Gruppenspalte zurückführen' });

// 右键菜单里的「新建图表标签页」：右键分组标签行 + 右键任意标签都提供同一批新建项。
// 英文与简体中文原本只有 en / zh-CN 两处有 newChartTab（在 chart 段），
// 菜单要的是 main 段的同名键，六种语言必须齐备，否则 i18n 键集一致性与
// 「只引用已定义键」两条测试会红。
Object.assign(translations.en.main, { newChartTab: 'New Chart Tab' });
Object.assign(translations['zh-CN'].main, { newChartTab: '新建图表标签页' });
Object.assign(translations['zh-TW'].main, { newChartTab: '新增圖表分頁' });
Object.assign(translations.fr.main, { newChartTab: 'Nouvel onglet de graphique' });
Object.assign(translations.ru.main, { newChartTab: 'Новая вкладка графика' });
Object.assign(translations.de.main, { newChartTab: 'Neuer Diagramm-Tab' });
Object.assign(translations.en.prefs, {
  shortcuts: 'Shortcuts', shortcutsSettings: 'Shortcut Settings', shortcutsHelp: 'Click a shortcut field and press a key combination. Backspace clears a shortcut.', resetShortcutDefaults: 'Reset Shortcut Defaults', shortcutDisabled: 'Disabled',
  shortcutSendMainInput: 'Send bottom input', shortcutToggleSendHistory: 'Open send history', shortcutHistoryPrevious: 'Previous send history', shortcutHistoryNext: 'Next send history', shortcutFocusSearch: 'Focus search', shortcutClearActiveTerminal: 'Clear active terminal', shortcutRefreshPorts: 'Refresh serial ports', shortcutToggleSerialConnection: 'Connect / disconnect serial'
});
Object.assign(translations['zh-CN'].prefs, {
  shortcuts: '快捷键', shortcutsSettings: '快捷键设置', shortcutsHelp: '点击快捷键输入框后按下组合键。按 Backspace 清空快捷键。', resetShortcutDefaults: '恢复默认快捷键', shortcutDisabled: '已禁用',
  shortcutSendMainInput: '发送底部输入框', shortcutToggleSendHistory: '打开发送历史', shortcutHistoryPrevious: '上一条发送历史', shortcutHistoryNext: '下一条发送历史', shortcutFocusSearch: '聚焦搜索', shortcutClearActiveTerminal: '清空当前终端', shortcutRefreshPorts: '刷新串口', shortcutToggleSerialConnection: '连接 / 断开串口',
  logFileSuffix: '日志文件后缀', logFileSuffixPlaceholder: '.txt', highlightColors: '高亮颜色', searchHighlightBackground: '搜索高亮背景色', searchHighlightForeground: '搜索高亮文字颜色', filterHighlightBackground: '过滤高亮背景色', filterHighlightForeground: '过滤高亮文字颜色', selectionHighlightBackground: '选中高亮背景色', selectionHighlightForeground: '选中高亮文字颜色'
});
Object.assign(translations['zh-TW'].prefs, {
  shortcuts: '快捷鍵', shortcutsSettings: '快捷鍵設定', shortcutsHelp: '點擊快捷鍵輸入框後按下組合鍵。按 Backspace 清空快捷鍵。', resetShortcutDefaults: '恢復預設快捷鍵', shortcutDisabled: '已停用',
  shortcutSendMainInput: '傳送底部輸入框', shortcutToggleSendHistory: '開啟傳送歷史', shortcutHistoryPrevious: '上一筆傳送歷史', shortcutHistoryNext: '下一筆傳送歷史', shortcutFocusSearch: '聚焦搜尋', shortcutClearActiveTerminal: '清空目前終端', shortcutRefreshPorts: '重新整理串口', shortcutToggleSerialConnection: '連接 / 中斷串口'
});
Object.assign(translations.fr.prefs, {
  shortcuts: 'Raccourcis', shortcutsSettings: 'Paramètres des raccourcis', shortcutsHelp: 'Cliquez dans un champ puis appuyez sur une combinaison. Backspace efface le raccourci.', resetShortcutDefaults: 'Réinitialiser les raccourcis', shortcutDisabled: 'Désactivé',
  shortcutSendMainInput: 'Envoyer la saisie inférieure', shortcutToggleSendHistory: 'Ouvrir l’historique d’envoi', shortcutHistoryPrevious: 'Historique précédent', shortcutHistoryNext: 'Historique suivant', shortcutFocusSearch: 'Focus recherche', shortcutClearActiveTerminal: 'Effacer le terminal actif', shortcutRefreshPorts: 'Actualiser les ports série', shortcutToggleSerialConnection: 'Connecter / déconnecter le port série'
});
Object.assign(translations.ru.prefs, {
  shortcuts: 'Горячие клавиши', shortcutsSettings: 'Настройки горячих клавиш', shortcutsHelp: 'Нажмите поле и введите комбинацию клавиш. Backspace очищает сочетание.', resetShortcutDefaults: 'Сбросить горячие клавиши', shortcutDisabled: 'Отключено',
  shortcutSendMainInput: 'Отправить нижнее поле', shortcutToggleSendHistory: 'Открыть историю отправки', shortcutHistoryPrevious: 'Предыдущая история отправки', shortcutHistoryNext: 'Следующая история отправки', shortcutFocusSearch: 'Фокус на поиск', shortcutClearActiveTerminal: 'Очистить активный терминал', shortcutRefreshPorts: 'Обновить порты', shortcutToggleSerialConnection: 'Подключить / отключить порт'
});
Object.assign(translations.de.prefs, {
  shortcuts: 'Tastenkürzel', shortcutsSettings: 'Tastenkürzel-Einstellungen', shortcutsHelp: 'In ein Feld klicken und eine Tastenkombination drücken. Backspace löscht das Kürzel.', resetShortcutDefaults: 'Tastenkürzel zurücksetzen', shortcutDisabled: 'Deaktiviert',
  shortcutSendMainInput: 'Unteres Eingabefeld senden', shortcutToggleSendHistory: 'Sendungsverlauf öffnen', shortcutHistoryPrevious: 'Vorheriger Sendungsverlauf', shortcutHistoryNext: 'Nächster Sendungsverlauf', shortcutFocusSearch: 'Suche fokussieren', shortcutClearActiveTerminal: 'Aktives Terminal leeren', shortcutRefreshPorts: 'Serielle Ports aktualisieren', shortcutToggleSerialConnection: 'Seriell verbinden / trennen'
});
Object.assign(translations.en.prefs, {
  anonymousUsageStatistics: 'Pseudonymous Usage Statistics',
  telemetryEnabled: 'Send anonymous active installation statistics',
  telemetryDescription: 'Sends a random installation ID, app version, operating system, and architecture once per day, plus once after a version change. Serial ports, serial data, files, usernames, and hardware identifiers are never collected.',
  cancelDownload: 'Cancel', downloadCancelled: 'Download cancelled',
  logAutoCleanup: 'Automatic Log Cleanup', logCleanupOff: 'Off', logCleanupOneWeek: 'Keep one week', logCleanupOneMonth: 'Keep one month', logCleanupTwoMonths: 'Keep two months', logAutoCleanupHelp: 'Deletes expired .txt, .log, and .bin files in the log directory and date subfolders.', logCreateDateFolder: 'Create a folder for each date', logCreateDateFolderHelp: 'Stores text and raw logs in YYYY-MM-DD subfolders and switches folders automatically at midnight.'
});
Object.assign(translations['zh-CN'].prefs, {
  anonymousUsageStatistics: '匿名安装标识统计',
  telemetryEnabled: '发送匿名活跃安装统计',
  telemetryDescription: '每天发送一次随机安装标识、应用版本、操作系统和处理器架构，版本变化后会额外发送一次。不会收集串口、串口数据、文件、用户名或硬件标识。',
  cancelDownload: '取消', downloadCancelled: '下载已取消',
  logAutoCleanup: '自动清理日志', logCleanupOff: '关闭', logCleanupOneWeek: '保留一周', logCleanupOneMonth: '保留一个月', logCleanupTwoMonths: '保留两个月', logAutoCleanupHelp: '删除日志目录和日期子目录中过期的 .txt、.log 和 .bin 文件。', logCreateDateFolder: '按日期创建文件夹', logCreateDateFolderHelp: '将文本和 Raw 日志保存到 YYYY-MM-DD 子目录，并在日期变化时自动切换目录。'
});
Object.assign(translations['zh-TW'].prefs, {
  anonymousUsageStatistics: '匿名安裝識別統計',
  telemetryEnabled: '傳送匿名活躍安裝統計',
  telemetryDescription: '每天傳送一次隨機安裝識別碼、應用程式版本、作業系統和處理器架構，版本變更後會額外傳送一次。不會收集串口、串口資料、檔案、使用者名稱或硬體識別碼。',
  logAutoCleanup: '自動清理日誌', logCleanupOff: '關閉', logCleanupOneWeek: '保留一週', logCleanupOneMonth: '保留一個月', logCleanupTwoMonths: '保留兩個月', logAutoCleanupHelp: '刪除日誌目錄第一層中過期的 .txt、.log 和 .bin 檔案，不掃描子目錄。'
});
Object.assign(translations.fr.prefs, {
  anonymousUsageStatistics: 'Statistiques anonymes',
  telemetryEnabled: 'Envoyer des statistiques anonymes d’installation active',
  telemetryDescription: 'Envoie une fois par jour un identifiant aléatoire, la version, le système et l’architecture, plus une fois après un changement de version. Aucun port série, contenu, fichier, nom d’utilisateur ou identifiant matériel n’est collecté.',
  logAutoCleanup: 'Nettoyage automatique des journaux', logCleanupOff: 'Désactivé', logCleanupOneWeek: 'Conserver une semaine', logCleanupOneMonth: 'Conserver un mois', logCleanupTwoMonths: 'Conserver deux mois', logAutoCleanupHelp: 'Supprime les fichiers .txt, .log et .bin expirés du dossier des journaux. Les sous-dossiers ne sont pas analysés.'
});
Object.assign(translations.ru.prefs, {
  anonymousUsageStatistics: 'Анонимная статистика',
  telemetryEnabled: 'Отправлять анонимную статистику активных установок',
  telemetryDescription: 'Раз в день отправляются случайный ID установки, версия, ОС и архитектура, а также один раз после смены версии. Последовательные порты, данные, файлы, имена пользователей и аппаратные ID не собираются.',
  logAutoCleanup: 'Автоматическая очистка журналов', logCleanupOff: 'Отключено', logCleanupOneWeek: 'Хранить одну неделю', logCleanupOneMonth: 'Хранить один месяц', logCleanupTwoMonths: 'Хранить два месяца', logAutoCleanupHelp: 'Удаляет просроченные файлы .txt, .log и .bin из папки журналов. Вложенные папки не сканируются.'
});
Object.assign(translations.de.prefs, {
  anonymousUsageStatistics: 'Anonyme Nutzungsstatistik',
  telemetryEnabled: 'Anonyme Statistik aktiver Installationen senden',
  telemetryDescription: 'Einmal täglich werden eine zufällige Installations-ID, Version, Betriebssystem und Architektur gesendet, zusätzlich einmal nach einem Versionswechsel. Serielle Ports, Daten, Dateien, Benutzernamen und Hardwarekennungen werden nicht erfasst.',
  logAutoCleanup: 'Automatische Protokollbereinigung', logCleanupOff: 'Aus', logCleanupOneWeek: 'Eine Woche behalten', logCleanupOneMonth: 'Einen Monat behalten', logCleanupTwoMonths: 'Zwei Monate behalten', logAutoCleanupHelp: 'Löscht abgelaufene .txt-, .log- und .bin-Dateien im Protokollordner. Unterordner werden nicht durchsucht.'
});

Object.assign(translations.en.main, {
  searchHistory: 'Search History', searchHistoryEmpty: 'No saved searches', pinSearchHistory: 'Pin search: {query}', unpinSearchHistory: 'Unpin search: {query}', deleteSearchHistory: 'Delete search: {query}'
});
Object.assign(translations.en.prefs, {
  searchHistoryLimit: 'Search History Limit', searchHistoryHelp: 'Maximum number of saved searches. Pinned searches are always kept; use 0 to keep pinned searches only.'
});
Object.assign(translations['zh-CN'].main, {
  searchHistory: '搜索历史', searchHistoryEmpty: '暂无搜索历史', pinSearchHistory: '置顶搜索：{query}', unpinSearchHistory: '取消置顶搜索：{query}', deleteSearchHistory: '删除搜索：{query}'
});
Object.assign(translations['zh-CN'].prefs, {
  searchHistoryLimit: '搜索历史保存数量', searchHistoryHelp: '搜索历史最多保存的条数。置顶搜索始终保留；设为 0 时仅保留置顶搜索。'
});
Object.assign(translations['zh-TW'].main, {
  searchHistory: '搜尋歷史', searchHistoryEmpty: '暫無搜尋歷史', pinSearchHistory: '置頂搜尋：{query}', unpinSearchHistory: '取消置頂搜尋：{query}', deleteSearchHistory: '刪除搜尋：{query}'
});
Object.assign(translations['zh-TW'].prefs, {
  searchHistoryLimit: '搜尋歷史儲存數量', searchHistoryHelp: '搜尋歷史最多儲存的筆數。置頂搜尋會一律保留；設為 0 時只保留置頂搜尋。'
});
Object.assign(translations.fr.main, {
  searchHistory: 'Historique de recherche', searchHistoryEmpty: 'Aucune recherche enregistrée', pinSearchHistory: 'Épingler la recherche : {query}', unpinSearchHistory: 'Désépingler la recherche : {query}', deleteSearchHistory: 'Supprimer la recherche : {query}'
});
Object.assign(translations.fr.prefs, {
  searchHistoryLimit: 'Limite de l’historique de recherche', searchHistoryHelp: 'Nombre maximal de recherches enregistrées. Les recherches épinglées sont toujours conservées ; utilisez 0 pour ne conserver qu’elles.'
});
Object.assign(translations.ru.main, {
  searchHistory: 'История поиска', searchHistoryEmpty: 'Нет сохранённых запросов', pinSearchHistory: 'Закрепить запрос: {query}', unpinSearchHistory: 'Открепить запрос: {query}', deleteSearchHistory: 'Удалить запрос: {query}'
});
Object.assign(translations.ru.prefs, {
  searchHistoryLimit: 'Лимит истории поиска', searchHistoryHelp: 'Максимальное число сохранённых запросов. Закреплённые запросы сохраняются всегда; укажите 0, чтобы оставить только их.'
});
Object.assign(translations.de.main, {
  searchHistory: 'Suchverlauf', searchHistoryEmpty: 'Keine gespeicherten Suchen', pinSearchHistory: 'Suche anheften: {query}', unpinSearchHistory: 'Suche lösen: {query}', deleteSearchHistory: 'Suche löschen: {query}'
});
Object.assign(translations.de.prefs, {
  searchHistoryLimit: 'Limit für Suchverlauf', searchHistoryHelp: 'Maximale Anzahl gespeicherter Suchen. Angeheftete Suchen bleiben immer erhalten; mit 0 bleiben nur diese erhalten.'
});


const baudRateTranslations = {
  en: { addCustomBaudRate: 'Add custom...', confirmCustomBaudRate: 'Add baud rate', invalidCustomBaudRate: 'Enter a positive whole-number baud rate', deleteCustomBaudRate: 'Delete this custom baud rate', customBaudRateDeleted: 'Custom baud rate removed' },
  'zh-CN': { addCustomBaudRate: '添加自定义波特率...', confirmCustomBaudRate: '添加波特率', invalidCustomBaudRate: '请输入正整数波特率', deleteCustomBaudRate: '删除此自定义波特率', customBaudRateDeleted: '已删除自定义波特率' },
  'zh-TW': { addCustomBaudRate: '新增自訂鮑率...', confirmCustomBaudRate: '新增鮑率', invalidCustomBaudRate: '請輸入正整數鮑率', deleteCustomBaudRate: '刪除此自訂鮑率', customBaudRateDeleted: '已刪除自訂鮑率' },
  fr: { addCustomBaudRate: 'Ajouter un débit personnalisé...', confirmCustomBaudRate: 'Ajouter le débit', invalidCustomBaudRate: 'Saisissez un débit entier positif', deleteCustomBaudRate: 'Supprimer ce débit personnalisé', customBaudRateDeleted: 'Débit personnalisé supprimé' },
  ru: { addCustomBaudRate: 'Добавить свою скорость...', confirmCustomBaudRate: 'Добавить скорость', invalidCustomBaudRate: 'Введите положительную целую скорость', deleteCustomBaudRate: 'Удалить эту скорость', customBaudRateDeleted: 'Скорость удалена' },
  de: { addCustomBaudRate: 'Eigene Baudrate hinzufügen...', confirmCustomBaudRate: 'Baudrate hinzufügen', invalidCustomBaudRate: 'Positive ganzzahlige Baudrate eingeben', deleteCustomBaudRate: 'Diese Baudrate löschen', customBaudRateDeleted: 'Baudrate gelöscht' }
};

for (const [language, values] of Object.entries(baudRateTranslations)) {
  Object.assign(translations[language].main, values);
}
const translationCompletions = {
  'zh-TW': require('./locales/zh-TW-completion'),
  fr: require('./locales/fr-completion'),
  ru: require('./locales/ru-completion'),
  de: require('./locales/de-completion')
};

for (const [language, sections] of Object.entries(translationCompletions)) {
  for (const [section, values] of Object.entries(sections)) {
    Object.assign(translations[language][section], values);
  }
}

const addToListTranslations = {
  en: 'Add to List',
  'zh-CN': '添加到列表',
  'zh-TW': '加入列表',
  fr: 'Ajouter à la liste',
  ru: 'Добавить в список',
  de: 'Zur Liste hinzufügen'
};

for (const [language, value] of Object.entries(addToListTranslations)) {
  translations[language].main.addToList = value;
}

const settingsSectionTranslations = {
  'zh-CN': { receiveSettings: '接收', sendSettings: '发送' },
  'zh-TW': { receiveSettings: '接收', sendSettings: '傳送' },
  fr: { receiveSettings: 'Réception', sendSettings: 'Envoi' },
  ru: { receiveSettings: 'Приём', sendSettings: 'Отправка' },
  de: { receiveSettings: 'Empfang', sendSettings: 'Senden' }
};

for (const [language, values] of Object.entries(settingsSectionTranslations)) {
  Object.assign(translations[language].main, values);
}

// 发送回显与“仅显示发送内容”的本地化文案（英文缺省值已在主表中）。
const sentEchoTranslations = {
  'zh-CN': { echoSentData: '显示发送内容', echoSentDataBoth: '同时显示文本和 HEX', echoSentDataFilter: '过滤标签页也显示', showSentOnly: '仅显示发送的内容', sentOnly: '发送', txLabel: '发送' },
  'zh-TW': { echoSentData: '顯示傳送內容', echoSentDataBoth: '同時顯示文字與 HEX', echoSentDataFilter: '過濾分頁也顯示', showSentOnly: '僅顯示傳送的內容', sentOnly: '傳送', txLabel: '傳送' },
  fr: { echoSentData: 'Afficher les données envoyées', echoSentDataBoth: 'Texte + HEX', echoSentDataFilter: 'Dans les onglets de filtre', showSentOnly: 'Afficher uniquement les envois', sentOnly: 'ENVOI', txLabel: 'TX' },
  ru: { echoSentData: 'Показывать отправленные данные', echoSentDataBoth: 'Текст + HEX', echoSentDataFilter: 'В вкладках фильтра', showSentOnly: 'Только отправленные данные', sentOnly: 'ОТПР', txLabel: 'TX' },
  de: { echoSentData: 'Gesendete Daten anzeigen', echoSentDataBoth: 'Text + HEX', echoSentDataFilter: 'Auch in Filter-Tabs', showSentOnly: 'Nur gesendete Daten zeigen', sentOnly: 'GESENDET', txLabel: 'TX' }
};

for (const [language, values] of Object.entries(sentEchoTranslations)) {
  Object.assign(translations[language].main, values);
}

const tabCloseTranslations = {
  en: { confirmCloseTab: 'Close tab “{title}”?', closeTabWarning: 'The tab and its in-memory content will be closed.', closeShellTabWarning: 'Closing this tab will end its Shell session and any running command.', closeGroupTabWarning: 'Closing this serial group will disconnect its port and close all of its main, filter and chart tabs. Shell tabs are not affected.', closeTabConfirmFailed: 'Could not confirm closing the tab: {error}' },
  'zh-CN': { confirmCloseTab: '确定关闭标签页「{title}」吗？', closeTabWarning: '关闭后将移除此标签页及其内存中的内容。', closeShellTabWarning: '关闭后将结束此 Shell 会话及其中正在运行的命令。', closeGroupTabWarning: '关闭此串口组将断开端口，并关闭组内的主终端、过滤和图表标签页，不影响 Shell 标签页。', closeTabConfirmFailed: '无法确认关闭标签页：{error}' },
  'zh-TW': { confirmCloseTab: '確定關閉分頁「{title}」嗎？', closeTabWarning: '關閉後將移除此分頁及其記憶體中的內容。', closeShellTabWarning: '關閉後將結束此 Shell 工作階段及其中正在執行的命令。', closeGroupTabWarning: '關閉此串口分組將中斷連接，並關閉組內的主終端、過濾和圖表分頁，不影響 Shell 分頁。', closeTabConfirmFailed: '無法確認關閉分頁：{error}' },
  fr: { confirmCloseTab: 'Fermer l’onglet « {title} » ?', closeTabWarning: 'L’onglet et son contenu en mémoire seront fermés.', closeShellTabWarning: 'La fermeture mettra fin à cette session Shell et à toute commande en cours.', closeGroupTabWarning: 'La fermeture déconnectera le port et fermera tous les onglets du groupe série. Les onglets Shell ne seront pas affectés.', closeTabConfirmFailed: 'Impossible de confirmer la fermeture de l’onglet : {error}' },
  ru: { confirmCloseTab: 'Закрыть вкладку «{title}»?', closeTabWarning: 'Вкладка и её содержимое в памяти будут закрыты.', closeShellTabWarning: 'Закрытие завершит этот сеанс Shell и выполняемую команду.', closeGroupTabWarning: 'Закрытие отключит порт и закроет все вкладки этой группы. Вкладки Shell не будут затронуты.', closeTabConfirmFailed: 'Не удалось подтвердить закрытие вкладки: {error}' },
  de: { confirmCloseTab: 'Tab „{title}“ schließen?', closeTabWarning: 'Der Tab und sein Inhalt im Arbeitsspeicher werden geschlossen.', closeShellTabWarning: 'Das Schließen beendet diese Shell-Sitzung und laufende Befehle.', closeGroupTabWarning: 'Das Schließen trennt den Port und schließt alle Tabs dieser seriellen Gruppe. Shell-Tabs bleiben unverändert.', closeTabConfirmFailed: 'Schließen des Tabs konnte nicht bestätigt werden: {error}' }
};
for (const [language, values] of Object.entries(tabCloseTranslations)) {
  Object.assign(translations[language].main, values);
}

translations.ja = require('./locales/ja');
for (const values of Object.values(translations)) {
  values.languages.ja = '日本語';
}

const codecEnglish = {
  title: 'Log decoder', plain: 'Plain text (no log decoder)', enabled: 'Enable', disabled: 'disabled', import: 'Import decoder.json',
  firmwarePath: 'Firmware ELF or token CSV path', executable: 'Python / decoder executable (blank: manifest default)', browse: 'Browse', format: 'Resource format',
  apply: 'Apply to this group', openFile: 'View log file', export: 'Decode and export file', preview: 'Decoded log preview',
  scope: 'Receive only. HEX, raw recording, charts and send triggers keep using the original bytes.',
  executionWarning: 'Custom decoders run local code with your user permissions. Only import trusted adapters.',
  firmwareUnknown: 'Device firmware match is unknown. Select ELF/CSV from the same firmware build.',
  reservedId: 'This ID is reserved for a built-in decoder.', applied: 'Decoder applied', failed: 'Decoder failed',
  running: 'Decoding', cancelled: 'Cancelled', completed: 'Completed', fallback: 'Completed with original-byte fallback',
  previewLimit: 'Preview limited to 1 MiB; export contains the full result'
};
for (const values of Object.values(translations)) values.codec = { ...codecEnglish };
Object.assign(translations['zh-CN'].codec, {
  title: '日志解码器', plain: '普通文本（不启用日志解码）', enabled: '启用', disabled: '已禁用', import: '导入 decoder.json',
  firmwarePath: '固件 ELF 或 token CSV 路径', executable: 'Python / 解码程序（留空使用描述符默认值）', browse: '浏览', format: '资源格式',
  apply: '应用到此串口组', openFile: '查看日志文件', export: '解码并导出文件', preview: '解码日志预览',
  scope: '仅影响接收文本。HEX、原始记录、图表及自动发送触发仍使用原始字节。',
  executionWarning: '自定义解码器会以当前用户权限执行本地代码，请仅导入可信适配器。',
  firmwareUnknown: '尚未验证设备固件匹配关系，请选择同一次固件构建的 ELF / CSV。',
  reservedId: '此 ID 为内置解码器保留。', applied: '已应用解码器', failed: '解码失败',
  running: '正在解码', cancelled: '已取消', completed: '已完成', fallback: '已完成（部分回退为原始数据）',
  previewLimit: '仅预览前 1 MiB，导出文件包含完整结果'
});
Object.assign(translations['zh-TW'].codec, {
  title: '日誌解碼器', plain: '一般文字（停用日誌解碼）', enabled: '啟用', disabled: '已停用', import: '匯入 decoder.json',
  firmwarePath: '韌體 ELF 或 token CSV 路徑', executable: 'Python / 解碼程式（留空使用預設值）', browse: '瀏覽', format: '資源格式',
  apply: '套用到此串口組', openFile: '檢視日誌檔案', export: '解碼並匯出檔案', preview: '解碼日誌預覽',
  scope: '僅影響接收文字。HEX、原始記錄、圖表及自動傳送觸發仍使用原始位元組。',
  executionWarning: '自訂解碼器會以目前使用者權限執行本機程式碼，請僅匯入可信任的適配器。',
  firmwareUnknown: '尚未驗證裝置韌體是否匹配，請選取同一次韌體建置的 ELF / CSV。',
  reservedId: '此 ID 保留給內建解碼器。', applied: '已套用解碼器', failed: '解碼失敗',
  running: '正在解碼', cancelled: '已取消', completed: '已完成', fallback: '已完成（部分回退為原始資料）',
  previewLimit: '僅預覽前 1 MiB，匯出檔案包含完整結果'
});

for (const [language, values] of Object.entries(require('./locales/remote'))) {
  translations[language].remote = values;
}
for (const [language, values] of Object.entries(require('./locales/remote-ssh'))) {
  Object.assign(translations[language].remote, values);
}


for (const [language, values] of Object.entries(require('./locales/update-download'))) {
  translations[language].updateDownload = values;
}

// 默认语言：未显式配置或配置了未知语言时使用简体中文。
// 保持为单一常量，避免主进程与渲染进程各自硬编码兜底值。
const DEFAULT_LANGUAGE = 'zh-CN';

function getLanguage(configLanguage) {
  return translations[configLanguage] ? configLanguage : DEFAULT_LANGUAGE;
}
function interpolate(text, params = {}) {
  return String(text).replace(/\{(\w+)\}/g, (_, key) => params[key] ?? '');
}
function resolveKey(obj, key) {
  return key.split('.').reduce((acc, part) => acc && acc[part], obj);
}
function t(language, key, params = {}) {
  const lang = translations[getLanguage(language)] || translations.en;
  const fallback = translations.en;
  const value = resolveKey(lang, key) ?? resolveKey(fallback, key) ?? key;
  return interpolate(value, params);
}
module.exports = {
  translations,
  getLanguage,
  DEFAULT_LANGUAGE,
  t
};

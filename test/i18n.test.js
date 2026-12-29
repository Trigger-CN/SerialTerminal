'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { translations, t, getLanguage, DEFAULT_LANGUAGE } = require('../src/common/i18n');

const root = path.join(__dirname, '..');

function flattenKeys(value, prefix = '', keys = []) {
  Object.entries(value).forEach(([name, child]) => {
    const key = prefix ? `${prefix}.${name}` : name;
    if (child && typeof child === 'object' && !Array.isArray(child)) flattenKeys(child, key, keys);
    else keys.push(key);
  });
  return keys;
}

test('every configured language covers every English translation key', () => {
  const englishKeys = flattenKeys(translations.en).sort();
  Object.entries(translations).forEach(([language, values]) => {
    assert.deepEqual(flattenKeys(values).sort(), englishKeys, `${language} translation keys differ from English`);
  });
});

test('all translations preserve English interpolation parameters', () => {
  const flattenValues = (value, prefix = '', values = {}) => {
    Object.entries(value).forEach(([name, child]) => {
      const key = prefix ? `${prefix}.${name}` : name;
      if (child && typeof child === 'object' && !Array.isArray(child)) flattenValues(child, key, values);
      else values[key] = String(child);
    });
    return values;
  };
  const parameters = text => [...text.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();
  const englishValues = flattenValues(translations.en);

  Object.entries(translations).forEach(([language, values]) => {
    const localizedValues = flattenValues(values);
    Object.entries(englishValues).forEach(([key, text]) => {
      assert.deepEqual(parameters(localizedValues[key]), parameters(text), `${language} interpolation parameters differ for ${key}`);
    });
  });
});

test('application source only references defined translation keys', () => {
  const sourceFiles = ['main.js', 'renderer.js', 'preferences.js'];
  const referencedKeys = new Set();
  for (const file of sourceFiles) {
    const source = fs.readFileSync(path.join(root, file), 'utf8');
    for (const match of source.matchAll(/\btr(?:Fallback)?\(\s*['"]([^'"]+)['"]/g)) referencedKeys.add(match[1]);
  }

  const englishKeys = new Set(flattenKeys(translations.en));
  assert.deepEqual([...referencedKeys].filter(key => !englishKeys.has(key)).sort(), []);
});

test('translation interpolation replaces known parameters', () => {
  assert.equal(t('zh-CN', 'main.bytesSent', { count: 12 }), '已发送 12 字节');
});

test('default language is simplified Chinese and unknown languages fall back to it', () => {
  assert.equal(DEFAULT_LANGUAGE, 'zh-CN');
  assert.equal(getLanguage(undefined), 'zh-CN');
  assert.equal(getLanguage(''), 'zh-CN');
  assert.equal(getLanguage('unknown'), 'zh-CN');
  assert.equal(t('unknown', 'main.connect'), '连接');
  // 显式语言不受默认值影响
  assert.equal(getLanguage('en'), 'en');
  assert.equal(t('en', 'main.connect'), 'Connect');
});

test('add-to-list labels do not duplicate the add icon', () => {
  Object.keys(translations).forEach(language => {
    assert.doesNotMatch(t(language, 'main.addToList'), /^\s*\+/);
  });
  assert.equal(t('en', 'main.addToList'), 'Add to List');
  assert.equal(t('zh-CN', 'main.addToList'), '添加到列表');
});

test('quick-send disconnected toast is translated for every configured language', () => {
  const expected = {
    en: 'Hold on, did you forget to open the serial port?',
    'zh-CN': '且慢，你是不是忘记打开串口了？',
    'zh-TW': '且慢，你是不是忘記開啟串口了？',
    fr: 'Un instant, avez-vous oublié d’ouvrir le port série ?',
    ru: 'Постойте, вы не забыли открыть последовательный порт?',
    de: 'Moment, haben Sie vergessen, den seriellen Port zu öffnen?'
  };
  Object.entries(expected).forEach(([language, text]) => {
    assert.equal(t(language, 'main.quickSendDisconnectedToast'), text);
  });
});

test('scheduled update toast directs users to update settings', () => {
  assert.equal(t('en', 'main.updateToastMessage', { version: '1.2.3' }), 'Version 1.2.3 is available. Update it from Settings > About.');
  assert.equal(t('zh-CN', 'main.updateToastMessage', { version: '1.2.3' }), '新版本 1.2.3 已发布，请前往“设置 > 关于”进行更新。');
});

test('search history actions and limit help are translated', () => {
  Object.keys(translations).forEach(language => {
    assert.notEqual(t(language, 'main.searchHistory'), 'main.searchHistory');
    assert.match(t(language, 'main.pinSearchHistory', { query: 'ready' }), /ready/);
    assert.notEqual(t(language, 'prefs.searchHistoryLimit'), 'prefs.searchHistoryLimit');
  });
  assert.equal(t('zh-CN', 'main.searchHistory'), '搜索历史');
  assert.match(t('en', 'prefs.searchHistoryHelp'), /Pinned searches are always kept/);
});

test('shell context menu labels never expose translation keys', () => {
  const keys = [
    'main.moveToOtherPane',
    'main.contextRestartShell',
    'main.contextToggleShellTextMode',
    'main.contextCloseShellTab',
    'main.newShellTab',
    'main.contextPasteAndSend',
    'main.contextSendSelection',
    'main.contextCopy',
    'main.contextCopyAll',
    'main.contextFindSelection',
    'main.contextClearTerminal'
  ];

  Object.keys(translations).forEach(language => {
    keys.forEach(key => assert.notEqual(t(language, key), key, `${language} failed to resolve ${key}`));
  });
  assert.equal(t('zh-CN', 'main.contextRestartShell'), '重启 Shell');
  assert.equal(t('zh-CN', 'main.contextCloseShellTab'), '关闭 Shell 标签页');
});

test('Japanese resolves interface text and interpolation from its own complete dictionary', () => {
  const japanese = require('../src/common/locales/ja');
  assert.equal(translations.ja, japanese);
  assert.equal(getLanguage('ja'), 'ja');
  assert.equal(t('ja', 'main.connect'), '接続');
  assert.equal(t('ja', 'prefs.saveApply'), '保存して適用');
  assert.equal(t('ja', 'main.bytesSent', { count: 12 }), '12 バイト送信しました');
  assert.equal(t('ja', 'main.confirmCloseTab', { title: 'COM2' }), 'タブ「COM2」を閉じますか？');
  assert.match(t('ja', 'updateDialog.versionAvailable', { version: '1.2.3' }), /1\.2\.3/);
  assert.match(t('ja', 'main.chartParsingGuideRegexText'), /名前付きキャプチャ/);
  for (const language of Object.keys(translations)) assert.equal(t(language, 'languages.ja'), '日本語');
});

test('language selector offers Japanese once and keeps existing languages', () => {
  const vm = require('node:vm');
  const source = fs.readFileSync(path.join(root, 'preferences.js'), 'utf8');
  const start = source.indexOf('function populateLanguageOptions(');
  const fn = source.slice(start, source.indexOf('\n}', start) + 2);
  const options = [];
  const select = { set innerHTML(_value) { options.length = 0; }, appendChild: option => options.push(option) };
  const context = vm.createContext({ elements: { languageSelect: select },
    document: { createElement: () => ({}) }, tr: key => t('ja', key) });
  vm.runInContext(fn, context);
  context.populateLanguageOptions();
  context.populateLanguageOptions();
  assert.deepEqual(options.map(option => option.value).sort(), Object.keys(translations).sort());
  assert.equal(options.find(option => option.value === 'ja').textContent, '日本語');
});

test('Remote Agent has a complete native dictionary and every panel key resolves', () => {
  const dictionaries = require('../src/common/locales/remote');
  const source = fs.readFileSync(path.join(root, 'src/remote/panel.js'), 'utf8');
  const keys = new Set([...source.matchAll(/data-i18n(?:-title|-aria-label)?="remote\.([^"]+)"/g)].map(match => match[1]));
  for (const match of source.matchAll(/\blabel\('([^']+)'/g)) keys.add(match[1]);
  for (const [language, dictionary] of Object.entries(dictionaries)) {
    assert.equal(translations[language].remote, dictionary);
    assert.deepEqual(Object.keys(dictionary).sort(), Object.keys(dictionaries.en).sort());
    for (const [key, text] of Object.entries(dictionary)) {
      assert.equal(typeof text, 'string'); assert(text.trim(), `${language} remote.${key} is empty`);
      if (language !== 'en' && key !== 'open' && !(language === 'fr' && key === 'local')) {
        assert.notEqual(text, dictionaries.en[key], `${language} remote.${key} was not translated`);
      }
    }
    for (const key of keys) assert.notEqual(t(language, `remote.${key}`), `remote.${key}`);
  }
  assert.deepEqual(Object.keys(dictionaries).sort(), Object.keys(translations).sort());
});

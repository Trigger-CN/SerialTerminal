'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { apiError } = require('./api-contract');

const MAX_TOKEN_BYTES = 4096;
const MAX_FILE_BYTES = 16384;
function credentialError(code, message) { return apiError(code, message, 401); }
function validateToken(value) {
  if (typeof value !== 'string' || !value.length || value.length > MAX_TOKEN_BYTES || /[^A-Za-z0-9._~+/=-]/.test(value)) {
    throw credentialError('INVALID_CREDENTIAL', 'Credential must be one non-empty bearer token, at most 4096 ASCII bytes');
  }
  return value;
}

function windowsPermissions(file, create) {
  const powershell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0');
  const env = { ...process.env, SERIALTERMINAL_CREDENTIAL_PATH: file, SERIALTERMINAL_CREDENTIAL_CREATE: create ? '1' : '0' };
  // PowerShell 7's inherited module path can shadow Windows PowerShell's ACL cmdlets.
  for (const key of Object.keys(env)) if (key.toUpperCase() === 'PSMODULEPATH') delete env[key];
  env.PSModulePath = path.join(powershell, 'Modules');
  const script = `
$ErrorActionPreference = 'Stop'
try {
  $file = $env:SERIALTERMINAL_CREDENTIAL_PATH
  $sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
  if ($env:SERIALTERMINAL_CREDENTIAL_CREATE -eq '1') {
    $acl = New-Object System.Security.AccessControl.FileSecurity
    $acl.SetOwner($sid)
    $acl.SetAccessRuleProtection($true, $false)
    $rule = New-Object System.Security.AccessControl.FileSystemAccessRule($sid, 'FullControl', 'Allow')
    $acl.AddAccessRule($rule)
    Set-Acl -LiteralPath $file -AclObject $acl
  }
  $acl = Get-Acl -LiteralPath $file
  if (-not $acl.AreAccessRulesProtected -or $acl.GetOwner([System.Security.Principal.SecurityIdentifier]).Value -ne $sid.Value) { exit 1 }
  $rules = $acl.GetAccessRules($true, $true, [System.Security.Principal.SecurityIdentifier])
  if ($rules.Count -eq 0) { exit 1 }
  foreach ($rule in $rules) {
    if ($rule.IdentityReference.Value -ne $sid.Value -or $rule.AccessControlType -ne 'Allow') { exit 1 }
  }
  exit 0
} catch { exit 1 }
`;
  const result = spawnSync(path.join(powershell, 'powershell.exe'),
    ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script], {
      env,
      windowsHide: true, stdio: 'ignore', timeout: 10000
    });
  if (result.error || result.status !== 0) throw credentialError('CREDENTIAL_PERMISSIONS', 'Credential file requires a protected current-user-only ACL; automatic permission setup or verification failed');
}
function checkPermissions(file, stat) {
  if (process.platform === 'win32') windowsPermissions(file, false);
  else if (stat.uid !== process.getuid() || (stat.mode & 0o077) !== 0) {
    throw credentialError('CREDENTIAL_PERMISSIONS', 'Credential file must be owned by the current user with no group/other access');
  }
}
function fileError(error) {
  if (error.code?.startsWith('CREDENTIAL') || error.code === 'INVALID_CREDENTIAL') return error;
  return credentialError('CREDENTIAL_FILE_ERROR', 'Credential file is missing, unreadable or invalid; check the configured file without printing its contents');
}
function readCredential(file, target, serviceId) {
  let fd;
  try {
    const before = fs.lstatSync(file);
    if (!before.isFile() || before.isSymbolicLink()) throw credentialError('CREDENTIAL_FILE_ERROR', 'Credential path must be a regular file, not a link');
    fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.nlink !== 1 || before.dev !== stat.dev || before.ino !== stat.ino || stat.size > MAX_FILE_BYTES) throw credentialError('CREDENTIAL_FILE_ERROR', 'Credential file changed, has multiple links or exceeds the size limit');
    checkPermissions(file, stat);
    const checked = fs.lstatSync(file);
    if (checked.isSymbolicLink() || checked.dev !== stat.dev || checked.ino !== stat.ino) throw credentialError('CREDENTIAL_FILE_ERROR', 'Credential path changed during permission verification');
    const bytes = Buffer.alloc(MAX_FILE_BYTES + 1), size = fs.readSync(fd, bytes, 0, bytes.length, 0);
    if (size > MAX_FILE_BYTES) throw credentialError('CREDENTIAL_FILE_ERROR', 'Credential file exceeds the size limit');
    let value;
    try { value = JSON.parse(bytes.subarray(0, size).toString('utf8')); }
    catch { throw credentialError('CREDENTIAL_FILE_ERROR', 'Credential file must contain valid credential JSON'); }
    if (!value || value.version !== 1 || value.target !== target || value.serviceId !== serviceId) {
      throw credentialError('CREDENTIAL_TARGET_MISMATCH', 'Credential file does not match this target and expected service');
    }
    return validateToken(value.token);
  } catch (error) { throw fileError(error); }
  finally { if (fd !== undefined) fs.closeSync(fd); }
}
function saveCredential(file, target, serviceId, token) {
  validateToken(token);
  if (typeof target !== 'string' || !target || typeof serviceId !== 'string' || !serviceId) throw apiError('INVALID_TARGET', 'Credential requires a target and expected service identity');
  const content = JSON.stringify({ version: 1, target, serviceId, token }) + '\n';
  if (Buffer.byteLength(content) > MAX_FILE_BYTES) throw credentialError('CREDENTIAL_FILE_ERROR', 'Credential metadata exceeds the file size limit');
  writePrivateFile(file, content);
}
function writePrivateFile(file, content) {
  let fd;
  try {
    fd = fs.openSync(file, 'wx', 0o600);
    // Restrict the empty file before placing a secret in it, especially on Windows.
    if (process.platform === 'win32') windowsPermissions(file, true);
    const stat = fs.fstatSync(fd), checked = fs.lstatSync(file);
    if (stat.nlink !== 1 || checked.isSymbolicLink() || checked.dev !== stat.dev || checked.ino !== stat.ino) throw credentialError('CREDENTIAL_FILE_ERROR', 'Credential path changed during permission setup');
    checkPermissions(file, stat);
    fs.writeFileSync(fd, content);
    fs.fsyncSync(fd);
  } catch (error) {
    if (error.code === 'EEXIST') throw credentialError('CREDENTIAL_FILE_EXISTS', 'Credential file already exists; choose a new file and update the target reference to rotate it');
    throw fileError(error);
  } finally { if (fd !== undefined) fs.closeSync(fd); }
}

function readToken({ input = process.stdin, prompt = process.stderr, fromStdin = false, signal } = {}) {
  if (signal?.aborted) return Promise.reject(apiError('CANCELLED', 'Credential input cancelled'));
  if (!fromStdin && (!input.isTTY || typeof input.setRawMode !== 'function')) return Promise.reject(apiError('INVALID_ARGUMENT', 'Use --token-stdin for piped input; an interactive terminal is otherwise required'));
  const hidden = !!input.isTTY;
  if (hidden && typeof input.setRawMode !== 'function') return Promise.reject(apiError('INVALID_ARGUMENT', 'Terminal cannot hide credential input'));
  return new Promise((resolve, reject) => {
    let value = '', bytes = 0, finished = false;
    const wasRaw = input.isRaw, wasFlowing = input.readableFlowing === true;
    const finish = (error, token) => {
      if (finished) return;
      finished = true;
      input.removeListener('data', data); input.removeListener('end', end); input.removeListener('error', failed);
      signal?.removeEventListener('abort', cancelled);
      if (hidden) {
        try { input.setRawMode(!!wasRaw); prompt.write('\n'); }
        catch { error = credentialError('INVALID_CREDENTIAL', 'Could not restore terminal state after credential input'); }
      }
      if (!wasFlowing) input.pause();
      if (error) reject(error); else resolve(token);
    };
    const submit = () => { try { finish(null, validateToken(value.replace(/\r?\n$/, ''))); } catch (error) { finish(error); } };
    const cancelled = () => finish(apiError('CANCELLED', 'Credential input cancelled'));
    const failed = () => finish(credentialError('INVALID_CREDENTIAL', 'Credential input could not be read'));
    const end = () => submit();
    const data = chunk => {
      bytes += Buffer.byteLength(chunk);
      if (bytes > MAX_TOKEN_BYTES + 2) { finish(credentialError('INVALID_CREDENTIAL', 'Credential input exceeds the size limit')); return; }
      if (!hidden) { value += chunk.toString('utf8'); return; }
      for (const character of chunk.toString('utf8')) {
        if (finished) break;
        if (character === '\x03' || character === '\x04') cancelled();
        else if (character === '\r' || character === '\n') submit();
        else if (character === '\x7f' || character === '\b') value = value.slice(0, -1);
        else value += character;
      }
    };
    input.on('data', data); input.once('end', end); input.once('error', failed);
    signal?.addEventListener('abort', cancelled, { once: true });
    try {
      if (hidden) { input.setRawMode(true); prompt.write('API token (hidden): '); }
      input.resume();
    } catch { finish(credentialError('INVALID_CREDENTIAL', 'Could not initialize hidden credential input')); }
  });
}

module.exports = { validateToken, readCredential, saveCredential, readToken, writePrivateFile };

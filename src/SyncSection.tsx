import { useEffect, useRef, useState } from 'react'
import { CONFIRM_COPY } from './copy'
import { passwordStrength } from './crypto/vault'
import { download } from './download'
import { backupFileName } from './backupText'
import { exportData, serializeExport } from './storage'
import { sync, useSync } from './sync'
import { formatDiagnosticReport, getSyncDiagnostics, truncateClientId } from './sync/diagnostics'
import { getDeviceName, getSyncHistory, setDeviceName } from './sync/deviceName'
import { getSelectedFolderHandle, isFolderSyncSupported, pickSyncFolder } from './sync/folderStore'
import {
  WEB_CLIENT_ID_STORAGE_KEY,
  getConfiguredWebClientId,
  GOOGLE_CLIENT_ID,
  isNativeApp,
} from './sync/google'
import {
  ANDROID_CLIENT_ID,
  ANDROID_CLIENT_ID_STORAGE_KEY,
  REDIRECT_URI,
  getConfiguredAndroidClientId,
} from './sync/googleNative'
import { STRENGTH, describeError, lastAtText, progressText, statusText } from './sync/messages'
import { getSyncProvider, setSyncProvider, SYNC_PROVIDER_LABELS } from './sync/transport'
import type { SyncProvider } from './sync/transport'
import { loadGitHubSyncConfig, saveGitHubSyncConfig } from './sync/github'
import { loadS3Config, saveS3Config, S3_PRESETS } from './sync/s3'
import { loadWebDavConfig, saveWebDavConfig, WEBDAV_PRESETS } from './sync/webdav'
import QrSyncSection from './QrSyncSection'
import SyncIcon from './SyncIcon'
import { Icon } from './Icons'
import './SyncSection.css'

type Dialog = 'create' | 'enter' | 'restart' | 'disconnect' | 'rekey' | null

// Раздел «Синхронизация» на экране настроек
export default function SyncSection() {
  const state = useSync()
  const { status, progress } = state
  const [dialog, setDialog] = useState<Dialog>(null)
  const [currentPassword, setCurrentPassword] = useState('')
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [remember, setRemember] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [integrityMsg, setIntegrityMsg] = useState('')
  const [saved, setSaved] = useState(false)
  const [diagCopied, setDiagCopied] = useState(false)
  const native = isNativeApp()
  const activeClientId = native ? getConfiguredAndroidClientId() : getConfiguredWebClientId()
  const defaultClientId = native ? ANDROID_CLIENT_ID : GOOGLE_CLIENT_ID
  const storageKey = native ? ANDROID_CLIENT_ID_STORAGE_KEY : WEB_CLIENT_ID_STORAGE_KEY
  const [customClientId, setCustomClientId] = useState(
    activeClientId !== defaultClientId ? activeClientId : '',
  )
  const [provider, setProvider] = useState<SyncProvider>(() => getSyncProvider())
  const [webdav, setWebdav] = useState(() => loadWebDavConfig())
  const [s3, setS3] = useState(() => loadS3Config())
  const [github, setGithub] = useState(() => loadGitHubSyncConfig())
  const [folderName, setFolderName] = useState(() => getSelectedFolderHandle()?.name ?? '')
  const [deviceLabel, setDeviceLabel] = useState(() => getDeviceName())
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const el = dialogRef.current
    if (!el) return
    if (dialog && !el.open) el.showModal()
    if (!dialog && el.open) el.close()
  }, [dialog])

  const reset = () => {
    setCurrentPassword('')
    setPassword('')
    setRepeat('')
    setError('')
    setSaved(false)
  }

  // Копия данных на случай, если пароль забудется: она остаётся у человека и не зашифрована
  const saveCopy = () =>
    run(async () => {
      const now = new Date()
      download(
        serializeExport(await exportData(now)),
        backupFileName(now, 'json'),
        'application/json',
      )
      setSaved(true)
    })

  async function changeRemember(value: boolean) {
    setError('')
    const result = await sync.setRemember(value)
    if (result === 'unsupported')
      setError('Браузер не позволил запомнить пароль на этом устройстве')
    if (result === 'needs-password') setError('Введите пароль, чтобы запомнить его')
  }
  const close = () => {
    setDialog(null)
    reset()
  }

  async function run(action: () => Promise<void>, onDone?: () => void) {
    setBusy(true)
    setError('')
    try {
      await action()
      onDone?.()
    } catch (e) {
      setError(describeError(e))
    } finally {
      setBusy(false)
    }
  }

  const begin = () =>
    run(async () => {
      if (provider === 'webdav') {
        if (!webdav.url.trim() || !webdav.username.trim() || !webdav.password) {
          throw new Error('Заполните адрес, логин и пароль для WebDAV')
        }
        saveWebDavConfig(webdav)
      } else if (provider === 's3') {
        if (
          !s3.endpoint.trim() ||
          !s3.bucket.trim() ||
          !s3.accessKeyId.trim() ||
          !s3.secretAccessKey
        ) {
          throw new Error('Заполните endpoint, бакет, Access Key и Secret для S3')
        }
        saveS3Config(s3)
      } else if (provider === 'github') {
        if (!github.token.trim()) {
          throw new Error('Укажите GitHub Personal Access Token (scope: gist)')
        }
        saveGitHubSyncConfig(github)
      } else if (provider === 'folder' && !getSelectedFolderHandle()) {
        const picked = await pickSyncFolder()
        setFolderName(picked.name)
      }
      setSyncProvider(provider)
      const step = await sync.beginConnect()
      reset()
      setDialog(step.needs === 'create' ? 'create' : 'enter')
    })

  function changeProvider(next: SyncProvider) {
    setSyncProvider(next)
    setProvider(next)
    setError('')
  }

  const needsNew = dialog === 'create' || dialog === 'restart' || dialog === 'rekey'
  const strength = passwordStrength(password)
  const canSubmit =
    !busy &&
    password !== '' &&
    (dialog !== 'rekey' || currentPassword !== '') &&
    (!needsNew || (strength !== 'short' && password === repeat))

  const submit = () => {
    if (!canSubmit) return
    if (dialog === 'create' || dialog === 'enter') {
      void run(() => sync.finishConnect(password, remember), close)
    } else if (dialog === 'restart') {
      void run(() => sync.restartVault(password, remember), close)
    } else if (dialog === 'rekey') {
      void run(() => sync.changePassword(currentPassword, password, remember), close)
    }
  }

  const connected = status.kind !== 'off'

  return (
    <section aria-labelledby="settings-sync">
      <h2 id="settings-sync">Синхронизация и обмен данными</h2>

      <div className="sync-modes" aria-label="Варианты хранения и обмена">
        <div className={!connected ? 'sync-mode active' : 'sync-mode'}>
          <strong>1. Только это устройство</strong>
          <span>Автономная работа в браузере или приложении без интернета и аккаунта.</span>
        </div>
        <div className={connected ? 'sync-mode active' : 'sync-mode'}>
          <strong>2. Облако (личный Google Диск)</strong>
          <span>
            Автосинхронизация с шифрованием AES-GCM-256 на устройстве. Сервера разработчиков нет.
          </span>
        </div>
        <div className="sync-mode">
          <strong>3. Перенос файлом (JSON)</strong>
          <span>
            Ручное слияние без Google-аккаунта и сети — в разделе «Копия данных» сразу ниже.
          </span>
        </div>
      </div>

      <div className="sync-device-row">
        <label htmlFor="sync-device-name" className="hint">
          Название этого устройства (для журнала и конфликтов):
        </label>
        <input
          id="sync-device-name"
          type="text"
          className="sync-input"
          value={deviceLabel}
          onChange={(e) => {
            setDeviceLabel(e.target.value)
            setDeviceName(e.target.value)
          }}
        />
      </div>

      <dl>
        <div>
          <dt>{connected ? SYNC_PROVIDER_LABELS[provider] : 'Статус'}</dt>
          <dd role="status">
            <span className="sync-status-line">
              <SyncIcon status={status} size={18} />
              <span>
                {(status.kind === 'syncing' ? progressText(progress) : null) ?? statusText(status)}
              </span>
            </span>
          </dd>
        </div>
        {connected && state.lastAt !== null && (
          <div>
            <dt>Последний раз</dt>
            <dd>{lastAtText(state.lastAt)}</dd>
          </div>
        )}
        {connected && (
          <div>
            <dt>Ждёт отправки</dt>
            <dd>{state.pending}</dd>
          </div>
        )}
        {state.problems.length > 0 && (
          <div>
            <dt>Не прочитано файлов</dt>
            <dd>{state.problems.length}</dd>
          </div>
        )}
      </dl>

      {!connected && (
        <>
          <div
            className="sync-provider-tabs"
            role="group"
            aria-label="Способ облачной синхронизации"
          >
            <button
              type="button"
              className="sync-provider-btn"
              aria-pressed={provider === 'google'}
              onClick={() => changeProvider('google')}
            >
              Google Диск
            </button>
            <button
              type="button"
              className="sync-provider-btn"
              aria-pressed={provider === 'webdav'}
              onClick={() => changeProvider('webdav')}
            >
              WebDAV (Яндекс / сервер)
            </button>
            {isFolderSyncSupported() && (
              <button
                type="button"
                className="sync-provider-btn"
                aria-pressed={provider === 'folder'}
                onClick={() => changeProvider('folder')}
              >
                Папка на ПК
              </button>
            )}
            <button
              type="button"
              className="sync-provider-btn"
              aria-pressed={provider === 's3'}
              onClick={() => changeProvider('s3')}
            >
              S3-хранилище
            </button>
            <button
              type="button"
              className="sync-provider-btn"
              aria-pressed={provider === 'github'}
              onClick={() => changeProvider('github')}
            >
              GitHub Gist
            </button>
          </div>

          {provider === 'webdav' && (
            <div className="sync-webdav-form">
              <div className="sync-webdav-presets" role="group" aria-label="Шаблоны WebDAV">
                {WEBDAV_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="sync-preset-chip"
                    onClick={() => setWebdav((w) => ({ ...w, url: p.url }))}
                    title={p.hint}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <input
                type="url"
                className="sync-input"
                placeholder="https://webdav.yandex.ru/SecondBrain/"
                aria-label="Адрес сервера WebDAV"
                value={webdav.url}
                onChange={(e) => setWebdav((w) => ({ ...w, url: e.target.value }))}
              />
              <input
                type="text"
                className="sync-input"
                placeholder="Логин"
                aria-label="Логин WebDAV"
                value={webdav.username}
                onChange={(e) => setWebdav((w) => ({ ...w, username: e.target.value }))}
              />
              <input
                type="password"
                className="sync-input"
                placeholder="Пароль приложения"
                aria-label="Пароль WebDAV"
                value={webdav.password}
                onChange={(e) => setWebdav((w) => ({ ...w, password: e.target.value }))}
              />
              <p className="hint">
                Для Яндекс.Диска создайте пароль приложения в Яндекс ID. Сервер WebDAV должен
                поддерживать запросы из браузера (CORS) или работу через APK.
              </p>
            </div>
          )}

          {provider === 's3' && (
            <div className="sync-webdav-form">
              <div className="sync-webdav-presets" role="group" aria-label="Шаблоны S3">
                {S3_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="sync-preset-chip"
                    onClick={() =>
                      setS3((prev) => ({ ...prev, endpoint: p.endpoint, region: p.region }))
                    }
                    title={p.hint}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <input
                type="url"
                className="sync-input"
                placeholder="https://storage.yandexcloud.net"
                aria-label="Endpoint S3"
                value={s3.endpoint}
                onChange={(e) => setS3((prev) => ({ ...prev, endpoint: e.target.value }))}
              />
              <input
                type="text"
                className="sync-input"
                placeholder="Имя бакета"
                aria-label="Имя бакета S3"
                value={s3.bucket}
                onChange={(e) => setS3((prev) => ({ ...prev, bucket: e.target.value }))}
              />
              <input
                type="text"
                className="sync-input"
                placeholder="Регион (например ru-central1)"
                aria-label="Регион S3"
                value={s3.region}
                onChange={(e) => setS3((prev) => ({ ...prev, region: e.target.value }))}
              />
              <input
                type="text"
                className="sync-input"
                placeholder="Access Key ID"
                aria-label="Access Key ID"
                value={s3.accessKeyId}
                onChange={(e) => setS3((prev) => ({ ...prev, accessKeyId: e.target.value }))}
              />
              <input
                type="password"
                className="sync-input"
                placeholder="Secret Access Key"
                aria-label="Secret Access Key"
                value={s3.secretAccessKey}
                onChange={(e) => setS3((prev) => ({ ...prev, secretAccessKey: e.target.value }))}
              />
            </div>
          )}

          {provider === 'github' && (
            <div className="sync-webdav-form">
              <input
                type="password"
                className="sync-input"
                placeholder="GitHub Token (scope: gist)"
                aria-label="GitHub Personal Access Token"
                value={github.token}
                onChange={(e) => setGithub((prev) => ({ ...prev, token: e.target.value }))}
              />
              <input
                type="text"
                className="sync-input"
                placeholder="ID приватного Gist (необязательно — создастся сам)"
                aria-label="ID Gist"
                value={github.gistId}
                onChange={(e) => setGithub((prev) => ({ ...prev, gistId: e.target.value }))}
              />
              <p className="hint">
                Данные шифруются до отправки и хранятся в приватном (secret) Gist на вашем аккаунте.
              </p>
            </div>
          )}

          {provider === 'folder' && (
            <p className="hint">
              {folderName
                ? `Выбрана папка: ${folderName}`
                : 'Выберите папку на компьютере (например, папку Яндекс.Диска, Syncthing или Dropbox).'}
            </p>
          )}

          <button
            type="button"
            className="settings-button"
            disabled={busy}
            onClick={() => void begin()}
          >
            {provider === 'google'
              ? 'Подключить Google Диск'
              : provider === 'webdav'
                ? 'Подключить WebDAV'
                : provider === 's3'
                  ? 'Подключить S3'
                  : provider === 'github'
                    ? 'Подключить GitHub Gist'
                    : folderName
                      ? 'Подключить выбранную папку'
                      : 'Выбрать папку и подключить'}
          </button>
          <p className="hint">
            Данные шифруются на этом устройстве, наружу уходит только шифр. Нужен пароль защиты.
          </p>
        </>
      )}

      {status.kind === 'signin' && (
        <button
          type="button"
          className="settings-button"
          disabled={busy}
          onClick={() => void run(() => sync.signIn())}
        >
          Войти в Google
        </button>
      )}

      {status.kind === 'password' && (
        <form
          className="sync-unlock"
          onSubmit={(e) => {
            e.preventDefault()
            if (password) void run(() => sync.unlock(password, remember), reset)
          }}
        >
          <input
            type="password"
            className="sync-input"
            autoComplete="current-password"
            placeholder="Пароль защиты"
            aria-label="Пароль защиты"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <label className="sync-check">
            <input
              type="checkbox"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
            />
            Запомнить на этом устройстве
          </label>
          <button type="submit" className="settings-button" disabled={busy || !password}>
            Открыть
          </button>
        </form>
      )}

      {connected && status.kind !== 'password' && (
        <label className="sync-check sync-remember">
          <input
            type="checkbox"
            checked={state.remember}
            onChange={(e) => void changeRemember(e.target.checked)}
          />
          Запоминать пароль на этом устройстве
        </label>
      )}

      {connected && status.kind !== 'password' && (
        <div className="settings-buttons">
          <button
            type="button"
            className="settings-button secondary"
            disabled={busy || status.kind === 'syncing'}
            onClick={() => void run(() => sync.syncNow('manual'))}
          >
            Синхронизировать
          </button>
          <details className="sync-more">
            <summary>Дополнительно</summary>
            <p className="hint">
              «Отправить всё заново» нужно, если файлы на Диске удалили. «Начать хранилище заново»
              удаляет файлы приложения на Диске и создаёт хранилище с новым паролем из данных этого
              устройства.
            </p>
            <button
              type="button"
              className="settings-button secondary"
              disabled={busy}
              onClick={() => void run(() => sync.resend())}
            >
              Отправить всё заново
            </button>
            <button
              type="button"
              className="settings-button secondary"
              disabled={busy}
              onClick={() => {
                setIntegrityMsg('')
                void run(async () => {
                  const rep = await sync.verifyIntegrity()
                  setIntegrityMsg(
                    rep.corrupted.length === 0
                      ? `Целостность подтверждена: проверено файлов ${rep.verified} из ${rep.totalFiles}.`
                      : `Обнаружены повреждённые файлы: ${rep.corrupted.length} из ${rep.totalFiles}.`,
                  )
                })
              }}
            >
              Проверить целостность облака
            </button>
            <button
              type="button"
              className="settings-button secondary"
              disabled={busy}
              onClick={() => {
                reset()
                setDialog('rekey')
              }}
            >
              Сменить пароль шифрования
            </button>
            <button
              type="button"
              className="settings-button secondary"
              disabled={busy}
              onClick={() => {
                reset()
                setDialog('restart')
              }}
            >
              Начать хранилище заново
            </button>
            {integrityMsg && <p className="hint">{integrityMsg}</p>}
          </details>
          <button
            type="button"
            className="settings-button danger-outline"
            disabled={busy}
            onClick={() => setDialog('disconnect')}
          >
            Отключить
          </button>
        </div>
      )}

      {connected && status.kind === 'password' && (
        <div className="settings-buttons">
          <p className="hint">
            Забыли пароль? Восстановить его нельзя, но данные не потеряны, пока они есть на этом или
            на другом устройстве: можно начать хранилище заново с новым паролем.
          </p>
          <button
            type="button"
            className="settings-button secondary"
            disabled={busy}
            onClick={() => {
              reset()
              setDialog('restart')
            }}
          >
            Забыли пароль? Начать хранилище заново
          </button>
          <button
            type="button"
            className="settings-button danger-outline"
            disabled={busy}
            onClick={() => setDialog('disconnect')}
          >
            Отключить
          </button>
        </div>
      )}

      {error && dialog === null && <p className="settings-error">{error}</p>}

      {getSyncHistory().length > 0 && (
        <details className="sync-diag">
          <summary>Журнал синхронизации ({getSyncHistory().length})</summary>
          <ul className="sync-diag-log" aria-label="История синхронизации по устройствам">
            {getSyncHistory()
              .slice(-10)
              .reverse()
              .map((h, i) => (
                <li key={`${h.at}-${i}`}>
                  <strong>{h.deviceName}</strong> · {h.provider} · {lastAtText(h.at)} —{' '}
                  {h.ok ? '✓ ' : <Icon name="alert" size={13} />}
                  {h.note}
                </li>
              ))}
          </ul>
        </details>
      )}

      <details className="sync-diag">
        <summary>Диагностика подключения</summary>
        <div className="sync-diag-body">
          <p className="hint">
            Платформа: <strong>{native ? 'Android APK' : 'Браузер (Web)'}</strong>
            <br />
            {native ? `Redirect URI: ${REDIRECT_URI}` : `Origin: ${window.location.origin}`}
            <br />
            Client ID: <code>{truncateClientId(activeClientId)}</code>
            {activeClientId !== defaultClientId ? ' (свой)' : ' (по умолчанию)'}
          </p>

          {getSyncDiagnostics().length > 0 && (
            <ul className="sync-diag-log" aria-label="Журнал синхронизации">
              {getSyncDiagnostics()
                .slice(-6)
                .reverse()
                .map((entry, idx) => (
                  <li key={`${entry.at}-${idx}`}>
                    <strong>
                      {entry.stage}
                      {entry.status ? ` HTTP ${entry.status}` : ''}
                      {entry.code ? ` (${entry.code})` : ''}:
                    </strong>{' '}
                    {entry.message}
                  </li>
                ))}
            </ul>
          )}

          <button
            type="button"
            className="settings-button secondary"
            onClick={() => {
              const report = formatDiagnosticReport({
                platform: native ? 'android' : 'web',
                origin: window.location.origin,
                redirectUri: native ? REDIRECT_URI : window.location.origin,
                clientId: activeClientId,
                customClientId: activeClientId !== defaultClientId,
                status,
                pending: state.pending,
                problems: state.problems.length,
              })
              void navigator.clipboard?.writeText(report).then(() => {
                setDiagCopied(true)
                window.setTimeout(() => setDiagCopied(false), 2500)
              })
            }}
          >
            {diagCopied ? 'Отчёт скопирован' : 'Скопировать отчёт об ошибке'}
          </button>

          <form
            className="sync-diag-client"
            onSubmit={(e) => {
              e.preventDefault()
              const cleaned = customClientId.trim()
              if (cleaned) localStorage.setItem(storageKey, cleaned)
              else localStorage.removeItem(storageKey)
              window.location.reload()
            }}
          >
            <label htmlFor="sync-custom-client" className="hint">
              Свой Google OAuth Client ID ({native ? 'Android' : 'Web'}, если сервер возвращает
              400):
            </label>
            <input
              id="sync-custom-client"
              type="text"
              className="sync-input"
              placeholder={defaultClientId}
              value={customClientId}
              onChange={(e) => setCustomClientId(e.target.value)}
            />
            <div className="sync-diag-client-actions">
              <button type="submit" className="settings-button secondary">
                Применить Client ID
              </button>
              {activeClientId !== defaultClientId && (
                <button
                  type="button"
                  className="settings-button secondary"
                  onClick={() => {
                    localStorage.removeItem(storageKey)
                    window.location.reload()
                  }}
                >
                  Сбросить по умолчанию
                </button>
              )}
            </div>
          </form>
        </div>
      </details>

      <QrSyncSection
        webdavUrl={webdav.url}
        webdavUser={webdav.username}
        webdavFolder=""
        onApplyWebdav={(cfg) => {
          const updated = { ...webdav, url: cfg.url, username: cfg.user }
          setWebdav(updated)
          saveWebDavConfig(updated)
          setProvider('webdav')
          setSyncProvider('webdav')
        }}
      />

      <dialog
        ref={dialogRef}
        className="confirm sync-dialog"
        aria-labelledby="sync-dialog-title"
        onCancel={(e) => {
          e.preventDefault()
          if (!busy) close()
        }}
      >
        {dialog === 'disconnect' ? (
          <>
            <h2 id="sync-dialog-title">{CONFIRM_COPY.disconnectTitle}</h2>
            <p>{CONFIRM_COPY.disconnectBody}</p>
            <div className="confirm-actions">
              <button type="button" onClick={close}>
                Отмена
              </button>
              <button
                type="button"
                className="danger-text"
                onClick={() => void run(() => sync.disconnect(), close)}
              >
                {CONFIRM_COPY.disconnectAction}
              </button>
            </div>
          </>
        ) : (
          dialog && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                submit()
              }}
            >
              <h2 id="sync-dialog-title">
                {dialog === 'create'
                  ? 'Придумайте пароль защиты'
                  : dialog === 'rekey'
                    ? 'Смена пароля шифрования'
                    : dialog === 'restart'
                      ? 'Новое хранилище'
                      : 'Введите пароль защиты'}
              </h2>
              <div className="sync-body">
                {dialog === 'rekey' && (
                  <>
                    <p>
                      Перешифруем облачный снимок новым паролем. Записи, карточки и локальная
                      история сохранятся.
                    </p>
                    <input
                      type="password"
                      className="sync-input"
                      autoComplete="current-password"
                      placeholder="Текущий пароль"
                      aria-label="Текущий пароль"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      autoFocus
                    />
                  </>
                )}
                {dialog === 'create' && (
                  <>
                    <p>
                      Пароль шифрует данные. Забытый пароль восстановить нельзя, а без него данные
                      на Диске не прочитать.
                    </p>
                    <button
                      type="button"
                      className="sync-copy"
                      disabled={busy}
                      onClick={() => void saveCopy()}
                    >
                      {saved ? 'Копия сохранена' : 'Сохранить копию данных на всякий случай'}
                    </button>
                  </>
                )}
                {dialog === 'restart' && (
                  <p>
                    Файлы приложения на Диске будут удалены. Из данных этого устройства создастся
                    новое хранилище. Другим устройствам понадобится новый пароль.
                  </p>
                )}
                {dialog === 'enter' && (
                  <p>На Диске уже есть хранилище. Введите пароль, который задали при создании.</p>
                )}
                <input
                  type="password"
                  className="sync-input"
                  autoComplete={needsNew ? 'new-password' : 'current-password'}
                  placeholder={dialog === 'rekey' ? 'Новый пароль' : 'Пароль'}
                  aria-label={dialog === 'rekey' ? 'Новый пароль' : 'Пароль'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoFocus={dialog !== 'rekey'}
                />
                {needsNew && (
                  <>
                    <input
                      type="password"
                      className="sync-input"
                      autoComplete="new-password"
                      placeholder="Пароль ещё раз"
                      aria-label="Пароль ещё раз"
                      value={repeat}
                      onChange={(e) => setRepeat(e.target.value)}
                    />
                    {password !== '' && <p className="sync-strength">{STRENGTH[strength]}</p>}
                    {repeat !== '' && password !== repeat && (
                      <p className="settings-error">Пароли не совпадают</p>
                    )}
                  </>
                )}
                <label className="sync-check">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                  />
                  Запомнить на этом устройстве
                </label>
                {error && <p className="settings-error">{error}</p>}
              </div>
              <div className="confirm-actions">
                <button type="button" onClick={close} disabled={busy}>
                  Отмена
                </button>
                <button type="submit" className="accent-text" disabled={!canSubmit}>
                  {dialog === 'create'
                    ? 'Создать'
                    : dialog === 'rekey'
                      ? 'Сменить пароль'
                      : dialog === 'restart'
                        ? 'Начать заново'
                        : 'Подключить'}
                </button>
              </div>
            </form>
          )
        )}
      </dialog>
    </section>
  )
}

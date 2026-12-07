import { useEffect, useMemo, useState } from 'react'
import {
  cancelInAppUpdate,
  checkForAppUpdate,
  formatMb,
  openUpdateDownload,
  startInAppUpdate,
  subscribeUpdateProgress,
} from './appUpdater'
import type { AppUpdateInfo, UpdateDownloadProgress } from './appUpdater'
import Backup from './Backup'
import { CONFIRM_COPY, SCREEN_TITLES, TOOLTIPS } from './copy'
import { UNITS, withUnit } from './plural'
import TopBar from './TopBar'
import { BUILD } from './buildInfo'
import { formatBytes, isQuotaWarning, readDeviceStorage, requestPersistence } from './deviceStorage'
import ImportExportSection from './ImportExportSection'
import LockSection from './LockSection'
import type { DeviceStorage } from './deviceStorage'
import {
  APP_RELEASE_VERSION,
  applyPreferences,
  readPreferences,
  savePreferences,
  triggerHaptic,
} from './preferences'
import type {
  FontScale,
  ListDensity,
  NavTabId,
  StartScreen,
  TimeFormat,
  WeekStart,
} from './preferences'
import { readPwaCacheInfo } from './pwaStatus'
import type { PwaCacheInfo } from './pwaStatus'
import {
  cardStats,
  deleteAllData,
  diagnoseDatabase,
  isUnreviewed,
  purgeOldTombstones,
  repairDatabase,
  seedDemoExamples,
} from './storage'
import type { DbHealthReport } from './storage'
import { sync, useSync } from './sync'
import SyncSection from './SyncSection'
import {
  ACCENT_OPTIONS,
  applyAccent,
  applyTheme,
  readAccent,
  readTheme,
  saveAccent,
  saveTheme,
  THEME_OPTIONS,
} from './theme'
import type { AccentChoice, ThemeChoice } from './theme'
import { useCards } from './useCards'
import { useNotes } from './useNotes'
import './Settings.css'

const SOURCE_URL = 'https://github.com/enqenqenqenqenq/SecondBrain'

type SettingsTab = 'appearance' | 'sync' | 'data' | 'about'

const SETTINGS_TABS: { id: SettingsTab; label: string }[] = [
  { id: 'appearance', label: 'Внешний вид' },
  { id: 'sync', label: 'Синхронизация' },
  { id: 'data', label: 'Данные' },
  { id: 'about', label: 'О приложении' },
]

export default function Settings() {
  const [activeTab, setActiveTab] = useState<SettingsTab>('appearance')

  useEffect(() => {
    const onTab = (e: Event) => {
      const next = (e as CustomEvent<SettingsTab>).detail
      if (next === 'appearance' || next === 'sync' || next === 'data' || next === 'about') {
        setActiveTab(next)
      }
    }
    window.addEventListener('secondbrain:settings-tab', onTab)
    return () => window.removeEventListener('secondbrain:settings-tab', onTab)
  }, [])
  const { notes } = useNotes()
  const cards = useCards()
  const [linksCount, setLinksCount] = useState<number | null>(null)
  const [device, setDevice] = useState<DeviceStorage | null>(null)
  const [denied, setDenied] = useState(false)
  const [wipeError, setWipeError] = useState(false)
  const [theme, setTheme] = useState<ThemeChoice>(readTheme)
  const [accent, setAccent] = useState<AccentChoice>(readAccent)
  const [prefs, setPrefs] = useState(readPreferences)
  const [pwaInfo, setPwaInfo] = useState<PwaCacheInfo | null>(null)
  const [health, setHealth] = useState<DbHealthReport | null>(null)
  const [healthBusy, setHealthBusy] = useState(false)
  const [healthMsg, setHealthMsg] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [wiping, setWiping] = useState(false)
  const [seeding, setSeeding] = useState(false)
  const [seedInfo, setSeedInfo] = useState('')
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const [updateMsg, setUpdateMsg] = useState('')
  const [availableUpdate, setAvailableUpdate] = useState<AppUpdateInfo | null>(null)
  const [updateDownload, setUpdateDownload] = useState<UpdateDownloadProgress | null>(null)

  useEffect(() => {
    return subscribeUpdateProgress((p) => {
      if (p.state === 'cancelled') {
        setUpdateDownload(null)
        setUpdateMsg('Загрузка обновления отменена.')
        return
      }
      setUpdateDownload(p)
      if (p.state === 'permission_needed') {
        setUpdateMsg(p.message || 'Разрешите установку приложений из этого источника.')
      } else if (p.state === 'permission_denied') {
        setUpdateMsg(p.message || 'Нужно разрешение на установку приложений.')
      } else if (p.state === 'ready') {
        setUpdateMsg('Файл скачан — открыто системное окно установки.')
      } else if (p.state === 'error') {
        setUpdateMsg(p.message || 'Не удалось скачать файл обновления.')
      }
    })
  }, [])
  const [notifState, setNotifState] = useState<string>(() =>
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission,
  )
  const synced = useSync().status.kind !== 'off'

  const peopleCount = useMemo(
    () => (cards ? cards.filter((c) => c.kind === 'person').length : null),
    [cards],
  )
  const placesCount = useMemo(
    () => (cards ? cards.filter((c) => c.kind === 'place').length : null),
    [cards],
  )
  const unreviewedCount = useMemo(() => (notes ? notes.filter(isUnreviewed).length : null), [notes])

  useEffect(() => {
    let alive = true
    cardStats()
      .then((stats) => {
        if (!alive) return
        let total = 0
        for (const s of stats.values()) total += s.count
        setLinksCount(total)
      })
      .catch(() => {})
    void readDeviceStorage().then((info) => alive && setDevice(info))
    void readPwaCacheInfo().then((info) => alive && setPwaInfo(info))

    return () => {
      alive = false
    }
  }, [])

  function updatePref<K extends keyof typeof prefs>(key: K, val: (typeof prefs)[K]) {
    const next = savePreferences({ [key]: val })
    applyPreferences(next)
    setPrefs(next)
  }

  function toggleHiddenTab(tab: NavTabId) {
    const exists = prefs.hiddenTabs.includes(tab)
    const nextTabs = exists ? prefs.hiddenTabs.filter((t) => t !== tab) : [...prefs.hiddenTabs, tab]
    updatePref('hiddenTabs', nextTabs)
  }

  async function protect() {
    const ok = await requestPersistence()
    setDenied(!ok)
    setDevice((current) => (current ? { ...current, persisted: ok } : current))
  }

  function chooseTheme(value: ThemeChoice) {
    saveTheme(value)
    applyTheme(value)
    setTheme(value)
  }

  function chooseAccent(value: AccentChoice) {
    saveAccent(value)
    applyAccent(value)
    setAccent(value)
  }

  async function runDbCheck() {
    if (healthBusy) return
    setHealthBusy(true)
    setHealthMsg('')
    try {
      const report = await diagnoseDatabase()
      setHealth(report)
      setHealthMsg(
        report.totalIssues === 0
          ? 'База данных целая, ошибок не найдено.'
          : `Найдено проблем: ${report.totalIssues}. Можно исправить автоматически.`,
      )
    } catch {
      setHealthMsg('Не удалось проверить базу данных.')
    } finally {
      setHealthBusy(false)
    }
  }

  async function runDbRepair() {
    if (healthBusy) return
    setHealthBusy(true)
    try {
      const result = await repairDatabase()
      const fresh = await diagnoseDatabase()
      setHealth(fresh)
      setHealthMsg(
        result.totalFixed > 0
          ? `Исправлено проблем: ${result.totalFixed}. База в порядке.`
          : 'Исправлять ничего не потребовалось.',
      )
    } catch {
      setHealthMsg('Не удалось выполнить восстановление.')
    } finally {
      setHealthBusy(false)
    }
  }

  async function runTombstonePurge() {
    if (healthBusy) return
    setHealthBusy(true)
    try {
      const result = await purgeOldTombstones()
      const fresh = await diagnoseDatabase()
      setHealth(fresh)
      setHealthMsg(
        result.total > 0
          ? `Удалено старых маркеров: ${result.total}.`
          : 'Устаревших удалений старше 90 дней нет.',
      )
    } catch {
      setHealthMsg('Не удалось очистить старые удаления.')
    } finally {
      setHealthBusy(false)
    }
  }

  // Удаление необратимо, поэтому сначала спрашиваем, а синхронизацию останавливаем до очистки:
  // иначе она успела бы принять пустую базу за удаление всех записей
  async function wipe() {
    if (wiping) return
    setWiping(true)
    setWipeError(false)
    try {
      sync.stop()
      await deleteAllData()
      window.location.hash = '#/feed'
      window.location.reload()
    } catch {
      setWiping(false)
      setWipeError(true)
    }
  }

  async function fillExamples() {
    if (seeding) return
    setSeeding(true)
    setSeedInfo('')
    try {
      const added = await seedDemoExamples()
      const fresh = await cardStats()
      let total = 0
      for (const s of fresh.values()) total += s.count
      setLinksCount(total)
      setSeedInfo(
        `Добавлены примеры: ${withUnit(added.notes, UNITS.notes)} и ${withUnit(added.cards, UNITS.cards)}.`,
      )
    } catch {
      setSeedInfo('Не удалось добавить примеры.')
    } finally {
      setSeeding(false)
    }
  }

  async function runUpdateCheck() {
    if (checkingUpdate) return
    setCheckingUpdate(true)
    setUpdateMsg('')
    setAvailableUpdate(null)
    const res = await checkForAppUpdate()
    setCheckingUpdate(false)
    if (res.status === 'available' && res.update) {
      setAvailableUpdate(res.update)
      setUpdateMsg(`Найдена новая версия ${res.update.version}.`)
    } else if (res.status === 'up-to-date') {
      setUpdateMsg(`У вас актуальная версия (${APP_RELEASE_VERSION}).`)
    } else {
      setUpdateMsg('Не удалось проверить обновления. Проверьте подключение к сети.')
    }
  }

  return (
    <main className="settings">
      <TopBar title={SCREEN_TITLES.settings} />

      <div className="settings-tabs" role="tablist" aria-label="Категории настроек">
        {SETTINGS_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            className="settings-tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'appearance' && (
        <>
          <section aria-labelledby="settings-look">
            <h2 id="settings-look">Оформление</h2>
            <div className="segmented" role="group" aria-label="Тема оформления">
              {THEME_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={theme === option.value}
                  onClick={() => chooseTheme(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <div className="accent-row" role="group" aria-label="Акцентный цвет">
              <span className="accent-label">Акцентный цвет</span>
              <div className="accent-swatches">
                {ACCENT_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    className="accent-swatch"
                    aria-label={opt.label}
                    aria-pressed={accent === opt.value}
                    style={{ backgroundColor: opt.color }}
                    title={opt.label}
                    onClick={() => chooseAccent(opt.value)}
                  />
                ))}
              </div>
            </div>
            <p className="hint">Оформление сохраняется только на этом устройстве.</p>
            {notifState !== 'unsupported' && (
              <button
                type="button"
                className="settings-button secondary"
                disabled={notifState === 'granted'}
                onClick={() => {
                  void Notification.requestPermission().then((perm) => setNotifState(perm))
                }}
              >
                {notifState === 'granted'
                  ? 'Уведомления о напоминаниях включены'
                  : notifState === 'denied'
                    ? 'Уведомления запрещены в настройках браузера'
                    : 'Включить уведомления о напоминаниях'}
              </button>
            )}
          </section>

          <section aria-labelledby="settings-prefs">
            <h2 id="settings-prefs">Персонализация</h2>
            <div className="prefs-stack">
              <div className="pref-group">
                <span className="accent-label">Размер шрифта</span>
                <div className="segmented" role="group" aria-label="Размер шрифта">
                  {(
                    [
                      { value: 'small', label: 'Мелкий' },
                      { value: 'normal', label: 'Обычный' },
                      { value: 'large', label: 'Крупный' },
                    ] as { value: FontScale; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={prefs.fontScale === opt.value}
                      onClick={() => updatePref('fontScale', opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pref-group">
                <span className="accent-label">Плотность списка</span>
                <div className="segmented" role="group" aria-label="Плотность списка">
                  {(
                    [
                      { value: 'comfortable', label: 'Просторно' },
                      { value: 'compact', label: 'Компактно' },
                    ] as { value: ListDensity; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={prefs.density === opt.value}
                      onClick={() => updatePref('density', opt.value)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="accent-row">
                <label htmlFor="pref-start-screen" className="accent-label">
                  Стартовый экран
                </label>
                <select
                  id="pref-start-screen"
                  className="pref-select"
                  value={prefs.startScreen}
                  onChange={(e) => updatePref('startScreen', e.target.value as StartScreen)}
                >
                  <option value="entry">Быстрая запись</option>
                  <option value="feed">Лента</option>
                  <option value="calendar">Календарь</option>
                  <option value="dossier">Досье</option>
                </select>
              </div>

              <div className="accent-row">
                <label htmlFor="pref-week-start" className="accent-label">
                  Первый день недели
                </label>
                <select
                  id="pref-week-start"
                  className="pref-select"
                  value={prefs.weekStart}
                  onChange={(e) => updatePref('weekStart', e.target.value as WeekStart)}
                >
                  <option value="mon">Понедельник</option>
                  <option value="sun">Воскресенье</option>
                </select>
              </div>

              <div className="accent-row">
                <label htmlFor="pref-time-format" className="accent-label">
                  Формат времени
                </label>
                <select
                  id="pref-time-format"
                  className="pref-select"
                  value={prefs.timeFormat}
                  onChange={(e) => updatePref('timeFormat', e.target.value as TimeFormat)}
                >
                  <option value="24h">24 часа</option>
                  <option value="12h">12 часов (AM/PM)</option>
                </select>
              </div>

              <div className="accent-row">
                <span className="accent-label">Вибрация при сохранении</span>
                <button
                  type="button"
                  className={prefs.haptics ? 'pref-toggle active' : 'pref-toggle'}
                  aria-pressed={prefs.haptics}
                  onClick={() => {
                    const nextVal = !prefs.haptics
                    updatePref('haptics', nextVal)
                    if (nextVal) triggerHaptic('light')
                  }}
                >
                  {prefs.haptics ? 'Включена' : 'Выключена'}
                </button>
              </div>

              <div className="pref-group">
                <span className="accent-label">Видимые вкладки нижней панели</span>
                <div className="pref-tabs-row">
                  {(
                    [
                      { id: 'feed', label: 'Лента' },
                      { id: 'calendar', label: 'Календарь' },
                      { id: 'review', label: 'Итоги' },
                      { id: 'dossier', label: 'Досье' },
                    ] as const
                  ).map((t) => (
                    <label key={t.id} className="pref-tab-check">
                      <input
                        type="checkbox"
                        checked={!prefs.hiddenTabs.includes(t.id)}
                        onChange={() => toggleHiddenTab(t.id)}
                      />
                      <span>{t.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          </section>
        </>
      )}

      {activeTab === 'data' && (
        <>
          <section aria-labelledby="settings-data">
            <h2 id="settings-data">Данные на этом устройстве</h2>
            <dl>
              <div>
                <dt>Записей</dt>
                <dd>{notes ? notes.length : '…'}</dd>
              </div>
              <div>
                <dt>Неразобранных</dt>
                <dd>{unreviewedCount ?? '…'}</dd>
              </div>
              <div>
                <dt>Людей</dt>
                <dd>{peopleCount ?? '…'}</dd>
              </div>
              <div>
                <dt>Мест</dt>
                <dd>{placesCount ?? '…'}</dd>
              </div>
              <div>
                <dt>Связей</dt>
                <dd>{linksCount ?? '…'}</dd>
              </div>
              {device !== null && device.usage !== null && (
                <div>
                  <dt>Занято места</dt>
                  <dd>
                    {formatBytes(device.usage)}
                    {device.quota !== null && device.usagePercent !== null
                      ? ` из ${formatBytes(device.quota)} (${device.usagePercent}%)`
                      : ''}
                  </dd>
                </div>
              )}
              {device !== null && device.persisted !== null && (
                <div>
                  <dt>Защита от очистки</dt>
                  <dd>{device.persisted ? 'Включена' : 'Выключена'}</dd>
                </div>
              )}
              {pwaInfo && (
                <div>
                  <dt>Офлайн-готовность PWA</dt>
                  <dd>
                    {pwaInfo.swActive
                      ? 'Готово к офлайну'
                      : pwaInfo.online
                        ? 'Онлайн (кэш обновляется)'
                        : 'Офлайн'}
                    {pwaInfo.entryCount > 0 ? ` · файлов: ${pwaInfo.entryCount}` : ''}
                    {pwaInfo.estimatedBytes !== null
                      ? ` (${formatBytes(pwaInfo.estimatedBytes)})`
                      : ''}
                  </dd>
                </div>
              )}
            </dl>
            {device && isQuotaWarning(device.usage, device.quota) && (
              <p className="quota-warning" role="alert">
                Хранилище браузера заполнено более чем на 80% ({device.usagePercent}%). Сделайте
                резервную копию или включите синхронизацию, чтобы данные не потерялись.
              </p>
            )}
            <div className="settings-buttons" style={{ marginTop: 10 }}>
              <button
                type="button"
                className="settings-button secondary"
                disabled={healthBusy}
                onClick={() => void runDbCheck()}
              >
                {healthBusy ? 'Проверяю…' : 'Проверить целостность БД'}
              </button>
              {health && health.totalIssues > 0 && (
                <button
                  type="button"
                  className="settings-button"
                  disabled={healthBusy}
                  onClick={() => void runDbRepair()}
                >
                  Исправить ({health.totalIssues})
                </button>
              )}
              {health && health.oldTombstones > 0 && (
                <button
                  type="button"
                  className="settings-button secondary"
                  disabled={healthBusy}
                  onClick={() => void runTombstonePurge()}
                >
                  Очистить старые удаления ({health.oldTombstones})
                </button>
              )}
              <a className="settings-button secondary" href="#/trash">
                Корзина удалённых записей
              </a>
            </div>
            {healthMsg && (
              <p className="hint" role="status">
                {healthMsg}
              </p>
            )}
            {device?.persisted === false && (
              <button
                type="button"
                className="settings-button secondary"
                onClick={() => void protect()}
              >
                Защитить данные от очистки
              </button>
            )}
            {denied && (
              <p className="hint">
                Браузер отказал. У установленного приложения он чаще соглашается.
              </p>
            )}
            {notes?.length === 0 && (
              <div className="settings-buttons" style={{ marginTop: 10 }}>
                <button
                  type="button"
                  className="settings-button secondary"
                  disabled={seeding}
                  onClick={() => void fillExamples()}
                >
                  {seeding ? 'Добавляю…' : 'Заполнить примерами'}
                </button>
              </div>
            )}
            {seedInfo && <p className="hint">{seedInfo}</p>}
            <p className="hint">
              {synced
                ? 'Записи хранятся здесь и в облаке в зашифрованном виде.'
                : 'Записи хранятся только на этом устройстве.'}
            </p>
          </section>

          <Backup />

          <ImportExportSection />

          <section aria-labelledby="settings-danger">
            <h2 id="settings-danger">Удаление данных</h2>
            {!confirming ? (
              <button
                type="button"
                className="settings-button danger"
                onClick={() => setConfirming(true)}
              >
                Удалить все данные
              </button>
            ) : (
              <>
                <p className="settings-error">{CONFIRM_COPY.wipeBody}</p>
                {wipeError && (
                  <p className="settings-error">Не удалось удалить данные на этом устройстве.</p>
                )}
                <div className="settings-buttons">
                  <button
                    type="button"
                    className="settings-button danger"
                    onClick={() => void wipe()}
                    disabled={wiping}
                  >
                    {wiping ? 'Удаляю…' : CONFIRM_COPY.wipeAction}
                  </button>
                  <button
                    type="button"
                    className="settings-button secondary"
                    onClick={() => setConfirming(false)}
                    disabled={wiping}
                  >
                    Отмена
                  </button>
                </div>
              </>
            )}
          </section>
        </>
      )}

      {activeTab === 'sync' && (
        <>
          <SyncSection />
          <LockSection />
        </>
      )}

      {activeTab === 'about' && (
        <section aria-labelledby="settings-about">
          <h2 id="settings-about">О приложении</h2>
          <dl>
            <div>
              <dt>Сборка</dt>
              <dd>{BUILD}</dd>
            </div>
            <div>
              <dt>Лицензия</dt>
              <dd>AGPL-3.0</dd>
            </div>
            <div>
              <dt>Исходный код</dt>
              <dd>
                <a href={SOURCE_URL} target="_blank" rel="noopener noreferrer">
                  GitHub
                </a>
              </dd>
            </div>
          </dl>
          <div className="settings-buttons" style={{ marginTop: 10 }}>
            <button
              type="button"
              className="settings-button secondary"
              disabled={checkingUpdate}
              onClick={() => void runUpdateCheck()}
            >
              {checkingUpdate ? 'Проверяю…' : 'Проверить обновления'}
            </button>
            {availableUpdate && updateDownload?.state !== 'downloading' && (
              <button
                type="button"
                className="settings-button"
                onClick={() => startInAppUpdate(availableUpdate)}
              >
                Скачать v{availableUpdate.version}
              </button>
            )}
            {availableUpdate && updateDownload?.state === 'downloading' && (
              <button
                type="button"
                className="settings-button secondary"
                onClick={() => cancelInAppUpdate()}
              >
                Отменить загрузку ({Math.max(0, Math.min(100, updateDownload.progress))}%)
              </button>
            )}
            {availableUpdate && updateDownload?.state === 'error' && (
              <button
                type="button"
                className="settings-button secondary"
                onClick={() => openUpdateDownload(availableUpdate.downloadUrl)}
              >
                Открыть в браузере
              </button>
            )}
            <button
              type="button"
              className="settings-button secondary"
              onClick={() => window.dispatchEvent(new CustomEvent('secondbrain:start-tour'))}
            >
              Пройти обучение заново
            </button>
            <button
              type="button"
              className="settings-button secondary"
              onClick={() => window.dispatchEvent(new CustomEvent('secondbrain:whats-new'))}
            >
              Что нового ({APP_RELEASE_VERSION})
            </button>
            <button
              type="button"
              className="settings-button secondary"
              title={TOOLTIPS.shortcuts}
              onClick={() => window.dispatchEvent(new CustomEvent('secondbrain:shortcuts'))}
            >
              Горячие клавиши (?)
            </button>
          </div>
          {updateDownload?.state === 'downloading' && (
            <div className="settings-update-progress-wrap" role="status" aria-live="polite">
              <div className="settings-update-progress-label">
                Загрузка обновления: {Math.max(0, Math.min(100, updateDownload.progress))}%
                {updateDownload.totalBytes > 0
                  ? ` (${formatMb(updateDownload.downloadedBytes)} / ${formatMb(updateDownload.totalBytes)} МБ)`
                  : ''}
              </div>
              <div className="settings-update-progress">
                <div
                  className="settings-update-progress-bar"
                  style={{ width: `${Math.max(0, Math.min(100, updateDownload.progress))}%` }}
                />
              </div>
            </div>
          )}
          {updateMsg && (
            <p className="hint" role="status">
              {updateMsg}
            </p>
          )}
        </section>
      )}
    </main>
  )
}

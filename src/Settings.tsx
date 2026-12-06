import { useEffect, useMemo, useState } from 'react'
import Backup from './Backup'
import { SCREEN_TITLES } from './copy'
import TopBar from './TopBar'
import { BUILD } from './buildInfo'
import { formatBytes, isQuotaWarning, readDeviceStorage, requestPersistence } from './deviceStorage'
import ImportExportSection from './ImportExportSection'
import LockSection from './LockSection'
import type { DeviceStorage } from './deviceStorage'
import {
  cardStats,
  deleteAllData,
  diagnoseDatabase,
  isUnreviewed,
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

export default function Settings() {
  const { notes } = useNotes()
  const cards = useCards()
  const [linksCount, setLinksCount] = useState<number | null>(null)
  const [device, setDevice] = useState<DeviceStorage | null>(null)
  const [denied, setDenied] = useState(false)
  const [wipeError, setWipeError] = useState(false)
  const [theme, setTheme] = useState<ThemeChoice>(readTheme)
  const [accent, setAccent] = useState<AccentChoice>(readAccent)
  const [health, setHealth] = useState<DbHealthReport | null>(null)
  const [healthBusy, setHealthBusy] = useState(false)
  const [healthMsg, setHealthMsg] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [wiping, setWiping] = useState(false)
  const [seeding, setSeeding] = useState(false)
  const [seedInfo, setSeedInfo] = useState('')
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

    return () => {
      alive = false
    }
  }, [])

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
      setSeedInfo(`Добавлены примеры: ${added.notes} записей и ${added.cards} карточки.`)
    } catch {
      setSeedInfo('Не удалось добавить примеры.')
    } finally {
      setSeeding(false)
    }
  }

  return (
    <main className="settings">
      <TopBar title={SCREEN_TITLES.settings} />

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
        <p className="hint">
          Выбор запоминается на этом устройстве. «Как в системе» следует за настройкой телефона или
          компьютера.
        </p>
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
          <p className="hint">Браузер отказал. У установленного приложения он чаще соглашается.</p>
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
            ? 'Записи хранятся на этом устройстве и на вашем Google Диске в зашифрованном виде.'
            : 'Записи хранятся только на этом устройстве.'}
        </p>
      </section>

      <LockSection />

      <SyncSection />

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
            <p className="settings-error">
              Удалятся все записи, карточки, связи и настройки синхронизации на этом устройстве.
              Файлы на Диске останутся, но без ключа их не открыть. Отменить это нельзя.
            </p>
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
                {wiping ? 'Удаляю…' : 'Удалить навсегда'}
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
            onClick={() => window.dispatchEvent(new CustomEvent('secondbrain:shortcuts'))}
          >
            Горячие клавиши (?)
          </button>
        </div>
      </section>
    </main>
  )
}

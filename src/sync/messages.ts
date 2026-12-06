import { VaultError, passwordStrength } from '../crypto/vault'
import { UNITS, withUnit } from '../plural'
import type { Status } from './controller'
import type { SyncProgress } from './engine'
import { explainHttp400 } from './diagnostics'
import { DriveError } from './drive'
import { AuthError } from './google'

// Тексты для экрана синхронизации

export const STRENGTH: Record<ReturnType<typeof passwordStrength>, string> = {
  short: 'Слишком короткий: нужно не меньше 10 знаков',
  weak: 'Слабый. Лучше фраза из нескольких слов',
  normal: 'Нормальный',
  good: 'Хороший',
}

export function statusText(status: Status): string {
  switch (status.kind) {
    case 'off':
      return 'Не подключено'
    case 'idle':
      return 'Синхронизировано'
    case 'syncing':
      return 'Идёт синхронизация…'
    case 'offline':
      return 'Нет связи. Изменения отправятся, когда сеть вернётся'
    case 'signin':
      return 'Нужно войти в Google'
    case 'password':
      return status.reason === 'changed'
        ? 'Хранилище на Диске создано заново или изменено. Введите пароль'
        : 'Введите пароль защиты'
    case 'error':
      return status.message
  }
}

export function popoverStatusText(status: Status, pending: number): string {
  switch (status.kind) {
    case 'off':
      return 'Синхронизация выключена'
    case 'idle':
      return pending > 0
        ? `Всё на месте · в очереди ${withUnit(pending, UNITS.edits)}`
        : 'Всё на месте'
    case 'syncing':
      return 'Обновляем…'
    case 'offline':
      return pending > 0
        ? `Ждёт сети — ${withUnit(pending, UNITS.edits)}`
        : 'Ждёт сети — отправим, когда вернётся интернет'
    case 'signin':
      return 'Нужно войти в Google'
    case 'password':
      return status.reason === 'changed'
        ? 'Хранилище обновилось — введите пароль'
        : 'Введите пароль хранилища'
    case 'error':
      return status.message || 'Не удалось обменяться данными'
  }
}

export function progressText(progress: SyncProgress | null): string | null {
  if (!progress || progress.total <= 0) return null
  const verb = progress.phase === 'pull' ? 'Получение' : 'Отправка'
  return `${verb} ${progress.done} из ${progress.total}`
}

// Визуальное состояние для понятного значка: синхронизировано, идёт, ошибка, нет связи, выключено
export type SyncVisualState = 'synced' | 'syncing' | 'offline' | 'error' | 'off'

export function visualState(status: Status): SyncVisualState {
  switch (status.kind) {
    case 'off':
      return 'off'
    case 'idle':
      return 'synced'
    case 'syncing':
      return 'syncing'
    case 'offline':
      return 'offline'
    case 'signin':
    case 'password':
    case 'error':
      return 'error'
  }
}

export function visualLabel(state: SyncVisualState): string {
  switch (state) {
    case 'synced':
      return 'Синхронизировано'
    case 'syncing':
      return 'Идёт синхронизация…'
    case 'offline':
      return 'Нет связи'
    case 'error':
      return 'Ошибка'
    case 'off':
      return 'Не подключено'
  }
}

export function visualTitle(status: Status): string {
  switch (status.kind) {
    case 'off':
      return 'Синхронизация не подключена'
    case 'idle':
      return 'Синхронизировано'
    case 'syncing':
      return 'Идёт синхронизация…'
    case 'offline':
      return 'Нет связи. Изменения отправятся, когда сеть вернётся'
    case 'signin':
      return 'Нужно войти в Google'
    case 'password':
      return status.reason === 'changed'
        ? 'Хранилище изменено. Введите пароль'
        : 'Введите пароль защиты'
    case 'error':
      return status.message ? `Ошибка: ${status.message}` : 'Ошибка синхронизации'
  }
}

export function describeError(error: unknown): string {
  if (error instanceof VaultError) {
    if (error.code === 'wrong-password') return 'Неверный пароль. Попробуйте ещё раз'
    return error.message
  }
  if (error instanceof AuthError) {
    if (error.failure === 'denied')
      return 'Вы не выдали доступ к папке приложения. Разрешите его при входе в Google'
    if (error.failure === 'closed') return 'Вы закрыли окно входа — подключение не завершено'
    if (error.failure === 'timeout') return 'Google не ответил вовремя. Попробуйте войти ещё раз'
    const code = error.details?.code ?? ''
    const is400 =
      error.details?.status === 400 ||
      /redirect_uri_mismatch|origin_mismatch|invalid_request|invalid_client|400/i.test(
        `${code} ${error.details?.description ?? ''} ${error.message}`,
      )
    if (is400) {
      const origin =
        error.details?.origin ?? (typeof window !== 'undefined' ? window.location.origin : '')
      return explainHttp400(
        code || undefined,
        error.details?.description,
        error.details?.platform ?? 'web',
        origin,
      )
    }
    if (code === 'invalid_grant') {
      return 'Срок входа истёк. Нажмите «Войти в Google» и войдите заново'
    }
    return error.message
  }
  if (error instanceof DriveError) {
    if (error.failure === 'network') return 'Нет связи с Google Диском. Проверьте интернет'
    if (error.failure === 'quota') return 'На Google Диске закончилось место'
    if (error.failure === 'busy') return 'Google Диск сейчас перегружен. Повторим чуть позже'
    if (error.status === 400) {
      return 'Google Диск не принял запрос (HTTP 400). Откройте «Диагностика подключения» ниже и скопируйте отчёт'
    }
    return error.message
  }
  return error instanceof Error ? error.message : 'Что-то пошло не так. Попробуйте ещё раз'
}

export const lastAtText = (time: number | null) =>
  time === null
    ? ''
    : new Date(time).toLocaleString('ru-RU', {
        day: 'numeric',
        month: 'long',
        hour: '2-digit',
        minute: '2-digit',
      })

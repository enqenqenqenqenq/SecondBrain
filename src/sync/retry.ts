import { DriveError } from './drive'

export interface RetryOptions {
  delays?: number[]
  shouldRetry?: (error: unknown) => boolean
  sleep?: (ms: number) => Promise<void>
}

const DEFAULT_DELAYS = [1000, 3000]

export function isTransientError(error: unknown): boolean {
  if (error instanceof DriveError) {
    return error.failure === 'network' || error.failure === 'busy'
  }
  return error instanceof TypeError
}

// Автоматический повтор при кратковременных сбоях сети или перегрузке сервера
export async function withRetry<T>(work: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const delays = options.delays ?? DEFAULT_DELAYS
  const shouldRetry = options.shouldRetry ?? isTransientError
  const sleep =
    options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)))

  for (let attempt = 0; ; attempt++) {
    try {
      return await work()
    } catch (error) {
      if (attempt >= delays.length || !shouldRetry(error)) {
        throw error
      }
      await sleep(delays[attempt])
    }
  }
}

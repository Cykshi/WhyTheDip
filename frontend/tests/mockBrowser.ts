/**
 * Minimal in-memory browser global mocks (`window`, `localStorage`, `Event`, `CustomEvent`)
 * for running pure frontend storage/utility tests under `node:test` without `jsdom`.
 */

export interface MockBrowserEnv {
  storage: Map<string, string>
  dispatchedEvents: string[]
  reset: () => void
}

export function installMockBrowserEnv(): MockBrowserEnv {
  const storage = new Map<string, string>()
  const dispatchedEvents: string[] = []

  const localStorageMock: Storage = {
    get length() {
      return storage.size
    },
    clear() {
      storage.clear()
    },
    getItem(key: string) {
      return storage.has(key) ? (storage.get(key) ?? null) : null
    },
    key(index: number) {
      return Array.from(storage.keys())[index] ?? null
    },
    removeItem(key: string) {
      storage.delete(key)
    },
    setItem(key: string, value: string) {
      storage.set(String(key), String(value))
    },
  }

  const windowMock = {
    localStorage: localStorageMock,
    dispatchEvent(ev: { type?: string }) {
      if (ev && typeof ev.type === 'string') {
        dispatchedEvents.push(ev.type)
      }
      return true
    },
  }

  Object.defineProperty(globalThis, 'window', {
    value: windowMock,
    configurable: true,
    writable: true,
  })
  Object.defineProperty(globalThis, 'localStorage', {
    value: localStorageMock,
    configurable: true,
    writable: true,
  })

  if (typeof globalThis.CustomEvent === 'undefined') {
    class PolyfillCustomEvent<T = unknown> extends Event {
      readonly detail: T
      constructor(type: string, params?: { detail?: T }) {
        super(type)
        this.detail = params?.detail as T
      }
    }
    Object.defineProperty(globalThis, 'CustomEvent', {
      value: PolyfillCustomEvent,
      configurable: true,
      writable: true,
    })
  }

  return {
    storage,
    dispatchedEvents,
    reset() {
      storage.clear()
      dispatchedEvents.length = 0
    },
  }
}

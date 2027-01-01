import { friendly } from '@/lib/errors'
import { shrinkFile, type Level } from '@/lib/shrink'

type Ask = { id: number; file: File; level: Level; asJpg: boolean }

// The page's own types are loaded here, so name the few worker parts that are used.
const scope = self as unknown as { onmessage: ((e: MessageEvent<Ask>) => void) | null; postMessage: (message: unknown) => void }

scope.onmessage = async ({ data: { id, file, level, asJpg } }) => {
  try {
    const result = await shrinkFile(file, level, asJpg, (progress) => scope.postMessage({ id, progress }))
    scope.postMessage({ id, result })
  } catch (error) {
    scope.postMessage({ id, error: friendly(error) })
  }
}

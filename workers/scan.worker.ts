import { friendly } from '@/lib/errors'
import type { Corners } from '@/lib/image/corners'
import { scanPhoto, type Look } from '@/lib/image/scan'

type Ask = { id: number; file: File; corners: Corners | null; look: Look; edge: number }

const scope = self as unknown as { onmessage: ((e: MessageEvent<Ask>) => void) | null; postMessage: (message: unknown) => void }

scope.onmessage = async ({ data: { id, file, corners, look, edge } }) => {
  try {
    scope.postMessage({ id, result: await scanPhoto(file, corners, look, edge) })
  } catch (error) {
    scope.postMessage({ id, error: friendly(error) })
  }
}

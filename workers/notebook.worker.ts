import { friendly } from '@/lib/errors'
import { fitSize, makeNotebook } from '@/lib/notebook/make'
import type { Notebook } from '@/lib/notebook/model'

type Ask = { id: number; book: Notebook; limit?: number }

// The page's own types are loaded here, so name the few worker parts that are used.
const scope = self as unknown as { onmessage: ((e: MessageEvent<Ask>) => void) | null; postMessage: (message: unknown) => void }

scope.onmessage = async ({ data: { id, book, limit } }) => {
  try {
    scope.postMessage({ id, result: limit === undefined ? await makeNotebook(book) : await fitSize(book, limit) })
  } catch (error) {
    scope.postMessage({ id, error: friendly(error) })
  }
}

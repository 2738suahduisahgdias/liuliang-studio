import type {LibraryItem} from './materialLibraryData'
// User-supplied catalog entries are normalized by librarySources.ts.
export const engineeringItems:LibraryItem[]=(window as any).__library?.engineering || []
export const curatedMotionGitPaths=engineeringItems.filter(item=>item.sourceUrl?.includes("motiongit.com/"))
  .map(item=>new URL(item.sourceUrl as string).pathname.replace(/^\/+|\/+$/g,""))

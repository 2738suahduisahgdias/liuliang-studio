import type {LibraryItem} from '@/pages/materialLibraryData'
import source from './bb-video/catalog.json'

// BB Video 开源技能（MIT）：49 种纯代码视频画风，预览来自上游 examples 的封面与动图转码。
export const bbVideoSourceTitle = 'BB Video · 49 种纯代码画风'

export const bbVideoItems = source as (LibraryItem & {license: string})[]

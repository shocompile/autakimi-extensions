import { ISourceAdapter, Manga, Chapter, MangaPage } from '../types'

export class MangaSwat implements ISourceAdapter {
  public id = 'ma.autakimi.extension.ar.mangaswat'
  public name = 'MangaSwat'
  public mediaType: 'manga' | 'anime' = 'manga'
  public version = '0.0.2'
  public theme = 'custom-api'
  public baseUrl = 'https://appswat.com'
  public get apiUrl() {
    return `${this.baseUrl.replace(/\/$/, '')}/v2/api/v2`
  }
  public lang = 'ar'
  public icon = 'ma.autakimi.extension.ar.mangaswat'
  public nsfw = false

  private async fetchApi(endpoint: string): Promise<any> {
    const url = endpoint.startsWith('http') ? endpoint : `${this.apiUrl}${endpoint}`
    const headers: Record<string, string> = {
      'User-Agent': 'ktor-client',
      Accept: 'application/json, text/plain, */*',
      'Accept-Language': 'ar,en;q=0.9',
      Origin: this.baseUrl,
      Referer: `${this.baseUrl}/`
    }

    const res = await fetch(url, { headers })
    if (!res.ok) {
      console.warn(`[MangaSwat] API Error: ${res.status} for ${url}`)
      return null
    }
    const resText = await res.text()

    try {
      return JSON.parse(resText)
    } catch (e) {
      console.error(`[MangaSwat] Failed to parse JSON for ${url}`, e)
      return null
    }
  }

  private extractName(val: any): string {
    if (!val) return ''
    if (typeof val === 'object') return val.name || val.title || ''
    return String(val)
  }

  private normalizeStatus(raw: any): string {
    const extracted = this.extractName(raw).trim()
    if (!extracted) return 'Ongoing'
    const lower = extracted.toLowerCase()
    if (extracted.includes('مستمر') || lower === 'ongoing') return 'Ongoing'
    if (extracted.includes('مكتمل') || lower === 'completed') return 'Completed'
    if (extracted.includes('متوقف') || lower === 'hiatus' || lower === 'on hiatus') {
      return 'On Hiatus'
    }
    if (extracted.includes('متروك') || lower === 'dropped' || lower === 'cancelled') {
      return 'Dropped'
    }
    if (extracted.includes('قادم') || lower === 'upcoming') return 'Upcoming'
    return extracted
  }

  private normalizeImageUrl(url?: string): string {
    if (!url) return ''
    const trimmed = url.trim()
    if (!trimmed) return ''
    if (trimmed.startsWith('//')) return `https:${trimmed}`
    if (trimmed.startsWith('/')) return `${this.baseUrl.replace(/\/$/, '')}${trimmed}`
    return trimmed
  }

  private mapSeriesToManga(series: any, extraStatus?: string): Manga {
    const baseStatus = this.normalizeStatus(series.status)
    return {
      id: String(series.id),
      title: series.title,
      coverUrl: this.normalizeImageUrl(series.poster?.medium || series.poster?.thumbnail),
      url: `${this.baseUrl.replace(/\/$/, '')}/series/${series.id}`,
      status: extraStatus ? `${baseStatus} • ${extraStatus}` : baseStatus,
      genres: Array.isArray(series.genres)
        ? series.genres.map((g: any) => this.extractName(g)).filter(Boolean)
        : []
    }
  }

  async fetchPopular(page: number): Promise<MangaPage> {
    const data = await this.fetchApi(`/series/?order_by=-views_count&page_size=20&page=${page}`)
    if (!data || !Array.isArray(data.results)) return { manga: [], hasNextPage: false }

    const manga: Manga[] = data.results
      .filter((s: any) => s && s.id && s.title)
      .map((s: any) => this.mapSeriesToManga(s))

    return { manga, hasNextPage: !!data.next }
  }

  async fetchLatest(page: number): Promise<MangaPage> {
    const data = await this.fetchApi(`/chapters/?order_by=-created_at&page_size=40&page=${page}`)
    if (!data || !Array.isArray(data.results)) return { manga: [], hasNextPage: false }

    const seen = new Set<string>()
    const manga: Manga[] = []

    for (const item of data.results) {
      const s = item.serie
      if (s && s.id && !seen.has(String(s.id))) {
        seen.add(String(s.id))
        manga.push(this.mapSeriesToManga(s, item.created_at_humanized || ''))
      }
    }

    return { manga, hasNextPage: !!data.next }
  }

  async searchManga(query: string, page: number): Promise<MangaPage> {
    const trimmed = (query || '').trim()
    if (!trimmed) return this.fetchPopular(page)

    const data = await this.fetchApi(
      `/series/?search=${encodeURIComponent(trimmed)}&page_size=20&page=${page}`
    )
    if (!data || !Array.isArray(data.results)) return { manga: [], hasNextPage: false }

    const manga: Manga[] = data.results
      .filter((item: any) => item && item.id && item.title)
      .map((item: any) => this.mapSeriesToManga(item))

    return { manga, hasNextPage: !!data.next }
  }

  private async resolveSeriesId(idOrUrl: string): Promise<string | null> {
    const raw = (idOrUrl || '').trim()
    if (!raw) return null
    if (/^\d+$/.test(raw)) return raw

    const lastSegment = raw.split('/').filter(Boolean).pop()
    if (!lastSegment) return null
    if (/^\d+$/.test(lastSegment)) return lastSegment

    const searchTerms = lastSegment.replace(/-/g, ' ').trim()
    const seriesData = await this.fetchApi(
      `/series/?search=${encodeURIComponent(searchTerms)}&page_size=20`
    )
    const results: any[] = Array.isArray(seriesData?.results) ? seriesData.results : []
    const exactMatch = results.find((item) => item?.slug === lastSegment)
    const series = exactMatch || (results.length === 1 ? results[0] : null)
    return series?.id ? String(series.id) : null
  }

  async fetchMangaDetails(manga: Manga): Promise<Manga> {
    const target = manga.id && /^\d+$/.test(manga.id) ? manga.id : manga.url || manga.id || ''
    const seriesId = await this.resolveSeriesId(target)
    if (!seriesId) return manga

    const data = await this.fetchApi(`/series/${seriesId}/`)
    if (!data || !data.id) return manga

    return {
      ...manga,
      id: String(data.id),
      title: data.title || manga.title,
      url: `${this.baseUrl.replace(/\/$/, '')}/series/${data.id}`,
      description: data.story || manga.description || '',
      author: this.extractName(data.author),
      artist: this.extractName(data.artist || data.author),
      status: this.normalizeStatus(data.status),
      genres: Array.isArray(data.genres)
        ? data.genres.map((g: any) => this.extractName(g)).filter(Boolean)
        : manga.genres || [],
      coverUrl:
        this.normalizeImageUrl(data.poster?.medium || data.poster?.thumbnail) || manga.coverUrl
    }
  }

  async fetchChapters(mangaUrlOrObj: string | Manga): Promise<Chapter[]> {
    const target =
      typeof mangaUrlOrObj === 'string'
        ? mangaUrlOrObj
        : mangaUrlOrObj?.url || mangaUrlOrObj?.id || ''

    const seriesId = await this.resolveSeriesId(target)
    if (!seriesId) {
      console.warn(`[MangaSwat] Could not resolve series ID for: ${target}`)
      return []
    }

    return this.fetchChaptersById(seriesId)
  }

  private async fetchChaptersById(serieId: string): Promise<Chapter[]> {
    const chapters: Chapter[] = []
    const seenIds = new Set<string>()
    let nextUrl: string | null = `/chapters/?serie=${serieId}&order_by=-order&page_size=200`
    let pageCount = 0
    const maxPages = 25

    while (nextUrl && pageCount < maxPages) {
      pageCount++
      const data = await this.fetchApi(nextUrl)
      if (!data || !Array.isArray(data.results) || data.results.length === 0) break

      for (const item of data.results) {
        const chId = String(item.id)
        if (seenIds.has(chId)) continue
        seenIds.add(chId)

        const rawNum = String(item.chapter ?? item.title ?? '')
        const numMatch = rawNum.match(/[\d.]+/)
        chapters.push({
          id: chId,
          title: item.title || `Chapter ${item.chapter}`,
          url: `${this.baseUrl.replace(/\/$/, '')}/chapter/${item.id}`,
          number: numMatch ? parseFloat(numMatch[0]) : 0,
          date: item.created_at_humanized || item.created_at
        })
      }

      nextUrl = typeof data.next === 'string' && data.next ? data.next : null
    }

    return chapters
  }

  async fetchPages(chapterUrl: string): Promise<string[]> {
    const id = (chapterUrl || '').split('/').filter(Boolean).pop()
    if (!id) return []

    const data = await this.fetchApi(`/chapters/${id}/`)
    if (!data) return []

    if (Array.isArray(data.images) && data.images.length > 0) {
      const sorted = [...data.images].sort((a: any, b: any) => {
        const oa = typeof a?.order === 'number' ? a.order : 0
        const ob = typeof b?.order === 'number' ? b.order : 0
        return oa - ob
      })
      return sorted
        .map((img: any) =>
          this.normalizeImageUrl(img?.image || img?.url || (typeof img === 'string' ? img : ''))
        )
        .filter(Boolean)
    }

    if (Array.isArray(data.pages) && data.pages.length > 0) {
      return data.pages
        .map((p: any) =>
          this.normalizeImageUrl(p?.image || p?.url || (typeof p === 'string' ? p : ''))
        )
        .filter(Boolean)
    }

    return []
  }
}

export const config = {
  name: 'MangaSwat',
  pkg: 'ma.autakimi.extension.ar.mangaswat',
  lang: 'ar',
  version: '0.0.2',
  status: 'supported',
  isFullySupported: true,
  nsfw: 0,
  sources: [
    {
      name: 'MangaSwat',
      lang: 'ar',
      id: '7657007209499352344',
      baseUrl: 'https://appswat.com'
    }
  ],
  baseClass: 'Native'
}

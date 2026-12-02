import { MadaraSource } from '../../../../base/MadaraSource'
import { Manga, MangaPage, Chapter } from '../types'
import * as cheerio from 'cheerio'

export class TeamX extends MadaraSource {
  constructor() {
    super(
      'ma.autakimi.extension.ar.teamx',
      'Team X',
      '0.0.2',
      'https://olympustaff.com',
      'ar',
      'ma.autakimi.extension.ar.teamx',
      false
    )
  }

  private normalizeUrl(url?: string): string {
    if (!url) return ''
    const trimmed = url.trim()
    if (!trimmed) return ''
    if (trimmed.startsWith('//')) return `https:${trimmed}`
    if (trimmed.startsWith('/')) return `${this.baseUrl}${trimmed}`
    return trimmed
  }

  private mapArabicStatus(raw: string): string {
    const s = raw.trim()
    if (!s) return 'Ongoing'
    if (s.includes('مكتمل')) return 'Completed'
    if (s.includes('متوقف')) return 'On Hiatus'
    if (s.includes('متروك')) return 'Dropped'
    if (s.includes('مستمر')) return 'Ongoing'
    return s
  }

  private hasPaginationNext($: cheerio.CheerioAPI, page: number): boolean {
    if ($('.pagination .page-link[rel="next"], .pagination a[rel="next"]').length > 0) {
      return true
    }
    return $(`.pagination a[href*="page=${page + 1}"]`).length > 0
  }

  async fetchPopular(page: number): Promise<MangaPage> {
    if (page === 1) {
      const html = await this.fetchHtml(`${this.baseUrl}/`)
      if (html) {
        const $ = cheerio.load(html)
        const manga: Manga[] = []
        const seen = new Set<string>()

        $('.popular-manga .entry-box').each((_, el) => {
          const linkEl = $(el).find('a').first()
          const url = this.normalizeUrl(linkEl.attr('href'))
          if (!url || seen.has(url)) return
          seen.add(url)

          const title =
            $(el).find('.entry-title a').text().trim() ||
            $(el).find('img').attr('alt')?.trim() ||
            ''
          const img = $(el).find('img').first()
          const coverUrl = this.normalizeUrl(img.attr('src') || img.attr('data-src'))

          if (title) {
            manga.push({
              id: url,
              title,
              coverUrl,
              url,
              status: 'Ongoing',
              author: '',
              artist: '',
              description: '',
              genres: []
            })
          }
        })

        if (manga.length > 0) {
          return { manga, hasNextPage: true }
        }
      }
    }

    const seriesPage = page > 1 ? page - 1 : 1
    return this.parseOlympusMangaList(`${this.baseUrl}/series?page=${seriesPage}`, seriesPage)
  }

  async fetchLatest(page: number): Promise<MangaPage> {
    const html = await this.fetchHtml(`${this.baseUrl}/?page=${page}`)
    if (html) {
      const $ = cheerio.load(html)
      const manga: Manga[] = []
      const seen = new Set<string>()

      $('.post-body .box .uta').each((_, el) => {
        const linkEl = $(el).find('.imgu a, .info a').first()
        const url = this.normalizeUrl(linkEl.attr('href'))
        if (!url || seen.has(url)) return
        seen.add(url)

        const title =
          $(el).find('.info h3').text().trim() || $(el).find('img').attr('alt')?.trim() || ''
        const img = $(el).find('.imgu img, img').first()
        const coverUrl = this.normalizeUrl(img.attr('src') || img.attr('data-src'))

        if (title) {
          manga.push({
            id: url,
            title,
            coverUrl,
            url,
            status: 'Ongoing',
            author: '',
            artist: '',
            description: '',
            genres: []
          })
        }
      })

      if (manga.length > 0) {
        return { manga, hasNextPage: this.hasPaginationNext($, page) }
      }
    }

    return this.parseOlympusMangaList(`${this.baseUrl}/series?page=${page}`, page)
  }

  async searchManga(query: string, page: number): Promise<MangaPage> {
    const trimmed = query.trim()
    if (!trimmed) {
      return this.fetchPopular(page)
    }

    const url = `${this.baseUrl}/search?keyword=${encodeURIComponent(trimmed)}&page=${page}`
    const html = await this.fetchHtml(url)
    if (!html) return { manga: [], hasNextPage: false }

    const $ = cheerio.load(html)
    const manga: Manga[] = []
    const seen = new Set<string>()

    $('a.tx-card').each((_, el) => {
      const link = this.normalizeUrl($(el).attr('href'))
      if (!link || seen.has(link)) return
      seen.add(link)

      const title =
        $(el).find('.tx-card-title').text().trim() || $(el).find('img').attr('alt')?.trim() || ''
      const img = $(el).find('.tx-card-poster img, img').first()
      const coverUrl = this.normalizeUrl(img.attr('src') || img.attr('data-src'))
      const typeStr = $(el).find('.tx-type').text().trim()

      if (title) {
        manga.push({
          id: link,
          title,
          coverUrl,
          url: link,
          status: typeStr || 'Ongoing',
          author: '',
          artist: '',
          description: '',
          genres: []
        })
      }
    })

    if (manga.length > 0) {
      return { manga, hasNextPage: this.hasPaginationNext($, page) }
    }

    return this.parseOlympusMangaList(url, page, html)
  }

  private async parseOlympusMangaList(
    url: string,
    page: number = 1,
    preloadedHtml?: string
  ): Promise<MangaPage> {
    const html = preloadedHtml ?? (await this.fetchHtml(url))
    if (!html) return { manga: [], hasNextPage: false }

    const $ = cheerio.load(html)
    const manga: Manga[] = []
    const seen = new Set<string>()

    $('.bsx').each((_, el) => {
      const a = $(el).find('a').first()
      const link = this.normalizeUrl(a.attr('href'))
      if (link && !seen.has(link)) {
        seen.add(link)
        const title = a.find('.tt').text().trim() || a.attr('title')?.trim() || ''
        const img = $(el).find('img').first()
        const cover = this.normalizeUrl(img.attr('src') || img.attr('data-src'))
        const statusStr = $(el).find('.status').text().trim() || 'Ongoing'

        manga.push({
          id: link,
          title,
          coverUrl: cover,
          url: link,
          status: this.mapArabicStatus(statusStr),
          author: '',
          artist: '',
          description: '',
          genres: []
        })
      }
    })

    return { manga, hasNextPage: this.hasPaginationNext($, page) }
  }

  async fetchMangaDetails(manga: Manga): Promise<Manga> {
    const targetUrl = manga.url || manga.id
    const html = await this.fetchHtml(targetUrl)
    if (!html) throw new Error(`[TeamX] Failed to fetch details for ${targetUrl}`)

    const $ = cheerio.load(html)

    const title = $('h1').first().text().replace(/\s+/g, ' ').trim() || manga.title

    const coverUrl =
      this.normalizeUrl($('img[alt="Manga Image"]').first().attr('src')) ||
      this.normalizeUrl($('meta[property="og:image"]').attr('content')) ||
      this.normalizeUrl($('img[src*="images/manga"]').first().attr('src')) ||
      manga.coverUrl

    const description =
      $('.review-content p').text().replace(/\s+/g, ' ').trim() ||
      $('.review-content').text().replace(/\s+/g, ' ').trim() ||
      $('.manga-excerpt').text().replace(/\s+/g, ' ').trim() ||
      $('.description-content').text().replace(/\s+/g, ' ').trim() ||
      $('#synopsis').text().replace(/\s+/g, ' ').trim() ||
      manga.description ||
      ''

    const genres: string[] = []
    $('a[href*="genre="], a[href*="/genres/"]').each((_, el) => {
      const g = $(el).text().replace(/\s+/g, ' ').trim()
      if (g && !genres.includes(g)) genres.push(g)
    })

    let author = ''
    let artist = ''
    let status = manga.status || 'Ongoing'

    $('.full-list-info').each((_, el) => {
      const smalls = $(el).find('small')
      const label = smalls.first().text().trim()
      const value = smalls.eq(1).text().replace(/\s+/g, ' ').trim()
      if (!label || !value) return

      if (label.includes('المؤلف') && value !== 'غير معروف') {
        author = value
      } else if (label.includes('الرسام') && value !== 'غير معروف') {
        artist = value
      } else if (label.includes('الحالة')) {
        status = this.mapArabicStatus(value)
      }
    })

    return {
      ...manga,
      title,
      coverUrl,
      description,
      genres,
      status,
      author: author || manga.author || undefined,
      artist: artist || author || manga.artist || undefined
    }
  }

  private parseChaptersFromHtml($: cheerio.CheerioAPI, mangaUrl: string): Chapter[] {
    const chapters: Chapter[] = []

    $('.enhanced-chapters-grid .chapter-card').each((i, el) => {
      const $a = $(el).find('a.chapter-link')
      const href = this.normalizeUrl($a.attr('href'))
      if (!href) return

      const numAttr = $(el).attr('data-number') || ''
      const numText = $(el).find('.chapter-number').text().trim()
      const numMatch = (numAttr || numText).match(/[\d.]+/)
      const number = numMatch ? parseFloat(numMatch[0]) : i + 1

      let title = numText || `الفصل ${number}`
      const sub = $(el).find('.chapter-title').text().trim()
      if (sub && sub !== title) {
        title += ` - ${sub}`
      }

      const dateStr = $(el).find('.chapter-date').text().trim() || undefined

      chapters.push({
        id: href,
        title: title || `Chapter ${number}`,
        url: href,
        number,
        date: dateStr
      })
    })

    // Fallback if they change to standard list
    if (chapters.length === 0) {
      $('a[href*="/chapter/"], a[href*="/series/"]').each((i, el) => {
        const href = this.normalizeUrl($(el).attr('href'))
        if (
          href &&
          href !== mangaUrl &&
          $(el).text().trim().length < 100 &&
          href.split('/').length > 5
        ) {
          const numMatch = $(el)
            .text()
            .trim()
            .match(/[\d.]+/)
          const number = numMatch ? parseFloat(numMatch[0]) : i + 1
          chapters.push({
            id: href,
            title: $(el).text().trim() || `Chapter ${number}`,
            url: href,
            number
          })
        }
      })
    }

    return chapters
  }

  async fetchChapters(mangaUrl: string): Promise<Chapter[]> {
    const html = await this.fetchHtml(mangaUrl)
    if (!html) throw new Error(`[TeamX] Failed to fetch chapters for ${mangaUrl}`)

    const $ = cheerio.load(html)
    const allChapters: Chapter[] = []
    const seen = new Set<string>()

    const addChapters = (list: Chapter[]) => {
      for (const ch of list) {
        if (!seen.has(ch.url)) {
          seen.add(ch.url)
          allChapters.push(ch)
        }
      }
    }

    addChapters(this.parseChaptersFromHtml($, mangaUrl))

    // Check for paginated chapter lists (cap at 10 pages to keep latency bounded)
    let maxPage = 1
    $('.pagination a[href*="page="]').each((_, el) => {
      const href = $(el).attr('href') || ''
      const m = href.match(/[?&]page=(\d+)/)
      if (m) {
        const p = parseInt(m[1], 10)
        if (p > maxPage) maxPage = p
      }
    })

    const pagesToFetch = Math.min(maxPage, 10)
    if (pagesToFetch > 1) {
      const separator = mangaUrl.includes('?') ? '&' : '?'
      const batchSize = 5
      for (let start = 2; start <= pagesToFetch; start += batchSize) {
        const batch: number[] = []
        for (let p = start; p < start + batchSize && p <= pagesToFetch; p++) {
          batch.push(p)
        }
        const results = await Promise.all(
          batch.map(async (p) => {
            const pageHtml = await this.fetchHtml(`${mangaUrl}${separator}page=${p}`, {
              silent: true
            })
            if (!pageHtml) return []
            return this.parseChaptersFromHtml(cheerio.load(pageHtml), mangaUrl)
          })
        )
        for (const list of results) addChapters(list)
      }
    }

    return allChapters.sort((a, b) => b.number - a.number)
  }

  async fetchPages(chapterUrl: string): Promise<string[]> {
    const html = await this.fetchHtml(chapterUrl)
    if (!html) throw new Error(`[TeamX] Failed to fetch pages for ${chapterUrl}`)

    const $ = cheerio.load(html)
    const pages: string[] = []
    const seen = new Set<string>()

    $('.manga-chapter-img').each((_, el) => {
      const src = this.normalizeUrl(
        $(el).attr('src') || $(el).attr('data-src') || $(el).attr('data-lazy-src')
      )
      if (src && !seen.has(src)) {
        seen.add(src)
        pages.push(src)
      }
    })

    // Fallback if class changes
    if (pages.length === 0) {
      $('img').each((_, el) => {
        const src = this.normalizeUrl($(el).attr('src') || $(el).attr('data-src'))
        if (
          src &&
          !seen.has(src) &&
          (src.includes('uploads/manga') || src.includes('chapter') || src.includes('pages/'))
        ) {
          seen.add(src)
          pages.push(src)
        }
      })
    }

    return pages
  }
}

export const config = {
  name: 'Team X',
  pkg: 'ma.autakimi.extension.ar.teamx',
  lang: 'ar',
  version: '0.0.2',
  status: 'supported',
  isFullySupported: true,
  nsfw: 0,
  sources: [
    {
      name: 'Team X',
      lang: 'ar',
      id: '4110737012647435874',
      baseUrl: 'https://olympustaff.com'
    }
  ],
  baseClass: 'Native'
}

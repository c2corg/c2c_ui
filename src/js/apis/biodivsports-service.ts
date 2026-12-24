import { HttpClient, type HttpResponse } from '@/js/apis/http';

type Extent = [number, number, number, number];

// a page of areas, with the URL of the next one (null on the last one)
type BiodivPage = { results?: unknown[]; next?: string | null; count?: number };

// the view of a massif (zoom 12, about 30 km wide) holds some 70 areas around Annecy: one page
const PAGE_SIZE = 100;
// a bound, should the answer keep giving a next page: 1000 areas (the view of the northern French Alps holds 455)
const MAX_PAGES = 10;

class BiodivSportsService {
  http: HttpClient;

  constructor() {
    this.http = new HttpClient({ baseURL: 'https://biodiv-sports.fr/api/v2' });
  }

  fetchData(extent: Extent, activities: string[] | undefined, language: string) {
    if (language !== 'fr' && language !== 'en' && language !== 'it') {
      language = 'en';
    }

    const params: Record<string, string> = {
      in_bbox: `${extent[0]},${extent[1]},${extent[2]},${extent[3]}`,
      language,
      // practices, elevation and rules: whether an area concerns flying, above which height, and its regulations; contact:
      // who to ask about it
      fields: 'id,geometry,name,description,info_url,period,kml_url,contact,practices,elevation,rules',
      // every area of the year, as Biodiv'Sports and cartes.gouv.fr show them: without it, only those sensitive this
      // month (the nests of the eagles are not seen in December); the popup tells the sensitive months
      period: 'ignore',
    };

    if (activities?.length) {
      // select practices depending on activities
      const practices = [1, 2, 4]; // for anyone: Land, Vertical, Equipment
      if (activities.includes('paragliding')) {
        practices.push(3); // Aérien
      }
      params['practices'] = practices.join(',');
    }

    // the answer comes in pages, 50 areas by default: a wide view around Annecy holds more than 50 of them
    params['page_size'] = String(PAGE_SIZE);
    return this.fetchPages(this.http.get<BiodivPage>('/sensitivearea/', { params }));
  }

  // the areas of every page as one answer: { data: { results } }. The first page tells how many areas there are, the
  // others are asked at once (one after the other, the 5 pages of a wide view took 6 s)
  private async fetchPages(first: Promise<HttpResponse<BiodivPage>>) {
    const response = await first;
    const results = [...(response.data?.results ?? [])];
    const next = response.data?.next;
    if (next) {
      const count = Math.min(Math.ceil((response.data?.count ?? 0) / PAGE_SIZE), MAX_PAGES);
      const pages = await Promise.all(
        Array.from({ length: Math.max(count, 2) - 1 }, (_, i) => {
          const url = new URL(next);
          url.searchParams.set('page', String(i + 2));
          return this.http.get<BiodivPage>(url.toString());
        })
      );
      for (const page of pages) {
        results.push(...(page.data?.results ?? []));
      }
    }
    return { ...response, data: { ...response.data, results, next: null } };
  }
}

export default new BiodivSportsService();

import { HttpClient } from '@/js/apis/http';

const layers = 'all:' + ['ch.bafu.wrz-jagdbanngebiete_select', 'ch.bafu.wrz-wildruhezonen_portal'].join(',');

type Extent = [number, number, number, number];

// an area found by identify(): its geometry (GeoJSON), its layer, and its description
export type IdentifiedArea = {
  geometry: { type: string };
  layerName: string;
  properties: Record<string, string>;
};

class RespecterCestProtegerService {
  http: HttpClient;

  constructor() {
    this.http = new HttpClient({ baseURL: 'https://api3.geo.admin.ch/rest/services/api/MapServer' });
  }

  identify(position: [number, number], extent: Extent, mapWidth: number, mapHeight: number, language: string) {
    if (!['fr', 'de', 'it'].includes(language)) {
      language = 'en';
    }

    const geometry = `${position[0]},${position[1]}`;
    const geometryType = 'esriGeometryPoint';
    const geometryFormat = 'geojson';
    const spatialReference = '3857';
    const mapExtent = `${extent[0]},${extent[1]},${extent[2]},${extent[3]}`;
    const dpi = window.devicePixelRatio * 96;
    const imageDisplay = `${mapWidth},${mapHeight},${dpi}`;
    const tolerance = 3;

    return this.http.get<{ results?: IdentifiedArea[] }>(
      `/identify?geometry=${geometry}` +
        `&geometryType=${geometryType}` +
        `&geometryFormat=${geometryFormat}` +
        `&sr=${spatialReference}` +
        `&layers=${layers}` +
        `&mapExtent=${mapExtent}` +
        `&imageDisplay=${imageDisplay}` +
        `&tolerance=${tolerance}` +
        `&lang=${language}`
    );
  }

  hasArea(extent: Extent): Promise<boolean> {
    const geometry = `${extent[0]},${extent[1]},${extent[2]},${extent[3]}`;

    return this.http
      .get<{ results?: unknown[] }>(
        `/identify?geometry=${geometry}` +
          `&geometryType=esriGeometryEnvelope` +
          `&returnGeometry=false` +
          `&layers=${layers}` +
          `&tolerance=0`
      )
      .then((response) => (response?.data?.results?.length ?? 0) > 0);
  }
}

export default new RespecterCestProtegerService();

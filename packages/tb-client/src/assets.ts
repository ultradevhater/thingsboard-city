import { TbApiError, type ThingsBoardClient } from "./client.js";
import {
  SMART_CITY_ASSETS,
  type SmartCityAssetHierarchy,
  type TbAsset,
  type TbPageData,
} from "./types.js";

export interface ListAssetsParams {
  pageSize?: number;
  page?: number;
  textSearch?: string;
  type?: string;
}

export interface CreateAssetInput {
  name: string;
  type: string;
  label?: string;
  additionalInfo?: Record<string, unknown>;
}

export class AssetsApi {
  constructor(private readonly client: ThingsBoardClient) {}

  public async listTenantAssets(params: ListAssetsParams = {}): Promise<TbPageData<TbAsset>> {
    const query = new URLSearchParams({
      pageSize: String(params.pageSize ?? 50),
      page: String(params.page ?? 0),
    });
    if (params.textSearch) query.set("textSearch", params.textSearch);
    if (params.type) query.set("type", params.type);
    return this.client.request<TbPageData<TbAsset>>(`/api/tenant/assets?${query.toString()}`);
  }

  public async getAssetByName(assetName: string): Promise<TbAsset | null> {
    const query = new URLSearchParams({ assetName });
    try {
      return await this.client.request<TbAsset>(`/api/tenant/assets?${query.toString()}`);
    } catch (err) {
      if (err instanceof TbApiError && err.status === 404) {
        return null;
      }
      throw err;
    }
  }

  public async createAsset(input: CreateAssetInput): Promise<TbAsset> {
    return this.client.request<TbAsset>("/api/asset", {
      method: "POST",
      body: input,
    });
  }

  public async getSmartCityHierarchy(): Promise<SmartCityAssetHierarchy> {
    const page = await this.listTenantAssets({ pageSize: 100, page: 0 });
    const byName = new Map(page.data.map((a) => [a.name, a]));

    const resolve = async (name: string): Promise<TbAsset | null> => {
      return byName.get(name) ?? (await this.getAssetByName(name));
    };

    const [district, streetlight, parking, environment] = await Promise.all([
      resolve(SMART_CITY_ASSETS.district.name),
      resolve(SMART_CITY_ASSETS.zones.streetlight.name),
      resolve(SMART_CITY_ASSETS.zones.parking.name),
      resolve(SMART_CITY_ASSETS.zones.environment.name),
    ]);

    return {
      district,
      zones: {
        streetlight,
        parking,
        environment,
      },
      all: page.data,
    };
  }
}

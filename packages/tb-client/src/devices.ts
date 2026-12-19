import { TbApiError, type ThingsBoardClient } from "./client.js";
import {
  SMART_CITY_DEVICES,
  type DeviceLocationMeta,
  type SmartCityDeviceRegistry,
  type TbAttributeEntry,
  type TbAttributeScope,
  type TbCustomer,
  type TbDevice,
  type TbDeviceCredentials,
  type TbPageData,
  type TbUser,
} from "./types.js";

export interface ListDevicesParams {
  pageSize?: number;
  page?: number;
  textSearch?: string;
  type?: string;
}

export interface CreateDeviceInput {
  name: string;
  type: string;
  label?: string;
  additionalInfo?: Record<string, unknown>;
}

export class DevicesApi {
  constructor(private readonly client: ThingsBoardClient) {}

  public async listTenantDevices(params: ListDevicesParams = {}): Promise<TbPageData<TbDevice>> {
    const query = new URLSearchParams({
      pageSize: String(params.pageSize ?? 50),
      page: String(params.page ?? 0),
    });
    if (params.textSearch) query.set("textSearch", params.textSearch);
    if (params.type) query.set("type", params.type);
    return this.client.request<TbPageData<TbDevice>>(`/api/tenant/devices?${query.toString()}`);
  }

  public async getDeviceByName(deviceName: string): Promise<TbDevice | null> {
    const query = new URLSearchParams({ deviceName });
    try {
      return await this.client.request<TbDevice>(`/api/tenant/devices?${query.toString()}`);
    } catch (err) {
      if (err instanceof TbApiError && err.status === 404) {
        return null;
      }
      throw err;
    }
  }

  public async getSmartCityDevices(): Promise<SmartCityDeviceRegistry> {
    const page = await this.listTenantDevices({ pageSize: 100, page: 0 });
    const byName = new Map(page.data.map((d) => [d.name, d]));

    const resolve = async (name: string): Promise<TbDevice | null> => {
      return byName.get(name) ?? (await this.getDeviceByName(name));
    };

    const [streetlight, parking, environment] = await Promise.all([
      resolve(SMART_CITY_DEVICES.streetlight.name),
      resolve(SMART_CITY_DEVICES.parking.name),
      resolve(SMART_CITY_DEVICES.environment.name),
    ]);

    return {
      streetlight,
      parking,
      environment,
      all: page.data,
    };
  }

  public async createDevice(input: CreateDeviceInput): Promise<TbDevice> {
    return this.client.request<TbDevice>("/api/device", {
      method: "POST",
      body: input,
    });
  }

  public async deleteDevice(deviceId: string): Promise<void> {
    await this.client.request<void>(`/api/device/${encodeURIComponent(deviceId)}`, {
      method: "DELETE",
    });
  }

  public async getDeviceCredentials(deviceId: string): Promise<TbDeviceCredentials> {
    return this.client.request<TbDeviceCredentials>(
      `/api/device/${encodeURIComponent(deviceId)}/credentials`
    );
  }

  public async getAttributes(
    deviceId: string,
    scope: TbAttributeScope,
    keys?: string[]
  ): Promise<TbAttributeEntry[]> {
    const query = keys && keys.length > 0 ? `?keys=${encodeURIComponent(keys.join(","))}` : "";
    return this.client.request<TbAttributeEntry[]>(
      `/api/plugins/telemetry/DEVICE/${encodeURIComponent(deviceId)}/values/attributes/${scope}${query}`
    );
  }

  public async getAttributesRecord(
    deviceId: string,
    scope: TbAttributeScope,
    keys?: string[]
  ): Promise<Record<string, unknown>> {
    const entries = await this.getAttributes(deviceId, scope, keys);
    const out: Record<string, unknown> = {};
    for (const entry of entries) {
      out[entry.key] = entry.value;
    }
    return out;
  }

  public async saveAttributes(
    deviceId: string,
    scope: TbAttributeScope,
    values: Record<string, unknown>
  ): Promise<void> {
    await this.client.request<void>(
      `/api/plugins/telemetry/DEVICE/${encodeURIComponent(deviceId)}/${scope}`,
      {
        method: "POST",
        body: values,
      }
    );
  }

  public async getServerMeta(deviceId: string): Promise<DeviceLocationMeta> {
    const rec = await this.getAttributesRecord(deviceId, "SERVER_SCOPE", [
      "displayName",
      "zone",
      "latitude",
      "longitude",
    ]);
    return {
      displayName: typeof rec.displayName === "string" ? rec.displayName : undefined,
      zone: typeof rec.zone === "string" ? rec.zone : undefined,
      latitude: rec.latitude !== undefined ? Number(rec.latitude) : undefined,
      longitude: rec.longitude !== undefined ? Number(rec.longitude) : undefined,
    };
  }

  public async saveServerMeta(deviceId: string, meta: Partial<DeviceLocationMeta>): Promise<void> {
    await this.saveAttributes(deviceId, "SERVER_SCOPE", meta);
  }

  public async listCustomers(pageSize = 50, page = 0): Promise<TbPageData<TbCustomer>> {
    const query = new URLSearchParams({
      pageSize: String(pageSize),
      page: String(page),
    });
    return this.client.request<TbPageData<TbCustomer>>(`/api/customers?${query.toString()}`);
  }

  public async listUsers(pageSize = 50, page = 0): Promise<TbPageData<TbUser>> {
    const query = new URLSearchParams({
      pageSize: String(pageSize),
      page: String(page),
    });
    return this.client.request<TbPageData<TbUser>>(`/api/users?${query.toString()}`);
  }
}

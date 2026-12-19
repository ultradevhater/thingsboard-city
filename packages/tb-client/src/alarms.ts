import type { ThingsBoardClient } from "./client.js";
import type { TbAlarm, TbAlarmStatus, TbPageData } from "./types.js";

export interface ListAlarmsParams {
  pageSize?: number;
  page?: number;
  statusList?: TbAlarmStatus[];
  searchStatus?: "ANY" | "ACTIVE" | "CLEARED" | "ACK" | "UNACK";
  sortProperty?: string;
  sortOrder?: "ASC" | "DESC";
}

export class AlarmsApi {
  constructor(private readonly client: ThingsBoardClient) {}

  public async listAlarms(params: ListAlarmsParams = {}): Promise<TbPageData<TbAlarm>> {
    const query = new URLSearchParams({
      pageSize: String(params.pageSize ?? 50),
      page: String(params.page ?? 0),
      sortProperty: params.sortProperty ?? "createdTime",
      sortOrder: params.sortOrder ?? "DESC",
    });
    if (params.searchStatus) query.set("searchStatus", params.searchStatus);
    if (params.statusList && params.statusList.length > 0) {
      query.set("statusList", params.statusList.join(","));
    }
    return this.client.request<TbPageData<TbAlarm>>(`/api/alarms?${query.toString()}`);
  }

  public async listDeviceAlarms(
    deviceId: string,
    pageSize = 25,
    page = 0
  ): Promise<TbPageData<TbAlarm>> {
    const query = new URLSearchParams({
      pageSize: String(pageSize),
      page: String(page),
      sortProperty: "createdTime",
      sortOrder: "DESC",
    });
    return this.client.request<TbPageData<TbAlarm>>(
      `/api/alarm/DEVICE/${encodeURIComponent(deviceId)}?${query.toString()}`
    );
  }

  public async ackAlarm(alarmId: string): Promise<TbAlarm> {
    return this.client.request<TbAlarm>(`/api/alarm/${encodeURIComponent(alarmId)}/ack`, {
      method: "POST",
    });
  }

  public async clearAlarm(alarmId: string): Promise<TbAlarm> {
    return this.client.request<TbAlarm>(`/api/alarm/${encodeURIComponent(alarmId)}/clear`, {
      method: "POST",
    });
  }
}

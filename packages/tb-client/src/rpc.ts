import type { ThingsBoardClient } from "./client.js";
import type {
  DiagnosticsResponse,
  RebootDeviceParams,
  RebootDeviceResponse,
  RpcCallResult,
  SetAlarmParams,
  SetAlarmResponse,
  SetGateParams,
  SetGateResponse,
  SetLcdPageParams,
  SetLcdPageResponse,
  SetLightParams,
  SetLightResponse,
} from "./types.js";

export class RpcApi {
  constructor(private readonly client: ThingsBoardClient) {}

  public async callTwoWay<TResp = Record<string, unknown>>(
    deviceId: string,
    method: string,
    params: Record<string, unknown> = {},
    timeoutMs = 8000
  ): Promise<RpcCallResult<TResp>> {
    const startedAt = Date.now();
    const response = await this.client.request<TResp>(
      `/api/rpc/twoway/${encodeURIComponent(deviceId)}`,
      {
        method: "POST",
        body: { method, params, timeout: timeoutMs },
        timeoutMs: timeoutMs + 2000,
      }
    );
    return {
      deviceId,
      method,
      params,
      response,
      latencyMs: Date.now() - startedAt,
      timestamp: Date.now(),
    };
  }

  public setLight(deviceId: string, params: SetLightParams): Promise<RpcCallResult<SetLightResponse>> {
    return this.callTwoWay<SetLightResponse>(
      deviceId,
      "setLight",
      params as unknown as Record<string, unknown>
    );
  }

  public setGate(deviceId: string, params: SetGateParams): Promise<RpcCallResult<SetGateResponse>> {
    return this.callTwoWay<SetGateResponse>(
      deviceId,
      "setGate",
      params as unknown as Record<string, unknown>
    );
  }

  public setAlarm(deviceId: string, params: SetAlarmParams): Promise<RpcCallResult<SetAlarmResponse>> {
    return this.callTwoWay<SetAlarmResponse>(
      deviceId,
      "setAlarm",
      params as unknown as Record<string, unknown>
    );
  }

  public setLcdPage(deviceId: string, params: SetLcdPageParams): Promise<RpcCallResult<SetLcdPageResponse>> {
    return this.callTwoWay<SetLcdPageResponse>(
      deviceId,
      "setLcdPage",
      params as unknown as Record<string, unknown>
    );
  }

  public getState<T = Record<string, unknown>>(deviceId: string): Promise<RpcCallResult<T>> {
    return this.callTwoWay<T>(deviceId, "getState", {});
  }

  public getDiagnostics(deviceId: string): Promise<RpcCallResult<DiagnosticsResponse>> {
    return this.callTwoWay<DiagnosticsResponse>(deviceId, "getDiagnostics", {});
  }

  public rebootDevice(
    deviceId: string,
    params: RebootDeviceParams
  ): Promise<RpcCallResult<RebootDeviceResponse>> {
    return this.callTwoWay<RebootDeviceResponse>(
      deviceId,
      "rebootDevice",
      params as unknown as Record<string, unknown>
    );
  }

  public triggerEmergencyMode(ids: {
    streetlightId?: string;
    parkingId?: string;
  }): Promise<PromiseSettledResult<RpcCallResult<unknown>>[]> {
    const tasks: Promise<RpcCallResult<unknown>>[] = [];
    if (ids.streetlightId) {
      tasks.push(
        this.setLight(ids.streetlightId, { mode: "MANUAL", on: true, brightness: 100 })
      );
    }
    if (ids.parkingId) {
      tasks.push(
        this.setGate(ids.parkingId, { mode: "MANUAL", action: "EMERGENCY_OPEN" })
      );
    }
    return Promise.allSettled(tasks);
  }

  public restoreAutoMode(ids: {
    streetlightId?: string;
    parkingId?: string;
    environmentId?: string;
  }): Promise<PromiseSettledResult<RpcCallResult<unknown>>[]> {
    const tasks: Promise<RpcCallResult<unknown>>[] = [];
    if (ids.streetlightId) {
      tasks.push(this.setLight(ids.streetlightId, { mode: "AUTO" }));
    }
    if (ids.parkingId) {
      tasks.push(this.setGate(ids.parkingId, { mode: "AUTO" }));
    }
    if (ids.environmentId) {
      tasks.push(this.setAlarm(ids.environmentId, { action: "UNMUTE" }));
    }
    return Promise.allSettled(tasks);
  }
}

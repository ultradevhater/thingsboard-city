import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  parseEnvironmentTelemetry,
  parseParkingTelemetry,
  parseStreetlightTelemetry,
  type DeviceLocationMeta,
  type EnvironmentTelemetry,
  type LiveTransportMode,
  type ParkingTelemetry,
  type SmartCityDeviceRegistry,
  type StreetlightTelemetry,
  type TbAlarm,
  type TbTelemetryMap,
} from "@smartcity/tb-client";
import { useAuth } from "../context/AuthContext";
import { resolveDeviceMeta } from "../lib/tb";

interface SmartCityDataValue {
  registry: SmartCityDeviceRegistry;
  metaByDeviceId: Record<string, Required<DeviceLocationMeta>>;
  rawTelemetry: Record<string, TbTelemetryMap>;
  streetlight: StreetlightTelemetry | null;
  parking: ParkingTelemetry | null;
  environment: EnvironmentTelemetry | null;
  activeAlarms: TbAlarm[];
  transport: LiveTransportMode;
  loading: boolean;
  error: string | null;
  lastUpdatedTs: number | null;
  refresh: () => Promise<void>;
  refreshAlarms: () => Promise<void>;
}

const SmartCityDataContext = createContext<SmartCityDataValue | null>(null);

const EMPTY_REGISTRY: SmartCityDeviceRegistry = {
  streetlight: null,
  parking: null,
  environment: null,
  all: [],
};

function mergeTelemetryMaps(prev: TbTelemetryMap, next: TbTelemetryMap): TbTelemetryMap {
  const merged: TbTelemetryMap = { ...prev };
  for (const [key, entries] of Object.entries(next)) {
    if (entries && entries.length > 0) {
      merged[key] = entries;
    }
  }
  return merged;
}

export function SmartCityDataProvider({ children }: { children: ReactNode }) {
  const { client, user } = useAuth();
  const [registry, setRegistry] = useState<SmartCityDeviceRegistry>(EMPTY_REGISTRY);
  const [metaByDeviceId, setMetaByDeviceId] = useState<Record<string, Required<DeviceLocationMeta>>>({});
  const [rawTelemetry, setRawTelemetry] = useState<Record<string, TbTelemetryMap>>({});
  const [activeAlarms, setActiveAlarms] = useState<TbAlarm[]>([]);
  const [transport, setTransport] = useState<LiveTransportMode>("disconnected");
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedTs, setLastUpdatedTs] = useState<number | null>(null);

  const refreshAlarms = useCallback(async () => {
    if (!user) return;
    try {
      const page = await client.alarms.listAlarms({ searchStatus: "ACTIVE", pageSize: 50 });
      setActiveAlarms(page.data);
    } catch {
      // Keep previous alarms on transient failure
    }
  }, [client, user]);

  const refresh = useCallback(async () => {
    if (!user) return;
    setError(null);
    try {
      const nextRegistry = await client.devices.getSmartCityDevices();
      setRegistry(nextRegistry);

      const coreDevices = [
        nextRegistry.streetlight,
        nextRegistry.parking,
        nextRegistry.environment,
      ].filter((d): d is NonNullable<typeof d> => d !== null);

      const metaEntries = await Promise.all(
        coreDevices.map(async (device) => {
          try {
            const serverMeta = await client.devices.getServerMeta(device.id.id);
            return [device.id.id, resolveDeviceMeta(device.name, serverMeta)] as const;
          } catch {
            return [device.id.id, resolveDeviceMeta(device.name)] as const;
          }
        })
      );
      setMetaByDeviceId(Object.fromEntries(metaEntries));

      await refreshAlarms();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tải dữ liệu từ ThingsBoard");
    } finally {
      setLoading(false);
    }
  }, [client, refreshAlarms, user]);

  useEffect(() => {
    if (!user) {
      setRegistry(EMPTY_REGISTRY);
      setMetaByDeviceId({});
      setRawTelemetry({});
      setActiveAlarms([]);
      setTransport("disconnected");
      setLoading(false);
      return;
    }
    setLoading(true);
    void refresh();
  }, [refresh, user]);

  const coreDeviceIds = useMemo(
    () =>
      [registry.streetlight?.id.id, registry.parking?.id.id, registry.environment?.id.id].filter(
        (id): id is string => Boolean(id)
      ),
    [registry.environment?.id.id, registry.parking?.id.id, registry.streetlight?.id.id]
  );

  useEffect(() => {
    if (!user || coreDeviceIds.length === 0) {
      setTransport("disconnected");
      return;
    }

    const sub = client.telemetry.subscribe({
      deviceIds: coreDeviceIds,
      intervalMs: 2500,
      preferWebSocket: Boolean(client.wsUrl),
      onStatus: setTransport,
      onData: (deviceId, map) => {
        setRawTelemetry((prev) => ({
          ...prev,
          [deviceId]: mergeTelemetryMaps(prev[deviceId] ?? {}, map),
        }));
        setLastUpdatedTs(Date.now());
      },
      onError: () => {
        // Silent transient error during live polling
      },
    });

    const alarmTimer = window.setInterval(() => {
      void refreshAlarms();
    }, 10000);

    return () => {
      sub.stop();
      window.clearInterval(alarmTimer);
    };
  }, [client, coreDeviceIds, refreshAlarms, user]);

  const streetlight = useMemo(() => {
    const id = registry.streetlight?.id.id;
    return id && rawTelemetry[id] ? parseStreetlightTelemetry(rawTelemetry[id]) : null;
  }, [rawTelemetry, registry.streetlight?.id.id]);

  const parking = useMemo(() => {
    const id = registry.parking?.id.id;
    return id && rawTelemetry[id] ? parseParkingTelemetry(rawTelemetry[id]) : null;
  }, [rawTelemetry, registry.parking?.id.id]);

  const environment = useMemo(() => {
    const id = registry.environment?.id.id;
    return id && rawTelemetry[id] ? parseEnvironmentTelemetry(rawTelemetry[id]) : null;
  }, [rawTelemetry, registry.environment?.id.id]);

  const value = useMemo<SmartCityDataValue>(
    () => ({
      registry,
      metaByDeviceId,
      rawTelemetry,
      streetlight,
      parking,
      environment,
      activeAlarms,
      transport,
      loading,
      error,
      lastUpdatedTs,
      refresh,
      refreshAlarms,
    }),
    [
      activeAlarms,
      environment,
      error,
      lastUpdatedTs,
      loading,
      metaByDeviceId,
      parking,
      rawTelemetry,
      refresh,
      refreshAlarms,
      registry,
      streetlight,
      transport,
    ]
  );

  return (
    <SmartCityDataContext.Provider value={value}>{children}</SmartCityDataContext.Provider>
  );
}

export function useSmartCityData(): SmartCityDataValue {
  const ctx = useContext(SmartCityDataContext);
  if (!ctx) throw new Error("useSmartCityData must be used inside SmartCityDataProvider");
  return ctx;
}

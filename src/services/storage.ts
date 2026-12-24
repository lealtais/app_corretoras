import AsyncStorage from '@react-native-async-storage/async-storage';
import { Property, SearchFilter, AdminSession } from '../types/property';

// v2: a sessão passou a ter um token validado pelo banco. Sessões antigas
// (sem token) são ignoradas.
const ADMIN_SESSION_KEY = '@csi:admin_session_v2';
const LEGACY_ADMIN_SESSION_KEY = '@csi:admin_session';
const FAVORITE_IDS_KEY = '@csi:favorite_ids';
const ACTIVE_FILTER_KEY = '@csi:active_filter';
const CACHED_PROPERTIES_KEY = '@csi:cached_properties';

export async function saveAdminSession(session: AdminSession): Promise<void> {
  try {
    await AsyncStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(session));
  } catch {
    return;
  }
}

export async function loadAdminSession(): Promise<AdminSession | null> {
  try {
    AsyncStorage.removeItem(LEGACY_ADMIN_SESSION_KEY).catch(() => {});
    const raw = await AsyncStorage.getItem(ADMIN_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.token || !parsed?.admin?.id || !parsed?.admin?.username) return null;
    return parsed as AdminSession;
  } catch {
    return null;
  }
}

export async function clearAdminSession(): Promise<void> {
  try {
    await AsyncStorage.removeItem(ADMIN_SESSION_KEY);
  } catch {
    return;
  }
}

export async function saveFavoriteIdsAsync(ids: string[]): Promise<void> {
  try {
    await AsyncStorage.setItem(FAVORITE_IDS_KEY, JSON.stringify(ids));
  } catch {
    return;
  }
}

export async function loadFavoriteIdsAsync(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(FAVORITE_IDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveActiveFilterAsync(filter: SearchFilter): Promise<void> {
  try {
    await AsyncStorage.setItem(ACTIVE_FILTER_KEY, JSON.stringify(filter));
  } catch {
    return;
  }
}

export async function loadActiveFilterAsync(): Promise<SearchFilter> {
  try {
    const raw = await AsyncStorage.getItem(ACTIVE_FILTER_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as SearchFilter;
  } catch {
    return {};
  }
}

// O cache local nunca guarda dados de administrador, mesmo se receber.
export async function saveCachedPropertiesAsync(
  properties: Property[]
): Promise<void> {
  try {
    await AsyncStorage.setItem(
      CACHED_PROPERTIES_KEY,
      JSON.stringify(
        properties.map((p) => ({ ...p, notes: [], ownerContact: undefined, isFavorite: false }))
      )
    );
  } catch {
    return;
  }
}

export async function loadCachedPropertiesAsync(): Promise<Property[]> {
  try {
    const raw = await AsyncStorage.getItem(CACHED_PROPERTIES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as Property[]).map((p) => ({ ...p, notes: [], ownerContact: undefined }));
  } catch {
    return [];
  }
}

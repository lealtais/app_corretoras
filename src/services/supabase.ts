import { Property, AdminUser, AdminSession } from '../types/property';
import { AGENCY_CONFIG } from '../constants/agency';

// A chave "publishable" é pública por natureza (vai dentro do app). A segurança
// está no banco: veja supabase_schema.sql. Nunca coloque aqui a chave
// "secret"/"service_role" nem a senha do banco.
// Os valores vêm do arquivo .env (veja .env.example).
const SUPABASE_URL = (process.env.EXPO_PUBLIC_SUPABASE_URL || '').trim().replace(/\/$/, '');
const SUPABASE_ANON_KEY = (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '').trim();

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.error(
    'Supabase não configurado: defina EXPO_PUBLIC_SUPABASE_URL e ' +
      'EXPO_PUBLIC_SUPABASE_ANON_KEY no arquivo .env e reinicie com "npx expo start -c".'
  );
}

function getSupabaseHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    apikey: SUPABASE_ANON_KEY,
    'Content-Type': 'application/json',
  };
  if (SUPABASE_ANON_KEY.startsWith('eyJ')) {
    headers.Authorization = `Bearer ${SUPABASE_ANON_KEY}`;
  }
  return headers;
}

/** O token de administrador expirou ou foi revogado: é preciso entrar de novo. */
export class SessionExpiredError extends Error {
  constructor(message = 'Sessão expirada. Entre novamente.') {
    super(message);
    this.name = 'SessionExpiredError';
  }
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: getSupabaseHeaders(),
      body: JSON.stringify(args),
    });
  } catch {
    throw new Error('Sem conexão com o servidor.');
  }

  if (!res.ok) {
    let body: { code?: string; message?: string } = {};
    try {
      body = await res.json();
    } catch {
      // resposta sem JSON
    }
    if (body.code === '28000') throw new SessionExpiredError(body.message);
    throw new Error(body.message || 'Erro ao comunicar com o servidor.');
  }

  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

// ---------------------------------------------------------------------------
// Imóveis
// ---------------------------------------------------------------------------

const PUBLIC_COLUMNS =
  'id,code,name,type,location,agency_address,beach_distance,area,price,condominium,iptu,bedrooms,bathrooms,parking_spaces,status,image_url';

interface PropertyRow {
  id: string;
  code: string;
  name: string;
  type: Property['type'];
  location: string;
  agency_address: string;
  beach_distance: number;
  area: number;
  price: number;
  condominium?: number | null;
  iptu?: number | null;
  bedrooms: number;
  bathrooms: number;
  parking_spaces?: number | null;
  status: Property['status'];
  image_url: string;
  // Só presentes na resposta de admin_list_properties.
  notes?: string[] | null;
  owner_contact?: string | null;
}

function mapRowToProperty(row: PropertyRow): Property {
  return {
    id: String(row.id),
    code: row.code || 'CSI-100',
    name: row.name,
    type: row.type,
    location: row.location,
    agencyAddress: row.agency_address || AGENCY_CONFIG.address,
    beachDistance: Number(row.beach_distance || 0),
    area: Number(row.area || 0),
    price: Number(row.price || 0),
    condominium: row.condominium ? Number(row.condominium) : undefined,
    iptu: row.iptu ? Number(row.iptu) : undefined,
    bedrooms: Number(row.bedrooms || 0),
    bathrooms: Number(row.bathrooms || 0),
    parkingSpaces: Number(row.parking_spaces || 0),
    notes: Array.isArray(row.notes) ? row.notes : [],
    ownerContact: row.owner_contact || undefined,
    isFavorite: false,
    status: row.status || 'Disponível',
    imageUrl: row.image_url,
  };
}

/** Catálogo público: o banco só entrega as colunas que o cliente pode ver. */
export async function fetchPublicProperties(): Promise<Property[]> {
  const url = `${SUPABASE_URL}/rest/v1/properties?select=${PUBLIC_COLUMNS}&order=created_at.desc`;
  const res = await fetch(url, { headers: getSupabaseHeaders() });
  if (!res.ok) {
    throw new Error('Erro ao buscar imóveis.');
  }
  const rows: PropertyRow[] = await res.json();
  return rows.map(mapRowToProperty);
}

/** Catálogo completo (com observações e contato do proprietário). */
export async function adminFetchProperties(token: string): Promise<Property[]> {
  const rows = await rpc<PropertyRow[]>('admin_list_properties', { p_token: token });
  return (rows || []).map(mapRowToProperty);
}

export async function adminSaveProperty(token: string, prop: Property): Promise<void> {
  const payload: Record<string, unknown> = {
    id: prop.id,
    code: prop.code || 'CSI-100',
    name: prop.name,
    type: prop.type,
    location: prop.location,
    agency_address: prop.agencyAddress || AGENCY_CONFIG.address,
    beach_distance: prop.beachDistance || 0,
    area: prop.area || 0,
    price: prop.price || 0,
    condominium: prop.condominium || 0,
    iptu: prop.iptu || 0,
    bedrooms: prop.bedrooms || 0,
    bathrooms: prop.bathrooms || 0,
    parking_spaces: prop.parkingSpaces || 0,
    status: prop.status || 'Disponível',
    image_url: prop.imageUrl,
    notes: prop.notes || [],
  };
  // Só envia o contato se ele existir, para não apagar o que já está salvo.
  if (prop.ownerContact !== undefined) payload.owner_contact = prop.ownerContact;

  await rpc<void>('admin_save_property', { p_token: token, p_property: payload });
}

export async function adminDeleteProperty(token: string, id: string): Promise<void> {
  await rpc<void>('admin_delete_property', { p_token: token, p_id: id });
}

// ---------------------------------------------------------------------------
// Administradores
// ---------------------------------------------------------------------------

export async function adminLogin(username: string, password: string): Promise<AdminSession> {
  const result = await rpc<{ error?: string; token?: string; admin?: AdminUser }>(
    'admin_login',
    { p_username: username, p_password: password }
  );
  if (!result || result.error || !result.token || !result.admin) {
    throw new Error(result?.error || 'Erro ao entrar.');
  }
  return { token: result.token, admin: { id: String(result.admin.id), username: result.admin.username } };
}

export async function adminLogout(token: string): Promise<void> {
  await rpc<void>('admin_logout', { p_token: token });
}

export async function adminMe(token: string): Promise<AdminUser> {
  const admin = await rpc<AdminUser>('admin_me', { p_token: token });
  return { id: String(admin.id), username: admin.username };
}

export async function listAdmins(token: string): Promise<AdminUser[]> {
  const rows = await rpc<AdminUser[]>('admin_list', { p_token: token });
  return (rows || []).map((a) => ({ id: String(a.id), username: a.username }));
}

export async function createAdmin(
  token: string,
  username: string,
  password: string
): Promise<AdminUser> {
  const admin = await rpc<AdminUser>('admin_create', {
    p_token: token,
    p_username: username,
    p_password: password,
  });
  return { id: String(admin.id), username: admin.username };
}

export async function deleteAdmin(token: string, id: string): Promise<void> {
  await rpc<void>('admin_delete', { p_token: token, p_id: id });
}

/** Altera o próprio usuário/senha. O banco confere a senha atual. */
export async function updateOwnAccount(
  token: string,
  currentPassword: string,
  username: string,
  newPassword?: string
): Promise<AdminUser> {
  const admin = await rpc<AdminUser>('admin_update_self', {
    p_token: token,
    p_current_password: currentPassword,
    p_username: username,
    p_new_password: newPassword || null,
  });
  return { id: String(admin.id), username: admin.username };
}

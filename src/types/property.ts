export type UserRole = 'admin' | 'client';

export interface AdminUser {
  id: string;
  username: string;
}

// Sessão de administrador: o token é validado pelo banco em toda operação.
export interface AdminSession {
  token: string;
  admin: AdminUser;
}

export interface Property {
  id: string;
  code: string;
  name: string;
  type: 'Apartamento' | 'Casa' | 'Cobertura' | 'Terreno' | 'Outros';
  location: string;
  agencyAddress: string;
  beachDistance: number;
  area: number;
  price: number;
  condominium?: number;
  iptu?: number;
  bedrooms: number;
  bathrooms: number;
  parkingSpaces?: number;
  notes: string[];
  ownerContact?: string;
  isFavorite: boolean;
  status: 'Disponível' | 'Vendido' | 'Reservado';
  imageUrl: string;
}

export interface SearchFilter {
  query?: string;
  name?: string;
  type?: string;
  location?: string;
  minArea?: number;
  maxArea?: number;
  minPrice?: number;
  maxPrice?: number;
  maxBeachDistance?: number;
  minCondominium?: number;
  maxCondominium?: number;
  minIptu?: number;
  maxIptu?: number;
  bedrooms?: number;
  bathrooms?: number;
  parkingSpaces?: number;
  notesQuery?: string;
}

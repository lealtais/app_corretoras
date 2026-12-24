import { useState, useEffect, useCallback, useMemo } from 'react';
import { Alert } from 'react-native';
import { Property } from '../types/property';
import { AGENCY_CONFIG } from '../constants/agency';
import {
  fetchPublicProperties,
  adminFetchProperties,
  adminSaveProperty,
  adminDeleteProperty,
  SessionExpiredError,
} from '../services/supabase';
import {
  loadCachedPropertiesAsync,
  saveCachedPropertiesAsync,
} from '../services/storage';

// Remove dados exclusivos de administradores (anotações e contato do proprietário).
const stripAdminFields = (list: Property[]): Property[] =>
  list.map((p) => ({ ...p, notes: [], ownerContact: undefined }));

/**
 * Sem token: catálogo público. Com token de administrador: catálogo completo,
 * e salvar/excluir passam pelo banco, que valida o token em cada operação.
 */
export function useProperties(adminToken: string | null, onSessionExpired: () => void) {
  const [properties, setProperties] = useState<Property[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const handleError = useCallback(
    (err: unknown, fallback: string) => {
      if (err instanceof SessionExpiredError) {
        onSessionExpired();
        return;
      }
      console.error(fallback, err);
      Alert.alert('Erro', err instanceof Error && err.message ? err.message : fallback);
    },
    [onSessionExpired]
  );

  const [reloadKey, setReloadKey] = useState(0);

  const refreshProperties = useCallback(() => {
    setIsLoading(true);
    setReloadKey((k) => k + 1);
  }, []);

  useEffect(() => {
    // Ignora respostas que chegam depois de entrar/sair da conta.
    let active = true;

    loadCachedPropertiesAsync().then((cached) => {
      if (active && cached.length > 0) {
        setProperties((prev) => (prev.length === 0 ? cached : prev));
      }
    });

    (adminToken ? adminFetchProperties(adminToken) : fetchPublicProperties())
      .then((list) => {
        if (!active) return;
        setProperties(list);
        saveCachedPropertiesAsync(list);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof SessionExpiredError) {
          onSessionExpired();
        } else {
          console.error('Erro ao buscar imóveis no Supabase:', err);
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [adminToken, onSessionExpired, reloadKey]);

  const saveProperty = async (property: Property) => {
    if (!adminToken) return;
    const normalized: Property = {
      ...property,
      agencyAddress: AGENCY_CONFIG.address,
      code: property.code || `CSI-${100 + properties.length + 1}`,
    };

    const previous = properties;
    setProperties((prev) => {
      const exists = prev.some((p) => p.id === normalized.id);
      if (exists) {
        return prev.map((p) => (p.id === normalized.id ? normalized : p));
      }
      return [normalized, ...prev];
    });

    try {
      await adminSaveProperty(adminToken, normalized);
    } catch (err) {
      setProperties(previous);
      handleError(err, 'Não foi possível salvar o imóvel.');
    }
  };

  const deleteProperty = async (id: string) => {
    if (!adminToken) return;
    const previous = properties;
    setProperties((prev) => prev.filter((p) => p.id !== id));
    try {
      await adminDeleteProperty(adminToken, id);
    } catch (err) {
      setProperties(previous);
      handleError(err, 'Não foi possível excluir o imóvel.');
    }
  };

  // Sem sessão de administrador, nenhuma tela recebe observações ou contato do
  // proprietário, nem por um instante (ex.: logo após sair).
  const visibleProperties = useMemo(
    () => (adminToken ? properties : stripAdminFields(properties)),
    [adminToken, properties]
  );

  return {
    properties: visibleProperties,
    saveProperty,
    deleteProperty,
    isLoading,
    refreshProperties,
  };
}

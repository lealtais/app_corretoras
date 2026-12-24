import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Property } from '../types/property';
import { loadFavoriteIdsAsync, saveFavoriteIdsAsync } from '../services/storage';

/**
 * Favoritos ficam só no aparelho de cada pessoa (não vão para o banco), assim
 * um cliente não altera nada que outros veem.
 */
export function useFavorites(properties: Property[]) {
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const hydratedRef = useRef(false);

  useEffect(() => {
    loadFavoriteIdsAsync().then((saved) => {
      hydratedRef.current = true;
      setFavoriteIds((prev) => Array.from(new Set([...saved, ...prev])));
    });
  }, []);

  useEffect(() => {
    if (!hydratedRef.current) return;
    saveFavoriteIdsAsync(favoriteIds);
  }, [favoriteIds]);

  const toggleFavorite = useCallback((id: string) => {
    setFavoriteIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }, []);

  const propertiesWithFavorites = useMemo(() => {
    const ids = new Set(favoriteIds);
    return properties.map((p) => ({ ...p, isFavorite: ids.has(p.id) }));
  }, [properties, favoriteIds]);

  const favoriteProperties = useMemo(
    () => propertiesWithFavorites.filter((p) => p.isFavorite),
    [propertiesWithFavorites]
  );

  return {
    propertiesWithFavorites,
    favoriteProperties,
    toggleFavorite,
  };
}

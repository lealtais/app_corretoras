import React, { useState, useEffect, useCallback } from 'react';
import { StyleSheet, View, StatusBar, Alert } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { Property, AdminUser, AdminSession, UserRole } from './src/types/property';
import {
  loadAdminSession,
  saveAdminSession,
  clearAdminSession,
} from './src/services/storage';
import { adminLogout, adminMe, SessionExpiredError } from './src/services/supabase';
import {
  useProperties,
  useFavorites,
  usePropertyFilters,
} from './src/hooks';
import { BottomNav, TabType } from './src/components/BottomNav';
import { HomeScreen } from './src/screens/HomeScreen';
import { FavoritesScreen } from './src/screens/FavoritesScreen';
import { AdminScreen } from './src/screens/AdminScreen';
import { PropertyDetailModal } from './src/screens/PropertyDetailModal';
import { PropertyFormModal } from './src/screens/PropertyFormModal';
import { AdvancedSearchModal } from './src/screens/AdvancedSearchModal';
import { SplashScreen } from './src/screens/SplashScreen';

// Visitantes veem e favoritam imóveis. Cadastrar, editar, excluir e ler as
// anotações internas (e o contato do proprietário) exige login de administrador,
// e o banco confere o token da sessão em cada uma dessas operações.
export default function App() {
  const [session, setSession] = useState<AdminSession | null>(null);
  const [isSplashVisible, setIsSplashVisible] = useState(true);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [propertyToEdit, setPropertyToEdit] = useState<Property | null>(null);
  const [selectedProperty, setSelectedProperty] = useState<Property | null>(null);

  useEffect(() => {
    loadAdminSession().then(async (stored) => {
      if (!stored) return;
      try {
        const admin = await adminMe(stored.token);
        const fresh = { token: stored.token, admin };
        setSession(fresh);
        saveAdminSession(fresh);
      } catch (err) {
        if (err instanceof SessionExpiredError) {
          clearAdminSession();
        } else {
          // Sem conexão: mantém a sessão; o banco valida quando houver rede.
          setSession(stored);
        }
      }
    });
  }, []);

  const endSession = useCallback(() => {
    setSession(null);
    setIsFormOpen(false);
    setPropertyToEdit(null);
    // O imóvel aberto pode conter observações carregadas como administrador.
    setSelectedProperty(null);
    clearAdminSession();
  }, []);

  const handleAdminLogin = (newSession: AdminSession) => {
    setSession(newSession);
    saveAdminSession(newSession);
  };

  const handleUpdateAdmin = (admin: AdminUser) => {
    if (!session) return;
    const next = { ...session, admin };
    setSession(next);
    saveAdminSession(next);
  };

  const handleAdminLogout = () => {
    if (session) adminLogout(session.token).catch(() => {});
    endSession();
  };

  const handleSessionExpired = useCallback(() => {
    endSession();
    Alert.alert('Sessão expirada', 'Entre novamente na área do administrador.');
  }, [endSession]);

  const isAdmin = !!session;
  const role: UserRole = isAdmin ? 'admin' : 'client';

  const { properties, saveProperty, deleteProperty } = useProperties(
    session?.token ?? null,
    handleSessionExpired
  );
  const { propertiesWithFavorites, favoriteProperties, toggleFavorite } =
    useFavorites(properties);
  const {
    filteredProperties,
    searchQuery,
    setSearchQuery,
    activeFilter,
    setActiveFilter,
    hasActiveAdvancedFilter,
    clearFilter,
  } = usePropertyFilters(propertiesWithFavorites, role);

  const [currentTab, setCurrentTab] = useState<TabType>('home');
  const [isAdvancedSearchOpen, setIsAdvancedSearchOpen] = useState(false);

  const handleToggleFavorite = (id: string) => {
    toggleFavorite(id);
    if (selectedProperty && selectedProperty.id === id) {
      setSelectedProperty({
        ...selectedProperty,
        isFavorite: !selectedProperty.isFavorite,
      });
    }
  };

  const handleSaveProperty = (saved: Property) => {
    saveProperty(saved);
    if (selectedProperty && selectedProperty.id === saved.id) {
      setSelectedProperty(saved);
    }
  };

  const handleDeleteProperty = (id: string) => {
    deleteProperty(id);
    if (selectedProperty && selectedProperty.id === id) {
      setSelectedProperty(null);
    }
  };

  const handleOpenEdit = (property: Property) => {
    if (!isAdmin) return;
    setPropertyToEdit(property);
    setIsFormOpen(true);
  };

  const handleOpenAdd = () => {
    if (!isAdmin) return;
    setPropertyToEdit(null);
    setIsFormOpen(true);
  };

  return (
    <SafeAreaProvider>
      {isSplashVisible && (
        <SplashScreen onFinish={() => setIsSplashVisible(false)} />
      )}
      <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
        <StatusBar barStyle="dark-content" />

        <View style={styles.container}>
          {currentTab === 'home' && (
            <HomeScreen
              properties={filteredProperties}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              activeFilter={activeFilter}
              onUpdateFilter={setActiveFilter}
              onSelectProperty={(prop) => setSelectedProperty(prop)}
              onToggleFavorite={handleToggleFavorite}
              onOpenAdvancedSearch={() => setIsAdvancedSearchOpen(true)}
              hasActiveAdvancedFilter={hasActiveAdvancedFilter}
              onClearFilter={clearFilter}
            />
          )}

          {currentTab === 'favorites' && (
            <FavoritesScreen
              properties={favoriteProperties}
              onSelectProperty={(prop) => setSelectedProperty(prop)}
              onToggleFavorite={handleToggleFavorite}
              onPressHome={() => setCurrentTab('home')}
            />
          )}

          {currentTab === 'admin' && (
            <AdminScreen
              session={session}
              onLogin={handleAdminLogin}
              onUpdateAdmin={handleUpdateAdmin}
              onLogout={handleAdminLogout}
              onSessionExpired={handleSessionExpired}
            />
          )}
        </View>

        <BottomNav
          currentTab={currentTab}
          onSelectTab={(tab) => setCurrentTab(tab)}
          onPressAdd={handleOpenAdd}
          isAdmin={isAdmin}
        />

        <PropertyDetailModal
          visible={!!selectedProperty}
          property={selectedProperty}
          isAdmin={isAdmin}
          onClose={() => setSelectedProperty(null)}
          onEdit={handleOpenEdit}
          onToggleFavorite={handleToggleFavorite}
        />

        {isAdmin && (
          <PropertyFormModal
            visible={isFormOpen}
            propertyToEdit={propertyToEdit}
            onClose={() => {
              setIsFormOpen(false);
              setPropertyToEdit(null);
            }}
            onSave={handleSaveProperty}
            onDelete={handleDeleteProperty}
          />
        )}

        <AdvancedSearchModal
          visible={isAdvancedSearchOpen}
          currentFilter={activeFilter}
          isAdmin={isAdmin}
          onClose={() => setIsAdvancedSearchOpen(false)}
          onApply={(filter) => setActiveFilter(filter)}
          onReset={clearFilter}
        />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
});

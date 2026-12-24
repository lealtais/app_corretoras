import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AdminUser, AdminSession } from '../types/property';
import {
  adminLogin,
  listAdmins,
  createAdmin,
  deleteAdmin,
  updateOwnAccount,
  SessionExpiredError,
} from '../services/supabase';

interface AdminScreenProps {
  session: AdminSession | null;
  onLogin: (session: AdminSession) => void;
  onUpdateAdmin: (admin: AdminUser) => void;
  onLogout: () => void;
  onSessionExpired: () => void;
}

const errorText = (err: unknown, fallback: string) =>
  err instanceof Error && err.message ? err.message : fallback;

// ---------------------------------------------------------------------------
// Login
// ---------------------------------------------------------------------------

const AdminLogin: React.FC<{ onLogin: (session: AdminSession) => void }> = ({ onLogin }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async () => {
    setError('');
    if (!username.trim() || !password) {
      setError('Preencha usuário e senha.');
      return;
    }
    setIsLoading(true);
    try {
      const newSession = await adminLogin(username, password);
      setPassword('');
      onLogin(newSession);
    } catch (err) {
      setError(errorText(err, 'Erro ao entrar.'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.loginContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.loginCard}>
          <View style={styles.loginIcon}>
            <Ionicons name="shield-checkmark" size={28} color="#111827" />
          </View>
          <Text style={styles.pageTitle}>Área do administrador</Text>

          <Text style={styles.fieldLabel}>Usuário</Text>
          <TextInput
            style={styles.input}
            value={username}
            onChangeText={setUsername}
            placeholder="Usuário"
            placeholderTextColor="#94A3B8"
            autoCapitalize="none"
            autoCorrect={false}
          />

          <Text style={styles.fieldLabel}>Senha</Text>
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            placeholder="Senha"
            placeholderTextColor="#94A3B8"
            secureTextEntry
            onSubmitEditing={handleSubmit}
          />

          {error !== '' && <Text style={styles.errorText}>{error}</Text>}

          <TouchableOpacity
            style={[styles.primaryBtn, isLoading && styles.btnDisabled]}
            onPress={handleSubmit}
            disabled={isLoading}
            activeOpacity={0.85}
          >
            <Text style={styles.primaryBtnText}>{isLoading ? 'Entrando...' : 'Entrar'}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

// ---------------------------------------------------------------------------
// Painel (administrador logado)
// ---------------------------------------------------------------------------

const AdminPanel: React.FC<{
  session: AdminSession;
  onUpdateAdmin: (admin: AdminUser) => void;
  onLogout: () => void;
  onSessionExpired: () => void;
}> = ({ session, onUpdateAdmin, onLogout, onSessionExpired }) => {
  const { token, admin } = session;

  // Sessão expirada → volta para o login; outros erros → mensagem na tela.
  const describeError = (err: unknown, fallback: string): string | null => {
    if (err instanceof SessionExpiredError) {
      onSessionExpired();
      return null;
    }
    return errorText(err, fallback);
  };

  // Minha conta
  const [username, setUsername] = useState(admin.username);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [accountMsg, setAccountMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [isSavingAccount, setIsSavingAccount] = useState(false);

  // Lista de administradores
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [listError, setListError] = useState('');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  // Novo administrador
  const [newUsername, setNewUsername] = useState('');
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [createMsg, setCreateMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const refreshAdmins = useCallback(() => {
    return listAdmins(token)
      .then((list) => {
        setAdmins(list);
        setListError('');
      })
      .catch((err) => {
        if (err instanceof SessionExpiredError) {
          onSessionExpired();
          return;
        }
        setListError(errorText(err, 'Erro ao carregar administradores.'));
      })
      .finally(() => setIsLoadingList(false));
  }, [token, onSessionExpired]);

  useEffect(() => {
    refreshAdmins();
  }, [refreshAdmins]);

  const handleSaveAccount = async () => {
    setAccountMsg(null);
    if (!username.trim()) {
      setAccountMsg({ ok: false, text: 'O usuário não pode ficar vazio.' });
      return;
    }
    if (!currentPassword) {
      setAccountMsg({ ok: false, text: 'Informe sua senha atual para confirmar.' });
      return;
    }
    if (newPassword && newPassword.length < 8) {
      setAccountMsg({ ok: false, text: 'A nova senha precisa ter pelo menos 8 caracteres.' });
      return;
    }
    setIsSavingAccount(true);
    try {
      // O banco confere a senha atual antes de alterar qualquer coisa.
      const updated = await updateOwnAccount(
        token,
        currentPassword,
        username,
        newPassword || undefined
      );
      onUpdateAdmin(updated);
      setUsername(updated.username);
      setCurrentPassword('');
      setNewPassword('');
      setAccountMsg({ ok: true, text: 'Dados atualizados.' });
      refreshAdmins();
    } catch (err) {
      const msg = describeError(err, 'Erro ao salvar.');
      if (msg) setAccountMsg({ ok: false, text: msg });
    } finally {
      setIsSavingAccount(false);
    }
  };

  const handleCreate = async () => {
    setCreateMsg(null);
    if (!newUsername.trim() || !newAdminPassword) {
      setCreateMsg({ ok: false, text: 'Preencha usuário e senha.' });
      return;
    }
    if (newAdminPassword.length < 8) {
      setCreateMsg({ ok: false, text: 'A senha precisa ter pelo menos 8 caracteres.' });
      return;
    }
    setIsCreating(true);
    try {
      const created = await createAdmin(token, newUsername, newAdminPassword);
      setNewUsername('');
      setNewAdminPassword('');
      setCreateMsg({ ok: true, text: `Administrador "${created.username}" criado.` });
      refreshAdmins();
    } catch (err) {
      const msg = describeError(err, 'Erro ao criar.');
      if (msg) setCreateMsg({ ok: false, text: msg });
    } finally {
      setIsCreating(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (pendingDeleteId !== id) {
      setPendingDeleteId(id);
      return;
    }
    setPendingDeleteId(null);
    try {
      await deleteAdmin(token, id);
      refreshAdmins();
    } catch (err) {
      const msg = describeError(err, 'Erro ao excluir.');
      if (msg) setListError(msg);
    }
  };

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.topHeaderRow}>
          <View>
            <Text style={styles.pageTitle}>Administrador</Text>
            <Text style={styles.subtitle}>Conectado como {admin.username}</Text>
          </View>
          <TouchableOpacity onPress={onLogout} activeOpacity={0.7}>
            <Text style={styles.logoutText}>Sair</Text>
          </TouchableOpacity>
        </View>

        {/* Minha conta */}
        <Text style={styles.sectionHeading}>Alterar usuário e senha</Text>
        <View style={styles.card}>
          <Text style={styles.fieldLabel}>Usuário</Text>
          <TextInput
            style={styles.input}
            value={username}
            onChangeText={setUsername}
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Text style={styles.fieldLabel}>Nova senha (deixe em branco para manter)</Text>
          <TextInput
            style={styles.input}
            value={newPassword}
            onChangeText={setNewPassword}
            secureTextEntry
            placeholder="Nova senha (mínimo 8 caracteres)"
            placeholderTextColor="#94A3B8"
          />
          <Text style={styles.fieldLabel}>Senha atual</Text>
          <TextInput
            style={styles.input}
            value={currentPassword}
            onChangeText={setCurrentPassword}
            secureTextEntry
            placeholder="Confirme com a senha atual"
            placeholderTextColor="#94A3B8"
          />
          {accountMsg && (
            <Text style={accountMsg.ok ? styles.successText : styles.errorText}>
              {accountMsg.text}
            </Text>
          )}
          <TouchableOpacity
            style={[styles.primaryBtn, isSavingAccount && styles.btnDisabled]}
            onPress={handleSaveAccount}
            disabled={isSavingAccount}
            activeOpacity={0.85}
          >
            <Text style={styles.primaryBtnText}>
              {isSavingAccount ? 'Salvando...' : 'Salvar'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Lista */}
        <Text style={styles.sectionHeading}>Administradores</Text>
        <View style={styles.card}>
          {isLoadingList ? (
            <ActivityIndicator color="#111827" style={{ paddingVertical: 12 }} />
          ) : (
            admins.map((item, index) => {
              const isSelf = item.id === admin.id;
              const isPending = pendingDeleteId === item.id;
              return (
                <View key={item.id}>
                  {index > 0 && <View style={styles.rowDivider} />}
                  <View style={styles.rowItem}>
                    <Ionicons name="person-circle-outline" size={24} color="#5B6384" />
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {item.username}
                      {isSelf ? '  (você)' : ''}
                    </Text>
                    {!isSelf && (
                      <TouchableOpacity
                        onPress={() => handleDelete(item.id)}
                        style={[styles.deleteBtn, isPending && styles.deleteBtnConfirm]}
                        activeOpacity={0.7}
                      >
                        {isPending ? (
                          <Text style={styles.deleteConfirmText}>Confirmar</Text>
                        ) : (
                          <Ionicons name="trash-outline" size={18} color="#DC2626" />
                        )}
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              );
            })
          )}
          {listError !== '' && <Text style={styles.errorText}>{listError}</Text>}
        </View>

        {/* Criar */}
        <Text style={styles.sectionHeading}>Novo administrador</Text>
        <View style={styles.card}>
          <Text style={styles.fieldLabel}>Usuário</Text>
          <TextInput
            style={styles.input}
            value={newUsername}
            onChangeText={setNewUsername}
            placeholder="Usuário"
            placeholderTextColor="#94A3B8"
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Text style={styles.fieldLabel}>Senha</Text>
          <TextInput
            style={styles.input}
            value={newAdminPassword}
            onChangeText={setNewAdminPassword}
            placeholder="Senha (mínimo 8 caracteres)"
            placeholderTextColor="#94A3B8"
            secureTextEntry
          />
          {createMsg && (
            <Text style={createMsg.ok ? styles.successText : styles.errorText}>
              {createMsg.text}
            </Text>
          )}
          <TouchableOpacity
            style={[styles.primaryBtn, isCreating && styles.btnDisabled]}
            onPress={handleCreate}
            disabled={isCreating}
            activeOpacity={0.85}
          >
            <Text style={styles.primaryBtnText}>{isCreating ? 'Criando...' : 'Criar'}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
};

export const AdminScreen: React.FC<AdminScreenProps> = ({
  session,
  onLogin,
  onUpdateAdmin,
  onLogout,
  onSessionExpired,
}) => {
  if (!session) return <AdminLogin onLogin={onLogin} />;
  return (
    <AdminPanel
      session={session}
      onUpdateAdmin={onUpdateAdmin}
      onLogout={onLogout}
      onSessionExpired={onSessionExpired}
    />
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F8F9FB',
  },
  loginContent: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingBottom: 110,
  },
  loginCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.05,
    shadowRadius: 16,
    elevation: 2,
  },
  loginIcon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: '#F3F4F8',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 110,
  },
  topHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  pageTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#111827',
    letterSpacing: -0.3,
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 13,
    color: '#6B7280',
  },
  logoutText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#DC2626',
  },
  sectionHeading: {
    fontSize: 17,
    fontWeight: '700',
    color: '#111827',
    marginBottom: 10,
    marginTop: 4,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 16,
    marginBottom: 18,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.04,
    shadowRadius: 16,
    elevation: 2,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#374151',
    marginBottom: 6,
    marginTop: 10,
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    color: '#111827',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  primaryBtn: {
    backgroundColor: '#111827',
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 16,
  },
  btnDisabled: {
    opacity: 0.6,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  errorText: {
    color: '#DC2626',
    fontSize: 13,
    fontWeight: '600',
    marginTop: 10,
  },
  successText: {
    color: '#16A34A',
    fontSize: 13,
    fontWeight: '600',
    marginTop: 10,
  },
  rowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    gap: 12,
  },
  rowTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: '#111827',
  },
  rowDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
  },
  deleteBtn: {
    minWidth: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  deleteBtnConfirm: {
    backgroundColor: '#DC2626',
  },
  deleteConfirmText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
});

import React, { useState } from 'react';
import { Flame, KeyRound, Lock, Mail, ShieldCheck, LogOut, Clock } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';

export function LoginView() {
  const { firebaseUser, profile, effectiveRole, loginWithGoogle, loginWithEmail, sendResetPassword, logout } = useAuth();
  const [mode, setMode] = useState<'login' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (firebaseUser && effectiveRole === 'PENDING') {
    return (
      <div className="min-h-screen bg-[#F3F5F8] flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-white border border-[#E2E8F0] rounded-xl p-8">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-lg bg-[#10243A] flex items-center justify-center text-[#F47721]">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-[#10243A]">Acesso aguardando liberação</h1>
              <p className="text-xs text-[#64748B]">REIS GÁS PRO · Vista Alegre Gás</p>
            </div>
          </div>

          <div className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-sm text-[#334155] space-y-2 mb-6">
            <p>
              Sua conta (<span className="font-medium text-[#10243A]">{profile?.email || firebaseUser.email}</span>) foi autenticada com sucesso, mas ainda não possui um perfil operacional ativo.
            </p>
            <p className="text-xs text-[#64748B]">
              Por segurança (controle RBAC), novos usuários não podem atribuir permissões administrativas por conta própria. Solicite ao Proprietário da unidade que ative seu usuário na aba Funcionários.
            </p>
          </div>

          <button
            type="button"
            onClick={() => logout()}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#10243A] text-white text-sm font-medium rounded-lg hover:bg-[#173352] transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Encerrar sessão
          </button>
        </div>
      </div>
    );
  }

  const handleGoogleLogin = async () => {
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao autenticar com o Google.');
    } finally {
      setLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        await loginWithEmail(email, password);
      } else {
        await sendResetPassword(email);
        setNotice('E-mail de recuperação enviado, caso a conta esteja cadastrada no provedor.');
        setMode('login');
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed') {
        setError(
          'O login por E-mail e Senha ainda não foi ativado no console de autenticação do projeto. Utilize "Entrar com Google" ou habilite o provedor E-mail/Senha no Firebase Console.',
        );
      } else if (code === 'auth/invalid-credential' || code === 'auth/user-not-found' || code === 'auth/wrong-password') {
        setError('E-mail ou senha inválidos.');
      } else {
        setError(err instanceof Error ? err.message : 'Não foi possível concluir a autenticação.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#10243A] grid lg:grid-cols-12">
      {/* Lado institucional */}
      <div className="lg:col-span-6 flex flex-col justify-between p-8 lg:p-14 text-white">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#F47721] flex items-center justify-center text-white">
            <Flame className="w-6 h-6" />
          </div>
          <div>
            <span className="text-xl font-bold tracking-tight">REIS GÁS PRO</span>
            <p className="text-xs text-slate-300">Unidade Vista Alegre Gás</p>
          </div>
        </div>

        <div className="my-12 max-w-lg">
          <p className="text-xs font-medium tracking-wide text-[#F47721] mb-3">
            ERP CORPORATIVO PARA DEPÓSITOS DE GLP
          </p>
          <h1 className="text-3xl lg:text-4xl font-bold leading-tight text-balance mb-5">
            Controle operacional completo de botijões, PDV, entregas e financeiro.
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed mb-8">
            Plataforma desenvolvida para operação real de revendas e depósitos de GLP com transações atômicas, rastreabilidade de vasilhames, central de despacho e trilha de auditoria imutável.
          </p>
          <div className="grid grid-cols-2 gap-4 pt-6 border-t border-white/10 text-xs text-slate-300">
            <div>
              <p className="font-semibold text-white mb-1">Controle de Vasilhames</p>
              <p>Cheios, vazios, manutenção, comodato e terceiros com histórico.</p>
            </div>
            <div>
              <p className="font-semibold text-white mb-1">Segurança RBAC</p>
              <p>Perfis isolados por função com validação em banco de dados.</p>
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-400">
          REIS GÁS PRO — Desenvolvido por REISVIDA / NovaForge Studio
        </p>
      </div>

      {/* Formulário */}
      <div className="lg:col-span-6 bg-[#F3F5F8] flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-md bg-white border border-[#E2E8F0] rounded-xl p-8">
          <div className="mb-6">
            <h2 className="text-xl font-bold text-[#10243A]">
              {mode === 'login' ? 'Acessar o Sistema' : 'Recuperar Senha'}
            </h2>
            <p className="text-sm text-[#64748B] mt-1">
              {mode === 'login'
                ? 'Autentique-se com sua conta autorizada para acessar a unidade.'
                : 'Informe seu e-mail para receber o link de redefinição.'}
            </p>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-[#DC3545]/10 border border-[#DC3545]/25 text-xs text-[#DC3545]">
              {error}
            </div>
          )}

          {notice && (
            <div className="mb-4 p-3 rounded-lg bg-[#16A36A]/10 border border-[#16A36A]/25 text-xs text-[#16A36A]">
              {notice}
            </div>
          )}

          <button
            type="button"
            disabled={loading}
            onClick={handleGoogleLogin}
            className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 bg-[#1769AA] hover:bg-[#13558A] text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            Entrar com Google
          </button>

          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-[#E2E8F0]" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="px-3 bg-white text-[#64748B]">ou com e-mail e senha</span>
            </div>
          </div>

          <form onSubmit={handleEmailSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1.5">E-mail corporativo</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="operador@vistalegregas.com.br"
                  className="w-full pl-9 pr-3 py-2 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#1769AA]"
                />
              </div>
            </div>

            {mode === 'login' && (
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1.5">Senha</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Sua senha de acesso"
                    className="w-full pl-9 pr-3 py-2 text-sm border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#1769AA]"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-[#10243A] hover:bg-[#193554] text-white text-sm font-medium rounded-lg transition-colors disabled:opacity-60 cursor-pointer"
            >
              <KeyRound className="w-4 h-4" />
              {mode === 'login' ? 'Entrar com E-mail' : 'Enviar link de recuperação'}
            </button>
          </form>

          <div className="mt-5 flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={() => {
                setMode(mode === 'login' ? 'reset' : 'login');
                setError(null);
              }}
              className="text-[#1769AA] hover:underline cursor-pointer"
            >
              {mode === 'login' ? 'Esqueci minha senha' : 'Voltar para o login'}
            </button>
            <span className="text-[#64748B]">Fuso: America/Sao_Paulo</span>
          </div>
        </div>
      </div>
    </div>
  );
}

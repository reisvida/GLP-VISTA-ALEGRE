import React, { useState } from 'react';
import { Activity, Database, FileDown, FileSpreadsheet, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import { DEFAULT_CARD_MACHINE_FEE, formatDateTimeBR } from '../lib/formatters';
import { exportFullDatabaseJSON, exportFullDatabaseXLS } from '../lib/pdfExport';
import { canManageUsers, ROLE_LABELS } from '../lib/permissions';
import {
  updateBranchConfig,
  updateStaffMember,
} from '../services/erpTransactions';
import { UserRole } from '../types/erp';

export function StaffView() {
  const { profile, effectiveRole } = useAuth();
  const { staff } = useErpData();
  const isOwner = canManageUsers(effectiveRole);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busyUid, setBusyUid] = useState<string | null>(null);

  const handleRoleChange = async (targetUid: string, role: UserRole, active: boolean) => {
    if (!profile) return;
    setBusyUid(targetUid);
    setFeedback(null);
    try {
      await updateStaffMember(
        { uid: profile.uid, name: profile.name, role: profile.role },
        targetUid,
        { role, active },
        `Alteração administrativa de perfil para ${role} (${active ? 'Ativo' : 'Desativado'})`,
      );
      setFeedback('Permissões do funcionário atualizadas e gravadas na auditoria.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erro ao atualizar funcionário.');
    } finally {
      setBusyUid(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-[#10243A]">Funcionários e Controle de Acesso (RBAC)</h2>
        <p className="text-sm text-[#64748B]">
          Novos usuários autenticados iniciam como Pendente. Apenas o Proprietário pode atribuir perfis ou desativar acessos.
        </p>
      </div>

      {feedback && (
        <div className="p-3 bg-[#1769AA]/10 border border-[#1769AA]/25 rounded-lg text-xs text-[#10243A] font-medium">
          {feedback}
        </div>
      )}

      <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
              <tr>
                <th className="text-left px-4 py-3 font-medium">Colaborador</th>
                <th className="text-left px-4 py-3 font-medium">E-mail</th>
                <th className="text-left px-4 py-3 font-medium">Perfil RBAC</th>
                <th className="text-left px-4 py-3 font-medium">Status</th>
                <th className="text-left px-4 py-3 font-medium">Última Atividade</th>
                {isOwner && <th className="text-right px-4 py-3 font-medium">Ação</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {staff.map((u) => (
                <tr key={u.uid} className="hover:bg-[#F8FAFC]">
                  <td className="px-4 py-3 font-semibold text-[#10243A]">{u.name}</td>
                  <td className="px-4 py-3 text-[#475569]">{u.email}</td>
                  <td className="px-4 py-3">
                    {isOwner && u.uid !== profile?.uid ? (
                      <select
                        disabled={busyUid === u.uid}
                        value={u.role}
                        onChange={(e) => handleRoleChange(u.uid, e.target.value as UserRole, e.target.value !== 'PENDING')}
                        className="px-2.5 py-1 border border-[#CBD5E1] rounded-md bg-white text-xs"
                      >
                        {(['OWNER', 'MANAGER', 'CASHIER', 'STOCK', 'SALESPERSON', 'DRIVER', 'PENDING'] as UserRole[]).map(
                          (r) => (
                            <option key={r} value={r}>
                              {ROLE_LABELS[r]} ({r})
                            </option>
                          ),
                        )}
                      </select>
                    ) : (
                      <span className="font-medium text-[#10243A]">
                        {ROLE_LABELS[u.role]} ({u.role})
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {u.active ? (
                      <span className="text-[#16A36A] font-medium">Ativo</span>
                    ) : (
                      <span className="text-[#DC3545] font-medium">Desativado / Pendente</span>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono-tabular text-[#64748B]">
                    {u.lastActivityAt ? formatDateTimeBR(u.lastActivityAt) : '—'}
                  </td>
                  {isOwner && (
                    <td className="px-4 py-3 text-right">
                      {u.uid !== profile?.uid && (
                        <button
                          type="button"
                          disabled={busyUid === u.uid}
                          onClick={() =>
                            handleRoleChange(u.uid, u.role === 'PENDING' ? 'SALESPERSON' : u.role, !u.active)
                          }
                          className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
                            u.active
                              ? 'text-[#DC3545] hover:bg-[#DC3545]/10'
                              : 'text-[#16A36A] hover:bg-[#16A36A]/10'
                          }`}
                        >
                          {u.active ? 'Desativar' : 'Ativar'}
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function AuditView() {
  const { auditLogs } = useErpData();
  const [filterOp, setFilterOp] = useState('');

  const filtered = auditLogs.filter(
    (l) =>
      !filterOp ||
      l.operation.toLowerCase().includes(filterOp.toLowerCase()) ||
      l.userName.toLowerCase().includes(filterOp.toLowerCase()) ||
      l.reason.toLowerCase().includes(filterOp.toLowerCase()),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#10243A]">Trilha de Auditoria Imutável</h2>
          <p className="text-sm text-[#64748B]">
            Registros append-only protegidos no banco de dados. Nenhum perfil pode alterar ou excluir logs.
          </p>
        </div>
        <input
          type="text"
          value={filterOp}
          onChange={(e) => setFilterOp(e.target.value)}
          placeholder="Filtrar por operação, usuário ou motivo..."
          className="px-3 py-2 text-xs bg-white border border-[#E2E8F0] rounded-lg w-full sm:w-72"
        />
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
              <tr>
                <th className="text-left px-4 py-3 font-medium">Data/Hora</th>
                <th className="text-left px-4 py-3 font-medium">Usuário · Perfil</th>
                <th className="text-left px-4 py-3 font-medium">Operação · Tabela</th>
                <th className="text-left px-4 py-3 font-medium">Antes / Depois</th>
                <th className="text-left px-4 py-3 font-medium">Motivo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-[#64748B]">
                    <Activity className="w-5 h-5 mx-auto mb-2 text-[#94A3B8]" />
                    Nenhum evento de auditoria encontrado.
                  </td>
                </tr>
              ) : (
                filtered.map((log) => (
                  <tr key={log.id} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3 font-mono-tabular text-[#475569] whitespace-nowrap">
                      {formatDateTimeBR(log.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-semibold text-[#10243A]">{log.userName}</span>
                      <span className="block text-[11px] text-[#64748B]">{log.userRole}</span>
                    </td>
                    <td className="px-4 py-3 font-mono-tabular text-[#1769AA]">
                      {log.operation}
                      <span className="block text-[11px] text-[#64748B]">{log.tableName}</span>
                    </td>
                    <td className="px-4 py-3 text-[#334155] max-w-xs">
                      {log.beforeSummary && <span className="block text-[#DC3545]">Antes: {log.beforeSummary}</span>}
                      {log.afterSummary && <span className="block text-[#16A36A]">Depois: {log.afterSummary}</span>}
                    </td>
                    <td className="px-4 py-3 text-[#334155]">{log.reason}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function SettingsView() {
  const { profile, branch } = useAuth();
  const {
    products,
    customers,
    sales,
    deliveries,
    stockMovements,
    cashRegisters,
    cashMovements,
    financialEntries,
    purchases,
    suppliers,
    fleetVehicles,
    fleetLogs,
    dailySheets,
    auditLogs,
  } = useErpData();
  const [branchName, setBranchName] = useState(branch?.branchName || 'Vista Alegre Gás');
  const [phone, setPhone] = useState(branch?.phone || '');
  const [city, setCity] = useState(branch?.city || '');
  const [defaultCardFee, setDefaultCardFee] = useState(
    String(branch?.defaultCardFee ?? DEFAULT_CARD_MACHINE_FEE),
  );
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleSaveUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setBusy(true);
    setFeedback(null);
    try {
      await updateBranchConfig(
        { uid: profile.uid, name: profile.name, role: profile.role },
        { branchName, phone, city, defaultCardFee: Math.max(0, Number(defaultCardFee) || 0) },
        'Atualização de dados operacionais e taxa de cartão da unidade',
      );
      setFeedback('Dados da unidade e taxa padrão do cartão atualizados.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erro ao atualizar unidade.');
    } finally {
      setBusy(false);
    }
  };

  const backupPayload = {
    products,
    customers,
    sales,
    deliveries,
    stockMovements,
    cashRegisters,
    cashMovements,
    financialEntries,
    purchases,
    suppliers,
    fleetVehicles,
    fleetLogs,
    dailySheets,
    auditLogs,
  };

  const handleDownloadSpreadsheet = () => {
    exportFullDatabaseXLS(backupPayload);
    setFeedback('Planilha completa (.xls) baixada com todas as abas do depósito.');
  };

  const handleDownloadJson = () => {
    exportFullDatabaseJSON(backupPayload);
    setFeedback('Backup completo (.json) baixado com sucesso.');
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="text-xl font-bold text-[#10243A]">Configurações da Unidade e Backup</h2>
        <p className="text-sm text-[#64748B]">
          Parâmetros da unidade única Vista Alegre Gás, fuso horário America/Sao_Paulo e exportação de backup em planilha.
        </p>
      </div>

      {feedback && (
        <div className="p-3 bg-[#1769AA]/10 border border-[#1769AA]/25 rounded-lg text-xs text-[#10243A] font-medium">
          {feedback}
        </div>
      )}

      <form onSubmit={handleSaveUnit} className="bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-4 text-xs">
        <div className="flex items-center gap-2 pb-3 border-b border-[#E2E8F0]">
          <ShieldCheck className="w-5 h-5 text-[#1769AA]" />
          <h3 className="text-sm font-bold text-[#10243A]">Unidade Operacional</h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-medium text-[#334155] mb-1">Nome da Unidade</label>
            <input
              type="text"
              value={branchName}
              onChange={(e) => setBranchName(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-[#334155] mb-1">Telefone Comercial</label>
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-[#334155] mb-1">Cidade</label>
            <input
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
            />
          </div>
          <div>
            <label className="block font-medium text-[#334155] mb-1">
              Taxa Padrão Máquina de Cartão (R$)
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={defaultCardFee}
              onChange={(e) => setDefaultCardFee(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
            />
            <span className="text-[11px] text-[#64748B]">
              Descontada automaticamente apenas em vendas no Débito/Crédito.
            </span>
          </div>
          <div>
            <label className="block font-medium text-[#334155] mb-1">Moeda e Fuso</label>
            <p className="px-3 py-2 text-sm bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-[#475569]">
              BRL (R$) · America/Sao_Paulo · DD/MM/AAAA
            </p>
          </div>
        </div>
        <button
          type="submit"
          disabled={busy}
          className="px-4 py-2 text-xs font-medium bg-[#1769AA] text-white rounded-lg cursor-pointer"
        >
          Salvar Configurações
        </button>
      </form>

      <div className="bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-3">
        <div className="flex items-center gap-2">
          <Database className="w-5 h-5 text-[#16A36A]" />
          <h3 className="text-sm font-bold text-[#10243A]">Banco de Dados na Nuvem e Backup em Planilha</h3>
        </div>
        <p className="text-xs text-[#64748B]">
          Todos os produtos, clientes, vendas, estoque, entregas, caixa e lançamentos financeiros já são salvos automaticamente em tempo real no banco de dados Cloud Firestore (nada se perde ao fechar o navegador). Além disso, você pode baixar uma cópia completa em planilha Excel ou JSON a qualquer momento.
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-xs">
          <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-2.5">
            <p className="text-[#64748B]">Produtos</p>
            <p className="font-bold text-[#10243A] font-mono-tabular">{products.length}</p>
          </div>
          <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-2.5">
            <p className="text-[#64748B]">Clientes</p>
            <p className="font-bold text-[#10243A] font-mono-tabular">{customers.length}</p>
          </div>
          <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-2.5">
            <p className="text-[#64748B]">Vendas</p>
            <p className="font-bold text-[#10243A] font-mono-tabular">{sales.length}</p>
          </div>
          <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-2.5">
            <p className="text-[#64748B]">Mov. Estoque</p>
            <p className="font-bold text-[#10243A] font-mono-tabular">{stockMovements.length}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 pt-2">
          <button
            type="button"
            onClick={handleDownloadSpreadsheet}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#16A36A] text-white rounded-lg hover:bg-[#15803D] cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4" /> Baixar Planilha Completa (.xls)
          </button>
          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium border border-[#CBD5E1] text-[#10243A] bg-white rounded-lg hover:bg-[#F8FAFC] cursor-pointer"
          >
            <FileDown className="w-4 h-4" /> Baixar Backup Completo (.json)
          </button>
        </div>
      </div>
    </div>
  );
}

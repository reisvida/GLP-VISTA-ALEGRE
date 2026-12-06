import React, { useMemo, useState } from 'react';
import { ArrowDownCircle, ArrowUpCircle, Calculator, Lock, Unlock } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import { formatBRL, formatDateTimeBR } from '../lib/formatters';
import {
  closeCashRegisterTx,
  openCashRegisterTx,
  recordCashAdjustmentTx,
} from '../services/erpTransactions';

export function CashRegisterView() {
  const { profile } = useAuth();
  const { cashRegisters, cashMovements, activeRegister } = useErpData();

  const [openingVal, setOpeningVal] = useState('200');
  const [openNotes, setOpenNotes] = useState('');
  const [adjType, setAdjType] = useState<'SANGRIA' | 'REFORCO'>('SANGRIA');
  const [adjAmount, setAdjAmount] = useState('');
  const [adjDesc, setAdjDesc] = useState('');
  const [closeDeclared, setCloseDeclared] = useState('');
  const [closeNotes, setCloseNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const activeMovements = useMemo(
    () => (activeRegister ? cashMovements.filter((m) => m.registerId === activeRegister.id) : []),
    [cashMovements, activeRegister],
  );

  const handleOpen = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setBusy(true);
    setFeedback(null);
    try {
      await openCashRegisterTx(
        { uid: profile.uid, name: profile.name, role: profile.role },
        Number(openingVal),
        openNotes,
      );
      setOpenNotes('');
      setFeedback('Caixa aberto com sucesso.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erro ao abrir caixa.');
    } finally {
      setBusy(false);
    }
  };

  const handleAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !activeRegister) return;
    setBusy(true);
    setFeedback(null);
    try {
      await recordCashAdjustmentTx(
        { uid: profile.uid, name: profile.name, role: profile.role },
        activeRegister.id,
        adjType,
        Number(adjAmount),
        adjDesc,
      );
      setAdjAmount('');
      setAdjDesc('');
      setFeedback(`${adjType === 'SANGRIA' ? 'Sangria' : 'Reforço'} registrado com sucesso.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erro na movimentação.');
    } finally {
      setBusy(false);
    }
  };

  const handleClose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !activeRegister) return;
    setBusy(true);
    setFeedback(null);
    try {
      await closeCashRegisterTx(
        { uid: profile.uid, name: profile.name, role: profile.role },
        activeRegister.id,
        Number(closeDeclared),
        closeNotes,
      );
      setCloseDeclared('');
      setCloseNotes('');
      setFeedback('Caixa conferido e fechado.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erro ao fechar caixa.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-[#10243A]">Controle de Caixa</h2>
        <p className="text-sm text-[#64748B]">
          Abertura, sangrias, reforços, conferência de saldo em espécie e fechamento auditável. Caixas fechados ficam bloqueados.
        </p>
      </div>

      {feedback && (
        <div className="p-3 bg-[#1769AA]/10 border border-[#1769AA]/25 rounded-lg text-xs text-[#10243A] font-medium">
          {feedback}
        </div>
      )}

      {!activeRegister ? (
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-6 max-w-lg">
          <div className="flex items-center gap-2.5 mb-4">
            <Unlock className="w-5 h-5 text-[#1769AA]" />
            <h3 className="text-base font-bold text-[#10243A]">Abrir Novo Caixa</h3>
          </div>
          <form onSubmit={handleOpen} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">Saldo Inicial em Dinheiro (R$) *</label>
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={openingVal}
                onChange={(e) => setOpeningVal(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">Observações da Abertura</label>
              <input
                type="text"
                value={openNotes}
                onChange={(e) => setOpenNotes(e.target.value)}
                placeholder="Ex: Turno manhã · Fundo de troco conferido"
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2.5 text-xs font-medium bg-[#1769AA] text-white rounded-lg hover:bg-[#13558A] cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Abrindo...' : 'Abrir Caixa Operacional'}
            </button>
          </form>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Resumo Caixa Aberto */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
              <p className="text-xs text-[#64748B]">Saldo Inicial</p>
              <p className="text-xl font-bold font-mono-tabular text-[#10243A] mt-1">
                {formatBRL(activeRegister.openingBalance)}
              </p>
              <p className="text-[11px] text-[#64748B] mt-1">Operador: {activeRegister.operatorName}</p>
            </div>
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
              <p className="text-xs text-[#64748B]">Total Entradas (Todas formas)</p>
              <p className="text-xl font-bold font-mono-tabular text-[#16A36A] mt-1">
                {formatBRL(activeRegister.totalIn)}
              </p>
            </div>
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
              <p className="text-xs text-[#64748B]">Total Saídas / Sangrias / Estornos</p>
              <p className="text-xl font-bold font-mono-tabular text-[#DC3545] mt-1">
                {formatBRL(activeRegister.totalOut)}
              </p>
            </div>
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
              <p className="text-xs text-[#64748B]">Saldo Esperado em Gaveta (Dinheiro)</p>
              <p className="text-xl font-bold font-mono-tabular text-[#1769AA] mt-1">
                {formatBRL(activeRegister.expectedBalance)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Sangria / Reforço */}
            <form onSubmit={handleAdjustment} className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Calculator className="w-5 h-5 text-[#1769AA]" />
                <h3 className="text-sm font-bold text-[#10243A]">Sangria ou Reforço de Caixa</h3>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAdjType('SANGRIA')}
                  className={`flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-lg border cursor-pointer ${
                    adjType === 'SANGRIA'
                      ? 'border-[#DC3545] bg-[#DC3545]/10 text-[#DC3545]'
                      : 'border-[#E2E8F0] text-[#475569]'
                  }`}
                >
                  <ArrowUpCircle className="w-4 h-4" /> Sangria (Retirada)
                </button>
                <button
                  type="button"
                  onClick={() => setAdjType('REFORCO')}
                  className={`flex items-center justify-center gap-1.5 py-2 text-xs font-medium rounded-lg border cursor-pointer ${
                    adjType === 'REFORCO'
                      ? 'border-[#16A36A] bg-[#16A36A]/10 text-[#16A36A]'
                      : 'border-[#E2E8F0] text-[#475569]'
                  }`}
                >
                  <ArrowDownCircle className="w-4 h-4" /> Reforço (Suprimento)
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#334155] mb-1">Valor (R$) *</label>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={adjAmount}
                    onChange={(e) => setAdjAmount(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#334155] mb-1">Motivo *</label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    value={adjDesc}
                    onChange={(e) => setAdjDesc(e.target.value)}
                    placeholder="Ex: Depósito bancário"
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-medium bg-[#10243A] text-white rounded-lg cursor-pointer disabled:opacity-60"
              >
                Registrar Lançamento
              </button>
            </form>

            {/* Fechamento e Conferência */}
            <form onSubmit={handleClose} className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Lock className="w-5 h-5 text-[#F47721]" />
                <h3 className="text-sm font-bold text-[#10243A]">Fechamento e Conferência</h3>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#334155] mb-1">Valor Contado em Dinheiro *</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={closeDeclared}
                    onChange={(e) => setCloseDeclared(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#334155] mb-1">Diferença Prevista</label>
                  <p className="px-3 py-2 text-sm font-mono-tabular font-bold bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
                    {closeDeclared
                      ? formatBRL(Number(closeDeclared) - activeRegister.expectedBalance)
                      : '—'}
                  </p>
                </div>
              </div>
              <div>
                <label className="block text-xs text-[#334155] mb-1">Observações de Conferência</label>
                <input
                  type="text"
                  value={closeNotes}
                  onChange={(e) => setCloseNotes(e.target.value)}
                  placeholder="Conferido ao final do expediente"
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-medium bg-[#F47721] hover:bg-[#DC6616] text-white rounded-lg cursor-pointer disabled:opacity-60"
              >
                Conferir e Fechar Caixa
              </button>
            </form>
          </div>

          {/* Movimentações da Sessão Atual */}
          <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E2E8F0]">
              <h3 className="text-sm font-bold text-[#10243A]">Movimentações do Caixa Aberto</h3>
            </div>
            <table className="w-full text-xs">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                <tr>
                  <th className="text-left px-4 py-2.5 font-medium">Data/Hora</th>
                  <th className="text-left px-4 py-2.5 font-medium">Tipo</th>
                  <th className="text-left px-4 py-2.5 font-medium">Meio</th>
                  <th className="text-left px-4 py-2.5 font-medium">Descrição</th>
                  <th className="text-right px-4 py-2.5 font-medium">Valor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {activeMovements.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-[#64748B]">
                      Sem lançamentos nesta sessão de caixa ainda.
                    </td>
                  </tr>
                ) : (
                  activeMovements.map((m) => (
                    <tr key={m.id}>
                      <td className="px-4 py-2.5 font-mono-tabular text-[#475569]">{formatDateTimeBR(m.createdAt)}</td>
                      <td className="px-4 py-2.5 font-medium text-[#10243A]">{m.type}</td>
                      <td className="px-4 py-2.5 text-[#475569]">{m.paymentMethod}</td>
                      <td className="px-4 py-2.5 text-[#334155]">{m.description}</td>
                      <td className="px-4 py-2.5 text-right font-mono-tabular font-semibold">{formatBRL(m.amount)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Histórico de Caixas */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E2E8F0]">
          <h3 className="text-sm font-bold text-[#10243A]">Histórico de Sessões de Caixa</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
              <tr>
                <th className="text-left px-4 py-2.5 font-medium">Abertura</th>
                <th className="text-left px-4 py-2.5 font-medium">Operador</th>
                <th className="text-left px-4 py-2.5 font-medium">Status</th>
                <th className="text-right px-4 py-2.5 font-medium">Inicial</th>
                <th className="text-right px-4 py-2.5 font-medium">Esperado</th>
                <th className="text-right px-4 py-2.5 font-medium">Conferido</th>
                <th className="text-right px-4 py-2.5 font-medium">Diferença</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {cashRegisters.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-[#64748B]">
                    Nenhuma sessão de caixa registrada.
                  </td>
                </tr>
              ) : (
                cashRegisters.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5 font-mono-tabular">{formatDateTimeBR(r.openedAt)}</td>
                    <td className="px-4 py-2.5 text-[#10243A] font-medium">{r.operatorName}</td>
                    <td className="px-4 py-2.5">{r.status}</td>
                    <td className="px-4 py-2.5 text-right font-mono-tabular">{formatBRL(r.openingBalance)}</td>
                    <td className="px-4 py-2.5 text-right font-mono-tabular">{formatBRL(r.expectedBalance)}</td>
                    <td className="px-4 py-2.5 text-right font-mono-tabular">
                      {r.closingBalanceDeclared !== undefined ? formatBRL(r.closingBalanceDeclared) : '—'}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-mono-tabular font-semibold ${
                        (r.difference || 0) === 0 ? 'text-[#16A36A]' : 'text-[#DC3545]'
                      }`}
                    >
                      {r.difference !== undefined ? formatBRL(r.difference) : '—'}
                    </td>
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

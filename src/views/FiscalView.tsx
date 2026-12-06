import React, { useEffect, useState } from 'react';
import { AlertTriangle, FileText, Lock, ShieldAlert } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import { formatBRL, formatDateTimeBR } from '../lib/formatters';
import { canManageFiscal } from '../lib/permissions';
import { createFiscalRequestTx, updateBranchConfig } from '../services/erpTransactions';
import { BranchConfig, FiscalEnvironment, FiscalModel } from '../types/erp';

export function FiscalView() {
  const { profile, branch, effectiveRole } = useAuth();
  const { fiscalDocuments, sales } = useErpData();
  const canEdit = canManageFiscal(effectiveRole);

  const [tab, setTab] = useState<'DOCUMENTOS' | 'CONFIGURACAO'>('DOCUMENTOS');
  const [selectedSaleId, setSelectedSaleId] = useState('');
  const [model, setModel] = useState<FiscalModel>('65');
  const [environment, setEnvironment] = useState<FiscalEnvironment>('HOMOLOGACAO');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [cfg, setCfg] = useState({
    companyName: '',
    cnpj: '',
    stateRegistration: '',
    taxRegime: 'NAO_DEFINIDO' as BranchConfig['taxRegime'],
    cnae: '4784-9/00',
    address: '',
    city: 'Goiânia',
    uf: 'GO',
    fiscalProvider: '',
    fiscalEnvironment: 'HOMOLOGACAO' as FiscalEnvironment,
    fiscalValidated: false,
    defaultNcm: '2711.19.10',
    defaultCfop: '5656',
    defaultCest: '06.011.00',
    defaultCsosn: '500',
  });

  useEffect(() => {
    if (branch) {
      setCfg({
        companyName: branch.companyName || '',
        cnpj: branch.cnpj || '',
        stateRegistration: branch.stateRegistration || '',
        taxRegime: branch.taxRegime || 'NAO_DEFINIDO',
        cnae: branch.cnae || '4784-9/00',
        address: branch.address || '',
        city: branch.city || 'Goiânia',
        uf: branch.uf || 'GO',
        fiscalProvider: branch.fiscalProvider || '',
        fiscalEnvironment: branch.fiscalEnvironment || 'HOMOLOGACAO',
        fiscalValidated: Boolean(branch.fiscalValidated),
        defaultNcm: branch.defaultNcm || '2711.19.10',
        defaultCfop: branch.defaultCfop || '5656',
        defaultCest: branch.defaultCest || '06.011.00',
        defaultCsosn: branch.defaultCsosn || '500',
      });
      setEnvironment(branch.fiscalEnvironment || 'HOMOLOGACAO');
    }
  }, [branch]);

  const handleQueueFiscal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const sale = sales.find((s) => s.id === selectedSaleId);
    if (!sale) return;
    setBusy(true);
    setFeedback(null);
    try {
      await createFiscalRequestTx(
        { uid: profile.uid, name: profile.name, role: profile.role },
        sale,
        model,
        environment,
        branch,
      );
      setFeedback(
        `Solicitação fiscal (${model === '55' ? 'NF-e 55' : 'NFC-e 65'}) enfileirada em ${environment} com status PENDENTE. A autorização oficial depende da conexão com provedor fiscal e certificado digital via backend seguro.`,
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erro ao registrar solicitação fiscal.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setBusy(true);
    setFeedback(null);
    try {
      const readyToValidate =
        Boolean(cfg.cnpj.trim()) &&
        Boolean(cfg.stateRegistration.trim()) &&
        cfg.taxRegime !== 'NAO_DEFINIDO' &&
        Boolean(cfg.cnae.trim()) &&
        Boolean(cfg.uf.trim()) &&
        Boolean(cfg.fiscalProvider.trim());

      if (cfg.fiscalValidated && !readyToValidate) {
        throw new Error(
          'Preencha CNPJ, Inscrição Estadual, Regime Tributário, CNAE, UF e Provedor Fiscal antes de marcar a configuração como validada.',
        );
      }

      await updateBranchConfig(
        { uid: profile.uid, name: profile.name, role: profile.role },
        cfg,
        'Atualização de configuração fiscal da unidade',
      );
      setFeedback('Configuração fiscal da unidade salva e registrada em auditoria.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erro ao salvar configuração fiscal.');
    } finally {
      setBusy(false);
    }
  };

  const eligibleSales = sales.filter((s) => s.status === 'CONFIRMADA');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#10243A]">Módulo Fiscal Desacoplado (NF-e / NFC-e)</h2>
          <p className="text-sm text-[#64748B]">
            Camada preparada para integração real com provedor fiscal via backend/Edge Functions. Nunca simula autorização SEFAZ.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-white border border-[#E2E8F0] rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setTab('DOCUMENTOS')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              tab === 'DOCUMENTOS' ? 'bg-[#10243A] text-white' : 'text-[#475569]'
            }`}
          >
            Documentos Fiscais
          </button>
          <button
            type="button"
            onClick={() => setTab('CONFIGURACAO')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
              tab === 'CONFIGURACAO' ? 'bg-[#10243A] text-white' : 'text-[#475569]'
            }`}
          >
            Configuração Fiscal
          </button>
        </div>
      </div>

      {/* Aviso de conformidade fiscal */}
      <div className="bg-white border border-[#F47721]/40 rounded-xl p-4 flex items-start gap-3 text-xs text-[#334155]">
        <ShieldAlert className="w-5 h-5 text-[#F47721] shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-bold text-[#10243A]">
            Status SEFAZ-GO ({cfg.uf || 'GO'}): {branch?.fiscalValidated ? 'Cadastro Validado (Pronto para Provedor)' : 'Aguardando Dados Reais e Validação Contábil'}
          </p>
          <p>
            Padrão pré-configurado para revenda de GLP em Goiás: NCM <strong>2711.19.10</strong>, CEST <strong>06.011.00</strong>, CNAE <strong>4784-9/00</strong>, CFOP usual <strong>5.656</strong> (consumidor final) / <strong>5.655</strong> (comercialização) e CSOSN <strong>500</strong> / CST <strong>61</strong>. Certificados digitais (A1/A3) e chaves do provedor fiscal devem permanecer apenas no backend e validados pelo contador.
          </p>
        </div>
      </div>

      {feedback && (
        <div className="p-3 bg-[#1769AA]/10 border border-[#1769AA]/25 rounded-lg text-xs text-[#10243A] font-medium">
          {feedback}
        </div>
      )}

      {tab === 'DOCUMENTOS' ? (
        <div className="space-y-6">
          <form onSubmit={handleQueueFiscal} className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <FileText className="w-5 h-5 text-[#1769AA]" />
              <h3 className="text-sm font-bold text-[#10243A]">Preparar / Enfileirar Documento Fiscal</h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
              <div className="md:col-span-2">
                <label className="block font-medium text-[#334155] mb-1">Venda Vinculada *</label>
                <select
                  required
                  value={selectedSaleId}
                  onChange={(e) => setSelectedSaleId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
                >
                  <option value="">Selecione uma venda confirmada...</option>
                  {eligibleSales.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.saleNumber} — {s.customerName} ({formatBRL(s.total)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-[#334155] mb-1">Modelo</label>
                <select
                  value={model}
                  onChange={(e) => setModel(e.target.value as FiscalModel)}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
                >
                  <option value="65">NFC-e (Modelo 65)</option>
                  <option value="55">NF-e (Modelo 55)</option>
                  <option value="ENTRADA">NF Entrada</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-[#334155] mb-1">Ambiente</label>
                <select
                  value={environment}
                  onChange={(e) => setEnvironment(e.target.value as FiscalEnvironment)}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
                >
                  <option value="HOMOLOGACAO">Homologação</option>
                  <option value="PRODUCAO" disabled={!branch?.fiscalValidated}>
                    Produção {!branch?.fiscalValidated ? '(Bloqueado)' : ''}
                  </option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              {!branch?.fiscalValidated && (
                <span className="inline-flex items-center gap-1.5 text-xs text-[#C2570D]">
                  <Lock className="w-3.5 h-3.5" /> Emissão em Produção bloqueada até validação fiscal da unidade.
                </span>
              )}
              <button
                type="submit"
                disabled={busy || !selectedSaleId}
                className="px-4 py-2 text-xs font-medium bg-[#1769AA] text-white rounded-lg hover:bg-[#13558A] disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Enfileirando...' : 'Registrar Documento na Fila Fiscal'}
              </button>
            </div>
          </form>

          <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                  <tr>
                    <th className="text-left px-4 py-3 font-medium">Data</th>
                    <th className="text-left px-4 py-3 font-medium">Venda</th>
                    <th className="text-left px-4 py-3 font-medium">Modelo · Ambiente</th>
                    <th className="text-left px-4 py-3 font-medium">Provedor</th>
                    <th className="text-right px-4 py-3 font-medium">Valor</th>
                    <th className="text-left px-4 py-3 font-medium">Status</th>
                    <th className="text-left px-4 py-3 font-medium">Chave / Protocolo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {fiscalDocuments.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-[#64748B]">
                        Nenhum documento fiscal enfileirado.
                      </td>
                    </tr>
                  ) : (
                    fiscalDocuments.map((docItem) => (
                      <tr key={docItem.id}>
                        <td className="px-4 py-3 font-mono-tabular text-[#475569]">{formatDateTimeBR(docItem.createdAt)}</td>
                        <td className="px-4 py-3 font-mono-tabular font-semibold text-[#10243A]">{docItem.saleNumber}</td>
                        <td className="px-4 py-3">
                          Modelo {docItem.model} · {docItem.environment}
                        </td>
                        <td className="px-4 py-3 text-[#475569]">{docItem.providerName || '—'}</td>
                        <td className="px-4 py-3 text-right font-mono-tabular font-bold">{formatBRL(docItem.totalAmount)}</td>
                        <td className="px-4 py-3 font-semibold text-[#C2570D]">{docItem.status}</td>
                        <td className="px-4 py-3 font-mono-tabular text-[#64748B]">
                          {docItem.accessKey || 'Aguardando transmissão ao provedor'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSaveConfig} className="bg-white border border-[#E2E8F0] rounded-xl p-6 max-w-3xl space-y-4 text-xs">
          <div className="flex items-center gap-2 pb-3 border-b border-[#E2E8F0]">
            <AlertTriangle className="w-5 h-5 text-[#F47721]" />
            <h3 className="text-base font-bold text-[#10243A]">Dados Fiscais da Unidade (Pré-requisito de Produção)</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block font-medium text-[#334155] mb-1">Razão Social *</label>
              <input
                type="text"
                required
                disabled={!canEdit}
                value={cfg.companyName}
                onChange={(e) => setCfg({ ...cfg, companyName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-[#334155] mb-1">CNPJ</label>
              <input
                type="text"
                disabled={!canEdit}
                value={cfg.cnpj}
                onChange={(e) => setCfg({ ...cfg, cnpj: e.target.value })}
                placeholder="00.000.000/0001-00"
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
              />
            </div>
            <div>
              <label className="block font-medium text-[#334155] mb-1">Inscrição Estadual (IE)</label>
              <input
                type="text"
                disabled={!canEdit}
                value={cfg.stateRegistration}
                onChange={(e) => setCfg({ ...cfg, stateRegistration: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
              />
            </div>
            <div>
              <label className="block font-medium text-[#334155] mb-1">Regime Tributário</label>
              <select
                disabled={!canEdit}
                value={cfg.taxRegime}
                onChange={(e) => setCfg({ ...cfg, taxRegime: e.target.value as BranchConfig['taxRegime'] })}
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
              >
                <option value="NAO_DEFINIDO">Não definido</option>
                <option value="SIMPLES_NACIONAL">Simples Nacional</option>
                <option value="LUCRO_PRESUMIDO">Lucro Presumido</option>
                <option value="LUCRO_REAL">Lucro Real</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-[#334155] mb-1">CNAE Principal (GLP)</label>
              <input
                type="text"
                disabled={!canEdit}
                value={cfg.cnae}
                onChange={(e) => setCfg({ ...cfg, cnae: e.target.value })}
                placeholder="Ex: 4784-9/00"
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
              />
            </div>
            <div>
              <label className="block font-medium text-[#334155] mb-1">UF (SEFAZ)</label>
              <input
                type="text"
                maxLength={2}
                disabled={!canEdit}
                value={cfg.uf}
                onChange={(e) => setCfg({ ...cfg, uf: e.target.value.toUpperCase() })}
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-[#334155] mb-1">Provedor Fiscal Integrado</label>
              <input
                type="text"
                disabled={!canEdit}
                value={cfg.fiscalProvider}
                onChange={(e) => setCfg({ ...cfg, fiscalProvider: e.target.value })}
                placeholder="Ex: Focus NFe / Nuvem Fiscal"
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div>
              <label className="block font-medium text-[#334155] mb-1">NCM Padrão GLP</label>
              <input
                type="text"
                disabled={!canEdit}
                value={cfg.defaultNcm}
                onChange={(e) => setCfg({ ...cfg, defaultNcm: e.target.value })}
                placeholder="2711.19.10"
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
              />
            </div>
            <div>
              <label className="block font-medium text-[#334155] mb-1">CEST Padrão GLP</label>
              <input
                type="text"
                disabled={!canEdit}
                value={cfg.defaultCest}
                onChange={(e) => setCfg({ ...cfg, defaultCest: e.target.value })}
                placeholder="06.011.00"
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
              />
            </div>
            <div>
              <label className="block font-medium text-[#334155] mb-1">CFOP Padrão (Operação Interna GO)</label>
              <input
                type="text"
                disabled={!canEdit}
                value={cfg.defaultCfop}
                onChange={(e) => setCfg({ ...cfg, defaultCfop: e.target.value })}
                placeholder="5656"
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
              />
            </div>
            <div>
              <label className="block font-medium text-[#334155] mb-1">CSOSN / CST Padrão</label>
              <input
                type="text"
                disabled={!canEdit}
                value={cfg.defaultCsosn}
                onChange={(e) => setCfg({ ...cfg, defaultCsosn: e.target.value })}
                placeholder="500 / 61"
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-medium text-[#334155] mb-1">Endereço Fiscal (Município / GO)</label>
              <input
                type="text"
                disabled={!canEdit}
                value={cfg.address}
                onChange={(e) => setCfg({ ...cfg, address: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
              />
            </div>
          </div>

          {canEdit && (
            <button
              type="button"
              onClick={() =>
                setCfg((prev) => ({
                  ...prev,
                  uf: 'GO',
                  cnae: prev.cnae || '4784-9/00',
                  defaultNcm: '2711.19.10',
                  defaultCest: '06.011.00',
                  defaultCfop: '5656',
                  defaultCsosn: '500',
                }))
              }
              className="px-3 py-1.5 text-xs font-medium border border-[#1769AA] text-[#1769AA] rounded-lg hover:bg-[#1769AA]/5 cursor-pointer"
            >
              Aplicar Padrão GLP Goiás (UF GO · NCM 2711.19.10)
            </button>
          )}

          <label className="flex items-center gap-2 font-medium text-[#10243A] pt-2">
            <input
              type="checkbox"
              disabled={!canEdit}
              checked={cfg.fiscalValidated}
              onChange={(e) => setCfg({ ...cfg, fiscalValidated: e.target.checked })}
            />
            Confirmo que CNPJ, IE, CNAE, regras tributárias e certificado digital foram validados pelo contador e provedor fiscal.
          </label>

          {canEdit && (
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 text-xs font-medium bg-[#1769AA] text-white rounded-lg hover:bg-[#13558A] cursor-pointer"
            >
              {busy ? 'Salvando...' : 'Salvar Configuração Fiscal'}
            </button>
          )}
        </form>
      )}
    </div>
  );
}

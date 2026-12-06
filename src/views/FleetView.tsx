import React, { useMemo, useState } from 'react';
import { Car, Download, Fuel, Plus, Wrench, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import { formatBRL, formatDateBR, formatNumber, roundMoney, toSaoPauloDateKey } from '../lib/formatters';
import { exportCSV } from '../lib/pdfExport';
import { canLogFleet, canManageFinancial, canManageFleet } from '../lib/permissions';
import { createVehicleTx, recordFleetLogTx, updateVehicleTx } from '../services/erpTransactions';
import { FleetLogType, FleetVehicle, VehicleStatus, VehicleType } from '../types/erp';

const VEHICLE_TYPE_LABELS: Record<VehicleType, string> = {
  MOTO: 'Motocicleta (Baú GLP)',
  UTILITARIO: 'Utilitário / Picape',
  CAMINHAO_LEVE: 'Caminhão Leve (VUC/3/4)',
  CAMINHAO: 'Caminhão Toco/Truck',
  CARRO: 'Carro de Apoio',
};

const LOG_TYPE_LABELS: Record<FleetLogType, string> = {
  ABASTECIMENTO: 'Abastecimento',
  MANUTENCAO: 'Manutenção Corretiva/Preventiva',
  TROCA_OLEO: 'Troca de Óleo / Filtros',
  PNEUS: 'Pneus / Alinhamento',
  DOCUMENTACAO: 'Licenciamento / Seguro / ANTT',
};

export function FleetView() {
  const { profile, effectiveRole } = useAuth();
  const { fleetVehicles, fleetLogs, staff } = useErpData();
  const canEditVehicles = canManageFleet(effectiveRole);
  const canRecordLogs = canLogFleet(effectiveRole);
  const canPostFinancial = canManageFinancial(effectiveRole);

  const [tab, setTab] = useState<'VEICULOS' | 'HISTORICO'>('VEICULOS');
  const [vehicleModalOpen, setVehicleModalOpen] = useState(false);
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<FleetVehicle | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const drivers = useMemo(
    () => staff.filter((s) => s.active && (s.role === 'DRIVER' || s.role === 'OWNER' || s.role === 'MANAGER')),
    [staff],
  );

  const [vehicleForm, setVehicleForm] = useState({
    plate: '',
    model: '',
    vehicleType: 'MOTO' as VehicleType,
    year: String(new Date().getFullYear()),
    currentKm: '0',
    capacityCylinders: '3',
    driverId: '',
    status: 'ATIVO' as VehicleStatus,
    notes: '',
  });

  const [logForm, setLogForm] = useState({
    vehicleId: '',
    logType: 'ABASTECIMENTO' as FleetLogType,
    odometerKm: '0',
    liters: '',
    costAmount: '0',
    description: '',
    supplierOrStation: '',
    date: toSaoPauloDateKey(new Date()) || new Date().toISOString().slice(0, 10),
    registerFinancialEntry: canPostFinancial,
    paidImmediately: true,
  });

  const stats = useMemo(() => {
    const monthPrefix = (toSaoPauloDateKey(new Date()) || '').slice(0, 7);
    const activeCount = fleetVehicles.filter((v) => v.status === 'ATIVO').length;
    const maintenanceCount = fleetVehicles.filter((v) => v.status === 'EM_MANUTENCAO').length;
    const monthLogs = fleetLogs.filter((l) => l.date.startsWith(monthPrefix));
    const fuelMonth = monthLogs
      .filter((l) => l.logType === 'ABASTECIMENTO')
      .reduce((acc, l) => roundMoney(acc + l.costAmount), 0);
    const maintMonth = monthLogs
      .filter((l) => l.logType !== 'ABASTECIMENTO')
      .reduce((acc, l) => roundMoney(acc + l.costAmount), 0);
    return { activeCount, maintenanceCount, fuelMonth, maintMonth };
  }, [fleetVehicles, fleetLogs]);

  const openNewVehicle = () => {
    setEditingVehicle(null);
    setVehicleForm({
      plate: '',
      model: '',
      vehicleType: 'MOTO',
      year: String(new Date().getFullYear()),
      currentKm: '0',
      capacityCylinders: '3',
      driverId: '',
      status: 'ATIVO',
      notes: '',
    });
    setVehicleModalOpen(true);
  };

  const openEditVehicle = (v: FleetVehicle) => {
    setEditingVehicle(v);
    setVehicleForm({
      plate: v.plate,
      model: v.model,
      vehicleType: v.vehicleType,
      year: String(v.year),
      currentKm: String(v.currentKm),
      capacityCylinders: String(v.capacityCylinders),
      driverId: v.driverId || '',
      status: v.status,
      notes: v.notes || '',
    });
    setVehicleModalOpen(true);
  };

  const openLogModal = (vehicle?: FleetVehicle, defaultType: FleetLogType = 'ABASTECIMENTO') => {
    const v = vehicle || fleetVehicles[0];
    setLogForm({
      vehicleId: v?.id || '',
      logType: defaultType,
      odometerKm: String(v?.currentKm ?? 0),
      liters: '',
      costAmount: '0',
      description: '',
      supplierOrStation: '',
      date: toSaoPauloDateKey(new Date()) || new Date().toISOString().slice(0, 10),
      registerFinancialEntry: canPostFinancial,
      paidImmediately: true,
    });
    setLogModalOpen(true);
  };

  const handleSaveVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setBusy(true);
    setFeedback(null);
    try {
      const driver = drivers.find((d) => d.uid === vehicleForm.driverId);
      if (editingVehicle) {
        await updateVehicleTx(
          { uid: profile.uid, name: profile.name, role: profile.role },
          editingVehicle.id,
          {
            status: vehicleForm.status,
            currentKm: Number(vehicleForm.currentKm),
            driverId: driver?.uid,
            driverName: driver?.name,
            notes: vehicleForm.notes,
          },
          'Atualização cadastral / operacional de veículo',
        );
        setFeedback(`Veículo ${editingVehicle.plate} atualizado.`);
      } else {
        await createVehicleTx(
          { uid: profile.uid, name: profile.name, role: profile.role },
          {
            plate: vehicleForm.plate,
            model: vehicleForm.model,
            vehicleType: vehicleForm.vehicleType,
            year: Number(vehicleForm.year),
            currentKm: Number(vehicleForm.currentKm),
            capacityCylinders: Number(vehicleForm.capacityCylinders),
            driverId: driver?.uid,
            driverName: driver?.name,
            notes: vehicleForm.notes,
          },
        );
        setFeedback(`Veículo ${vehicleForm.plate.toUpperCase()} cadastrado na frota.`);
      }
      setVehicleModalOpen(false);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erro ao salvar veículo.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setBusy(true);
    setFeedback(null);
    try {
      await recordFleetLogTx(
        { uid: profile.uid, name: profile.name, role: profile.role },
        {
          vehicleId: logForm.vehicleId,
          logType: logForm.logType,
          odometerKm: Number(logForm.odometerKm),
          liters: logForm.liters ? Number(logForm.liters) : undefined,
          costAmount: Number(logForm.costAmount),
          description: logForm.description,
          supplierOrStation: logForm.supplierOrStation,
          date: logForm.date,
          registerFinancialEntry: canPostFinancial && logForm.registerFinancialEntry,
          paidImmediately: canPostFinancial && logForm.paidImmediately,
        },
      );
      setLogModalOpen(false);
      setFeedback('Lançamento de frota registrado e hodômetro atualizado.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erro ao registrar lançamento da frota.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#10243A]">Gestão de Frota e Veículos</h2>
          <p className="text-sm text-[#64748B]">
            Controle de motos, utilitários e caminhões GLP, quilometragem, abastecimentos e manutenções integradas ao financeiro.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              exportCSV(
                ['Data', 'Placa', 'Tipo', 'KM', 'Litros', 'Custo', 'Posto/Oficina', 'Descrição', 'Responsável'],
                fleetLogs.map((l) => [
                  l.date,
                  l.vehiclePlate,
                  l.logType,
                  l.odometerKm,
                  l.liters ?? '',
                  l.costAmount,
                  l.supplierOrStation,
                  l.description,
                  l.userName,
                ]),
                'frota-abastecimentos-manutencao.csv',
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#CBD5E1] bg-white text-[#10243A] rounded-lg hover:bg-[#F8FAFC] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Exportar CSV
          </button>

          {canRecordLogs && (
            <button
              type="button"
              disabled={fleetVehicles.length === 0}
              onClick={() => openLogModal()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[#1769AA] text-[#1769AA] bg-white rounded-lg hover:bg-[#1769AA]/5 disabled:opacity-50 cursor-pointer"
            >
              <Fuel className="w-4 h-4" /> Abastecer / Manutenção
            </button>
          )}

          {canEditVehicles && (
            <button
              type="button"
              onClick={openNewVehicle}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#1769AA] text-white rounded-lg hover:bg-[#13558A] cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Novo Veículo
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div className="p-3 bg-[#1769AA]/10 border border-[#1769AA]/25 rounded-lg text-xs text-[#10243A] font-medium">
          {feedback}
        </div>
      )}

      {/* Indicadores da Frota */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
          <p className="text-xs text-[#64748B]">Veículos em Operação</p>
          <p className="text-xl font-bold text-[#16A36A] font-mono-tabular mt-1">{stats.activeCount}</p>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
          <p className="text-xs text-[#64748B]">Em Manutenção</p>
          <p className="text-xl font-bold text-[#C2570D] font-mono-tabular mt-1">{stats.maintenanceCount}</p>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
          <p className="text-xs text-[#64748B]">Combustível no Mês</p>
          <p className="text-xl font-bold text-[#10243A] font-mono-tabular mt-1">{formatBRL(stats.fuelMonth)}</p>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
          <p className="text-xs text-[#64748B]">Manutenção/Docs no Mês</p>
          <p className="text-xl font-bold text-[#DC3545] font-mono-tabular mt-1">{formatBRL(stats.maintMonth)}</p>
        </div>
      </div>

      {/* Abas */}
      <div className="flex items-center gap-1 p-1 bg-white border border-[#E2E8F0] rounded-lg w-fit">
        <button
          type="button"
          onClick={() => setTab('VEICULOS')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
            tab === 'VEICULOS' ? 'bg-[#10243A] text-white' : 'text-[#475569]'
          }`}
        >
          Veículos da Frota ({fleetVehicles.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('HISTORICO')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
            tab === 'HISTORICO' ? 'bg-[#10243A] text-white' : 'text-[#475569]'
          }`}
        >
          Abastecimentos e Manutenções ({fleetLogs.length})
        </button>
      </div>

      {tab === 'VEICULOS' ? (
        <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                <tr>
                  <th className="text-left px-4 py-3 font-medium">Placa / Modelo</th>
                  <th className="text-left px-4 py-3 font-medium">Tipo</th>
                  <th className="text-right px-4 py-3 font-medium">Capacidade</th>
                  <th className="text-right px-4 py-3 font-medium">Hodômetro</th>
                  <th className="text-left px-4 py-3 font-medium">Entregador Padrão</th>
                  <th className="text-left px-4 py-3 font-medium">Status</th>
                  <th className="text-right px-4 py-3 font-medium">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {fleetVehicles.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-[#64748B]">
                      Nenhum veículo cadastrado ainda. Cadastre suas motos ou caminhões de entrega GLP.
                    </td>
                  </tr>
                ) : (
                  fleetVehicles.map((v) => (
                    <tr key={v.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3">
                        <p className="font-mono-tabular font-bold text-[#10243A]">{v.plate}</p>
                        <p className="text-[#64748B]">
                          {v.model} ({v.year})
                        </p>
                      </td>
                      <td className="px-4 py-3 text-[#334155]">{VEHICLE_TYPE_LABELS[v.vehicleType]}</td>
                      <td className="px-4 py-3 text-right font-mono-tabular text-[#10243A]">
                        {v.capacityCylinders} P13
                      </td>
                      <td className="px-4 py-3 text-right font-mono-tabular font-semibold text-[#10243A]">
                        {formatNumber(v.currentKm)} km
                      </td>
                      <td className="px-4 py-3 text-[#334155]">{v.driverName || 'Sem vínculo fixo'}</td>
                      <td className="px-4 py-3 font-semibold">
                        <span
                          className={
                            v.status === 'ATIVO'
                              ? 'text-[#16A36A]'
                              : v.status === 'EM_MANUTENCAO'
                                ? 'text-[#C2570D]'
                                : 'text-[#DC3545]'
                          }
                        >
                          {v.status === 'ATIVO'
                            ? 'Ativo'
                            : v.status === 'EM_MANUTENCAO'
                              ? 'Em Manutenção'
                              : 'Inativo'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-1">
                        {canRecordLogs && (
                          <>
                            <button
                              type="button"
                              onClick={() => openLogModal(v, 'ABASTECIMENTO')}
                              className="px-2 py-1 text-[11px] font-medium text-[#1769AA] hover:bg-[#1769AA]/10 rounded cursor-pointer"
                            >
                              Abastecer
                            </button>
                            <button
                              type="button"
                              onClick={() => openLogModal(v, 'MANUTENCAO')}
                              className="px-2 py-1 text-[11px] font-medium text-[#C2570D] hover:bg-[#F47721]/10 rounded cursor-pointer"
                            >
                              Manutenção
                            </button>
                          </>
                        )}
                        {canEditVehicles && (
                          <button
                            type="button"
                            onClick={() => openEditVehicle(v)}
                            className="px-2 py-1 text-[11px] font-medium text-[#475569] hover:bg-[#E2E8F0]/60 rounded cursor-pointer"
                          >
                            Editar
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B]">
                <tr>
                  <th className="text-left px-4 py-3 font-medium">Data</th>
                  <th className="text-left px-4 py-3 font-medium">Placa · Tipo</th>
                  <th className="text-right px-4 py-3 font-medium">Hodômetro</th>
                  <th className="text-right px-4 py-3 font-medium">Litros</th>
                  <th className="text-left px-4 py-3 font-medium">Posto / Oficina · Descrição</th>
                  <th className="text-right px-4 py-3 font-medium">Custo</th>
                  <th className="text-left px-4 py-3 font-medium">Responsável</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {fleetLogs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-[#64748B]">
                      Nenhum abastecimento ou manutenção registrado.
                    </td>
                  </tr>
                ) : (
                  fleetLogs.map((l) => (
                    <tr key={l.id} className="hover:bg-[#F8FAFC]">
                      <td className="px-4 py-3 font-mono-tabular text-[#475569] whitespace-nowrap">
                        {formatDateBR(l.date + 'T12:00:00')}
                      </td>
                      <td className="px-4 py-3">
                        <span className="font-mono-tabular font-bold text-[#10243A]">{l.vehiclePlate}</span>
                        <span className="block text-[11px] text-[#64748B]">{LOG_TYPE_LABELS[l.logType]}</span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono-tabular">{formatNumber(l.odometerKm)} km</td>
                      <td className="px-4 py-3 text-right font-mono-tabular">
                        {l.liters ? `${l.liters} L` : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#10243A]">{l.supplierOrStation}</p>
                        <p className="text-[11px] text-[#64748B]">{l.description}</p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono-tabular font-bold text-[#DC3545]">
                        {formatBRL(l.costAmount)}
                      </td>
                      <td className="px-4 py-3 text-[#475569]">{l.userName}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Cadastro / Edição Veículo */}
      {vehicleModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-xl max-w-lg w-full p-6">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0] mb-4">
              <div className="flex items-center gap-2">
                <Car className="w-5 h-5 text-[#1769AA]" />
                <h3 className="text-base font-bold text-[#10243A]">
                  {editingVehicle ? `Editar Veículo ${editingVehicle.plate}` : 'Cadastrar Veículo na Frota'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setVehicleModalOpen(false)}
                className="p-1 text-[#64748B] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveVehicle} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Placa *</label>
                  <input
                    type="text"
                    required
                    minLength={5}
                    disabled={Boolean(editingVehicle)}
                    value={vehicleForm.plate}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, plate: e.target.value.toUpperCase() })}
                    placeholder="ABC1D23"
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Modelo *</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    disabled={Boolean(editingVehicle)}
                    value={vehicleForm.model}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, model: e.target.value })}
                    placeholder="Ex: Honda CG 160 / Fiorino"
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Tipo</label>
                  <select
                    disabled={Boolean(editingVehicle)}
                    value={vehicleForm.vehicleType}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, vehicleType: e.target.value as VehicleType })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    <option value="MOTO">Motocicleta</option>
                    <option value="UTILITARIO">Utilitário / Picape</option>
                    <option value="CAMINHAO_LEVE">Caminhão Leve</option>
                    <option value="CAMINHAO">Caminhão</option>
                    <option value="CARRO">Carro de Apoio</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Ano</label>
                  <input
                    type="number"
                    min="1980"
                    max="2100"
                    disabled={Boolean(editingVehicle)}
                    value={vehicleForm.year}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, year: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Hodômetro (KM)</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={vehicleForm.currentKm}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, currentKm: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Capacidade (Botijões P13)</label>
                  <input
                    type="number"
                    min="0"
                    disabled={Boolean(editingVehicle)}
                    value={vehicleForm.capacityCylinders}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, capacityCylinders: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Entregador Responsável</label>
                  <select
                    value={vehicleForm.driverId}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, driverId: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    <option value="">Sem vínculo fixo</option>
                    {drivers.map((d) => (
                      <option key={d.uid} value={d.uid}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                {editingVehicle && (
                  <div>
                    <label className="block font-medium text-[#334155] mb-1">Status</label>
                    <select
                      value={vehicleForm.status}
                      onChange={(e) => setVehicleForm({ ...vehicleForm, status: e.target.value as VehicleStatus })}
                      className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
                    >
                      <option value="ATIVO">Ativo</option>
                      <option value="EM_MANUTENCAO">Em Manutenção</option>
                      <option value="INATIVO">Inativo</option>
                    </select>
                  </div>
                )}
              </div>
              <div>
                <label className="block font-medium text-[#334155] mb-1">Observações (ANP / Vistoria)</label>
                <input
                  type="text"
                  value={vehicleForm.notes}
                  onChange={(e) => setVehicleForm({ ...vehicleForm, notes: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setVehicleModalOpen(false)}
                  className="px-4 py-2 text-xs border border-[#CBD5E1] rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs font-medium bg-[#1769AA] text-white rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {busy ? 'Salvando...' : 'Salvar Veículo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Abastecimento / Manutenção */}
      {logModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-xl max-w-lg w-full p-6">
            <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0] mb-4">
              <div className="flex items-center gap-2">
                <Wrench className="w-5 h-5 text-[#F47721]" />
                <h3 className="text-base font-bold text-[#10243A]">Registrar Abastecimento ou Manutenção</h3>
              </div>
              <button
                type="button"
                onClick={() => setLogModalOpen(false)}
                className="p-1 text-[#64748B] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateLog} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Veículo *</label>
                  <select
                    required
                    value={logForm.vehicleId}
                    onChange={(e) => {
                      const v = fleetVehicles.find((item) => item.id === e.target.value);
                      setLogForm({
                        ...logForm,
                        vehicleId: e.target.value,
                        odometerKm: v ? String(v.currentKm) : logForm.odometerKm,
                      });
                    }}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    {fleetVehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.plate} — {v.model}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Tipo *</label>
                  <select
                    value={logForm.logType}
                    onChange={(e) => setLogForm({ ...logForm, logType: e.target.value as FleetLogType })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    <option value="ABASTECIMENTO">Abastecimento</option>
                    <option value="MANUTENCAO">Manutenção</option>
                    <option value="TROCA_OLEO">Troca de Óleo</option>
                    <option value="PNEUS">Pneus / Alinhamento</option>
                    <option value="DOCUMENTACAO">Documentação / Seguro</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Data *</label>
                  <input
                    type="date"
                    required
                    value={logForm.date}
                    onChange={(e) => setLogForm({ ...logForm, date: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Hodômetro (KM) *</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={logForm.odometerKm}
                    onChange={(e) => setLogForm({ ...logForm, odometerKm: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
                {logForm.logType === 'ABASTECIMENTO' && (
                  <div>
                    <label className="block font-medium text-[#334155] mb-1">Litros</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={logForm.liters}
                      onChange={(e) => setLogForm({ ...logForm, liters: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                    />
                  </div>
                )}
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Valor Total (R$) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={logForm.costAmount}
                    onChange={(e) => setLogForm({ ...logForm, costAmount: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-[#334155] mb-1">Posto ou Oficina *</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={logForm.supplierOrStation}
                  onChange={(e) => setLogForm({ ...logForm, supplierOrStation: e.target.value })}
                  placeholder="Ex: Auto Posto Goiânia Sul / Oficina Central"
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div>
                <label className="block font-medium text-[#334155] mb-1">Descrição *</label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={logForm.description}
                  onChange={(e) => setLogForm({ ...logForm, description: e.target.value })}
                  placeholder="Ex: Gasolina comum / troca de pastilhas"
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
                />
              </div>

              {canPostFinancial ? (
                <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg space-y-2">
                  <label className="flex items-center gap-2 font-medium text-[#10243A]">
                    <input
                      type="checkbox"
                      checked={logForm.registerFinancialEntry}
                      onChange={(e) => setLogForm({ ...logForm, registerFinancialEntry: e.target.checked })}
                    />
                    Lançar despesa automaticamente no Financeiro (Contas a Pagar)
                  </label>
                  {logForm.registerFinancialEntry && (
                    <label className="flex items-center gap-2 text-[#475569] pl-5">
                      <input
                        type="checkbox"
                        checked={logForm.paidImmediately}
                        onChange={(e) => setLogForm({ ...logForm, paidImmediately: e.target.checked })}
                      />
                      Já pago no ato (marcar como PAGO)
                    </label>
                  )}
                </div>
              ) : (
                <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-[11px] text-[#64748B]">
                  O lançamento atualiza o hodômetro e fica registrado na frota para conferência financeira da gerência.
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => setLogModalOpen(false)}
                  className="px-4 py-2 text-xs border border-[#CBD5E1] rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs font-medium bg-[#1769AA] text-white rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {busy ? 'Gravando...' : 'Confirmar Lançamento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

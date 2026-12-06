import React, { useMemo, useState } from 'react';
import { CheckCircle2, MapPin, Navigation, Phone, Truck, UserCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useErpData } from '../contexts/ErpDataContext';
import { formatBRL, formatDateTimeBR } from '../lib/formatters';
import { updateDeliveryStatusTx } from '../services/erpTransactions';
import { DeliveryOrder, DeliveryStatus } from '../types/erp';

const STATUS_LABELS: Record<DeliveryStatus, string> = {
  AGUARDANDO: 'Aguardando',
  EM_SEPARACAO: 'Em separação',
  PRONTO_DESPACHO: 'Pronto para despacho',
  SAIU_ENTREGA: 'Saiu para entrega',
  EM_ROTA: 'Em rota',
  ENTREGUE: 'Entregue',
  TENTATIVA_SEM_SUCESSO: 'Tentativa sem sucesso',
  CANCELADO: 'Cancelado',
};

export function DeliveriesView() {
  const { profile, effectiveRole } = useAuth();
  const { deliveries, deliveryEvents, staff } = useErpData();
  const isDriver = effectiveRole === 'DRIVER';

  const [statusFilter, setStatusFilter] = useState<string>('ATIVAS');
  const [selected, setSelected] = useState<DeliveryOrder | null>(null);
  const [receiverName, setReceiverName] = useState('');
  const [note, setNote] = useState('');
  const [captureLocation, setCaptureLocation] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const drivers = useMemo(
    () => staff.filter((s) => s.active && (s.role === 'DRIVER' || s.role === 'OWNER' || s.role === 'MANAGER')),
    [staff],
  );

  const filtered = useMemo(() => {
    return deliveries.filter((d) => {
      if (statusFilter === 'ATIVAS') {
        return !['ENTREGUE', 'CANCELADO'].includes(d.status);
      }
      if (statusFilter === 'CONCLUIDAS') {
        return d.status === 'ENTREGUE' || d.status === 'CANCELADO';
      }
      return true;
    });
  }, [deliveries, statusFilter]);

  const requestCoordsIfConsented = (): Promise<{ lat?: number; lng?: number }> => {
    return new Promise((resolve) => {
      if (!captureLocation || !navigator.geolocation) {
        resolve({});
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => resolve({}),
        { enableHighAccuracy: true, timeout: 6000 },
      );
    });
  };

  const handleAssignDriver = async (delivery: DeliveryOrder, driverId: string) => {
    if (!profile) return;
    const drv = drivers.find((d) => d.uid === driverId);
    if (!drv) return;
    setBusy(true);
    try {
      await updateDeliveryStatusTx(
        { uid: profile.uid, name: profile.name, role: profile.role },
        delivery.id,
        {
          status: delivery.status === 'AGUARDANDO' ? 'PRONTO_DESPACHO' : delivery.status,
          driverId: drv.uid,
          driverName: drv.name,
          note: `Entrega atribuída ao entregador ${drv.name}`,
        },
      );
      setFeedback(`Entrega ${delivery.saleNumber} atribuída a ${drv.name}.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erro ao atribuir entregador.');
    } finally {
      setBusy(false);
    }
  };

  const handleAdvanceStatus = async (
    delivery: DeliveryOrder,
    nextStatus: DeliveryStatus,
    customNote?: string,
  ) => {
    if (!profile) return;
    setBusy(true);
    setFeedback(null);
    try {
      const coords = await requestCoordsIfConsented();
      await updateDeliveryStatusTx(
        { uid: profile.uid, name: profile.name, role: profile.role },
        delivery.id,
        {
          status: nextStatus,
          note: customNote || note || `Status atualizado para ${STATUS_LABELS[nextStatus]}`,
          receiverName: nextStatus === 'ENTREGUE' ? receiverName || delivery.customerName : undefined,
          locationConsent: captureLocation && coords.lat !== undefined,
          lat: coords.lat,
          lng: coords.lng,
        },
      );
      setSelected(null);
      setNote('');
      setReceiverName('');
      setFeedback(`Entrega ${delivery.saleNumber} atualizada para ${STATUS_LABELS[nextStatus]}.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Erro ao atualizar entrega.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#10243A]">
            {isDriver ? 'Minhas Entregas Atribuídas' : 'Central de Despacho e Entregas'}
          </h2>
          <p className="text-sm text-[#64748B]">
            {isDriver
              ? 'Acesso exclusivo às entregas atribuídas a você. Coordenadas só são registradas mediante autorização explícita na entrega.'
              : 'Atribuição de entregadores, acompanhamento de rota e comprovação de entrega.'}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-white border border-[#E2E8F0] rounded-lg w-fit">
          {(
            [
              ['ATIVAS', 'Em Aberto'],
              ['CONCLUIDAS', 'Concluídas / Canceladas'],
              ['TODAS', 'Todas'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setStatusFilter(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                statusFilter === id ? 'bg-[#10243A] text-white' : 'text-[#475569]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <div className="p-3 bg-[#1769AA]/10 border border-[#1769AA]/25 rounded-lg text-xs text-[#10243A] font-medium">
          {feedback}
        </div>
      )}

      {/* Consentimento explícito de localização */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs text-[#334155]">
          <MapPin className="w-4 h-4 text-[#1769AA] shrink-0" />
          <span>
            <strong>Privacidade de Localização (LGPD):</strong> Coordenadas só são solicitadas ao navegador e registradas no evento quando você autorizar abaixo durante uma entrega.
          </span>
        </div>
        <label className="inline-flex items-center gap-2 text-xs font-medium text-[#10243A] shrink-0 cursor-pointer">
          <input
            type="checkbox"
            checked={captureLocation}
            onChange={(e) => setCaptureLocation(e.target.checked)}
          />
          Autorizar registro de coordenadas nesta sessão
        </label>
      </div>

      {/* Lista responsiva de entregas (cards otimizados para desktop e celular do entregador) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {filtered.length === 0 ? (
          <div className="lg:col-span-2 bg-white border border-[#E2E8F0] rounded-xl p-10 text-center text-xs text-[#64748B]">
            Nenhuma entrega encontrada nesta visualização.
          </div>
        ) : (
          filtered.map((d) => {
            const events = deliveryEvents.filter((ev) => ev.deliveryId === d.id);
            const mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
              `${d.address}, ${d.neighborhood}, ${d.city}`,
            )}`;

            return (
              <div key={d.id} className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-mono-tabular text-[#64748B]">
                      Pedido {d.saleNumber} · {formatDateTimeBR(d.createdAt)}
                    </p>
                    <h3 className="text-base font-bold text-[#10243A] mt-0.5">{d.customerName}</h3>
                    <p className="text-xs text-[#475569] mt-0.5">
                      {d.address} · {d.neighborhood}, {d.city}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-[#1769AA] whitespace-nowrap">
                    {STATUS_LABELS[d.status]}
                  </span>
                </div>

                <div className="p-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg text-xs flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-[#10243A]">{d.itemsSummary}</span>
                  <span className="font-mono-tabular font-bold text-[#10243A]">{formatBRL(d.totalAmount)}</span>
                </div>

                {/* Atribuição de entregador (apenas despacho) */}
                {!isDriver && d.status !== 'ENTREGUE' && d.status !== 'CANCELADO' && (
                  <div className="flex items-center gap-2 text-xs">
                    <UserCheck className="w-4 h-4 text-[#64748B] shrink-0" />
                    <select
                      value={d.driverId || ''}
                      disabled={busy}
                      onChange={(e) => handleAssignDriver(d, e.target.value)}
                      className="flex-1 px-2.5 py-1.5 border border-[#CBD5E1] rounded-lg bg-white"
                    >
                      <option value="">Selecionar entregador...</option>
                      {drivers.map((drv) => (
                        <option key={drv.uid} value={drv.uid}>
                          {drv.name} ({drv.role})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {d.driverName && (
                  <p className="text-xs text-[#475569]">
                    Entregador atribuído: <strong className="text-[#10243A]">{d.driverName}</strong>
                  </p>
                )}

                {/* Botões de ação rápida */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#F1F5F9]">
                  <a
                    href={`tel:${d.customerPhone}`}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#CBD5E1] rounded-lg text-[#10243A] hover:bg-[#F8FAFC]"
                  >
                    <Phone className="w-3.5 h-3.5" /> {d.customerPhone}
                  </a>

                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#CBD5E1] rounded-lg text-[#1769AA] hover:bg-[#1769AA]/5"
                  >
                    <Navigation className="w-3.5 h-3.5" /> Abrir Navegação
                  </a>

                  {d.status !== 'ENTREGUE' && d.status !== 'CANCELADO' && (
                    <>
                      {['AGUARDANDO', 'EM_SEPARACAO', 'PRONTO_DESPACHO'].includes(d.status) && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleAdvanceStatus(d, 'SAIU_ENTREGA', 'Entregador iniciou deslocamento')}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#1769AA] text-white rounded-lg hover:bg-[#13558A] cursor-pointer"
                        >
                          <Truck className="w-3.5 h-3.5" /> Iniciar Entrega
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setSelected(d);
                          setReceiverName(d.customerName);
                          setNote('');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#16A36A] text-white rounded-lg hover:bg-[#138A58] cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Concluir / Ocorrência
                      </button>
                    </>
                  )}
                </div>

                {/* Histórico da entrega */}
                {events.length > 0 && (
                  <div className="pt-2 border-t border-[#F1F5F9] space-y-1">
                    <p className="text-[11px] font-semibold text-[#64748B]">Histórico de Eventos</p>
                    {events.slice(0, 4).map((ev) => (
                      <p key={ev.id} className="text-[11px] text-[#475569]">
                        <span className="font-mono-tabular">{formatDateTimeBR(ev.createdAt)}</span> —{' '}
                        <strong>{STATUS_LABELS[ev.status]}</strong>: {ev.note}
                        {ev.lat !== undefined && ev.lng !== undefined
                          ? ` (${ev.lat.toFixed(4)}, ${ev.lng.toFixed(4)})`
                          : ''}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Modal Comprovante / Ocorrência */}
      {selected && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-xl max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-bold text-[#10243A]">
              Comprovante da Entrega {selected.saleNumber}
            </h3>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">Nome de quem recebeu</label>
              <input
                type="text"
                value={receiverName}
                onChange={(e) => setReceiverName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">
                Observação / Ocorrência
              </label>
              <textarea
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ex: Entregue no portão com troca de casco P13"
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="px-3 py-2 text-xs font-medium border border-[#CBD5E1] rounded-lg cursor-pointer"
              >
                Voltar
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  handleAdvanceStatus(
                    selected,
                    'TENTATIVA_SEM_SUCESSO',
                    note || 'Destinatário ausente na tentativa de entrega',
                  )
                }
                className="px-3 py-2 text-xs font-medium bg-[#F47721] text-white rounded-lg cursor-pointer"
              >
                Registrar Tentativa s/ Sucesso
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  handleAdvanceStatus(
                    selected,
                    'ENTREGUE',
                    note || `Entregue para ${receiverName || selected.customerName}`,
                  )
                }
                className="px-3 py-2 text-xs font-medium bg-[#16A36A] text-white rounded-lg cursor-pointer"
              >
                Confirmar Entrega
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

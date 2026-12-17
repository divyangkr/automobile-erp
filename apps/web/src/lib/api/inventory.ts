import type {
  AllocateUnitsRequest,
  ApiListResponse,
  CancelPurchaseOrderRequest,
  CreatePurchaseOrderRequest,
  DispatchUnitRequest,
  PlacePurchaseOrderRequest,
  PurchaseOrderDetail,
  PurchaseOrderStatus,
  PurchaseOrderView,
  PurchasePlanRow,
  UpdatePurchaseOrderRequest,
  UpdateUnitRequest,
  ApiResponse,
  CreateVariantRequest,
  CreateVehicleRequest,
  InspectVehicleRequest,
  InventorySummary,
  ReceiveVehicleRequest,
  StockState,
  UpdateVariantRequest,
  UpdateVehicleRequest,
  VariantView,
  VehicleDetail,
  VehicleView,
} from '@erp/shared-types';
import { apiDelete, apiGet, apiPatch, apiPost, withQuery } from './client';

/**
 * Inventory endpoints (/api/inventory/*). Vehicle status changes only through receive and inspect here; reserving
 * and delivering a vehicle happen in Sales (allocate, cancel, deliver).
 */

const vehiclePath = (id: string) => `/inventory/vehicles/${encodeURIComponent(id)}`;
const variantPath = (id: string) => `/inventory/variants/${encodeURIComponent(id)}`;

export async function getInventorySummary(signal?: AbortSignal): Promise<InventorySummary> {
  return (await apiGet<ApiResponse<InventorySummary>>('/inventory/summary', { signal })).data;
}

// ---------------------------------------------------------------- vehicles

export interface VehicleFilters {
  search?: string;
  state?: StockState | '';
  variantId?: string;
  model?: string;
}

export async function listVehicles(filters: VehicleFilters = {}, signal?: AbortSignal): Promise<VehicleView[]> {
  return (await apiGet<ApiListResponse<VehicleView>>(withQuery('/inventory/vehicles', { ...filters }), { signal })).data;
}

export async function getVehicle(id: string, signal?: AbortSignal): Promise<VehicleDetail> {
  return (await apiGet<ApiResponse<VehicleDetail>>(vehiclePath(id), { signal })).data;
}

export async function createVehicle(input: CreateVehicleRequest): Promise<VehicleDetail> {
  return (await apiPost<ApiResponse<VehicleDetail>>('/inventory/vehicles', input)).data;
}

export async function updateVehicle(id: string, changes: UpdateVehicleRequest): Promise<VehicleDetail> {
  return (await apiPatch<ApiResponse<VehicleDetail>>(vehiclePath(id), changes)).data;
}

export async function receiveVehicle(id: string, input: ReceiveVehicleRequest): Promise<VehicleDetail> {
  return (await apiPost<ApiResponse<VehicleDetail>>(`${vehiclePath(id)}/receive`, input)).data;
}

export async function inspectVehicle(id: string, input: InspectVehicleRequest): Promise<VehicleDetail> {
  return (await apiPost<ApiResponse<VehicleDetail>>(`${vehiclePath(id)}/inspect`, input)).data;
}

export function deleteVehicle(id: string): Promise<void> {
  return apiDelete(vehiclePath(id));
}

// ---------------------------------------------------------------- catalogue

export async function listVariants(filters: { search?: string; active?: 'true' | 'false' } = {}, signal?: AbortSignal): Promise<VariantView[]> {
  return (await apiGet<ApiListResponse<VariantView>>(withQuery('/inventory/variants', { ...filters }), { signal })).data;
}

export async function getVariant(id: string, signal?: AbortSignal): Promise<VariantView> {
  return (await apiGet<ApiResponse<VariantView>>(variantPath(id), { signal })).data;
}

export async function createVariant(input: CreateVariantRequest): Promise<VariantView> {
  return (await apiPost<ApiResponse<VariantView>>('/inventory/variants', input)).data;
}

export async function updateVariant(id: string, changes: UpdateVariantRequest): Promise<VariantView> {
  return (await apiPatch<ApiResponse<VariantView>>(variantPath(id), changes)).data;
}

export function deleteVariant(id: string): Promise<void> {
  return apiDelete(variantPath(id));
}

// ---------------------------------------------------------------- procurement (purchase orders to the manufacturer)

const orderPath = (id: string) => `/inventory/purchase-orders/${encodeURIComponent(id)}`;

export async function getPurchasePlan(signal?: AbortSignal): Promise<PurchasePlanRow[]> {
  return (await apiGet<ApiListResponse<PurchasePlanRow>>('/inventory/purchase-planning', { signal })).data;
}

export async function listPurchaseOrders(filters: { search?: string; status?: PurchaseOrderStatus | '' } = {}, signal?: AbortSignal): Promise<PurchaseOrderView[]> {
  return (await apiGet<ApiListResponse<PurchaseOrderView>>(withQuery('/inventory/purchase-orders', { ...filters }), { signal })).data;
}

export async function getPurchaseOrder(id: string, signal?: AbortSignal): Promise<PurchaseOrderDetail> {
  return (await apiGet<ApiResponse<PurchaseOrderDetail>>(orderPath(id), { signal })).data;
}

export async function createPurchaseOrder(input: CreatePurchaseOrderRequest): Promise<PurchaseOrderDetail> {
  return (await apiPost<ApiResponse<PurchaseOrderDetail>>('/inventory/purchase-orders', input)).data;
}

export async function updatePurchaseOrder(id: string, changes: UpdatePurchaseOrderRequest): Promise<PurchaseOrderDetail> {
  return (await apiPatch<ApiResponse<PurchaseOrderDetail>>(orderPath(id), changes)).data;
}

export async function placePurchaseOrder(id: string, input: PlacePurchaseOrderRequest): Promise<PurchaseOrderDetail> {
  return (await apiPost<ApiResponse<PurchaseOrderDetail>>(`${orderPath(id)}/place`, input)).data;
}

export async function cancelPurchaseOrder(id: string, input: CancelPurchaseOrderRequest): Promise<PurchaseOrderDetail> {
  return (await apiPost<ApiResponse<PurchaseOrderDetail>>(`${orderPath(id)}/cancel`, input)).data;
}

export function deletePurchaseOrder(id: string): Promise<void> {
  return apiDelete(orderPath(id));
}

export async function allocateUnits(id: string, input: AllocateUnitsRequest): Promise<PurchaseOrderDetail> {
  return (await apiPost<ApiResponse<PurchaseOrderDetail>>(`${orderPath(id)}/units`, input)).data;
}

export async function updateUnit(id: string, unitId: number, changes: UpdateUnitRequest): Promise<PurchaseOrderDetail> {
  return (await apiPatch<ApiResponse<PurchaseOrderDetail>>(`${orderPath(id)}/units/${unitId}`, changes)).data;
}

export async function dispatchUnit(id: string, unitId: number, input: DispatchUnitRequest): Promise<PurchaseOrderDetail> {
  return (await apiPost<ApiResponse<PurchaseOrderDetail>>(`${orderPath(id)}/units/${unitId}/dispatch`, input)).data;
}
